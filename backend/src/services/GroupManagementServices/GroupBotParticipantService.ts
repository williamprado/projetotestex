import { createHash } from "crypto";
import { QueryTypes } from "sequelize";
import sequelize from "../../database";
import Whatsapp from "../../models/Whatsapp";
import Contact from "../../models/Contact";
import Company from "../../models/Company";
import User from "../../models/User";
import GroupDirectory from "../../models/GroupDirectory";
import PipelineStage from "../../models/PipelineStage";
import Opportunity from "../../models/Opportunity";
import { getWbot } from "../../libs/wbot";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import syncContactToLead from "../CrmLeadService/helpers/syncContactToLead";
import CreateOpportunityService from "../OpportunityServices/CreateOpportunityService";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const select = async (sql: string, replacements: Record<string, any>): Promise<any[]> =>
  await sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

// The same first-contact key is retained for old installations. Rejoins and
// switching between triggers never recreate a card or repeat a welcome.
export const captureGroupParticipant = async (
  config: any, companyId: number, wa: any, group: any, contact: any,
  source: "first_message" | "join"
): Promise<void> => {
  const trigger = config.options?.capture_trigger || "first_message";
  if (trigger !== "both" && trigger !== source) return;
  if ((!config.capture_leads && !config.welcome_text) ||
      Number(wa.companyId) !== companyId || Number(group.companyId) !== companyId ||
      Number(contact.companyId) !== companyId || contact.isGroup ||
      String(contact.remoteJid || "").endsWith("@lid")) return;
  const sender = String(contact.number || "");
  if (!/^[1-9]\d{9,14}$/.test(sender)) return;
  const eventKey = hash(`member:${companyId}:${wa.id}:${group.id}:${contact.id}`);
  const phoneKey = hash(`member-phone:${companyId}:${wa.id}:${group.id}:${sender}`);
  const replacements = { eventKey, phoneKey, companyId, whatsappId: wa.id, sender };
  const claimed = await sequelize.transaction(async transaction => {
    const previous: any[] = await sequelize.query(
      "SELECT event_key FROM group_control_events WHERE event_key=:eventKey OR event_key=:phoneKey",
      { replacements, type: QueryTypes.SELECT, transaction });
    if (previous.length) return false;
    const phoneClaim: any[] = await sequelize.query(`INSERT INTO group_control_events
      (event_key,company_id,whatsapp_id,sender,kind) VALUES
      (:phoneKey,:companyId,:whatsappId,:sender,'first-contact')
      ON CONFLICT DO NOTHING RETURNING event_key`, { replacements, type: QueryTypes.SELECT, transaction });
    if (!phoneClaim.length) return false;
    await sequelize.query(`INSERT INTO group_control_events
      (event_key,company_id,whatsapp_id,sender,kind) VALUES
      (:eventKey,:companyId,:whatsappId,:sender,'first-contact')
      ON CONFLICT DO NOTHING`, { replacements, transaction });
    return true;
  });
  if (!claimed) return;
  try {
    if (config.capture_leads) {
      await syncContactToLead({ contact, companyId });
      const pipelineId = Number(config.options?.pipeline_id);
      const stageId = Number(config.options?.stage_id);
      if (Number.isSafeInteger(pipelineId) && pipelineId > 0 &&
          Number.isSafeInteger(stageId) && stageId > 0) {
        const stage = await PipelineStage.findOne({ where: { id: stageId, pipelineId, companyId } });
        // Never move an existing opportunity merely because someone speaks or joins.
        if (stage && !await Opportunity.findOne({ where: { companyId, pipelineId, contactId: contact.id } })) {
          await CreateOpportunityService({ companyId, pipelineId, stageId,
            contactId: contact.id, title: contact.name || sender });
        }
      }
    }
    if (config.welcome_text) {
      const remote = ["wacalls", "whatsmeow"].includes(wa.provider) ||
        ["whatsapp_wacalls", "whatsapp_whatsmeow"].includes(wa.channel);
      const provider = ProviderFactory.createProvider(wa, remote ? null : getWbot(wa.id), companyId);
      await provider.sendGroupMessage(group.groupJid, {
        text: String(config.welcome_text).replace(/\{nome\}/g, contact.name || sender)
          .replace(/\{grupo\}/g, group.subject || "grupo")
      });
    }
  } catch (error) {
    // A failed pipeline operation can be safely retried; successful welcomes
    // are last, so they cannot be repeated due to a later database operation.
    await select("DELETE FROM group_control_events WHERE event_key=:eventKey OR event_key=:phoneKey RETURNING event_key", { eventKey, phoneKey });
    throw error;
  }
};

export const handleGroupParticipantJoin = async ({ companyId, whatsappId, groupJid, participantJid, eventId }: {
  companyId: number; whatsappId: number; groupJid: string;
  participantJid: string; eventId: string;
}): Promise<void> => {
  // Only live protocol join notifications call this entry point. Snapshot
  // synchronization, imports, LIDs and group creation rosters are not joins.
  if (!eventId || !/^\d+(?:-\d+)?@g\.us$/.test(groupJid) ||
      !/^[1-9]\d{9,14}@s\.whatsapp\.net$/.test(participantJid)) return;
  const wa = await Whatsapp.findOne({ where: { id: whatsappId, companyId } });
  if (!wa || wa.allowGroup === false) return;
  const configs = await select(`SELECT * FROM group_control_settings
    WHERE company_id=:companyId AND whatsapp_id=:whatsappId AND enabled=true`, { companyId, whatsappId });
  const config = configs[0];
  if (!config || !["join", "both"].includes(config.options?.capture_trigger) ||
      (!config.capture_leads && !config.welcome_text)) return;
  const owner = await User.findOne({ where: { id: config.owner_id, companyId, profile: "admin" } });
  const company = await Company.findOne({ where: { id: companyId, status: true } });
  if (!owner || !company) return;
  const group = await GroupDirectory.findOne({ where: { companyId, whatsappId, groupJid, isActive: true } });
  if (!group || !config.group_ids.includes(group.id)) return;
  const number = participantJid.split("@")[0];
  if (number === String(wa.number || "").replace(/\D/g, "")) return;
  let contact = await Contact.findOne({ where: { companyId, remoteJid: participantJid, isGroup: false } });
  if (!contact) {
    // This existing service also synchronizes CRM leads. A welcome-only join
    // therefore uses an ephemeral identity, avoiding unwanted lead creation.
    if (!config.capture_leads) {
      contact = { id: `join-${number}`, companyId, remoteJid: participantJid,
        number, name: number, isGroup: false } as any;
    } else {
      contact = await CreateOrUpdateContactService({ name: number, number,
        companyId, whatsappId, remoteJid: participantJid, isGroup: false, channel: "whatsapp" });
    }
  }
  await captureGroupParticipant(config, companyId, wa, group, contact, "join");
};
