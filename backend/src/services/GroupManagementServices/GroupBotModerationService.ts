import { QueryTypes } from "sequelize";
import sequelize from "../../database";
import GroupCampaignLog from "../../models/GroupCampaignLog";
import { groupProtocolMessageKind, groupProtocolMessageText } from "../../helpers/groupProtocolMessage";

const identity = (value: unknown) => String(value || "").replace(/:\d+(?=@)/, "").split("@")[0].replace(/\D/g, "");
const participantIds = (participant: any) => [participant.id, participant.jid, participant.lid, participant.phoneNumber, participant.phone_number, participant.PhoneNumber].map(identity).filter(Boolean);
const isAdmin = (participant: any) => participant && (participant.admin === "admin" || participant.admin === "superadmin" || participant.isAdmin === true || participant.isSuperAdmin === true || participant.is_admin === true || participant.is_super_admin === true);
const successfulRemoval = (result: any) => {
  const responses = Array.isArray(result) ? result : [result];
  return responses.every(item => item?.success !== false && item?.error == null &&
    (item?.status == null || ["200", "204", "success", "ok"].includes(String(item.status).toLowerCase())));
};

export const detectedRules = (message: any): string[] => {
  let type = String(message.mediaType || "").toLowerCase();
  let text = String(message.body || "");
  // Keep the chat renderer's MIME category intact. Inspect server-persisted
  // protocol metadata for semantic types such as image/webp stickers.
  try {
    const raw = typeof message.dataJson === "string" && message.dataJson.length <= 65536 ? JSON.parse(message.dataJson) : {};
    if (typeof raw.groupBotText === "string") text = raw.groupBotText;
    else if (raw.message) text = groupProtocolMessageText(raw.message);
    if (["sticker", "image", "audio", "video", "document", "contact", "location", "poll", "event", "product", "payment"].includes(raw.groupBotType)) type = raw.groupBotType;
    else {
      type = groupProtocolMessageKind(raw.message) || type;
    }
  } catch { /* Malformed provider metadata must not become a false infraction. */ }
  const result: string[] = [];
  if (/(?:https?:\/\/|www\.|chat\.whatsapp\.com\/|\b[a-z0-9-]+\.(?:com|com\.br|net|org|io|br)(?:\/|\b))/i.test(text)) result.push("link");
  const mapping: Record<string, string> = { sticker: "sticker", animatedsticker: "sticker", audio: "audio", ptt: "audio", image: "image", video: "video", document: "document", application: "document", contact: "contact", contacts: "contact", location: "location", livelocation: "location", poll: "poll", event: "event", product: "product", payment: "payment" };
  const category = mapping[type] || mapping[type.split("/")[0]];
  if (category) result.push(category);
  return [...new Set(result)];
};
export const moderateGroupMessage = async ({ companyId, wa, group, contact, message, config, provider }: any): Promise<boolean> => {
  const options = config.options;
  if (!options?.moderation?.enabled) return false;
  const violations = detectedRules(message).filter(rule => options.moderation.rules.includes(rule));
  if (!violations.length) return false;
  const number = String(contact.number).replace(/\D/g, "");
  if (config.allowed_numbers.includes(number) || number === String(wa.number).replace(/\D/g, "")) return false;
  // Protect administrators using live metadata; never remove on stale/failed privilege lookup.
  const metadata = await provider.getGroupMetadata(group.groupJid);
  const participants = metadata?.participants;
  if (!Array.isArray(participants)) return true;
  const ownIds = [wa.number, ...(typeof provider.getSelfJids === "function" ? provider.getSelfJids() : [])].map(identity).filter(Boolean);
  const member = participants.find(p => participantIds(p).includes(number));
  const own = participants.find(p => participantIds(p).some(id => ownIds.includes(id)));
  if (!member || member === own || isAdmin(member) || !isAdmin(own)) return true;
  const audit = (outcome: string, rule: string) => GroupCampaignLog.create({ companyId,
    groupJid: group.groupJid, type: "bot", message: `Moderação: ${outcome}.`,
    payload: { source: "group-control", rule, participant: number, action: "remove" } });
  for (const rule of violations) {
    const counts: any[] = await sequelize.query(`INSERT INTO group_bot_violations(company_id,whatsapp_id,group_id,participant,rule,total)
      VALUES (:companyId,:whatsappId,:groupId,:participant,:rule,1)
      ON CONFLICT(company_id,whatsapp_id,group_id,participant,rule) DO UPDATE SET total=LEAST(group_bot_violations.total+1,2147483647),updated_at=now() RETURNING total`,
      { replacements: { companyId, whatsappId: wa.id, groupId: group.id, participant: number, rule }, type: QueryTypes.SELECT });
    const count = Number(counts[0]?.total || 0);
    if (count === 3) {
      // Atomic increments return the third occurrence to exactly one worker.
      // Never retry an ambiguous provider timeout automatically: a moderator
      // must inspect the audited failure and retry manually in the panel.
      try {
        const result = await provider.removeMember(group.groupJid, member.id || member.jid);
        if (!successfulRemoval(result)) {
          await audit("remoção não confirmada pelo provider; revisão manual necessária", rule);
          break;
        }
      } catch (error) {
        await audit("falha ou timeout na remoção; revisão manual necessária", rule);
        break;
      }
      await audit("remoção aceita pelo provider na terceira infração da mesma regra", rule);
      await provider.sendGroupMessage(group.groupJid, { text: `@${number}, você atingiu 3 infrações da regra ${rule}. A remoção foi solicitada por repetição desta mesma regra.`, mentions: [member.id || member.jid] });
      break;
    }
    if (count > 3) continue;
    await provider.sendGroupMessage(group.groupJid, { text: `@${number}, não é permitido ${rule} neste grupo. Aviso ${count}/3 nesta regra. Na terceira ocorrência desta mesma regra, você será removido.`, mentions: [member.id || member.jid] });
  }
  return true;
};
