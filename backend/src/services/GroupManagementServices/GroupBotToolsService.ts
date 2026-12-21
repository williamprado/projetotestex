import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import Message from "../../models/Message";
import GroupCampaign from "../../models/GroupCampaign";
import GroupCampaignTarget from "../../models/GroupCampaignTarget";
import sequelize from "../../database";

export const scheduleInput = (text: string) => {
  const match = /^(\S+)\s*\|\s*([\s\S]+)$/.exec(text);
  if (!match || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(match[1])) throw new AppError("Use: ID data-ISO-com-fuso | mensagem. Ex.: 12 2026-12-31T18:00:00-03:00 | Olá", 400);
  const [year, month, day] = match[1].slice(0, 10).split("-").map(Number);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) throw new AppError("A data informada não existe no calendário.", 400);
  const date = new Date(match[1]), message = match[2].trim();
  if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now() || date.getTime() > Date.now() + 366 * 86400000 || !message || message.length > 4000) throw new AppError("Escolha data futura de até um ano e mensagem de até 4000 caracteres.", 400);
  return { date, message };
};
export const executeGroupBotTool = async ({ command, args, companyId, wa, group, provider, allowChanges }: any): Promise<string | null> => {
  if (command === "link") return `Convite atual: ${await provider.generateInviteLink(group.groupJid)}`;
  if (command === "historico") {
    if (!args || args.length > 100) throw new AppError("Informe um termo de busca com até 100 caracteres.", 400);
    const found = await Message.findAll({ where: { companyId, remoteJid: group.groupJid, isPrivate: false, isDeleted: false, body: { [Op.iLike]: `%${args.replace(/[\\%_]/g, "\\$&")}%` } }, order: [["createdAt", "DESC"]], limit: 15, attributes: ["body", "createdAt"] });
    return found.map(m => `${m.createdAt}: ${String(m.body || "").slice(0, 300)}`).join("\n") || "Nenhuma mensagem pública encontrada no histórico armazenado deste grupo.";
  }
  if (!["abrir", "fechar", "marcar", "agendar"].includes(command)) return null;
  if (!allowChanges) throw new AppError("Habilite alterações administrativas no painel.", 403);
  const metadata = await provider.getGroupMetadata(group.groupJid);
  const ids = [wa.number, ...provider.getSelfJids()].map((v: any) => String(v || "").replace(/:\d+(?=@)/, "").split("@")[0]);
  const own = (metadata.participants || []).find((p: any) => [p.id, p.jid, p.phoneNumber].some(v => ids.includes(String(v || "").replace(/:\d+(?=@)/, "").split("@")[0])));
  if (!own || !(own.admin === "admin" || own.admin === "superadmin" || own.isAdmin === true || own.is_admin === true)) throw new AppError("O bot precisa ser administrador do grupo.", 403);
  if (["abrir", "fechar"].includes(command)) {
    await provider.setGroupAnnouncement(group.groupJid, command === "fechar");
    return command === "fechar" ? "Grupo fechado: somente administradores podem enviar mensagens." : "Grupo aberto para mensagens dos participantes.";
  }
  if (command === "marcar") {
    if (!args || args.length > 1000) throw new AppError("Informe texto de até 1000 caracteres.", 400);
    await provider.mentionAll(group.groupJid, args);
    return "Menção aos participantes enviada.";
  }
  const input = scheduleInput(args);
  const campaign = await sequelize.transaction(async transaction => {
    const created = await GroupCampaign.create({ companyId, whatsappId: wa.id, name: `Bot: ${String(group.subject).slice(0, 100)}`, messageType: "text", message: input.message, status: "SCHEDULED", scheduledAt: input.date, mentionsMode: "none", intervalSeconds: 2, totalGroups: 1, groupIds: [group.id], filters: { whatsappId: wa.id } }, { transaction });
    await GroupCampaignTarget.create({ companyId, campaignId: created.id, groupId: group.id, groupJid: group.groupJid, status: "PENDING", scheduledAt: input.date }, { transaction });
    return created;
  });
  return `Mensagem agendada na campanha ${campaign.id} para ${input.date.toISOString()}. Consulte ou cancele na aba Campanhas.`;
};
