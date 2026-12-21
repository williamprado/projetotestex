import { Request, Response } from "express";
import moment from "moment";
import AppError from "../errors/AppError";
import { getEnabledHubSetting } from "../services/ChannelHubService/GetEnabledHubSetting";
import { listAccounts } from "../services/ChannelHubService/ZernioService";
import {
  getInboxAnalytics,
  getPostingAnalytics,
  type AnalyticsRange
} from "../services/ChannelHubService/ZernioAnalyticsService";
import { generateAnalyticsInsights } from "../services/SocialPostService/GenerateAnalyticsInsightsService";
import { getCreditInfo } from "../services/AiCreditService/AiCreditService";

// Módulo "Análise" dentro de Postagens: leitura das métricas do hub (Zernio)
// em duas frentes — desempenho das publicações e desempenho do inbox — mais
// os insights gerados pela IA do sistema.

const MAX_RANGE_DAYS = 366;

// Janela de análise. O padrão são 30 dias, como na maioria dos painéis; o
// usuário pode pedir 7, 90 ou um intervalo próprio. Datas inválidas ou
// invertidas caem no padrão em vez de virar erro na cara do usuário.
const parseRange = (query: Record<string, any>): AnalyticsRange => {
  const today = moment().endOf("day");

  let to = query.to ? moment(query.to, "YYYY-MM-DD", true) : null;
  let from = query.from ? moment(query.from, "YYYY-MM-DD", true) : null;

  if (!to || !to.isValid()) to = today.clone();
  if (!from || !from.isValid()) from = to.clone().subtract(29, "days");
  if (from.isAfter(to)) {
    const swap = from;
    from = to.clone();
    to = swap;
  }
  if (to.diff(from, "days") > MAX_RANGE_DAYS) {
    from = to.clone().subtract(MAX_RANGE_DAYS, "days");
  }

  const platform = String(query.platform || "").toLowerCase();
  const accountId = String(query.accountId || "").trim();

  return {
    fromDate: from.format("YYYY-MM-DD"),
    toDate: to.format("YYYY-MM-DD"),
    platform: platform && platform !== "all" ? platform : null,
    accountId: accountId && accountId !== "all" ? accountId : null
  };
};

const periodLabel = (range: AnalyticsRange): string =>
  `${moment(range.fromDate).format("DD/MM/YYYY")} a ${moment(
    range.toDate
  ).format("DD/MM/YYYY")}`;

const mapAccounts = (accounts: any[]) =>
  accounts
    .map((account: any) => ({
      id: String(account._id || account.id || ""),
      platform: String(account.platform || "").toLowerCase(),
      username: account.username || account.name || "",
      avatarUrl: account.profileImageUrl || account.avatarUrl || null
    }))
    .filter(account => account.id && account.platform);

const num = (value: any): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

// ── Resumos numéricos ───────────────────────────────────────────────────────
// A tela recebe o payload completo para desenhar os gráficos; a IA recebe
// somente este resumo — números agregados, sem conteúdo de mensagem de
// cliente e sem dado pessoal.

const summarizePosting = (result: any, range: AnalyticsRange) => {
  const posts = Array.isArray(result?.posts?.data?.posts)
    ? result.posts.data.posts
    : [];

  const totals = posts.reduce(
    (acc: any, post: any) => {
      const metrics = post?.analytics || {};
      acc.impressoes += num(metrics.impressions);
      acc.alcance += num(metrics.reach);
      acc.curtidas += num(metrics.likes);
      acc.comentarios += num(metrics.comments);
      acc.compartilhamentos += num(metrics.shares);
      acc.salvamentos += num(metrics.saves);
      acc.cliques += num(metrics.clicks);
      acc.visualizacoes += num(metrics.views);
      return acc;
    },
    {
      impressoes: 0,
      alcance: 0,
      curtidas: 0,
      comentarios: 0,
      compartilhamentos: 0,
      salvamentos: 0,
      cliques: 0,
      visualizacoes: 0
    }
  );

  const engajamento =
    totals.curtidas +
    totals.comentarios +
    totals.compartilhamentos +
    totals.salvamentos;

  const base = totals.impressoes || totals.alcance || totals.visualizacoes;

  const melhores = [...posts]
    .sort(
      (a: any, b: any) =>
        num(b?.analytics?.likes) +
        num(b?.analytics?.comments) +
        num(b?.analytics?.shares) +
        num(b?.analytics?.saves) -
        (num(a?.analytics?.likes) +
          num(a?.analytics?.comments) +
          num(a?.analytics?.shares) +
          num(a?.analytics?.saves))
    )
    .slice(0, 5)
    .map((post: any) => ({
      plataforma: post.platform,
      formato: post.mediaType || null,
      publicadoEm: post.publishedAt || post.scheduledFor || null,
      trecho: String(post.content || "").slice(0, 120),
      alcance: num(post?.analytics?.reach),
      impressoes: num(post?.analytics?.impressions),
      curtidas: num(post?.analytics?.likes),
      comentarios: num(post?.analytics?.comments),
      compartilhamentos: num(post?.analytics?.shares),
      salvamentos: num(post?.analytics?.saves)
    }));

  const melhoresHorarios = (result?.bestTime?.data?.slots || [])
    .slice()
    .sort((a: any, b: any) => num(b.avg_engagement) - num(a.avg_engagement))
    .slice(0, 5)
    .map((slot: any) => ({
      diaSemana: num(slot.day_of_week),
      horaUtc: num(slot.hour),
      engajamentoMedio: num(slot.avg_engagement),
      publicacoes: num(slot.post_count)
    }));

  return {
    periodo: periodLabel(range),
    plataformaFiltrada: range.platform || "todas",
    totalPublicacoes: posts.length,
    totais: totals,
    engajamentoTotal: engajamento,
    taxaEngajamentoPercentual: base
      ? Number(((engajamento / base) * 100).toFixed(2))
      : null,
    porPlataforma: result?.dailyMetrics?.data?.platformBreakdown || [],
    melhoresPublicacoes: melhores,
    melhoresHorariosUtc: melhoresHorarios,
    frequenciaSemanal: result?.frequency?.data?.frequency || []
  };
};

const summarizeInbox = (result: any, range: AnalyticsRange) => {
  const volume = result?.volume?.data || {};
  const responseTime = result?.responseTime?.data || {};

  const topAccounts = (result?.topAccounts?.data?.accounts || [])
    .slice(0, 5)
    .map((account: any) => ({
      plataforma: account.platform,
      recebidas: num(account.received),
      enviadas: num(account.sent),
      conversas: num(account.conversations),
      medianaRespostaSegundos: num(account.medianResponseSeconds),
      respondidas: num(account.repliedCount)
    }));

  return {
    periodo: periodLabel(range),
    plataformaFiltrada: range.platform || "todas",
    resumo: {
      recebidas: num(volume?.summary?.received),
      enviadas: num(volume?.summary?.sent),
      lidas: num(volume?.summary?.read),
      falhas: num(volume?.summary?.failed),
      conversas: num(volume?.summary?.uniqueConversations)
    },
    porPlataforma: volume?.byPlatform || [],
    tempoResposta: {
      amostra: num(responseTime?.summary?.sampleSize),
      medianaSegundos: num(responseTime?.summary?.medianSeconds),
      medioSegundos: num(responseTime?.summary?.meanSeconds),
      p90Segundos: num(responseTime?.summary?.p90Seconds),
      distribuicao: (responseTime?.histogram || []).map((bucket: any) => ({
        faixa: bucket.bucket,
        quantidade: num(bucket.count)
      }))
    },
    origens: (result?.sourceBreakdown?.data?.sources || []).map((item: any) => ({
      origem: item.source,
      recebidas: num(item.received),
      enviadas: num(item.sent)
    })),
    contasMaisMovimentadas: topAccounts
  };
};

// ── Endpoints ───────────────────────────────────────────────────────────────

export const posting = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await getEnabledHubSetting(companyId);
  const range = parseRange(req.query as Record<string, any>);

  const [result, accounts] = await Promise.all([
    getPostingAnalytics(setting, range),
    listAccounts(setting).catch(() => [])
  ]);

  return res.json({
    range,
    periodLabel: periodLabel(range),
    accounts: mapAccounts(accounts),
    ...result,
    summary: summarizePosting(result, range)
  });
};

export const inbox = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await getEnabledHubSetting(companyId);
  const range = parseRange(req.query as Record<string, any>);

  const [result, accounts] = await Promise.all([
    getInboxAnalytics(setting, range),
    listAccounts(setting).catch(() => [])
  ]);

  return res.json({
    range,
    periodLabel: periodLabel(range),
    accounts: mapAccounts(accounts),
    ...result,
    summary: summarizeInbox(result, range)
  });
};

// Insights da IA. O resumo é montado AQUI, a partir de uma leitura nova das
// métricas: o que a IA analisa nunca depende do que o navegador mandou.
export const insights = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await getEnabledHubSetting(companyId);

  const scope = String(req.body?.scope || "posting").toLowerCase();
  if (scope !== "posting" && scope !== "inbox") {
    throw new AppError("Escopo de análise inválido.", 400);
  }

  const range = parseRange(req.body || {});

  const summary =
    scope === "posting"
      ? summarizePosting(await getPostingAnalytics(setting, range), range)
      : summarizeInbox(await getInboxAnalytics(setting, range), range);

  // Sem número nenhum no período não há o que analisar: a IA responderia com
  // evasivas e ainda assim consumiria um crédito da empresa. Melhor dizer o
  // motivo na tela e não cobrar nada.
  const hasData =
    scope === "posting"
      ? Number((summary as any).totalPublicacoes || 0) > 0
      : Number((summary as any).resumo?.recebidas || 0) +
          Number((summary as any).resumo?.enviadas || 0) >
        0;

  if (!hasData) {
    throw new AppError(
      scope === "posting"
        ? "Não há publicações com métricas neste período para a IA analisar. Escolha um período maior ou publique primeiro — nenhum crédito foi consumido."
        : "Não há mensagens neste período para a IA analisar. Escolha um período maior — nenhum crédito foi consumido.",
      422
    );
  }

  const result = await generateAnalyticsInsights({
    companyId,
    scope,
    periodLabel: periodLabel(range),
    summary
  });

  return res.json(result);
};

// Saldo de créditos para a tela mostrar antes de acionar a IA
export const credits = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const creditInfo = await getCreditInfo(companyId).catch(() => null);
  return res.json({ creditInfo });
};
