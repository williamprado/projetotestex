import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import Contact from "../../models/Contact";
import Whatsapp from "../../models/Whatsapp";
import { parseWhatsappLink } from "../../helpers/parseWhatsappLink";
import { phoneVariants } from "../../helpers/phoneNumberMatch";
import { formatPhoneFallback } from "../../helpers/normalizeContactNumber";
import CheckContactNumber from "../WbotServices/CheckNumber";
import CreateContactService from "../ContactServices/CreateContactService";

// Transforma um link "clique para conversar" em contato pronto para abrir
// ticket ou disparo: interpreta o link, acha o contato pelo número (com e
// sem nono dígito, com e sem DDI) ou cria um novo validando o número na
// conexão escolhida. A mensagem do link volta junto para ir pré-preenchida.

export interface ResolveWhatsappLinkRequest {
  companyId: number;
  link: string;
  whatsappId?: number | null;
  createContact?: boolean;
}

export interface ResolveWhatsappLinkResult {
  number: string;
  text: string;
  contact: Contact | null;
  created: boolean;
}

const findContactByNumber = async (
  companyId: number,
  number: string
): Promise<Contact | null> => {
  const variants = Array.from(phoneVariants(number));
  if (!variants.length) return null;

  const contact = await Contact.findOne({
    where: { companyId, number: { [Op.in]: variants }, isGroup: false },
    order: [["id", "ASC"]]
  });
  return contact;
};

const ResolveWhatsappLinkService = async ({
  companyId,
  link,
  whatsappId,
  createContact = true
}: ResolveWhatsappLinkRequest): Promise<ResolveWhatsappLinkResult> => {
  let parsed;
  try {
    parsed = parseWhatsappLink(link);
  } catch (err: any) {
    throw new AppError(err?.message || "Link inválido.", 400);
  }

  const existing = await findContactByNumber(companyId, parsed.number);
  if (existing) {
    return { number: existing.number, text: parsed.text, contact: existing, created: false };
  }

  if (!createContact) {
    return { number: parsed.number, text: parsed.text, contact: null, created: false };
  }

  // Valida na conexão escolhida (ou padrão): garante que o número tem
  // WhatsApp e devolve o formato canônico (com ou sem o nono dígito).
  let connectionId: number | undefined;
  if (whatsappId) {
    const connection = await Whatsapp.findOne({
      where: { id: whatsappId, companyId },
      attributes: ["id", "status"]
    });
    if (!connection) throw new AppError("Conexão não encontrada nesta empresa.", 404);
    connectionId = connection.id;
  }

  let validNumber = parsed.number;
  try {
    validNumber = await CheckContactNumber(parsed.number, companyId, false, connectionId);
  } catch (err: any) {
    logger.warn(
      `[WhatsappLink] validação do número ${parsed.number} falhou (${err?.message}); company=${companyId}`
    );
    throw new AppError(
      err?.message && /não está cadastrado|not registered|invalid/i.test(String(err.message))
        ? "Este número não está no WhatsApp. Confira o link."
        : "Não foi possível validar o número: verifique se a conexão selecionada está conectada.",
      400
    );
  }

  // Pode existir já com o número canônico (ex.: link com nono dígito e
  // contato salvo sem ele, ou vice-versa).
  const canonical = await findContactByNumber(companyId, validNumber);
  if (canonical) {
    return { number: canonical.number, text: parsed.text, contact: canonical, created: false };
  }

  const contact = await CreateContactService({
    name: formatPhoneFallback(validNumber) || validNumber,
    number: validNumber,
    companyId
  });

  return { number: contact.number, text: parsed.text, contact, created: true };
};

export default ResolveWhatsappLinkService;
