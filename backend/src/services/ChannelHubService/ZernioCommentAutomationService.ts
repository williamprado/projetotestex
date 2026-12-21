import axios, { AxiosInstance } from "axios";
import AppError from "../../errors/AppError";
import CompanyChannelHubSetting from "../../models/CompanyChannelHubSetting";
import logger from "../../utils/logger";

// Automações de comentário do hub (Zernio /comment-automations).
//
// É o funil "comenta AQUI que eu te mando o material": um comentário com a
// palavra-chave dispara um direct para quem comentou, opcionalmente com botões
// (link do PDF, do grupo, da página) e uma resposta pública no próprio post.
//
// Quem executa é o hub — nós só configuramos. Isso importa: a entrega acontece
// mesmo com o AtendZappy fora do ar, e não dependemos de receber cada
// comentário por webhook para responder a tempo.

const ZERNIO_BASE_URL =
  process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

// A API de automação de comentário atende Instagram e Facebook. As demais
// redes recebem o webhook de comentário, mas não têm direct automatizado —
// a tela precisa saber disso para não oferecer o que não existe.
export const AUTOMATION_PLATFORMS = ["instagram", "facebook"] as const;

export type AutomationTrigger = "comment" | "story_reply";
export type AutomationMatchMode = "exact" | "contains" | "word";

export interface AutomationButton {
  type: "url" | "postback" | "phone";
  title: string;
  url?: string;
  payload?: string;
  phone?: string;
}

export interface CommentAutomationInput {
  accountId: string;
  name: string;
  trigger?: AutomationTrigger;
  // Um dos dois: platformPostId para post já publicado na rede, postId para
  // um post do hub ainda não publicado (a automação fica pendente e se arma
  // sozinha quando o post sai). Nenhum dos dois = vale para qualquer post.
  platformPostId?: string | null;
  postId?: string | null;
  postTitle?: string | null;
  keywords?: string[];
  matchMode?: AutomationMatchMode;
  excludeKeywords?: string[];
  typoTolerance?: boolean;
  dmMessage: string;
  buttons?: AutomationButton[];
  commentReply?: string | null;
  dmDelaySeconds?: number | null;
  alsoMatchInDms?: boolean;
  linkTracking?: boolean;
}

const client = (apiKey: string): AxiosInstance =>
  axios.create({
    baseURL: ZERNIO_BASE_URL,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    timeout: 30000
  });

const describeError = (err: any): string => {
  const data = err?.response?.data;
  const base = data?.error || data?.message || err?.message || "erro desconhecido";
  const issues = data?.issues || data?.errors || data?.details;
  if (Array.isArray(issues) && issues.length) {
    const fields = issues
      .map((issue: any) => {
        const path = Array.isArray(issue?.path)
          ? issue.path.join(".")
          : issue?.path || issue?.field;
        return path ? `${path}: ${issue?.message || "inválido"}` : issue?.message;
      })
      .filter(Boolean)
      .join("; ");
    if (fields) return `${base} (${fields})`;
  }
  return base;
};

const clean = (value?: string | null): string | undefined => {
  const text = String(value ?? "").trim();
  return text ? text : undefined;
};

const cleanList = (values?: string[] | null): string[] =>
  (Array.isArray(values) ? values : [])
    .map(value => String(value || "").trim())
    .filter(Boolean);

// Só manda para a API o que o usuário realmente preencheu: campo vazio vira
// "presente e inválido" na validação do hub.
const buildPayload = (
  setting: CompanyChannelHubSetting,
  input: CommentAutomationInput
): Record<string, any> => {
  const trigger: AutomationTrigger =
    input.trigger === "story_reply" ? "story_reply" : "comment";

  const payload: Record<string, any> = {
    accountId: input.accountId,
    name: input.name,
    trigger,
    dmMessage: input.dmMessage
  };

  if (setting.zernioProfileId) payload.profileId = setting.zernioProfileId;

  const keywords = cleanList(input.keywords);
  if (keywords.length) payload.keywords = keywords;

  const excludeKeywords = cleanList(input.excludeKeywords);
  if (excludeKeywords.length) payload.excludeKeywords = excludeKeywords;

  if (input.matchMode) payload.matchMode = input.matchMode;
  // typoTolerance só existe com matchMode=word; enviar junto de outro modo é
  // recusado pela API.
  if (input.typoTolerance && input.matchMode === "word") {
    payload.typoTolerance = true;
  }

  const buttons = (input.buttons || [])
    .filter(button => clean(button.title))
    .slice(0, 3)
    .map(button => {
      const item: Record<string, any> = {
        type: button.type || "url",
        title: String(button.title).slice(0, 20)
      };
      if (item.type === "url") item.url = clean(button.url);
      if (item.type === "postback") item.payload = clean(button.payload);
      if (item.type === "phone") item.phone = clean(button.phone);
      return item;
    })
    .filter(button =>
      button.type === "url"
        ? Boolean(button.url)
        : button.type === "phone"
        ? Boolean(button.phone)
        : Boolean(button.payload)
    );
  if (buttons.length) payload.buttons = buttons;

  // A resposta pública não existe em story_reply: o story não tem comentário.
  if (trigger === "comment" && clean(input.commentReply)) {
    payload.commentReply = clean(input.commentReply);
  }

  // Um post do hub ainda não publicado entra por postId; um já publicado na
  // rede entra por platformPostId. Mandar os dois é recusado.
  if (clean(input.postId)) {
    payload.postId = clean(input.postId);
  } else if (clean(input.platformPostId)) {
    payload.platformPostId = clean(input.platformPostId);
  }

  if (clean(input.postTitle)) {
    payload.postTitle = String(input.postTitle).slice(0, 120);
  }

  const delay = Number(input.dmDelaySeconds);
  if (Number.isFinite(delay) && delay > 0) {
    payload.dmDelaySeconds = Math.min(86400, Math.floor(delay));
  }

  // alsoMatchInDms sem palavra-chave significaria "responder qualquer direct".
  if (input.alsoMatchInDms && keywords.length && trigger === "comment") {
    payload.alsoMatchInDms = true;
  }

  if (input.linkTracking === false) payload.linkTracking = false;

  return payload;
};

export const listCommentAutomations = async (
  setting: CompanyChannelHubSetting
): Promise<any[]> => {
  try {
    const { data } = await client(setting.apiKey).get("/comment-automations", {
      params: setting.zernioProfileId
        ? { profileId: setting.zernioProfileId }
        : undefined
    });
    return Array.isArray(data?.automations) ? data.automations : [];
  } catch (err: any) {
    logger.warn(
      `[Zernio] falha ao listar automações companyId=${setting.companyId}: ${describeError(err)}`
    );
    return [];
  }
};

export const createCommentAutomation = async (
  setting: CompanyChannelHubSetting,
  input: CommentAutomationInput
): Promise<any> => {
  const payload = buildPayload(setting, input);
  try {
    const { data } = await client(setting.apiKey).post(
      "/comment-automations",
      payload
    );
    return data?.automation || data;
  } catch (err: any) {
    const message = describeError(err);
    logger.error(
      `[Zernio] falha ao criar automação companyId=${setting.companyId}: ${message}`
    );
    throw new AppError(`[Zernio] ${message}`, err?.response?.status || 502);
  }
};

export const updateCommentAutomation = async (
  setting: CompanyChannelHubSetting,
  automationId: string,
  input: Partial<CommentAutomationInput> & { isActive?: boolean }
): Promise<any> => {
  const payload: Record<string, any> = {};

  if (input.name !== undefined) payload.name = input.name;
  if (input.dmMessage !== undefined) payload.dmMessage = input.dmMessage;
  if (input.keywords !== undefined) payload.keywords = cleanList(input.keywords);
  if (input.matchMode !== undefined) payload.matchMode = input.matchMode;
  if (input.commentReply !== undefined) {
    payload.commentReply = clean(input.commentReply) || "";
  }
  if (input.isActive !== undefined) payload.isActive = Boolean(input.isActive);
  if (input.buttons !== undefined) {
    const built = buildPayload(setting, {
      accountId: "x",
      name: "x",
      dmMessage: "x",
      buttons: input.buttons
    });
    // [] limpa os botões existentes — é assim que a API desfaz a configuração.
    payload.buttons = built.buttons || [];
  }

  try {
    const { data } = await client(setting.apiKey).patch(
      `/comment-automations/${automationId}`,
      payload
    );
    return data?.automation || data;
  } catch (err: any) {
    const message = describeError(err);
    throw new AppError(`[Zernio] ${message}`, err?.response?.status || 502);
  }
};

export const deleteCommentAutomation = async (
  setting: CompanyChannelHubSetting,
  automationId: string
): Promise<void> => {
  try {
    await client(setting.apiKey).delete(`/comment-automations/${automationId}`);
  } catch (err: any) {
    // 404 = já removida no hub; o histórico local segue sendo limpo.
    if (err?.response?.status === 404) return;
    throw new AppError(
      `[Zernio] ${describeError(err)}`,
      err?.response?.status || 502
    );
  }
};

export const listAutomationLogs = async (
  setting: CompanyChannelHubSetting,
  automationId: string
): Promise<any[]> => {
  try {
    const { data } = await client(setting.apiKey).get(
      `/comment-automations/${automationId}/logs`,
      { params: { limit: 50 } }
    );
    return Array.isArray(data?.logs) ? data.logs : data?.items || [];
  } catch (err: any) {
    logger.warn(`[Zernio] falha ao ler logs da automação: ${describeError(err)}`);
    return [];
  }
};

// Direct privado em resposta a um comentário. É o que transforma um comentário
// em conversa: a partir daí o hub passa a mandar message.received e o
// atendimento (ou o fluxo) continua no inbox normalmente.
export const sendPrivateReplyToComment = async (
  setting: CompanyChannelHubSetting,
  params: {
    accountId: string;
    postId: string;
    commentId: string;
    message: string;
    buttons?: AutomationButton[];
  }
): Promise<{ messageId: string | null }> => {
  const payload: Record<string, any> = {
    accountId: params.accountId,
    message: params.message
  };

  const buttons = (params.buttons || [])
    .filter(button => clean(button.title) && clean(button.url))
    .slice(0, 3)
    .map(button => ({
      type: "url",
      title: String(button.title).slice(0, 20),
      url: button.url
    }));
  if (buttons.length) payload.buttons = buttons;

  try {
    const { data } = await client(setting.apiKey).post(
      `/inbox/comments/${params.postId}/${params.commentId}/private-reply`,
      payload
    );
    return { messageId: data?.messageId || null };
  } catch (err: any) {
    const message = describeError(err);
    logger.error(
      `[Zernio] falha na resposta privada ao comentário ${params.commentId}: ${message}`
    );
    throw new AppError(`[Zernio] ${message}`, err?.response?.status || 502);
  }
};
