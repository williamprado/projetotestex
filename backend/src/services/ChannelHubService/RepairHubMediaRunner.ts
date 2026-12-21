import { Op } from "sequelize";
import Message from "../../models/Message";
import Ticket from "../../models/Ticket";
import Whatsapp from "../../models/Whatsapp";
import { getAccountHubSetting } from "./ZernioService";
import logger from "../../utils/logger";
import { downloadHubMedia, resolveHubAttachmentUrl } from "./ZernioMediaService";

// Conserta as mensagens de canal do hub que ficaram com a mídia quebrada.
//
// Até esta correção, o endereço da CDN da Meta era gravado direto no campo
// mediaUrl. Duas coisas davam errado: o campo é lido como nome de arquivo da
// pasta pública, então o endereço virava um caminho inexistente; e o link da
// Meta é assinado e expira, então nem apontando certo ele continuaria abrindo.
//
// Aqui cada mensagem nesse estado é resolvida de novo pelo Zernio, que remina o
// endereço, e o arquivo é baixado para a pasta pública. Quando a rede social já
// apagou o conteúdo não há o que fazer: a mensagem fica sem mídia e é contada
// como perdida no resumo.

const BATCH_SIZE = Number(process.env.HUB_MEDIA_REPAIR_BATCH) || 200;

export interface RepairHubMediaResult {
  avaliadas: number;
  reparadas: number;
  semConteudo: number;
  semDados: number;
}

const attachmentIndexFromUrl = (mediaUrl: string): number => {
  const match = String(mediaUrl).match(/\/hub-media\/[^/]+\/(\d+)$/);
  return match ? Number(match[1]) : 0;
};

export const runRepairHubMedia = async (
  companyId?: number
): Promise<RepairHubMediaResult> => {
  const resultado: RepairHubMediaResult = {
    avaliadas: 0,
    reparadas: 0,
    semConteudo: 0,
    semDados: 0
  };

  const where: any = {
    // Só mensagens cujo mediaUrl é um endereço, e não um nome de arquivo local.
    mediaUrl: { [Op.iLike]: "http%" }
  };
  if (companyId) where.companyId = companyId;

  let offset = 0;

  for (;;) {
    const messages = await Message.findAll({
      where,
      include: [{ model: Ticket, as: "ticket", attributes: ["whatsappId"] }],
      order: [["id", "ASC"]],
      limit: BATCH_SIZE,
      offset
    });

    if (!messages.length) break;

    let reparadasNoLote = 0;

    for (const message of messages) {
      resultado.avaliadas += 1;

      const platformMessageId = message.externalMessageId || message.wid;
      if (!platformMessageId || !message.threadId) {
        resultado.semDados += 1;
        continue;
      }
      const connection = message.ticket?.whatsappId
        ? await Whatsapp.findByPk(message.ticket.whatsappId)
        : null;

      const setting = connection?.zernioAccountId ? await getAccountHubSetting(message.companyId, connection.zernioAccountId).catch(() => null) : null;
      if (!setting?.apiKey || !connection?.zernioAccountId) {
        resultado.semDados += 1;
        continue;
      }

      // getDataValue: o getter do modelo devolve o endereço já montado.
      const stored = String(message.getDataValue("mediaUrl") || "");
      const index = attachmentIndexFromUrl(stored);

      const freshUrl = await resolveHubAttachmentUrl({
        apiKey: setting.apiKey,
        conversationId: message.threadId,
        messageId: platformMessageId,
        index,
        accountId: connection.zernioAccountId
      });

      if (!freshUrl) {
        resultado.semConteudo += 1;
        continue;
      }

      const downloaded = await downloadHubMedia({
        url: freshUrl,
        companyId: message.companyId,
        mediaType: message.mediaType,
        apiKey: setting.apiKey
      });

      if (!downloaded) {
        resultado.semConteudo += 1;
        continue;
      }

      const mime = downloaded.mimeType.toLowerCase();
      let mediaType = message.mediaType;
      if (mime.startsWith("video/")) mediaType = "video";
      else if (mime.startsWith("image/")) mediaType = "image";
      else if (mime.startsWith("audio/")) mediaType = "audio";

      await message.update({
        mediaUrl: downloaded.fileName,
        mediaType
      } as any);

      resultado.reparadas += 1;
      reparadasNoLote += 1;
    }

    // Quem foi reparada sai do filtro na próxima consulta; quem não foi
    // continua. O passo avança só sobre as que ficaram, senão o mesmo lote
    // voltaria para sempre.
    offset += messages.length - reparadasNoLote;
    if (messages.length < BATCH_SIZE) break;
  }

  logger.info(
    `[HubMediaRepair] avaliadas=${resultado.avaliadas} reparadas=${resultado.reparadas} ` +
      `semConteudo=${resultado.semConteudo} semDados=${resultado.semDados}`
  );

  return resultado;
};

export default runRepairHubMedia;
