import { Op } from "sequelize";
import Whatsapp from "../../models/Whatsapp";
import GroupDirectory from "../../models/GroupDirectory";
import GroupMember from "../../models/GroupMember";
import { getWbot } from "../../libs/wbot";
import logger from "../../utils/logger";
import { ProviderFactory } from "../whatsapp/providers/ProviderFactory";
import { dispatchGroupFlowTrigger } from "../FlowBuilderService/FlowTriggerPayloads";

type SyncParams = {
  companyId: number;
  whatsappIds?: number[];
};

const pendingConnections = new Map<string, Promise<{ groupsSynced: number; membersSynced: number }>>();

const normalizeGroupRecord = (group: any) => {
  const participants = Array.isArray(group?.participants) ? group.participants : [];
  const adminCount = participants.filter((p: any) => p?.admin === "admin" || p?.admin === "superadmin").length;
  return {
    groupJid: String(group?.id || ""),
    subject: String(group?.subject || ""),
    description: String(group?.desc || ""),
    owner: String(group?.owner || ""),
    memberCount: participants.length,
    adminCount
  };
};

const normalizeWhatsMeowGroup = (group: any) => ({
  groupJid: String(group?.id || group?.jid || ""),
  subject: String(group?.name || group?.subject || group?.title || ""),
  description: String(group?.description || group?.desc || ""),
  owner: String(group?.owner || ""),
  memberCount: Number(group?.memberCount || group?.participant_count || 0),
  adminCount: 0
});

const normalizeWhatsMeowMember = (member: any) => ({
  memberJid: String(member?.id || member?.jid || ""),
  isAdmin: !!(member?.is_admin || member?.admin === "admin" || member?.admin === "superadmin"),
  isSuperAdmin: !!(member?.is_super_admin || member?.admin === "superadmin")
});

const syncBaileysConnection = async (connection: Whatsapp, companyId: number, summary: any) => {
  const wbot = getWbot(connection.id);
  const participating = await (wbot as any).groupFetchAllParticipating();
  const groupList = Object.values(participating || {}) as any[];
  const activeGroupJids: string[] = [];

  for (const group of groupList) {
    const normalized = normalizeGroupRecord(group);
    if (!normalized.groupJid) continue;
    activeGroupJids.push(normalized.groupJid);

    let directory = await GroupDirectory.findOne({ where: { companyId, groupJid: normalized.groupJid } });

    if (!directory) {
      directory = await GroupDirectory.create({
        companyId,
        whatsappId: connection.id,
        ...normalized,
        lastSyncAt: new Date(),
        isActive: true
      });
      dispatchGroupFlowTrigger("group_created", {
        companyId,
        whatsappId: connection.id,
        groupJid: normalized.groupJid,
        subject: normalized.subject,
        metadata: { groupId: directory.id, memberCount: normalized.memberCount, adminCount: normalized.adminCount }
      });
    } else {
      const hasChanges =
        directory.subject !== normalized.subject ||
        directory.description !== normalized.description ||
        directory.owner !== normalized.owner ||
        Number(directory.memberCount || 0) !== Number(normalized.memberCount || 0) ||
        Number(directory.adminCount || 0) !== Number(normalized.adminCount || 0) ||
        directory.isActive !== true;
      await directory.update({ whatsappId: connection.id, ...normalized, lastSyncAt: new Date(), isActive: true });
      if (hasChanges) {
        dispatchGroupFlowTrigger("group_updated", {
          companyId,
          whatsappId: connection.id,
          groupJid: normalized.groupJid,
          subject: normalized.subject,
          metadata: { groupId: directory.id, memberCount: normalized.memberCount, adminCount: normalized.adminCount }
        });
      }
    }

    summary.groupsSynced += 1;

    const participants = Array.isArray(group?.participants) ? group.participants : [];
    await GroupMember.destroy({ where: { companyId, groupId: directory.id } });

    if (participants.length) {
      const members = participants
        .map((p: any) => ({
          companyId,
          groupId: directory.id,
          memberJid: String(p?.id || ""),
          isAdmin: p?.admin === "admin" || p?.admin === "superadmin",
          isSuperAdmin: p?.admin === "superadmin"
        }))
        .filter((m: any) => m.memberJid);

      if (members.length) {
        await GroupMember.bulkCreate(members);
        summary.membersSynced += members.length;
      }
    }
  }

  if (activeGroupJids.length) {
    const removedGroups = await GroupDirectory.findAll({
      where: {
        companyId,
        whatsappId: connection.id,
        isActive: true,
        groupJid: { [Op.notIn]: activeGroupJids }
      }
    });

    for (const group of removedGroups) {
      await group.update({ isActive: false, lastSyncAt: new Date() });
      dispatchGroupFlowTrigger("group_removed", {
        companyId,
        whatsappId: connection.id,
        groupJid: group.groupJid,
        subject: group.subject,
        metadata: { groupId: group.id }
      });
    }
  }
};

const syncHttpConnection = async (connection: Whatsapp, companyId: number, summary: any) => {
  const provider = ProviderFactory.createProvider(connection, null, companyId);
  const groupList = (await provider.getGroups()) as any[];
  if (!Array.isArray(groupList)) return;
  const activeGroupJids: string[] = [];

  for (const group of groupList) {
    const normalized = normalizeWhatsMeowGroup(group);
    if (!normalized.groupJid) continue;
    activeGroupJids.push(normalized.groupJid);

    let members: any[] = [];
    try {
      // AstraCalls já inclui os participantes na listagem. Consultar cada
      // grupo novamente dispara o limite do WhatsApp em contas grandes.
      const isWaCalls = connection.provider === "wacalls" || connection.channel === "whatsapp_wacalls";
      const rawMembers = isWaCalls && Array.isArray(group?.participants)
        ? group.participants
        : await provider.getGroupMembers(normalized.groupJid);
      members = Array.isArray(rawMembers) ? rawMembers : [];
    } catch (err) {
      logger.warn(`[GroupSync] HTTP provider getGroupMembers failed for ${normalized.groupJid}: ${err?.message}`);
      throw err;
    }

    const adminCount = members.filter((m: any) => normalizeWhatsMeowMember(m).isAdmin).length;

    let directory = await GroupDirectory.findOne({ where: { companyId, groupJid: normalized.groupJid } });

    if (!directory) {
      directory = await GroupDirectory.create({
        companyId,
        whatsappId: connection.id,
        ...normalized,
        memberCount: members.length || normalized.memberCount,
        adminCount,
        lastSyncAt: new Date(),
        isActive: true
      });
      dispatchGroupFlowTrigger("group_created", {
        companyId,
        whatsappId: connection.id,
        groupJid: normalized.groupJid,
        subject: normalized.subject,
        metadata: { groupId: directory.id, memberCount: members.length || normalized.memberCount, adminCount }
      });
    } else {
      const nextMemberCount = members.length || normalized.memberCount;
      const hasChanges =
        directory.subject !== normalized.subject ||
        directory.description !== normalized.description ||
        directory.owner !== normalized.owner ||
        Number(directory.memberCount || 0) !== Number(nextMemberCount || 0) ||
        Number(directory.adminCount || 0) !== Number(adminCount || 0) ||
        directory.isActive !== true;
      await directory.update({
        whatsappId: connection.id,
        ...normalized,
        memberCount: nextMemberCount,
        adminCount,
        lastSyncAt: new Date(),
        isActive: true
      });
      if (hasChanges) {
        dispatchGroupFlowTrigger("group_updated", {
          companyId,
          whatsappId: connection.id,
          groupJid: normalized.groupJid,
          subject: normalized.subject,
          metadata: { groupId: directory.id, memberCount: nextMemberCount, adminCount }
        });
      }
    }

    summary.groupsSynced += 1;

    await GroupMember.destroy({ where: { companyId, groupId: directory.id } });
    if (members.length) {
      const memberRows = members
        .map((m: any) => {
          const norm = normalizeWhatsMeowMember(m);
          return { companyId, groupId: directory.id, ...norm };
        })
        .filter((m: any) => m.memberJid);

      if (memberRows.length) {
        await GroupMember.bulkCreate(memberRows);
        summary.membersSynced += memberRows.length;
      }
    }
  }

  {
    const removedGroups = await GroupDirectory.findAll({
      where: {
        companyId,
        whatsappId: connection.id,
        isActive: true,
        ...(activeGroupJids.length ? { groupJid: { [Op.notIn]: activeGroupJids } } : {})
      }
    });

    for (const group of removedGroups) {
      await group.update({ isActive: false, lastSyncAt: new Date() });
      dispatchGroupFlowTrigger("group_removed", {
        companyId,
        whatsappId: connection.id,
        groupJid: group.groupJid,
        subject: group.subject,
        metadata: { groupId: group.id }
      });
    }
  }
};

export const syncCompanyGroups = async ({ companyId, whatsappIds }: SyncParams): Promise<any> => {
  const where: any = { companyId, status: "CONNECTED" };
  if (Array.isArray(whatsappIds) && whatsappIds.length) {
    where.id = { [Op.in]: whatsappIds.map(Number).filter(Boolean) };
  }

  const connections = await Whatsapp.findAll({
    where,
    attributes: ["id", "name", "number", "status", "provider", "channel", "wacallsSessionId", "companyId"]
  });

  const summary = {
    connections: connections.length,
    groupsSynced: 0,
    membersSynced: 0,
    failures: [] as any[]
  };

  for (const connection of connections) {
    try {
      const key = `${companyId}:${connection.id}`;
      let pending = pendingConnections.get(key);
      if (!pending) {
        pending = (async () => {
          const counts = { groupsSynced: 0, membersSynced: 0 };
          const isHttpWhatsApp =
            connection.provider === "wacalls" || connection.channel === "whatsapp_wacalls" ||
            connection.provider === "whatsmeow" || connection.channel === "whatsapp_whatsmeow";
          if (isHttpWhatsApp) await syncHttpConnection(connection, companyId, counts);
          else await syncBaileysConnection(connection, companyId, counts);
          return counts;
        })().finally(() => pendingConnections.delete(key));
        pendingConnections.set(key, pending);
      }
      const counts = await pending;
      summary.groupsSynced += counts.groupsSynced;
      summary.membersSynced += counts.membersSynced;
    } catch (error) {
      logger.warn(`[GroupSync] Failed for connection ${connection.id}: ${error?.message}`);
      summary.failures.push({
        whatsappId: connection.id,
        whatsappName: connection.name,
        error: error?.message || "Unknown error"
      });
    }
  }

  return summary;
};
