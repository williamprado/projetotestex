// @ts-nocheck
import { getIO } from "../../libs/socket";
import CompaniesSettings from "../../models/CompaniesSettings";
import Contact from "../../models/Contact";
import ContactCustomField from "../../models/ContactCustomField";
import fs from "fs";
import path, { join } from "path";
import logger from "../../utils/logger";
import { isNil } from "lodash";
import Whatsapp from "../../models/Whatsapp";
import * as Sentry from "@sentry/node";
import { Op } from "sequelize";
import syncContactToLead from "../CrmLeadService/helpers/syncContactToLead";
import relinkContactToExistingRecords from "./relinkContactToExistingRecords";
import ContactIdentityResolverService, {
  isGenericContactName
} from "./ContactIdentityResolverService";
import { canApplyIncomingWhatsAppName } from "./contactNameRules";
import {
  buildLidJid,
  buildRemoteJidFromNumber,
  formatPhoneFallback,
  isLidJid as isLidJidValue,
  isLidNumber,
  isTemporaryContactNumber,
  lidLookupValues,
  normalizeLid,
  normalizePhoneNumber,
  resolveContactNumber,
  sanitizeRemoteJid,
  isGroupJid,
  extractGroupId,
  getBrazilianPhoneVariants
} from "../../helpers/normalizeContactNumber";
import lookupWhatsAppContactName from "../../helpers/lookupWhatsAppContactName";
import { FindDuplicateContact, MergeContacts } from "./ContactDeduplicationService";
import { CalculatePotentialScore, UpdateContactScore } from "./ContactScoringService";

const axios = require('axios');

const TEMP_LID_PREFIX = "lid-";
const TEMP_RANDOM_PREFIX = "temp-";

// Só um JID realmente terminado em "@lid" carrega um LID. Usar `normalizeLid`
// direto extrairia os dígitos de um JID de telefone e gravaria o próprio
// número no campo LID (ex.: "555181827567@lid"), corrompendo o mapeamento
// LID -> PN que o restante do fluxo usa.
const extractLidDigits = (jid?: string | null): string =>
  isLidJidValue(jid) ? normalizeLid(jid) : "";

// Converte para o JID canônico apenas quando o valor é EXPLICITAMENTE um LID.
// LIDs têm de 12 a 16 dígitos, então o tamanho não distingue de um telefone:
// o sufixo "@lid" é a única marca confiável. Um valor solto (legado) nunca é
// promovido a "<dígitos>@lid", senão o próprio número vira LID.
const explicitLidJid = (value?: string | null): string =>
  isLidJidValue(value) ? buildLidJid(value) : "";

const buildTempNumberFromLid = (lidDigits: string): string =>
  `${TEMP_LID_PREFIX}${lidDigits}`;

const isTemporaryNumber = (value?: string | null): boolean =>
  isTemporaryContactNumber(value);

const isRealPhoneNumber = (value?: string | null): boolean => {
  if (!value || isTemporaryNumber(value)) return false;
  const digits = value.replace(/\D/g, "");
  if (!digits) return false;
  return !isLidNumber(digits);
};

// Resolve o número real (PN) de um LID conhecido. Primeiro consulta o banco
// (Contacts.lid já mapeado) e depois o mapeamento LID→PN da engine Baileys,
// sempre com timeout curto para não travar o fluxo de mensagens.
const withTimeout = async <T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T | null> => {
  try {
    return await Promise.race([
      promise,
      new Promise<null>(resolve => setTimeout(() => resolve(null), timeoutMs))
    ]);
  } catch {
    return null;
  }
};

const resolveKnownPnForLid = async ({
  lidJid,
  companyId,
  wbot
}: {
  lidJid?: string | null;
  companyId: number;
  wbot?: any;
}): Promise<string> => {
  const digits = normalizeLid(lidJid);
  if (!digits) return "";

  try {
    const known = await Contact.findOne({
      where: {
        companyId,
        lid: { [Op.in]: lidLookupValues(digits) },
        // Qualquer placeholder interno serve: nunca é PN.
        number: {
          [Op.notLike]: "lid-%",
          [Op.notILike]: "temp-%"
        }
      },
      order: [["updatedAt", "DESC"]]
    });
    if (known?.number && isRealPhoneNumber(known.number)) {
      return known.number.replace(/\D/g, "");
    }
  } catch (error) {
    logger.warn(`resolveKnownPnForLid: falha na busca local do LID ${digits}: ${error?.message}`);
  }

  const lidMapping = wbot?.signalRepository?.lidMapping;
  if (lidMapping && typeof lidMapping.getPNForLID === "function") {
    const canonical = buildLidJid(digits);
    const pn = await withTimeout(
      lidMapping.getPNForLID(canonical).catch(() => null),
      1500
    );
    const pnDigits = pn ? String(pn).replace(/\D/g, "") : "";
    if (pnDigits && isRealPhoneNumber(pnDigits)) {
      return pnDigits;
    }
  }

  return "";
};

interface ExtraInfo extends ContactCustomField {
  name: string;
  value: string;
}

interface Request {
  name: string;
  number: string;
  isGroup: boolean;
  email?: string;
  profilePicUrl?: string;
  companyId: number;
  channel?: string;
  extraInfo?: ExtraInfo[];
  remoteJid?: string;
  remoteJidAlt?: string;
  remoteJidValidated?: boolean;
  whatsappId?: number;
  wbot?: any;
  lid?: string;
  addressingMode?: string;
  msgBody?: string;
}

const downloadProfileImage = async ({
  profilePicUrl,
  companyId,
  contact
}) => {
  const publicFolder = path.resolve(__dirname, "..", "..", "..", "public");
  const folder = path.resolve(publicFolder, `company${companyId}`, "contacts");

  if (!fs.existsSync(folder)) {
    fs.mkdirSync(folder, { recursive: true });
    fs.chmodSync(folder, 0o777);
  }

  try {
    const response = await axios.get(profilePicUrl, {
      responseType: 'arraybuffer'
    });

    const filename = `${new Date().getTime()}.jpeg`;
    fs.writeFileSync(join(folder, filename), response.data);
    return filename;
  } catch (error) {
    logger.error("Error downloading profile image:", error);
    return null;
  }
};

const DEFAULT_FALLBACK_NAME = "Contato sem nome";

const buildFallbackName = (number?: string | null): string =>
  formatPhoneFallback(number) || DEFAULT_FALLBACK_NAME;

const sanitizeName = (value?: string | null): string => (value || "").trim();

const hasMeaningfulName = (
  value?: string | null,
  referenceNumber?: string | null,
  referenceLid?: string | null
): boolean => {
  const normalized = sanitizeName(value);
  if (!normalized) return false;
  if (referenceNumber && normalized === referenceNumber) return false;
  if (referenceLid && normalized === referenceLid) return false;
  if (/^lid[-\s]?/i.test(normalized)) return false;
  return true;
};

const ensureFallbackName = async (contact: Contact): Promise<void> => {
  if (!hasMeaningfulName(contact.name, contact.number, contact.lid)) {
    const fallbackName = `${DEFAULT_FALLBACK_NAME} ${contact.id}`;
    if (contact.name !== fallbackName) {
      contact.name = fallbackName;
      await contact.save();
    }
  }
};

const CreateOrUpdateContactService = async ({
  name,
  number: rawNumber,
  profilePicUrl,
  isGroup,
  email = "",
  channel = "whatsapp",
  companyId,
  extraInfo = [],
  remoteJid = "",
  remoteJidAlt,
  remoteJidValidated = false,
  whatsappId,
  wbot,
  lid,
  addressingMode,
  msgBody
}: Request): Promise<Contact> => {
  logger.info("=== CREATE OR UPDATE CONTACT SERVICE START ===");
  logger.info("Input data:", { rawNumber, remoteJid, remoteJidAlt, name, lid, addressingMode });

  try {
    let createContact = false;
    const sanitizedIncomingName = sanitizeName(name);
    const incomingNameIsMeaningful = hasMeaningfulName(
      sanitizedIncomingName,
      rawNumber,
      lid
    );

    // Prioriza remoteJidAlt (número real) sobre remoteJid (pode ser LID)
    let number = resolveContactNumber({
      rawNumber,
      remoteJid,
      remoteJidAlt,
      forGroup: isGroup
    });

    // Para grupos, usar o ID do grupo diretamente, sem tratamento de LID
    if (isGroup) {
      const groupId = extractGroupId(remoteJid) || extractGroupId(rawNumber) || rawNumber;
      if (groupId) {
        number = groupId;
      }
      const groupRemoteJid = remoteJid && isGroupJid(remoteJid) ? remoteJid : buildRemoteJidFromNumber(number, true);

      logger.info("Group contact processing:", { number, groupRemoteJid, remoteJid });

      // Buscar grupo existente pelo remoteJid
      let contact = await Contact.findOne({
        where: {
          companyId,
          [Op.or]: [
            { remoteJid: groupRemoteJid },
            ...(remoteJid ? [{ remoteJid }] : []),
            { number }
          ]
        }
      });

      const io = getIO();

      if (contact) {
        logger.info(`Found existing group contact ID: ${contact.id}`);
        if (
          incomingNameIsMeaningful &&
          canApplyIncomingWhatsAppName(contact, sanitizedIncomingName, { isGroup: true })
        ) {
          contact.name = sanitizedIncomingName;
        }
        if (profilePicUrl && profilePicUrl !== "" && !profilePicUrl.includes("nopicture.png")) {
          contact.profilePicUrl = profilePicUrl;
        }
        if (groupRemoteJid && groupRemoteJid !== contact.remoteJid) {
          contact.remoteJid = groupRemoteJid;
        }
        if (number !== contact.number) {
          contact.number = number;
        }
        await contact.save();

        io.of(String(companyId)).emit(`company-${companyId}-contact`, {
          action: "update",
          contact
        });

        return contact;
      } else {
        // Criar novo contato de grupo
        const settings = await CompaniesSettings.findOne({ where: { companyId } });
        const { acceptAudioMessageContact } = settings;
        const profileUrl = profilePicUrl || `${process.env.FRONTEND_URL}/nopicture.png`;
        const initialName = incomingNameIsMeaningful ? sanitizedIncomingName : DEFAULT_FALLBACK_NAME;

        contact = await Contact.create({
          name: initialName,
          number,
          email: "",
          isGroup: true,
          companyId,
          channel,
          acceptAudioMessage: acceptAudioMessageContact === 'enabled',
          remoteJid: groupRemoteJid,
          profilePicUrl: profileUrl,
          urlPicture: "",
          whatsappId,
          potentialScore: 0,
          isPotential: false,
          savedToPhone: false,
          lidStability: "unknown"
        });

        logger.info(`Group contact ${contact.id} created`);

        io.of(String(companyId)).emit(`company-${companyId}-contact`, {
          action: "create",
          contact
        });

        await ensureFallbackName(contact);
        return contact;
      }
    }

    const remoteLidDigits = extractLidDigits(remoteJid);
    const remoteAltLidDigits = extractLidDigits(remoteJidAlt);
    const rawDigits = rawNumber ? rawNumber.replace(/\D/g, "") : "";
    const rawLidDigits = normalizeLid(rawNumber);
    // "lid-<digits>" e "temp-*" são placeholders internos, nunca telefones.
    const rawIsTemporaryNumber = isTemporaryNumber(rawNumber);
    const isRawLid =
      !rawIsTemporaryNumber && Boolean(rawNumber) && rawNumber.includes("@lid")
        ? true
        : !rawIsTemporaryNumber && !!rawDigits && isLidNumber(rawDigits);

    const bestLidDigits =
      remoteLidDigits || remoteAltLidDigits || (isRawLid ? rawLidDigits : "");

    // Sem PN explícito: tenta resolver o LID via banco/engine antes de assumir
    // que é um contato novo. Evita criar contatos fantasma "lid-*".
    if (!number && bestLidDigits) {
      const resolvedPn = await resolveKnownPnForLid({
        // Usar os dígitos do LID (extraídos de um JID `@lid`), nunca o
        // `remoteJid` cru: se ele for JID de telefone, normalizeLid devolveria
        // o próprio número e a busca pelo LID erraria o alvo.
        lidJid: bestLidDigits,
        companyId,
        wbot
      });
      if (resolvedPn) {
        logger.info(
          `LID ${bestLidDigits} resolved to known PN ${resolvedPn} (company ${companyId})`
        );
        number = resolvedPn;
      }
    }

    if (!number && bestLidDigits) {
      logger.warn(`Contact identified only by LID: ${bestLidDigits}`);
      number = buildTempNumberFromLid(bestLidDigits);
    }

    if (!number) {
      number = `${TEMP_RANDOM_PREFIX}${Date.now()}${Math.floor(Math.random() * 1000)}`;
    }

    const numberIsPlaceholder = !isRealPhoneNumber(number);

    const io = getIO();
    const jidToSanitize = remoteJidAlt || remoteJid;
    const sanitizedRemoteJid = sanitizeRemoteJid(jidToSanitize, number, isGroup);
    const resolvedCachedName = !isGroup && !incomingNameIsMeaningful
      ? await lookupWhatsAppContactName({
        whatsappId,
        wbot,
        number,
        remoteJid,
        remoteJidAlt
      })
      : "";
    const bestIncomingName = incomingNameIsMeaningful
      ? sanitizedIncomingName
      : sanitizeName(resolvedCachedName);
    const hasBestIncomingName = hasMeaningfulName(bestIncomingName, number, lid);

    // JID canônico do LID: "<digits>@lid". Gravamos nesse formato e buscamos
    // também a variante só-dígitos (base histórica tem os dois formatos).
    const lidJidFromRemote = isLidJidValue(remoteJid) ? buildLidJid(remoteJid) : "";
    const lidJidFromAlt = isLidJidValue(remoteJidAlt) ? buildLidJid(remoteJidAlt) : "";
    const canonicalLidJid =
      lidJidFromRemote || lidJidFromAlt || buildLidJid(bestLidDigits) || explicitLidJid(lid);
    const lidDigitsForLookup = normalizeLid(canonicalLidJid) || bestLidDigits;
    const remoteJidDigits = remoteJid ? remoteJid.replace(/\D/g, "") : "";
    const isLidJid =
      isLidJidValue(remoteJid) ||
      isLidJidValue(remoteJidAlt) ||
      Boolean(remoteJidDigits && isLidNumber(remoteJidDigits));
    let contact: Contact | null = null;

    if (lidDigitsForLookup) {
      // Primeiro tenta encontrar pelo LID em qualquer um dos formatos salvos
      contact = await Contact.findOne({
        where: {
          companyId,
          [Op.or]: [
            { lid: { [Op.in]: lidLookupValues(lidDigitsForLookup) } },
            ...(remoteJid ? [{ remoteJid }] : []),
            ...(canonicalLidJid ? [{ remoteJid: canonicalLidJid }] : [])
          ]
        }
      });
      if (contact) {
        logger.info(
          `Found existing contact by LID: ${contact.id}, updating with real number: ${number}`
        );
      }
    }

    // Se não encontrou pelo LID, busca por número ou remoteJidAlt
    if (!contact) {

      const orConditions: any[] = [];

      // Busca pelo número normalizado incluindo variantes com/sem nono dígito brasileiro
      if (number) {
        const numberVariants = getBrazilianPhoneVariants(number);
        for (const v of numberVariants) {
          orConditions.push({ number: v });
        }
      }

      // Busca pelo remoteJidAlt
      if (remoteJidAlt) {
        orConditions.push({ remoteJid: remoteJidAlt });
      }

      // Busca pelo remoteJid se não for LID
      if (remoteJid && !isLidJid) {
        orConditions.push({ remoteJid });
      }

      // Busca por contatos que foram criados com o número LID incorretamente
      if (isRawLid) {
        orConditions.push({ number: rawDigits });
        logger.info(`Also searching for contact with LID number: ${rawDigits}`);
      }

      if (orConditions.length > 0) {
        contact = await Contact.findOne({
          where: {
            companyId,
            [Op.or]: orConditions
          }
        });
      }
    }

    if (contact && isRealPhoneNumber(number)) {
      const duplicateContact = await Contact.findOne({
        where: {
          companyId,
          number,
          id: {
            [Op.ne]: contact.id
          }
        }
      });

      if (duplicateContact) {
        logger.warn(
          `Merging contact ID ${contact.id} (LID) into existing contact ID ${duplicateContact.id} with number ${number}`
        );

        const duplicateLidToSave = canonicalLidJid || buildLidJid(bestLidDigits) || explicitLidJid(lid);
        if (
          duplicateLidToSave &&
          normalizeLid(duplicateContact.lid) !== normalizeLid(duplicateLidToSave)
        ) {
          duplicateContact.lid = duplicateLidToSave;
        }

        if (
          sanitizedRemoteJid &&
          !sanitizedRemoteJid.includes("@lid") &&
          sanitizedRemoteJid !== duplicateContact.remoteJid
        ) {
          duplicateContact.remoteJid = sanitizedRemoteJid;
        }

        if (
          profilePicUrl &&
          profilePicUrl !== "" &&
          !profilePicUrl.includes("nopicture.png") &&
          profilePicUrl !== duplicateContact.profilePicUrl
        ) {
          duplicateContact.profilePicUrl = profilePicUrl;
        }

        if (
          hasBestIncomingName &&
          canApplyIncomingWhatsAppName(duplicateContact, bestIncomingName)
        ) {
          duplicateContact.name = bestIncomingName;
        }

        if (addressingMode && !duplicateContact.addressingMode) {
          duplicateContact.addressingMode = addressingMode;
        }

        if (!duplicateContact.whatsappId && whatsappId) {
          duplicateContact.whatsappId = whatsappId;
        }

        duplicateContact.isLid = false;
        await duplicateContact.save();

        contact = duplicateContact;
      }
    }

    if (contact) {
      logger.info(`Updating existing contact ID: ${contact.id}, current number: ${contact.number}`);

      // Verifica se o número atual do contato é um LID ou um placeholder "lid-*"
      const currentNumberIsLid =
        isLidNumber(contact.number || "") || isTemporaryNumber(contact.number);
      const newNumberIsReal = isRealPhoneNumber(number);

      // Não sobrescreve o número armazenado se o novo número é apenas uma variante brasileira
      // do nono dígito do número existente — ambos representam a mesma pessoa.
      // Ex: "5577988719888" vs "557788719888" → variantes equivalentes, não corrompe.
      const incomingIsNinthDigitVariant =
        !currentNumberIsLid &&
        !isLidNumber(number) &&
        number !== contact.number &&
        (getBrazilianPhoneVariants(number).includes(contact.number) ||
          getBrazilianPhoneVariants(contact.number).includes(number));

      // Atualiza o número se:
      // 1. O número atual é um LID e temos um número real
      // 2. Ou se o número é diferente, não é um LID, e não é apenas variante do nono dígito
      if (
        (currentNumberIsLid && newNumberIsReal) ||
        (number !== contact.number && !isLidNumber(number) && !incomingIsNinthDigitVariant)
      ) {
        logger.info(`Updating contact number from ${contact.number} to ${number}`);
        contact.number = number;
      }

      if (profilePicUrl && profilePicUrl !== "" && !profilePicUrl.includes("nopicture.png")) {
        contact.profilePicUrl = profilePicUrl;
      }

      if (
        hasBestIncomingName &&
        canApplyIncomingWhatsAppName(contact, bestIncomingName)
      ) {
        contact.name = bestIncomingName;
      }

      // Prioriza remoteJidAlt (número real) para o remoteJid salvo
      const sanitizedRemoteJidNumber = sanitizedRemoteJid.split("@")[0];
      const contactRemoteJidNumber = (contact.remoteJid || "").split("@")[0];
      const remoteJidIsNinthDigitVariant =
        sanitizedRemoteJid &&
        contact.remoteJid &&
        sanitizedRemoteJid !== contact.remoteJid &&
        !sanitizedRemoteJid.includes("@lid") &&
        !contact.remoteJid.includes("@lid") &&
        (getBrazilianPhoneVariants(sanitizedRemoteJidNumber).includes(
          contactRemoteJidNumber
        ) ||
          getBrazilianPhoneVariants(contactRemoteJidNumber).includes(
            sanitizedRemoteJidNumber
          ));

      if (
        sanitizedRemoteJid &&
        sanitizedRemoteJid !== contact.remoteJid &&
        !sanitizedRemoteJid.includes("@lid") &&
        (!remoteJidIsNinthDigitVariant || remoteJidValidated)
      ) {
        contact.remoteJid = sanitizedRemoteJid;
        logger.info(`Updated remoteJid to: ${sanitizedRemoteJid}`);
      } else if (remoteJidIsNinthDigitVariant && !remoteJidValidated) {
        logger.info(
          {
            companyId,
            contactId: contact.id,
            currentRemoteJid: contact.remoteJid,
            candidateRemoteJid: sanitizedRemoteJid
          },
          "Preserved existing remoteJid because new Brazilian variant was not provider validated"
        );
      }

      // Salva o LID original para referência futura (formato canônico "<digits>@lid")
      const canonicalLidToSave = canonicalLidJid || buildLidJid(bestLidDigits) || explicitLidJid(lid);
      if (canonicalLidToSave) {
        const currentLidDigits = normalizeLid(contact.lid);
        if (currentLidDigits !== normalizeLid(canonicalLidToSave)) {
          contact.lid = canonicalLidToSave;
        } else if (contact.lid !== canonicalLidToSave) {
          // Normaliza o formato antigo mesmo quando o valor lógico é o mesmo
          contact.lid = canonicalLidToSave;
        }
      } else if (lid) {
        // Valor legado sem sufixo é preservado como está; só normalizamos
        // quando é explicitamente um JID `@lid`.
        contact.lid = explicitLidJid(lid) || lid;
      }

      if (addressingMode) {
        contact.addressingMode = addressingMode;
      }

      // Coerência de identidade: contato sem PN real é LID; com PN real não é.
      if (newNumberIsReal) {
        if (contact.isLid) contact.isLid = false;
      } else if (bestLidDigits || lidDigitsForLookup) {
        if (!contact.isLid) contact.isLid = true;
      }

      try {
        await contact.save();
        logger.info(`Contact ${contact.id} updated`);
      } catch (saveErr) {
        if (saveErr.name === "SequelizeUniqueConstraintError") {
          // Race condition ou conflito de número: reverter number e usar o contato existente
          logger.warn(
            { contactId: contact.id, number, constraint: saveErr.parent?.constraint },
            "Contact.save() unique constraint — reverting and using existing contact"
          );
          await contact.reload();
          const conflicting = await Contact.findOne({
            where: {
              companyId,
              number: { [Op.in]: getBrazilianPhoneVariants(number) },
              id: { [Op.ne]: contact.id }
            }
          });
          if (conflicting) {
            contact = conflicting;
          }
        } else {
          throw saveErr;
        }
      }
    } else {
      // Cria novo contato
      const settings = await CompaniesSettings.findOne({ where: { companyId } });
      const { acceptAudioMessageContact } = settings;

      let profileUrl = profilePicUrl || `${process.env.FRONTEND_URL}/nopicture.png`;

      if (!profileUrl && wbot && ['whatsapp'].includes(channel)) {
        try {
          profileUrl = await wbot.profilePictureUrl(remoteJid, "image");
        } catch (e) {
          Sentry.captureException(e);
          profileUrl = `${process.env.FRONTEND_URL}/nopicture.png`;
        }
      }

      // Prioriza remoteJidAlt (número real) para o remoteJid salvo.
      // Quando o PN não é conhecido, o remoteJid canônico é "<digits>@lid" —
      // nunca um "lid-<digits>@s.whatsapp.net" que finge ser telefone.
      const jidToSanitize = remoteJidAlt || remoteJid;
      const newRemoteJid =
        sanitizeRemoteJid(jidToSanitize, number, isGroup) ||
        (numberIsPlaceholder && canonicalLidJid
          ? canonicalLidJid
          : buildRemoteJidFromNumber(number, isGroup));

      // Salva o LID original para referência futura (formato canônico)
      const lidToSave = canonicalLidJid || buildLidJid(bestLidDigits) || explicitLidJid(lid);

      const initialName = hasBestIncomingName ? bestIncomingName : buildFallbackName(number);

      logger.info("Creating new contact:", { name: initialName, number, newRemoteJid, lid: lidToSave, addressingMode });

      try {
        contact = await Contact.create({
          name: initialName,
          number,
          email,
          isGroup,
          companyId,
          channel,
          acceptAudioMessage: acceptAudioMessageContact === 'enabled',
          remoteJid: newRemoteJid,
          profilePicUrl: profileUrl,
          urlPicture: "",
          whatsappId,
          lid: lidToSave,
          isLid: Boolean(lidToSave) && numberIsPlaceholder,
          addressingMode,
          // Campos novos para deduplicação e scoring
          potentialScore: 0,
          isPotential: false,
          savedToPhone: false,
          lidStability: "unknown"
        });
        createContact = true;
        logger.info(`Contact ${contact.id} created`);
      } catch (createErr) {
        if (createErr.name === "SequelizeUniqueConstraintError") {
          // Race condition: outra request criou o contato concorrentemente
          logger.warn(
            { companyId, number, constraint: createErr.parent?.constraint },
            "Contact.create unique constraint — refetching existing contact (race condition)"
          );
          const numberVariants = getBrazilianPhoneVariants(number);
          const orFallback: any[] = [{ number: { [Op.in]: numberVariants } }];
          if (newRemoteJid && !isGroupJid(newRemoteJid)) {
            orFallback.push({ remoteJid: newRemoteJid });
          }
          contact = await Contact.findOne({
            where: { companyId, [Op.or]: orFallback }
          });
          if (!contact) {
            logger.error({ companyId, number }, "Contact not found after create constraint error");
            throw createErr;
          }
          // Trata como update — não marca createContact = true
        } else {
          throw createErr;
        }
      }
    }

    // Download imagem de perfil se necessário
    if (profilePicUrl && profilePicUrl !== "" && !profilePicUrl.includes("nopicture.png")) {
      const filename = await downloadProfileImage({
        profilePicUrl,
        companyId,
        contact
      });

      if (filename) {
        await contact.update({
          urlPicture: filename,
          pictureUpdated: true
        });
      }
    }

    // 🔍 Verificar duplicação ANTES de emitir eventos
    if (contact) {
      // Buscar contatos duplicados
      const duplicate = await FindDuplicateContact({
        number: contact.number,
        lid: contact.lid,
        remoteJid: contact.remoteJid,
        companyId,
        excludeId: contact.id
      });

      // Se encontrou duplicado, fazer merge
      if (duplicate && duplicate.id !== contact.id) {
        logger.warn(`Duplicate contact found: ${duplicate.id}, merging...`);
        contact = await MergeContacts({
          originalContact: duplicate,
          duplicateContact: contact,
          companyId
        });
      }

      // 📊 Calcular score se tiver mensagem
      if (msgBody && typeof msgBody === 'string') {
        const score = CalculatePotentialScore(msgBody);
        await contact.update({
          potentialScore: score,
          isPotential: score >= 5
        });
        logger.info(`Contact ${contact.id} score updated: ${score}`);
      }
    }

    contact = await ContactIdentityResolverService({
      contact,
      companyId,
      pushName: bestIncomingName,
      profilePicUrl
    });

    // Emite evento
    io.of(String(companyId)).emit(`company-${companyId}-contact`, {
      action: createContact ? "create" : "update",
      contact
    });

    // Cria lead se necessário
    await syncContactToLead({ contact, companyId });

    await contact.reload();
    await ensureFallbackName(contact);

    logger.info("=== CREATE OR UPDATE CONTACT SERVICE END ===");
    return contact;
  } catch (error) {
    logger.error("CreateOrUpdateContactService error:", error);
    throw error;
  }
};

export default CreateOrUpdateContactService;
