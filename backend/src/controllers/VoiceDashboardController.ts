import { Request, Response } from "express";
import { QueryTypes } from "sequelize";
import sequelize from "../database";

const integerFilter = (value: unknown): number | undefined => {
  if (value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : NaN;
};
const numeric = (value: unknown): number => Number(value || 0);
const nullableNumeric = (value: unknown): number | null => value === null || value === undefined ? null : Number(value);
const dateFilter = (value: unknown, endOfDay = false): Date => {
  const text = String(value);
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const parsed = new Date(dayOnly ? `${text}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z` : text);
  if (dayOnly && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) !== text) return new Date(NaN);
  return parsed;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const end = req.query.endDate ? dateFilter(req.query.endDate, true) : new Date();
  const start = req.query.startDate ? dateFilter(req.query.startDate) : new Date(end.getTime() - 30 * 86400000);
  const agentId = integerFilter(req.query.agentId); const campaignId = integerFilter(req.query.campaignId);
  const provider = req.query.provider ? String(req.query.provider).trim().slice(0, 80) : undefined;
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end || end.getTime() - start.getTime() > 366 * 86400000 || Number.isNaN(agentId) || Number.isNaN(campaignId)) return res.status(400).json({ error: "Filtros inválidos (período máximo de 366 dias)." });

  const replacements: any = { companyId, start, end, agentId, campaignId, provider };
  const callFilters = [
    'c."companyId" = :companyId', "COALESCE(c.metadata->>'test','false') <> 'true'", 'c."startedAt" BETWEEN :start AND :end',
    ...(agentId ? [`c.metadata->>'voiceAgentId' = CAST(:agentId AS text)`] : []),
    ...(campaignId ? [`c.metadata->>'campaignId' = CAST(:campaignId AS text)`] : []),
    ...(provider ? [`COALESCE(c.metadata->>'audioProvider', c.metadata->>'provider') = :provider`] : [])
  ].join(" AND ");
  const [calls, providers, metrics, providerMetrics, appointments] = await Promise.all([
    sequelize.query<any>(`SELECT COUNT(*)::integer total,
      COUNT(*) FILTER (WHERE direction='inbound')::integer inbound, COUNT(*) FILTER (WHERE direction='outbound')::integer outbound,
      COUNT(*) FILTER (WHERE lower(status) IN ('answered','completed','ended') OR metadata->>'answered'='true')::integer answered,
      COUNT(*) FILTER (WHERE lower(status) IN ('no_answer','missed','unanswered'))::integer unanswered,
      COUNT(*) FILTER (WHERE lower(status)='busy')::integer busy,
      COUNT(*) FILTER (WHERE lower(status) IN ('failed','error','rejected'))::integer failed,
      COALESCE(SUM(duration),0)::bigint "durationTotalSeconds", ROUND(AVG(duration))::integer "durationAverageSeconds",
      COUNT(*) FILTER (WHERE metadata ? 'voiceAgentId')::integer "aiCalls",
      COUNT(*) FILTER (WHERE metadata->>'handoff'='true')::integer handoffs,
      COUNT(*) FILTER (WHERE metadata->>'voiceCompleted'='true')::integer "completedAi"
      FROM "SipCallLogs" c WHERE ${callFilters}`, { replacements, type: QueryTypes.SELECT }).then(rows => rows[0]),
    sequelize.query<any>(`SELECT COALESCE(c.metadata->>'audioProvider', c.metadata->>'provider', 'indisponível') provider, COUNT(*)::integer total FROM "SipCallLogs" c WHERE ${callFilters} AND c.metadata ? 'voiceAgentId' GROUP BY 1 ORDER BY 2 DESC LIMIT 100`, { replacements, type: QueryTypes.SELECT }),
    sequelize.query<any>(`SELECT ROUND(AVG(m."sttMs"))::integer stt, ROUND(AVG(m."llmTtsMs"))::integer "llmTts", ROUND(AVG(m."firstAudioMs"))::integer "firstAudio", ROUND(AVG(m."turnMs"))::integer turn,
      ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m."sttMs"))::integer "sttP95", ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m."llmTtsMs"))::integer "llmTtsP95",
      ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m."firstAudioMs"))::integer "firstAudioP95", ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m."turnMs"))::integer "turnP95",
      COUNT(*)::integer samples, COUNT(m."fallbackIndex")::integer "fallbackSamples", COUNT(*) FILTER (WHERE m."fallbackIndex">0)::integer fallbacks
      FROM "VoiceCallMetrics" m JOIN "SipCallLogs" c ON c.id=m."sipCallLogId" AND c."companyId"=m."companyId"
      WHERE COALESCE(c.metadata->>'test','false') <> 'true' AND m."companyId"=:companyId AND m."createdAt" BETWEEN :start AND :end${agentId ? ' AND m."voiceAgentId"=:agentId' : ''}${campaignId ? ` AND c.metadata->>'campaignId'=CAST(:campaignId AS text)` : ''}${provider ? ` AND COALESCE(m."audioProvider",c.metadata->>'audioProvider',c.metadata->>'provider')=:provider` : ''}`, { replacements, type: QueryTypes.SELECT }).then(rows => rows[0]),
    sequelize.query<any>(`SELECT COALESCE(m."audioProvider",c.metadata->>'audioProvider',c.metadata->>'provider','indisponível') provider,
      COUNT(*)::integer samples, ROUND(AVG(m."firstAudioMs"))::integer "firstAudioAverage", ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m."firstAudioMs"))::integer "firstAudioP95",
      ROUND(AVG(m."turnMs"))::integer "turnAverage", ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY m."turnMs"))::integer "turnP95",
      COUNT(*) FILTER (WHERE m."fallbackIndex">0)::integer fallbacks
      FROM "VoiceCallMetrics" m JOIN "SipCallLogs" c ON c.id=m."sipCallLogId" AND c."companyId"=m."companyId"
      WHERE COALESCE(c.metadata->>'test','false') <> 'true' AND m."companyId"=:companyId AND m."createdAt" BETWEEN :start AND :end${agentId ? ' AND m."voiceAgentId"=:agentId' : ''}${campaignId ? ` AND c.metadata->>'campaignId'=CAST(:campaignId AS text)` : ''}${provider ? ` AND COALESCE(m."audioProvider",c.metadata->>'audioProvider',c.metadata->>'provider')=:provider` : ''}
      GROUP BY 1 ORDER BY samples DESC LIMIT 100`, { replacements, type: QueryTypes.SELECT }),
    sequelize.query<any>(`SELECT COUNT(*)::integer total FROM appointments a ${campaignId || provider ? 'JOIN "SipCallLogs" c ON c.id=a.voice_call_id AND c."companyId"=a.company_id' : ''} WHERE a.company_id=:companyId AND a.source='voice_agent' AND a.created_at BETWEEN :start AND :end${agentId ? ' AND a.voice_agent_id=:agentId' : ''}${campaignId ? ` AND c.metadata->>'campaignId'=CAST(:campaignId AS text)` : ''}${provider ? ` AND COALESCE(c.metadata->>'audioProvider',c.metadata->>'provider')=:provider` : ''}`, { replacements, type: QueryTypes.SELECT }).then(rows => rows[0])
  ]);
  const providerUsage = providers.reduce((result: Record<string, number>, row: any) => ({ ...result, [row.provider]: numeric(row.total) }), {});
  const aiCalls = numeric(calls.aiCalls); const metricSamples = numeric(metrics.samples); const fallbackSamples = numeric(metrics.fallbackSamples);
  return res.json({
    period: { start: start.toISOString(), end: end.toISOString(), timezone: "UTC" }, truncated: false,
    calls: { total: numeric(calls.total), inbound: numeric(calls.inbound), outbound: numeric(calls.outbound), answered: numeric(calls.answered), unanswered: numeric(calls.unanswered), busy: numeric(calls.busy), failed: numeric(calls.failed), durationTotalSeconds: numeric(calls.durationTotalSeconds), durationAverageSeconds: nullableNumeric(calls.durationAverageSeconds) },
    ai: { calls: aiCalls, appointments: numeric(appointments.total), handoffs: numeric(calls.handoffs), completionRate: aiCalls ? numeric(calls.completedAi) / aiCalls : null, providers: providerUsage },
    latencyMs: { stt: nullableNumeric(metrics.stt), llmTts: nullableNumeric(metrics.llmTts), firstAudio: nullableNumeric(metrics.firstAudio), turn: nullableNumeric(metrics.turn),
      sttP95: nullableNumeric(metrics.sttP95), llmTtsP95: nullableNumeric(metrics.llmTtsP95), firstAudioP95: nullableNumeric(metrics.firstAudioP95), turnP95: nullableNumeric(metrics.turnP95),
      fallbackRate: fallbackSamples ? numeric(metrics.fallbacks) / fallbackSamples : null, fallbackSamples, samples: metricSamples, reason: metricSamples ? null : "Instrumentação por turno ainda não foi recebida para este período." },
    providerLatency: providerMetrics.map((row: any) => ({ provider: row.provider, samples: numeric(row.samples), firstAudioAverage: nullableNumeric(row.firstAudioAverage), firstAudioP95: nullableNumeric(row.firstAudioP95), turnAverage: nullableNumeric(row.turnAverage), turnP95: nullableNumeric(row.turnP95), fallbacks: numeric(row.fallbacks) }))
  });
};
