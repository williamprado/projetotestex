import { Op } from "sequelize";
import moment from "moment";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Message from "../../models/Message";
import Whatsapp from "../../models/Whatsapp";
import AiFollowUpRun from "../../models/AiFollowUpRun";
import AiFollowUpTask from "../../models/AiFollowUpTask";
import AppError from "../../errors/AppError";
import { checkCompanyAiBlock } from "../AiActionsServices/CompanyAiBlockService";
import ShowTicketService from "../TicketServices/ShowTicketService";
import SendWhatsAppMessage from "../WbotServices/SendWhatsAppMessage";
import { SendZernioTextMessageService } from "../ChannelHubService/SendZernioMessageService";
import SendEmailMessageService from "../EmailChannelServices/SendEmailMessageService";
import logger from "../../utils/logger";
import {
  getLocalNow,
  getOrCreatePolicy,
  startOfLocalDay,
  withinBusinessWindow
} from "./AiFollowUpPolicyService";
import { contactIsSilenced, hasRunInFlight, reconcileTaskOutcomes } from "./AiFollowUpAnalysisService";

const dispatchLocks = new Set<number>();

// Texto da IA vai para o e-mail como HTML: escapa tudo e converte quebras
// de linha. Sem isto, um cliente poderia induzir a IA a devolver HTML/link
// que sairia com a identidade SMTP da empresa.
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, char => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>
  )[char]);

const EDITABLE_STATUSES = ["awaiting_approval", "scheduled", "approved"];

// Tarefa "humano" com mensagem sugerida pode ser revisada e enviada pelo gestor.
const isReviewableHandoff = (task: AiFollowUpTask): boolean =>
  task.status === "dismissed" && task.decision === "handoff" && Boolean(task.metadata?.suggestedMessage);

const canActOn = (task: AiFollowUpTask): boolean =>
  EDITABLE_STATUSES.includes(task.status) || isReviewableHandoff(task);

// DISPARO do follow-up autônomo: envia as mensagens decididas na análise,
// no horário de disparo (ou sob demanda), revalidando cada conversa antes
// de mandar. Isto manda mensagem para cliente real: o desenho é sobre NÃO
// mandar quando não deve.

const sendByChannel = async (ticket: Ticket, contact: Contact, body: string): Promise<void> => {
  const isHub = String(contact.number || "").startsWith("zernio:");
  const connection = ticket.whatsappId ? await Whatsapp.findByPk(ticket.whatsappId) : null;

  if (isHub || connection?.provider === "zernio") {
    if (!connection) throw new Error("Conexão do hub não encontrada para o ticket.");
    await SendZernioTextMessageService({ body, ticket, contact, connection });
    return;
  }

  const ticketDetails = await ShowTicketService(ticket.id, ticket.companyId);

  if (ticketDetails.channel === "email") {
    // subject vazio = o serviço reaproveita o assunto da conversa (mesma thread).
    await SendEmailMessageService({
      ticket: ticketDetails,
      body: escapeHtml(body).replace(/\n/g, "<br>")
    });
    return;
  }

  await SendWhatsAppMessage({ body, ticket: ticketDetails, quotedMsg: null });
  await ticketDetails.update({ lastMessage: body });
};

const sentTodayCount = async (companyId: number, timezone: string): Promise<number> => {
  const startOfDay = startOfLocalDay(timezone);
  return AiFollowUpTask.count({
    where: {
      companyId,
      status: { [Op.in]: ["sent", "responded", "won"] },
      sentAt: { [Op.gte]: startOfDay }
    }
  });
};

export interface DispatchOptions {
  trigger?: "scheduled" | "manual";
  userId?: number | null;
  taskIds?: number[];
  // Ignora janela de horário e horário agendado (botão "Enviar agora").
  force?: boolean;
}

export const runAiFollowUpDispatch = async (
  companyId: number,
  options: DispatchOptions = {}
): Promise<AiFollowUpRun> => {
  // Uma execução de disparo por empresa de cada vez; "Enviar agora" de uma
  // tarefa específica não bloqueia (o claim atômico por tarefa protege).
  const singleTask = Boolean(options.taskIds?.length);
  if (!singleTask && (dispatchLocks.has(companyId) || (await hasRunInFlight(companyId, "dispatch")))) {
    throw new AppError("Já existe um disparo em andamento para esta empresa.", 409);
  }
  if (!singleTask) dispatchLocks.add(companyId);
  const policy = await getOrCreatePolicy(companyId);
  const run = await AiFollowUpRun.create({
    companyId,
    kind: "dispatch",
    trigger: options.trigger || "scheduled",
    status: "running",
    startedAt: new Date(),
    userId: options.userId || null
  } as any);

  const counters = { scanned: 0, analyzed: 0, created: 0, sent: 0, skipped: 0, failed: 0 };
  const notes: string[] = [];

  try {
    const block = await checkCompanyAiBlock(companyId).catch(() => ({ blocked: false } as any));
    if (block?.blocked) {
      await run.update({
        status: "done",
        finishedAt: new Date(),
        summary: "IA da empresa pausada/desligada: nenhum follow-up enviado.",
        details: { blocked: block.reason }
      });
      return run;
    }

    const localNow = getLocalNow(policy.timezone);
    if (!options.force && !withinBusinessWindow(policy, localNow)) {
      await run.update({
        status: "done",
        finishedAt: new Date(),
        summary: `Fora da janela de envio (${policy.startHour}h às ${policy.endHour}h${policy.weekdaysOnly ? ", dias úteis" : ""}). Nada enviado.`
      });
      return run;
    }

    if (!singleTask) {
      await reconcileTaskOutcomes(companyId).catch(err =>
        logger.warn(`[AiFollowUp] reconciliação falhou companyId=${companyId}: ${err?.message}`)
      );
    }

    const where: Record<string, any> = {
      companyId,
      status: { [Op.in]: ["scheduled", "approved"] }
    };
    if (options.taskIds?.length) {
      where.id = { [Op.in]: options.taskIds };
      // Ao forçar tarefas específicas, aceita também as que aguardam aprovação
      // (o clique em "Enviar agora" é a aprovação) e as de revisão humana.
      where.status = { [Op.in]: ["scheduled", "approved", "awaiting_approval", "dismissed"] };
    } else if (!options.force) {
      where[Op.or as any] = [{ scheduledFor: null }, { scheduledFor: { [Op.lte]: new Date() } }];
    }

    const tasks = await AiFollowUpTask.findAll({
      where,
      include: [
        { model: Ticket, as: "ticket" },
        { model: Contact, as: "contact" }
      ],
      order: [
        ["priority", "ASC"], // "alta" < "baixa" < "media" alfabeticamente; ajustado abaixo
        ["opportunityValue", "DESC"],
        ["createdAt", "ASC"]
      ],
      limit: 500
    });
    const priorityRank: Record<string, number> = { alta: 0, media: 1, baixa: 2 };
    tasks.sort((a, b) => (priorityRank[a.priority] ?? 1) - (priorityRank[b.priority] ?? 1));
    counters.scanned = tasks.length;

    const alreadyToday = await sentTodayCount(companyId, policy.timezone);
    let remaining = Math.max(0, policy.dailyLimit - alreadyToday);

    for (const task of tasks) {
      const ticket = (task as any).ticket as Ticket;
      const contact = (task as any).contact as Contact;

      if (singleTask && task.status === "dismissed" && !isReviewableHandoff(task)) {
        counters.skipped += 1;
        continue;
      }

      if (remaining <= 0) {
        counters.skipped += 1;
        if (!notes.includes("Limite diário atingido.")) notes.push("Limite diário atingido.");
        continue;
      }

      // Claim atômico: só quem mudar o status para "sending" envia. Protege
      // contra disparo agendado e "Enviar agora" no mesmo instante.
      // eslint-disable-next-line no-await-in-loop
      const [claimed] = await AiFollowUpTask.update(
        { status: "sending", dispatchRunId: run.id },
        { where: { id: task.id, companyId, status: task.status } }
      );
      if (!claimed) {
        counters.skipped += 1;
        continue;
      }
      const previousStatus = task.status;
      task.status = "sending";

      if (!ticket || !["open", "pending"].includes(String(ticket.status))) {
        counters.skipped += 1;
        // eslint-disable-next-line no-await-in-loop
        await task.update({ status: "cancelled", error: "Ticket não está mais aberto." });
        continue;
      }
      if (!contact || contactIsSilenced(contact)) {
        counters.skipped += 1;
        // eslint-disable-next-line no-await-in-loop
        await task.update({ status: "cancelled", error: "IA pausada/desligada para este contato." });
        continue;
      }

      // Cliente respondeu depois da decisão: não há mais o que retomar.
      // eslint-disable-next-line no-await-in-loop
      const reply = await Message.findOne({
        where: { companyId, ticketId: ticket.id, fromMe: false, createdAt: { [Op.gt]: task.createdAt } },
        attributes: ["id"]
      });
      if (reply) {
        counters.skipped += 1;
        // eslint-disable-next-line no-await-in-loop
        await task.update({ status: "cancelled", error: "Cliente respondeu antes do disparo." });
        continue;
      }

      const body = String(task.message || task.metadata?.suggestedMessage || "").trim();
      if (!body) {
        counters.skipped += 1;
        // eslint-disable-next-line no-await-in-loop
        await task.update({ status: "cancelled", error: "Sem mensagem para enviar." });
        continue;
      }

      try {
        // eslint-disable-next-line no-await-in-loop
        await sendByChannel(ticket, contact, body);
        counters.sent += 1;
        remaining -= 1;
        // eslint-disable-next-line no-await-in-loop
        await task.update({
          status: "sent",
          message: body,
          sentAt: new Date(),
          dispatchRunId: run.id,
          error: null,
          approvedByUserId: task.approvedByUserId || options.userId || null,
          metadata: { ...(task.metadata || {}), previousStatus }
        });

        // Quando o cliente voltar, o agente de atendimento precisa poder
        // responder: uma pausa temporária da IA no ticket é liberada. O
        // desligamento explícito (webhookDisabled) é respeitado.
        if (policy.resumeAttendantAi !== false && (ticket as any).webhookPausedUntil) {
          // eslint-disable-next-line no-await-in-loop
          await ticket.update({ webhookPausedUntil: null } as any).catch(() => undefined);
        }
      } catch (err: any) {
        counters.failed += 1;
        logger.warn(
          `[AiFollowUp] envio falhou companyId=${companyId} taskId=${task.id} ticketId=${ticket.id}: ${err?.message}`
        );
        // eslint-disable-next-line no-await-in-loop
        await task.update({ status: "failed", error: String(err?.message || "erro no envio").slice(0, 1000) });
      }
    }

    const summary = [
      `${counters.sent} follow-up(s) enviado(s) de ${counters.scanned} pendente(s).`,
      counters.skipped ? `${counters.skipped} cancelado(s)/pulado(s).` : "",
      counters.failed ? `${counters.failed} falha(s) de envio.` : "",
      notes.join(" ")
    ]
      .filter(Boolean)
      .join(" ");

    await run.update({ ...counters, status: "done", finishedAt: new Date(), summary, details: { notes } });
    await policy.update({ lastDispatchAt: new Date() });
  } catch (err: any) {
    logger.error(`[AiFollowUp] disparo falhou companyId=${companyId}: ${err?.message}`);
    await run.update({
      ...counters,
      status: "failed",
      finishedAt: new Date(),
      summary: `Falha no disparo: ${err?.message || "erro desconhecido"}`
    });
  } finally {
    if (!singleTask) dispatchLocks.delete(companyId);
  }

  return run;
};

// Ações unitárias da tela (aprovar, editar, ignorar, enviar agora).
export const approveTask = async (companyId: number, taskId: number, userId: number, message?: string) => {
  const task = await AiFollowUpTask.findOne({ where: { id: taskId, companyId } });
  if (!task) throw new AppError("Follow-up não encontrado.", 404);
  if (!["awaiting_approval", "scheduled"].includes(task.status) && !isReviewableHandoff(task)) {
    throw new AppError("Este follow-up não está aguardando aprovação.", 400);
  }
  const patch: Record<string, any> = { status: "approved", approvedByUserId: userId };
  const text = (typeof message === "string" && message.trim()) || task.message || task.metadata?.suggestedMessage || "";
  if (!String(text).trim()) throw new AppError("Este follow-up não tem mensagem para aprovar.", 400);
  patch.message = String(text).trim().slice(0, 1000);
  if (!patch.scheduledFor && !task.scheduledFor) patch.scheduledFor = new Date();
  await task.update(patch);
  return task;
};

export const updateTaskMessage = async (companyId: number, taskId: number, message: string) => {
  const task = await AiFollowUpTask.findOne({ where: { id: taskId, companyId } });
  if (!task) throw new AppError("Follow-up não encontrado.", 404);
  if (!canActOn(task)) {
    throw new AppError("Só é possível editar follow-ups ainda não enviados.", 400);
  }
  const clean = String(message || "").trim().slice(0, 1000);
  if (!clean) throw new AppError("Informe a mensagem.", 400);
  if (isReviewableHandoff(task)) {
    await task.update({ message: clean, metadata: { ...(task.metadata || {}), suggestedMessage: clean } });
  } else {
    await task.update({ message: clean });
  }
  return task;
};

export const skipTask = async (companyId: number, taskId: number, userId: number, reason?: string) => {
  const task = await AiFollowUpTask.findOne({ where: { id: taskId, companyId } });
  if (!task) throw new AppError("Follow-up não encontrado.", 404);
  if (!canActOn(task)) {
    throw new AppError("Este follow-up já foi processado.", 400);
  }
  await task.update({
    status: "skipped",
    approvedByUserId: userId,
    error: String(reason || "Ignorado pelo gestor.").slice(0, 500)
  });
  return task;
};

export const sendTaskNow = async (companyId: number, taskId: number, userId: number, message?: string) => {
  const task = await AiFollowUpTask.findOne({ where: { id: taskId, companyId } });
  if (!task) throw new AppError("Follow-up não encontrado.", 404);
  if (!canActOn(task)) {
    throw new AppError("Este follow-up já foi processado.", 400);
  }
  if (typeof message === "string" && message.trim()) {
    await task.update({ message: message.trim().slice(0, 1000) });
  }
  const run = await runAiFollowUpDispatch(companyId, {
    trigger: "manual",
    userId,
    taskIds: [task.id],
    force: true
  });
  await task.reload();
  return { task, run };
};
