import axios from "axios";
import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Contact from "../../models/Contact";
import Whatsapp from "../../models/Whatsapp";
import { getAccountHubSetting } from "../ChannelHubService/ZernioService";
import GetDefaultWhatsApp from "../../helpers/GetDefaultWhatsApp";
import {
  sanitizeRemoteJid,
  stripCompanionDeviceSuffix
} from "../../helpers/normalizeContactNumber";
import logger from "../../utils/logger";
import { remoteContactPicture } from "../../helpers/contactPictureUrl";

// Atualização manual da foto do contato.
//
// A foto já chega sozinha: o WhatsApp busca na primeira mensagem e o hub traz
// no webhook. Mas as duas só acontecem UMA vez, no momento em que o contato
// nasce — se a busca falhou naquele instante (privacidade momentânea, conexão
// caída, webhook sem o campo), o contato fica sem foto para sempre, e se a
// pessoa trocar a foto depois, o sistema continua mostrando a antiga.
//
// Este serviço é o botão que faltava: o usuário pede a busca na hora, pelo
// mesmo canal de origem do contato.

// O contato vindo do hub nasce com number/remoteJid no formato
// "zernio:{plataforma}:{id}". É por aí que se sabe de onde a foto tem de vir.
const HUB_PREFIX = "zernio:";

const isHubContact = (contact: Contact): boolean =>
  String(contact.number || "").startsWith(HUB_PREFIX) ||
  String(contact.remoteJid || "").startsWith(HUB_PREFIX);

const zernioBaseUrl = (): string =>
  process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

// Endereço que não é foto: o fallback do próprio sistema. Devolvê-lo apagaria
// uma foto boa já salva e o usuário veria o botão "funcionar" piorando a tela.
const isPlaceholder = (url: string): boolean =>
  !url || /nopicture\.png$/i.test(url);

// ── WhatsApp ────────────────────────────────────────────────────────────────
//
// A busca acontece dentro de UMA sessão viva do Baileys, em memória. Isso muda
// tudo: não basta existir uma conexão cadastrada, ela precisa estar levantada
// neste processo. Na primeira versão eu peguei uma conexão só e deixei o
// getWbot estourar — e estourou: o contato tinha whatsappId nulo, a conexão
// padrão não estava inicializada, e a tela recebeu ERR_WAPP_NOT_INITIALIZED
// sem ter feito nada de errado.
//
// Agora são candidatas em ordem de quem tem mais chance de conhecer a pessoa,
// e uma que falha não encerra a tentativa.
const candidateConnections = async (
  contact: Contact,
  companyId: number
): Promise<Whatsapp[]> => {
  const candidatas: Whatsapp[] = [];
  const vistos = new Set<number>();

  const acrescentar = (connection: Whatsapp | null) => {
    if (!connection) return;
    if (connection.zernioAccountId || connection.provider === "zernio" ||
      connection.channel === "whatsapp_official" || connection.coexistenceEnabled) return;
    if (vistos.has(connection.id)) return;
    vistos.add(connection.id);
    candidatas.push(connection);
  };

  // 1) A conexão do último atendimento deste contato. É o número que de fato
  // conversa com ele, e o único que com certeza o tem na agenda.
  const Ticket = (await import("../../models/Ticket")).default;
  const ultimoTicket = await Ticket.findOne({
    where: { companyId, contactId: contact.id, whatsappId: { [Op.ne]: null } },
    order: [["updatedAt", "DESC"]],
    attributes: ["id", "whatsappId"]
  }).catch(() => null);

  if ((ultimoTicket as any)?.whatsappId) {
    acrescentar(
      await Whatsapp.findOne({
        where: { id: (ultimoTicket as any).whatsappId, companyId }
      })
    );
  }

  // 2) A conexão gravada no próprio contato.
  if (contact.whatsappId) {
    acrescentar(
      await Whatsapp.findOne({ where: { id: contact.whatsappId, companyId } })
    );
  }

  // 3) A padrão da empresa e, depois, qualquer outra conectada. Num painel com
  // vários números, é comum a padrão não ser a que fala com aquela pessoa.
  acrescentar(await GetDefaultWhatsApp(null, companyId).catch(() => null));

  const conectadas = await Whatsapp.findAll({
    where: { companyId, status: "CONNECTED" },
    order: [["isDefault", "DESC"], ["id", "ASC"]],
    limit: 10
  }).catch(() => []);
  conectadas.forEach(acrescentar);

  return candidatas;
};

const fetchFromConnection = async (
  whatsapp: Whatsapp,
  contact: Contact,
  companyId: number
): Promise<string> => {
  const targetJid = contact.isGroup
    ? contact.remoteJid
    : sanitizeRemoteJid(
        stripCompanionDeviceSuffix(contact.remoteJid || ""),
        contact.number || "",
        false
      ) || `${contact.number}@s.whatsapp.net`;

  const isWhatsMeow =
    (whatsapp as any)?.provider === "whatsmeow" ||
    (whatsapp as any)?.channel === "whatsapp_whatsmeow";

  if (isWhatsMeow) {
    const { ProviderFactory } = await import(
      "../whatsapp/providers/ProviderFactory"
    );
    const provider = ProviderFactory.createProvider(
      whatsapp,
      null,
      companyId
    ) as any;
    const url = await provider.getProfilePicUrl(targetJid);
    return String(url || "");
  }

  const { getWbot } = await import("../../libs/wbot");
  const wbot = getWbot(whatsapp.id);
  const url = await wbot.profilePictureUrl(targetJid, "image");
  return String(url || "");
};

const fetchWhatsAppPicture = async (
  contact: Contact,
  companyId: number
): Promise<string> => {
  const candidatas = await candidateConnections(contact, companyId);

  if (!candidatas.length) {
    throw new AppError(
      "Nenhuma sessão compatível disponível para consultar a foto. A API oficial não oferece a mesma consulta de fotos de uma sessão WhatsApp Web.",
      400
    );
  }

  let algumaSessaoViva = false;
  let ultimoErro = "";

  for (const whatsapp of candidatas) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const url = await fetchFromConnection(whatsapp, contact, companyId);
      algumaSessaoViva = true;
      if (!isPlaceholder(url)) return url;
    } catch (err: any) {
      const message = String(err?.message || "");
      // Sessão fora do ar é problema DA CONEXÃO, não do contato: seguimos para
      // a próxima. Qualquer outro erro veio da consulta em si, o que significa
      // que a sessão respondeu — e aí a pessoa é que não tem foto visível.
      if (message.includes("ERR_WAPP_NOT_INITIALIZED")) {
        ultimoErro = message;
        // eslint-disable-next-line no-continue
        continue;
      }
      algumaSessaoViva = true;
      ultimoErro = message;
      logger.debug(
        `[Contato] conexão ${whatsapp.id} não devolveu foto do contato ${contact.id}: ${message}`
      );
    }
  }

  if (!algumaSessaoViva) {
    // Mensagem diferente de propósito: aqui o problema é a conexão, e o
    // usuário precisa ir para a página de Conexões, não tentar de novo.
    throw new AppError(
      "Nenhuma sessão de WhatsApp está ativa agora. Reconecte o número na página de Conexões e tente de novo.",
      409
    );
  }

  if (ultimoErro) {
    logger.debug(
      `[Contato] nenhuma conexão devolveu foto do contato ${contact.id}: ${ultimoErro}`
    );
  }

  return "";
};

// ── Hub (Instagram, Facebook e demais canais do Zernio) ─────────────────────
//
// A primeira versão perguntava o avatar para a CONVERSA, e errava duas vezes:
//
// 1. GET /inbox/conversations/{id} exige accountId na query. Sem ele a API
//    responde 400 — foi o "Request failed with status code 400" do log.
// 2. Mesmo com o parâmetro, a resposta da conversa NÃO TEM avatar. O contrato
//    devolve participantName, status, lastMessage e um instagramProfile que só
//    carrega seguidores e verificação. Foto, ali, não existe.
//
// A foto vive em GET /contacts/{contactId}, no campo avatarUrl. E o contactId
// do hub não está no contato local — está no payload do webhook, que já é
// guardado inteiro no dataJson de cada mensagem desde sempre. É de lá que ele
// sai, sem migration e valendo para os contatos que já existem.
const readHubContactId = async (
  contact: Contact,
  companyId: number,
  connection: Whatsapp
): Promise<string> => {
  const Message = (await import("../../models/Message")).default;
  const Ticket = (await import("../../models/Ticket")).default;

  const mensagens = await Message.findAll({
    where: {
      companyId,
      contactId: contact.id,
      dataJson: { [Op.ne]: null }
    },
    order: [["createdAt", "DESC"]],
    include: [{ model: Ticket, as: "ticket", required: true, attributes: [], where: { companyId, whatsappId: connection.id } }],
    attributes: ["id", "dataJson"],
    limit: 25
  });

  for (const mensagem of mensagens) {
    try {
      const payload = JSON.parse(String((mensagem as any).dataJson || "{}"));
      // Mesma resolução que o webhook usa ao gravar: o corpo ora vem com os
      // dados na raiz, ora dentro de "data" ou "payload". Ler só um formato
      // acharia o id em parte dos contatos e não em outros, sem explicação
      // nenhuma na tela.
      const data = payload?.data || payload?.payload || payload || {};
      const accountId = String(payload?.accountId || data?.accountId || payload?.account?.id || data?.account?.id || payload?.account?._id || data?.account?._id || "");
      if (accountId && accountId !== String(connection.zernioAccountId)) continue;
      const sender =
        payload?.message?.sender ||
        data?.message?.sender ||
        data?.sender ||
        payload?.sender ||
        data?.author ||
        data?.contact ||
        payload?.contact ||
        {};

      // SÓ campos chamados contactId. sender.id e contact.id são o id da
      // pessoa NA REDE (o scoped id do Instagram, por exemplo), não o id do
      // contato no hub: usá-los buscaria outro contato, ou nenhum, e o erro
      // apareceria como "contato não encontrado" sem dizer por quê.
      const candidato =
        sender?.contactId ||
        data?.contactId ||
        payload?.contactId ||
        data?.conversation?.contactId ||
        payload?.conversation?.contactId ||
        data?.contact?.contactId ||
        "";
      if (candidato) return String(candidato);
    } catch {
      // Mensagem com dataJson que não é JSON não interrompe a busca: a próxima
      // pode ter o id.
      // eslint-disable-next-line no-continue
      continue;
    }
  }

  return "";
};

const fetchHubPicture = async (
  contact: Contact,
  companyId: number
): Promise<string> => {
  // Never guess another account/key from this company's connected channels.
  // A provider contact id is meaningful only in its originating account.
  const connection = contact.whatsappId ? await Whatsapp.findOne({
    where: { id: contact.whatsappId, companyId }
  }) : null;
  const setting = connection?.zernioAccountId ? await getAccountHubSetting(companyId, connection.zernioAccountId) : null;

  if (!setting || !setting.active || !setting.apiKey) {
    throw new AppError(
      "O hub de canais não está ativo para esta empresa.",
      400
    );
  }

  const hubContactId = connection ? await readHubContactId(contact, companyId, connection) : "";
  if (!hubContactId) {
    throw new AppError(
      "Ainda não sei quem é este contato no hub. A identificação chega junto com a próxima mensagem recebida dele; depois disso o botão funciona.",
      404
    );
  }

  const { data } = await axios.get(
    `${zernioBaseUrl()}/contacts/${encodeURIComponent(hubContactId)}`,
    {
      headers: { Authorization: `Bearer ${setting.apiKey}` },
      timeout: 15000
    }
  );

  const hubContact = data?.contact || data?.data || data || {};
  const picture = remoteContactPicture(
    hubContact?.avatarUrl ||
      hubContact?.profilePicUrl ||
      hubContact?.profilePictureUrl ||
      hubContact?.picture ||
      ""
  ) || "";
  logger.debug(`[Contato] provider=zernio companyId=${companyId} connectionId=${connection.id} avatar=${picture ? "available" : "not_provided"}`);
  return picture;
};

interface Request {
  contactId: number | string;
  companyId: number;
}

const RefreshContactProfilePicService = async ({
  contactId,
  companyId
}: Request): Promise<Contact> => {
  const contact = await Contact.findOne({
    where: { id: contactId, companyId }
  });

  if (!contact) {
    throw new AppError("ERR_NO_CONTACT_FOUND", 404);
  }

  let url = "";

  try {
    url = isHubContact(contact)
      ? await fetchHubPicture(contact, companyId)
      : await fetchWhatsAppPicture(contact, companyId);
  } catch (err: any) {
    // AppError já carrega uma explicação escrita para o usuário; o resto vem
    // da biblioteca do canal e não serve para ser lido na tela.
    if (err instanceof AppError) throw err;
    logger.warn(
      `[Contato] falha ao buscar foto do contato ${contact.id}: ${err?.message}`
    );
    throw new AppError(
      "Não foi possível falar com o canal para buscar a foto. Tente de novo em instantes.",
      502
    );
  }

  if (isPlaceholder(url)) {
    // 404 e não 200 com a foto antiga: a tela precisa distinguir "não achei" de
    // "achei a mesma". Sem isso o usuário clicaria de novo achando que o botão
    // não fez nada.
    throw new AppError(
      isHubContact(contact)
        ? "O provedor não retornou uma foto para este contato. Na API oficial/coexistência, a foto pessoal pode não ser disponibilizada. A imagem anterior foi preservada."
        : "Nenhuma foto disponível neste contato. A pessoa pode não ter foto ou ter restringido quem vê.",
      404
    );
  }

  if (url !== contact.profilePicUrl || contact.getDataValue("urlPicture")) {
    // A successful explicit refresh supersedes an older cached local file.
    // Do not delete that file here; existing readers may still be using it.
    await contact.update({ profilePicUrl: url, urlPicture: "" });
  }

  await contact.reload();
  return contact;
};

export default RefreshContactProfilePicService;
