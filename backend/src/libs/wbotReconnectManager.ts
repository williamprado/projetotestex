import * as Sentry from "@sentry/node";
import { Op } from "sequelize";

import Whatsapp from "../models/Whatsapp";
import User from "../models/User";
import logger from "../utils/logger";
import CreateNotificationService from "../services/NotificationServices/CreateNotificationService";
import { getIO } from "./socket";

/**
 * Gerencia reconexões de sessões Baileys com backoff exponencial e alertas.
 *
 * Antes: cada `connection.update` com `close` reagendava a sessão em 2s fixos,
 * sem limite. No incidente de 06/12/2026 isso produziu 9.201 tentativas em
 * ~14h contra o WhatsApp (que respondia 405) e nenhum alerta para a empresa.
 *
 * Agora:
 *  - backoff exponencial com jitter (2s → 10min);
 *  - um único timer por conexão (eventos `close` duplicados não empilham);
 *  - alerta in-app para os administradores após 5 min fora do ar;
 *  - aviso de "conexão restabelecida" quando o gap passa de 10 min.
 */

const RECONNECT_DELAYS_MS = [
  2_000,
  5_000,
  15_000,
  30_000,
  60_000,
  120_000,
  300_000,
  600_000
];

const ALERT_AFTER_MS = 5 * 60 * 1000;
const GAP_NOTICE_AFTER_MS = 10 * 60 * 1000;
const MONITOR_INTERVAL_MS = 60_000;
const MAX_ADMIN_NOTIFICATIONS = 10;

const DISCONNECT_DESCRIPTIONS: Record<number, string> = {
  401: "sessão desconectada pelo celular (401)",
  403: "acesso proibido pelo WhatsApp (403)",
  405: "versão do WhatsApp Web rejeitada (405)",
  406: "número banido pelo WhatsApp (406)",
  408: "conexão perdida (408)",
  428: "conexão encerrada (428)",
  440: "sessão aberta em outro lugar (440)",
  500: "erro interno do WhatsApp (500)",
  503: "serviço do WhatsApp indisponível (503)",
  515: "reconexão solicitada pelo WhatsApp (515)",
  516: "sessão invalidada pelo WhatsApp (516)"
};

type ReconnectState = {
  whatsappId: number;
  companyId: number;
  attempts: number;
  downSince: number;
  nextAttemptAt: number | null;
  lastCode?: number;
  lastReason?: string;
  alerted: boolean;
  unrecoverable: boolean;
  timer: NodeJS.Timeout | null;
  start: () => Promise<void>;
};

const reconnectStates = new Map<number, ReconnectState>();

const describeCode = (code?: number): string => {
  if (!code) {
    return "motivo não informado pelo WhatsApp";
  }

  return DISCONNECT_DESCRIPTIONS[code] || `código ${code}`;
};

const formatDuration = (ms: number): string => {
  const minutes = Math.max(1, Math.round(ms / 60_000));

  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return rest ? `${hours}h${String(rest).padStart(2, "0")}` : `${hours}h`;
};

const nextDelay = (attempt: number): number => {
  const base = RECONNECT_DELAYS_MS[Math.min(attempt - 1, RECONNECT_DELAYS_MS.length - 1)];
  // Jitter de ±15% evita que várias conexões batam no WhatsApp no mesmo instante.
  const jitter = 0.85 + Math.random() * 0.3;

  return Math.round(base * jitter);
};

const emitUpdate = async (whatsappId: number, companyId: number): Promise<void> => {
  try {
    const whatsapp = await Whatsapp.findByPk(whatsappId);
    if (!whatsapp) {
      return;
    }

    // Defesa em profundidade: nunca emite sessão de outra empresa.
    if (Number(whatsapp.companyId) !== Number(companyId)) {
      logger.warn(
        `[Wbot][reconnect] Ignorando emissão cruzada de empresa (whatsapp=${whatsappId}, companyId=${companyId} != ${whatsapp.companyId})`
      );
      return;
    }

    getIO()
      .of(String(companyId))
      .emit(`company-${companyId}-whatsappSession`, {
        action: "update",
        session: whatsapp
      });
  } catch (error: any) {
    logger.warn(
      `[Wbot][reconnect] Falha ao emitir atualização da sessão ${whatsappId}: ${error?.message || error}`
    );
  }
};

const emitAlert = (
  companyId: number,
  whatsappId: number,
  title: string,
  body: string,
  metadata: Record<string, any>
): void => {
  try {
    getIO()
      .of(String(companyId))
      .emit(`company-${companyId}-whatsappSession`, {
        action: "alert",
        alert: { whatsappId, title, body, ...metadata }
      });
  } catch (error: any) {
    logger.warn(
      `[Wbot][reconnect] Falha ao emitir alerta da sessão ${whatsappId}: ${error?.message || error}`
    );
  }
};

const notifyCompanyAdmins = async (
  companyId: number,
  title: string,
  body: string,
  metadata: Record<string, any>
): Promise<void> => {
  try {
    const admins = await User.findAll({
      where: {
        companyId,
        profile: { [Op.in]: ["admin", "super"] }
      },
      attributes: ["id"]
    });

    if (!admins.length) {
      logger.warn(
        `[Wbot][reconnect] Nenhum administrador encontrado para alertar (companyId=${companyId})`
      );
      return;
    }

    const targets = admins.slice(0, MAX_ADMIN_NOTIFICATIONS);
    if (targets.length < admins.length) {
      logger.warn(
        `[Wbot][reconnect] Truncando alerta para ${MAX_ADMIN_NOTIFICATIONS} de ${admins.length} administradores (companyId=${companyId})`
      );
    }

    const results = await Promise.allSettled(
      targets.map(admin =>
        CreateNotificationService({
          userId: admin.id,
          companyId,
          type: "whatsapp_session",
          title,
          body,
          channel: "in_app",
          metadata
        })
      )
    );

    const failures = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    if (failures.length) {
      const firstReason = failures[0].reason;
      logger.error(
        `[Wbot][reconnect] ${failures.length}/${results.length} notificações falharam (companyId=${companyId}): ${firstReason?.message || firstReason}`
      );
      Sentry.captureException(firstReason, {
        tags: { companyId: String(companyId) },
        extra: { failed: failures.length, total: results.length }
      });
    }
  } catch (error: any) {
    logger.error(
      `[Wbot][reconnect] Falha ao notificar administradores (companyId=${companyId}): ${error?.message || error}`
    );
  }
};

const raiseDownAlert = async (state: ReconnectState): Promise<void> => {
  const whatsapp = await Whatsapp.findByPk(state.whatsappId);
  if (!whatsapp) {
    return;
  }

  const downFor = formatDuration(Date.now() - state.downSince);
  const reason = describeCode(state.lastCode);
  const nextAttempt = state.nextAttemptAt
    ? new Date(state.nextAttemptAt).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit"
      })
    : null;

  const body = [
    `A conexão "${whatsapp.name}"${whatsapp.number ? ` (${whatsapp.number})` : ""} está fora do ar há ${downFor}.`,
    `Motivo: ${reason}.`,
    `Tentativas de reconexão: ${state.attempts}.`,
    nextAttempt ? `Próxima tentativa automática: ${nextAttempt}.` : "",
    "As mensagens enviadas nesse período ficam retidas no WhatsApp e são entregues quando a conexão voltar. Confira as conversas após a reconexão."
  ]
    .filter(Boolean)
    .join(" ");

  logger.error(
    `[Wbot][reconnect] ALERTA: sessão ${whatsapp.name} (id=${whatsapp.id}) fora do ar há ${downFor}; code=${state.lastCode ?? "?"}; tentativas=${state.attempts}`
  );

  Sentry.withScope(scope => {
    scope.setLevel(Sentry.Severity.Error);
    scope.setTags({
      whatsappId: String(whatsapp.id),
      companyId: String(state.companyId)
    });
    scope.setExtras({
      attempts: state.attempts,
      reason,
      nextAttemptAt: state.nextAttemptAt
    });
    Sentry.captureMessage(
      `WhatsApp session down: ${whatsapp.name} (${whatsapp.id}) for ${downFor} (code ${state.lastCode ?? "unknown"})`
    );
  });

  emitAlert(state.companyId, state.whatsappId, "WhatsApp desconectado", body, {
    code: state.lastCode,
    attempts: state.attempts
  });

  await notifyCompanyAdmins(state.companyId, "WhatsApp desconectado", body, {
    whatsappId: state.whatsappId,
    code: state.lastCode,
    attempts: state.attempts,
    downSince: state.downSince
  });
};

const auditStalledSessions = async (): Promise<void> => {
  for (const state of Array.from(reconnectStates.values())) {
    if (state.alerted || state.unrecoverable) {
      continue;
    }

    if (Date.now() - state.downSince < ALERT_AFTER_MS) {
      continue;
    }

    state.alerted = true;
    void raiseDownAlert(state).catch((error: any) =>
      logger.error(`[Wbot][reconnect] Falha ao emitir alerta: ${error?.message || error}`)
    );
  }
};

let monitorStarted = false;

const startMonitor = (): void => {
  if (monitorStarted) {
    return;
  }

  monitorStarted = true;
  const timer = setInterval(() => {
    void auditStalledSessions();
  }, MONITOR_INTERVAL_MS);
  timer.unref?.();
};

type ScheduleOptions = {
  whatsapp: Whatsapp;
  companyId: number;
  code?: number;
  reason?: string;
  start: () => Promise<void>;
};

export const scheduleSessionReconnect = ({
  whatsapp,
  companyId,
  code,
  reason,
  start
}: ScheduleOptions): void => {
  startMonitor();

  const whatsappId = whatsapp.id;
  const existing = reconnectStates.get(whatsappId);

  // Eventos `close` duplicados do mesmo socket não devem empilhar timers.
  if (existing?.timer && !existing.unrecoverable) {
    logger.debug(
      `[Wbot][reconnect] Sessão ${whatsapp.name} já tem reconexão agendada; ignorando evento duplicado`
    );
    return;
  }

  if (existing?.timer) {
    clearTimeout(existing.timer);
  }

  const attempts = (existing?.attempts || 0) + 1;
  const delay = nextDelay(attempts);

  const state: ReconnectState = {
    whatsappId,
    companyId,
    attempts,
    downSince: existing?.downSince || Date.now(),
    nextAttemptAt: Date.now() + delay,
    lastCode: code ?? existing?.lastCode,
    lastReason: reason ?? existing?.lastReason,
    alerted: existing?.alerted || false,
    unrecoverable: false,
    timer: null,
    start
  };

  const timer = setTimeout(async () => {
    state.timer = null;
    state.nextAttemptAt = null;

    logger.info(
      `[Wbot][reconnect] Reiniciando sessão ${whatsapp.name} (tentativa ${state.attempts}, último code=${state.lastCode ?? "?"})`
    );

    try {
      await state.start();
    } catch (error: any) {
      logger.error(
        `[Wbot][reconnect] Falha na tentativa ${state.attempts} da sessão ${whatsapp.name}: ${error?.message || error}`
      );
      Sentry.captureException(error);

      // Sem isso a sessão morreria aqui: sem socket, não há evento `close`,
      // então nada reagendaria e ela ficaria em OPENING para sempre.
      scheduleSessionReconnect({
        whatsapp,
        companyId,
        code: state.lastCode,
        reason: error?.message || String(error),
        start: state.start
      });
    }
  }, delay);
  timer.unref?.();

  state.timer = timer;
  reconnectStates.set(whatsappId, state);

  logger.info(
    `[Wbot][reconnect] Sessão ${whatsapp.name} reagendada em ${Math.round(delay / 1000)}s ` +
      `(tentativa ${attempts}, motivo: ${describeCode(state.lastCode)})`
  );

  void (async () => {
    try {
      // Estado honesto na tela: se estávamos conectados, a conexão caiu.
      // Sessões em pareamento (PENDING/qrcode/OPENING) mantêm o próprio status.
      const patch: Record<string, any> = { retries: attempts };
      if (whatsapp.status === "CONNECTED") {
        patch.status = "DISCONNECTED";
        whatsapp.status = "DISCONNECTED";
      }

      await whatsapp.update(patch);
      await emitUpdate(whatsappId, companyId);
    } catch (error: any) {
      logger.warn(
        `[Wbot][reconnect] Falha ao persistir tentativa da sessão ${whatsapp.name}: ${error?.message || error}`
      );
    }
  })();
};

/**
 * Cancela qualquer reconexão agendada para a conexão. Chamado quando a sessão
 * é removida/deslogada manualmente (delete, restart, troca de canal): sem isso
 * um timer pendente reabriria uma conexão que o usuário quis encerrar.
 */
export const cancelSessionReconnect = (whatsappId: number): void => {
  const state = reconnectStates.get(whatsappId);
  if (!state) {
    return;
  }

  if (state.timer) {
    clearTimeout(state.timer);
  }

  reconnectStates.delete(whatsappId);
};

export const handleSessionOpened = ({
  whatsapp,
  companyId
}: {
  whatsapp: Whatsapp;
  companyId: number;
}): void => {
  const state = reconnectStates.get(whatsapp.id);

  if (!state) {
    return;
  }

  if (state.timer) {
    clearTimeout(state.timer);
  }

  reconnectStates.delete(whatsapp.id);

  const downtime = Date.now() - state.downSince;

  logger.info(
    `[Wbot][reconnect] Sessão ${whatsapp.name} reconectada após ${formatDuration(downtime)} ` +
      `(tentativas=${state.attempts}, último code=${state.lastCode ?? "?"})`
  );

  if (downtime < GAP_NOTICE_AFTER_MS) {
    return;
  }

  const body = [
    `A conexão "${whatsapp.name}" ficou ${formatDuration(downtime)} fora do ar e voltou agora.`,
    `Motivo registrado: ${describeCode(state.lastCode)}.`,
    "O WhatsApp entrega automaticamente as mensagens retidas nesse período, mas elas podem chegar com atraso e fora de ordem. Confira as conversas com mensagens novas."
  ].join(" ");

  emitAlert(companyId, whatsapp.id, "Conexão WhatsApp restabelecida", body, {
    code: state.lastCode,
    attempts: state.attempts,
    downtimeMs: downtime
  });

  void notifyCompanyAdmins(companyId, "Conexão WhatsApp restabelecida", body, {
    whatsappId: whatsapp.id,
    code: state.lastCode,
    attempts: state.attempts,
    downtimeMs: downtime
  }).catch((error: any) =>
    logger.warn(
      `[Wbot][reconnect] Falha ao notificar reconexão da sessão ${whatsapp.name}: ${error?.message || error}`
    )
  );
};

export const handleSessionUnrecoverable = ({
  whatsapp,
  companyId,
  code,
  reason
}: {
  whatsapp: Whatsapp;
  companyId: number;
  code?: number;
  reason?: string;
}): void => {
  const existing = reconnectStates.get(whatsapp.id);

  if (existing?.unrecoverable) {
    return;
  }

  if (existing?.timer) {
    clearTimeout(existing.timer);
  }

  const state: ReconnectState = {
    whatsappId: whatsapp.id,
    companyId,
    attempts: existing?.attempts || 0,
    downSince: existing?.downSince || Date.now(),
    nextAttemptAt: null,
    lastCode: code ?? existing?.lastCode,
    lastReason: reason ?? existing?.lastReason,
    alerted: true,
    unrecoverable: true,
    timer: null,
    start: async () => undefined
  };

  reconnectStates.set(whatsapp.id, state);

  const body = [
    `A conexão "${whatsapp.name}"${whatsapp.number ? ` (${whatsapp.number})` : ""} foi encerrada e não será reconectada automaticamente.`,
    `Motivo: ${describeCode(code)}.`,
    "Será necessário reconectar manualmente (ou gerar um novo QR Code) na tela de conexões."
  ].join(" ");

  logger.error(
    `[Wbot][reconnect] Sessão ${whatsapp.name} (id=${whatsapp.id}) marcada como irrecuperável; code=${code ?? "?"}`
  );

  Sentry.withScope(scope => {
    scope.setLevel(Sentry.Severity.Error);
    scope.setTags({
      whatsappId: String(whatsapp.id),
      companyId: String(companyId)
    });
    scope.setExtras({ reason });
    Sentry.captureMessage(
      `WhatsApp session unrecoverable: ${whatsapp.name} (${whatsapp.id}) code ${code ?? "unknown"}`
    );
  });

  emitAlert(companyId, whatsapp.id, "Conexão WhatsApp precisa de atenção", body, { code });
  void notifyCompanyAdmins(companyId, "Conexão WhatsApp precisa de atenção", body, {
    whatsappId: whatsapp.id,
    code
  }).catch((error: any) =>
    logger.warn(
      `[Wbot][reconnect] Falha ao notificar sessão irrecuperável ${whatsapp.name}: ${error?.message || error}`
    )
  );
};

export const getReconnectState = (whatsappId: number) => {
  const state = reconnectStates.get(whatsappId);
  if (!state) {
    return null;
  }

  return {
    attempts: state.attempts,
    downSince: new Date(state.downSince),
    nextAttemptAt: state.nextAttemptAt ? new Date(state.nextAttemptAt) : null,
    lastCode: state.lastCode,
    lastReason: state.lastReason,
    alerted: state.alerted,
    unrecoverable: state.unrecoverable
  };
};
