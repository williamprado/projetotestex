import User from "../../models/User";
import Ticket from "../../models/Ticket";
import Queue from "../../models/Queue";

export default async function canJoinTicketRoom(companyId: number, userId: number, ticketId: unknown): Promise<boolean> {
  if (typeof ticketId !== "string" || !/^[1-9]\d{0,9}$/.test(ticketId)) return false;
  const [user, ticket] = await Promise.all([
    User.findOne({ where: { id: userId, companyId }, include: [{ model: Queue, as: "queues", attributes: ["id"] }] }),
    Ticket.findOne({ where: { id: Number(ticketId), companyId }, attributes: ["userId", "queueId", "isGroup", "status"] })
  ]);
  if (!user || !ticket) return false;
  if (["admin", "super"].includes(user.profile)) return true;
  if (ticket.isGroup && !user.allowGroup) return false;
  if (ticket.userId && ticket.userId !== userId && user.allUserChat !== "enabled") return false;
  if (user.allHistoric === "enabled") return true;
  return ticket.queueId ? user.queues.some(queue => queue.id === ticket.queueId) : user.allTicket === "enable" || ticket.userId === userId;
}
