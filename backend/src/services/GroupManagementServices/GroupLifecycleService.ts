import AppError from "../../errors/AppError";
import Whatsapp from "../../models/Whatsapp";
import GroupDirectory from "../../models/GroupDirectory";
import GroupCampaignLog from "../../models/GroupCampaignLog";
import { getWbot } from "../../libs/wbot";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";
import { groupProviderType } from "../whatsapp/providers/GroupProviderType";

export const confirmationName = (value: unknown): string =>
  typeof value === "string" ? value.normalize("NFC").replace(/\s+/gu, " ").trim() : "";

export const inviteCode = (input: unknown): string => {
  if (typeof input !== "string" || input.length > 300) throw new AppError("Informe um link de convite válido do WhatsApp.", 400);
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new AppError("Informe um link https://chat.whatsapp.com/…", 400); }
  const code = url.pathname.slice(1);
  if (url.protocol !== "https:" || url.hostname !== "chat.whatsapp.com" || url.port || url.username || url.password || url.hash || !/^[A-Za-z0-9_-]{20,24}$/.test(code))
    throw new AppError("Link de convite do WhatsApp inválido.", 400);
  return code;
};
const identity = (value: unknown) => String(value || "").replace(/:\d+(?=@)/, "").split("@")[0].replace(/\D/g, "");
const members = (metadata: any): any[] => {
  if (!Array.isArray(metadata?.participants) || metadata.participants.length === 0)
    throw new AppError("Não foi possível confirmar os participantes atuais do grupo. Sincronize e tente novamente.", 409);
  return metadata.participants;
};
const isAdmin = (member: any) => member?.admin === "admin" || member?.admin === "superadmin" || member?.isAdmin === true || member?.is_admin === true || member?.isSuperAdmin === true || member?.is_super_admin === true;
const isCreator = (member: any) => member?.admin === "superadmin" || member?.isSuperAdmin === true || member?.is_super_admin === true;
export const lifecycleConnection = async (companyId: number, whatsappId: unknown) => {
  const id = Number(whatsappId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new AppError("Selecione uma conexão.", 400);
  const wa = await Whatsapp.findOne({ where: { id, companyId } });
  if (!wa) throw new AppError("Conexão não encontrada.", 404);
  if (wa.status !== "CONNECTED" || wa.allowGroup === false) throw new AppError("Conecte o WhatsApp e habilite grupos neste canal.", 409);
  const type = groupProviderType(wa);
  if (!type) throw new AppError("Este canal não suporta gestão de grupos.", 422);
  const http = ["wacalls", "whatsmeow"].includes(type);
  return { wa, provider: ProviderFactory.createProvider(wa, http ? null : getWbot(wa.id), companyId) };
};
const audit = (companyId: number, actorId: number, groupJid: string, message: string) => GroupCampaignLog.create({ companyId, groupJid, type: "group_management", message, payload: { actorId } });
export const changeGroupLifecycle = async (companyId: number, actorId: number, whatsappId: unknown, jid: string, action: "rename" | "leave" | "close", body: any) => {
  if (!/^\d+(?:-\d+)?@g\.us$/.test(jid)) throw new AppError("Grupo inválido.", 400);
  const { wa, provider } = await lifecycleConnection(companyId, whatsappId);
  const directory = await GroupDirectory.findOne({ where: { companyId, whatsappId: wa.id, groupJid: jid, isActive: true } });
  if (!directory) throw new AppError("Grupo não encontrado nesta conexão. Sincronize os grupos.", 404);
  const metadata = await provider.getGroupMetadata(jid);
  const participants = members(metadata);
  const ownIds = [wa.number, ...provider.getSelfJids()].map(identity).filter(Boolean);
  const self = participants.find(p => [p.id, p.jid, p.phoneNumber, p.phone_number, p.PhoneNumber].some(v => ownIds.includes(identity(v))));
  if (!self) throw new AppError("Não foi possível confirmar a participação da conexão neste grupo.", 403);
  if (action !== "leave" && !isAdmin(self)) throw new AppError("O número conectado precisa ser administrador do grupo.", 403);
  if (action === "rename") {
    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    if (!subject || [...subject].length > 100) throw new AppError("Nome: informe de 1 a 100 caracteres.", 400);
    await audit(companyId, actorId, jid, "Alteração de nome solicitada");
    await provider.updateGroupSubject(jid, subject);
    await directory.update({ subject });
    return { success: true, subject };
  }
  if (body.confirmationJid !== jid) throw new AppError("Confirme explicitamente o grupo antes de continuar.", 400);
  if (action === "close") {
    if (!confirmationName(metadata.subject) || confirmationName(body.confirmationName) !== confirmationName(metadata.subject)) throw new AppError("Digite o nome atual do grupo para confirmar a exclusão.", 400);
    if (participants.some(p => p !== self && (isCreator(p) || identity(metadata.owner) && [p.id, p.jid, p.phoneNumber].some(v => identity(v) === identity(metadata.owner))))) throw new AppError("O criador original ainda está no grupo e não pode ser removido. Solicite que ele saia antes de encerrar.", 409);
    await audit(companyId, actorId, jid, "Encerramento solicitado: remover participantes e sair");
    await provider.revokeInviteLink(jid);
    for (const participant of participants.filter(p => p !== self)) {
      const result = await provider.removeMember(jid, participant.id || participant.jid);
      if (Array.isArray(result) && result.some(item => item.status && String(item.status) !== "200"))
        throw new AppError("Alguns participantes não foram removidos. O grupo não foi encerrado. Atualize e confira antes de tentar novamente.", 409);
    }
    const remaining = members(await provider.getGroupMetadata(jid));
    if (remaining.length !== 1 || ![remaining[0]?.id, remaining[0]?.jid, remaining[0]?.phoneNumber].some(v => ownIds.includes(identity(v)))) throw new AppError("Não foi possível confirmar que resta somente a conexão no grupo. Atualize e confira as remoções.", 409);
  } else await audit(companyId, actorId, jid, "Saída do grupo solicitada");
  await provider.leaveGroup(jid);
  await directory.update({ isActive: false });
  await audit(companyId, actorId, jid, action === "close" ? "Grupo encerrado" : "Conexão saiu do grupo");
  return { success: true };
};
export const joinGroupLifecycle = async (companyId: number, actorId: number, whatsappId: unknown, link: unknown) => {
  const code = inviteCode(link);
  const { provider } = await lifecycleConnection(companyId, whatsappId);
  // No automatic retry: accepting a link can require administrator approval.
  await audit(companyId, actorId, "", "Entrada por convite solicitada");
  const result = await provider.joinGroup(code);
  const jid = String(typeof result === "string" ? result : result?.jid || result?.id || "");
  return { success: true, jid: /^\d+(?:-\d+)?@g\.us$/.test(jid) ? jid : null,
    message: "Convite processado pelo WhatsApp. Se houver aprovação obrigatória, aguarde o administrador. Sincronize os grupos para atualizar a lista." };
};
