import { QueryTypes } from "sequelize";
import sequelize from "../../database";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import { getIO } from "../../libs/socket";

export const notifySupportChannelChange = (companyId: number, action: "upsert" | "delete", channelId: number | null, whatsappId: number) => {
  try {
    const namespace = getIO().of(String(companyId));
    if (action === "delete") namespace.emit(`company-${companyId}-whatsapp`, { action: "delete", whatsappId });
    namespace.emit(`company-${companyId}-support-channel`, { action, channelId, whatsappId });
  } catch (_) { /* Reads reconcile after reconnect/focus if a socket is unavailable. */ }
};

// Keep the transport row referenced by tickets/messages. Only the support
// configuration and its sessions are deleted; orphan transports are hidden.
export const removeSupportChannel = async ({ companyId, userId, id, whatsappId }: {
  companyId: number; userId: number | string; id?: any; whatsappId?: any;
}) => {
  const user = await User.findOne({ where: { id: userId, companyId } });
  if (!user || user.super !== true) throw new AppError("Sem permissão para administrar suporte.", 403);
  const result = await sequelize.transaction(async transaction => {
    const rows: any[] = await sequelize.query(
      `SELECT * FROM "SupportChannels" WHERE "companyId"=:companyId AND ${id !== undefined ? 'id=:lookup' : '"whatsappId"=:lookup'}`,
      { replacements: { companyId, lookup: Number(id !== undefined ? id : whatsappId) || 0 }, type: QueryTypes.SELECT, transaction }
    );
    const channel = rows[0];
    // The Whatsapp endpoint can also clean up a previously orphaned support
    // connection. It must still belong to this tenant and be support-only.
    const connectionId = channel?.whatsappId || (id === undefined ? Number(whatsappId) : 0);
    if (!connectionId) throw new AppError("Canal de suporte não encontrado.", 404);
    const connection = await Whatsapp.findOne({ where: { id: connectionId, companyId, channel: "support" }, transaction, lock: transaction.LOCK.UPDATE });
    if (!connection) throw new AppError("Canal de suporte não encontrado.", 404);
    await sequelize.query('DELETE FROM "SupportChannels" WHERE "whatsappId"=:whatsappId AND "companyId"=:companyId', {
      replacements: { whatsappId: connection.id, companyId }, transaction
    });
    await connection.update({ status: "DISCONNECTED", isDefault: false }, { transaction });
    return { channelId: channel?.id || null, whatsappId: Number(connection.id) };
  });
  notifySupportChannelChange(companyId, "delete", result.channelId, result.whatsappId);
  return result;
};

export const visibleSupportConnections = async (connections: Whatsapp[]): Promise<Whatsapp[]> => {
  const support = connections.filter(connection => connection.channel === "support");
  if (!support.length) return connections;
  const rows: any[] = await sequelize.query('SELECT "whatsappId","companyId" FROM "SupportChannels" WHERE "whatsappId" IN (:ids) AND "companyId" IN (:companies)', {
    replacements: { ids: support.map(connection => Number(connection.id)), companies: [...new Set(support.map(connection => Number(connection.companyId)))] }, type: QueryTypes.SELECT
  });
  const live = new Set(rows.map(row => `${row.companyId}:${row.whatsappId}`));
  return connections.filter(connection => connection.channel !== "support" || live.has(`${connection.companyId}:${connection.id}`));
};
