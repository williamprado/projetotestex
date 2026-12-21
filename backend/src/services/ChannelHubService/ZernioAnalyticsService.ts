import axios, { AxiosInstance } from "axios";
import CompanyChannelHubSetting from "../../models/CompanyChannelHubSetting";
import logger from "../../utils/logger";

// Analytics do hub Zernio: métricas de publicação (alcance, engajamento,
// melhor horário) e de inbox (mensagens recebidas/enviadas, tempo de resposta).
// Usa a MESMA API key e o MESMO profile da empresa já configurados em
// "API Canais" — nenhuma credencial nova é necessária.
//
// Cada bloco da tela vem de um endpoint diferente e é buscado em paralelo com
// allSettled: um endpoint indisponível (add-on do plano Zernio, rede, conta
// recém-conectada sem histórico) apaga só o seu card, nunca a página inteira.

const ZERNIO_BASE_URL =
  process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

const client = (apiKey: string): AxiosInstance =>
  axios.create({
    baseURL: ZERNIO_BASE_URL,
    headers: { Authorization: `Bearer ${apiKey}` },
    // Leitura de métrica que passa disso não chega a virar tela: o proxy já
    // teria encerrado a requisição. Falhar aqui deixa o card explicar o motivo
    // em vez de a página inteira travar esperando.
    timeout: 20000
  });

export interface AnalyticsRange {
  fromDate: string; // YYYY-MM-DD
  toDate: string; // YYYY-MM-DD
  platform?: string | null;
  accountId?: string | null;
}

// Um bloco da tela: os dados quando deu certo, ou o motivo da ausência.
export interface AnalyticsBlock<T = any> {
  ok: boolean;
  data: T | null;
  error?: string;
  // true quando o plano Zernio da empresa não inclui o add-on de analytics —
  // a tela mostra um aviso específico em vez de "erro ao carregar".
  requiresAddon?: boolean;
}

const describeError = (err: any): { message: string; requiresAddon: boolean } => {
  const data = err?.response?.data;
  const status = err?.response?.status;
  const message =
    data?.error || data?.message || err?.message || "erro desconhecido";
  const requiresAddon =
    Boolean(data?.requiresAddon) || status === 402 || status === 403;
  return { message, requiresAddon };
};

// Busca um endpoint e embrulha o resultado. Nunca lança: o chamador monta a
// tela com o que conseguiu e informa o que faltou.
const fetchBlock = async <T = any>(
  setting: CompanyChannelHubSetting,
  path: string,
  params: Record<string, any>
): Promise<AnalyticsBlock<T>> => {
  const query: Record<string, any> = {};
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      query[key] = value;
    }
  });

  try {
    const { data } = await client(setting.apiKey).get(path, { params: query });
    return { ok: true, data };
  } catch (err: any) {
    const { message, requiresAddon } = describeError(err);
    logger.warn(
      `[Zernio] analytics ${path} companyId=${setting.companyId}: ${message}`
    );
    return { ok: false, data: null, error: message, requiresAddon };
  }
};

// Escopo da empresa: quando o superadmin criou um profile dedicado, toda
// consulta é filtrada por ele. Sem profile, a chave já é exclusiva da empresa.
const scopeParams = (
  setting: CompanyChannelHubSetting,
  range: AnalyticsRange
): Record<string, any> => ({
  profileId: setting.zernioProfileId || undefined,
  platform: range.platform || undefined,
  accountId: range.accountId || undefined
});

export interface PostingAnalyticsResult {
  posts: AnalyticsBlock;
  dailyMetrics: AnalyticsBlock;
  bestTime: AnalyticsBlock;
  frequency: AnalyticsBlock;
  followers: AnalyticsBlock;
}

// Análise de publicações: lista dos posts com métricas, série diária de
// engajamento, melhor horário para publicar, frequência x engajamento e
// evolução de seguidores.
export const getPostingAnalytics = async (
  setting: CompanyChannelHubSetting,
  range: AnalyticsRange
): Promise<PostingAnalyticsResult> => {
  const scope = scopeParams(setting, range);

  const [posts, dailyMetrics, bestTime, frequency, followers] =
    await Promise.all([
      fetchBlock(setting, "/analytics", {
        ...scope,
        fromDate: range.fromDate,
        limit: 50,
        page: 1,
        sortBy: "date",
        order: "desc",
        source: "all"
      }),
      fetchBlock(setting, "/analytics/daily-metrics", {
        ...scope,
        fromDate: range.fromDate,
        toDate: range.toDate,
        // "received" joga o engajamento no dia em que ele aconteceu, e não na
        // data de publicação: é isso que desenha a curva de engajamento.
        attribution: "received",
        source: "all"
      }),
      fetchBlock(setting, "/analytics/best-time", { ...scope, source: "all" }),
      fetchBlock(setting, "/analytics/posting-frequency", {
        ...scope,
        source: "all"
      }),
      fetchBlock(setting, "/accounts/follower-stats", {
        profileId: scope.profileId,
        accountIds: range.accountId || undefined,
        fromDate: range.fromDate,
        toDate: range.toDate,
        granularity: "daily"
      })
    ]);

  return { posts, dailyMetrics, bestTime, frequency, followers };
};

export interface InboxAnalyticsResult {
  volume: AnalyticsBlock;
  responseTime: AnalyticsBlock;
  topAccounts: AnalyticsBlock;
  sourceBreakdown: AnalyticsBlock;
  heatmap: AnalyticsBlock;
}

// Análise de inbox: volume de mensagens, tempo até a primeira resposta,
// contas com mais movimento, origem das mensagens e mapa de calor por
// dia/hora — o retrato do atendimento nas redes sociais.
export const getInboxAnalytics = async (
  setting: CompanyChannelHubSetting,
  range: AnalyticsRange
): Promise<InboxAnalyticsResult> => {
  const scope = scopeParams(setting, range);
  const base = {
    ...scope,
    fromDate: range.fromDate,
    toDate: range.toDate
  };

  const [volume, responseTime, topAccounts, sourceBreakdown, heatmap] =
    await Promise.all([
      fetchBlock(setting, "/analytics/inbox/volume", base),
      fetchBlock(setting, "/analytics/inbox/response-time", base),
      fetchBlock(setting, "/analytics/inbox/top-accounts", {
        // top-accounts não aceita accountId (a lista já é por conta)
        profileId: scope.profileId,
        platform: scope.platform,
        fromDate: range.fromDate,
        toDate: range.toDate,
        limit: 10
      }),
      fetchBlock(setting, "/analytics/inbox/source-breakdown", base),
      fetchBlock(setting, "/analytics/inbox/heatmap", { ...base, action: "all" })
    ]);

  return { volume, responseTime, topAccounts, sourceBreakdown, heatmap };
};
