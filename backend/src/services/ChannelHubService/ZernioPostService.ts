import axios, { AxiosInstance } from "axios";
import AppError from "../../errors/AppError";
import CompanyChannelHubSetting from "../../models/CompanyChannelHubSetting";
import logger from "../../utils/logger";

// API de posts do Zernio (docs.zernio.com): publicação/agendamento em redes
// sociais usando o MESMO profile e a MESMA API key por empresa já usados no
// hub de canais (módulo "API Canais" do superadmin).
//
// Fluxo de mídia: POST /media/presign devolve uploadUrl + publicUrl; o binário
// sobe por PUT direto para o storage e só a publicUrl entra em mediaItems.

const ZERNIO_BASE_URL =
  process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

// Plataformas de publicação suportadas pela API de posts do Zernio.
// Rótulo em português fica no frontend; aqui só o identificador da API.
export const POST_PLATFORMS = [
  "instagram",
  "facebook",
  "tiktok",
  "linkedin",
  "youtube",
  "threads",
  "twitter",
  "pinterest",
  "bluesky",
  "reddit",
  "telegram",
  "google_business"
] as const;

export type PostPlatform = (typeof POST_PLATFORMS)[number];

export interface ZernioPostTarget {
  platform: string;
  accountId: string;
  platformSpecificData?: Record<string, any>;
}

export type PostFormat = "post" | "story" | "reel" | "carousel";

// Quais plataformas aceitam cada formato. Reels e carrossel o Zernio deriva da
// mídia (vídeo único vira Reel, várias imagens viram carrossel); o Story é o
// único que exige contentType no platformSpecificData.
export const FORMAT_PLATFORMS: Record<PostFormat, string[] | null> = {
  post: null, // todas
  story: ["instagram", "facebook"],
  reel: ["instagram"],
  carousel: ["instagram", "facebook"]
};

export const supportsFormat = (platform: string, format: PostFormat): boolean => {
  const allowed = FORMAT_PLATFORMS[format];
  return !allowed || allowed.includes(platform);
};

// Dados que o formato acrescenta ao alvo. Só o Story muda o payload; Reels
// pede shareToFeed para também aparecer no feed, e carrossel/publicação normal
// não precisam de nada.
const formatPlatformData = (
  platform: string,
  format: PostFormat
): Record<string, any> | undefined => {
  if (format === "story") return { contentType: "story" };
  if (format === "reel" && platform === "instagram") return { shareToFeed: true };
  return undefined;
};

export interface CreateZernioPostParams {
  content: string;
  targets: ZernioPostTarget[];
  mediaUrls?: string[];
  scheduledFor?: string | null;
  timezone?: string | null;
  publishNow?: boolean;
  format?: PostFormat;
}

export interface CreateZernioPostResult {
  postId: string | null;
  status: string;
  raw: any;
}

const client = (apiKey: string): AxiosInstance =>
  axios.create({
    baseURL: ZERNIO_BASE_URL,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    timeout: 60000
  });

// Erros de validação do Zernio vêm em issues/errors com o caminho do campo.
// Sem eles a mensagem chega genérica ("expected string, received undefined") e
// não diz QUAL campo faltou — por isso anexamos os caminhos ao texto.
const describeError = (err: any): string => {
  const data = err?.response?.data;
  const base =
    data?.message || data?.error || err?.message || "erro desconhecido";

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

// Cria (ou agenda) um post no Zernio. Cada entrada de platforms é entregue de
// forma independente pelo Zernio — uma conta pode falhar sem derrubar as outras.
export const createPost = async (
  setting: CompanyChannelHubSetting,
  params: CreateZernioPostParams
): Promise<CreateZernioPostResult> => {
  const format = params.format || "post";

  const payload: Record<string, any> = {
    // content é obrigatório só em post sem mídia; com mídia anexada ele é
    // opcional (o Story, por exemplo, nem exibe legenda). Enviar string vazia
    // é pedir para a validação tratar o campo como presente e invalido, então
    // o texto só entra no payload quando existe.
    ...(params.content?.trim() ? { content: params.content } : {}),
    platforms: params.targets.map(target => {
      const platformSpecificData = {
        ...(formatPlatformData(target.platform, format) || {}),
        ...(target.platformSpecificData || {})
      };

      return {
        platform: target.platform,
        accountId: target.accountId,
        ...(Object.keys(platformSpecificData).length
          ? { platformSpecificData }
          : {})
      };
    })
  };

  if (setting.zernioProfileId) {
    payload.profileId = setting.zernioProfileId;
  }

  // O contrato da API leva a mídia em mediaItems: [{ url }], com URLs HTTPS
  // públicas (as que o presign devolve). O "type" é inferido da extensão da
  // URL — mandar um type que contradiz a extensão é recusado com 400, então
  // não enviamos esse campo.
  //
  // Sem mediaItems o post fica sem mídia e a API passa a exigir texto, com a
  // recusa "Content is required for selected platforms".
  if (params.mediaUrls?.length) {
    payload.mediaItems = params.mediaUrls.map(url => ({ url }));
  }

  if (params.publishNow) {
    payload.publishNow = true;
  } else if (params.scheduledFor) {
    payload.scheduledFor = params.scheduledFor;
    // O Zernio lê scheduledFor no timezone enviado. Quando o horário já vem
    // absoluto em UTC (sufixo Z), mandar timezone junto reabre a ambiguidade —
    // então o fuso só acompanha horários locais.
    if (params.timezone && !/z$/i.test(params.scheduledFor)) {
      payload.timezone = params.timezone;
    }
  }

  try {
    const { data } = await client(setting.apiKey).post("/posts", payload);
    const post = data?.post || data?.data || data;
    return {
      postId: post?._id || post?.id || null,
      status: post?.status || (params.publishNow ? "publishing" : "scheduled"),
      raw: data
    };
  } catch (err: any) {
    const message = describeError(err);
    logger.error(
      `[Zernio] falha ao criar post companyId=${setting.companyId}: ${message}`
    );
    throw new AppError(`[Zernio] ${message}`, err?.response?.status || 502);
  }
};

// Edição de um post que ainda não foi ao ar.
//
// O contrato aceita alterar rascunho, agendado, falho, parcial e cancelado. Post
// já publicado não entra aqui: a Meta não permite reescrever publicação do
// Instagram, e o endpoint de edição de publicado do Zernio não cobre essa rede.
//
// O corpo é montado com os mesmos cuidados da criação: texto só quando existe,
// mídia como mediaItems e fuso apenas com horário local. Diferença importante:
// mediaItems vazio é enviado quando o usuário removeu toda a mídia, senão a
// remoção seria ignorada e o post ficaria com o arquivo antigo.
export const updatePost = async (
  setting: CompanyChannelHubSetting,
  postId: string,
  params: CreateZernioPostParams
): Promise<CreateZernioPostResult> => {
  const format = params.format || "post";

  const payload: Record<string, any> = {
    content: params.content?.trim() || "",
    platforms: params.targets.map(target => {
      const platformSpecificData = {
        ...(formatPlatformData(target.platform, format) || {}),
        ...(target.platformSpecificData || {})
      };

      return {
        platform: target.platform,
        accountId: target.accountId,
        ...(Object.keys(platformSpecificData).length
          ? { platformSpecificData }
          : {})
      };
    }),
    mediaItems: (params.mediaUrls || []).map(url => ({ url }))
  };

  if (!payload.content) delete payload.content;

  if (params.publishNow) {
    payload.publishNow = true;
    payload.isDraft = false;
  } else if (params.scheduledFor) {
    payload.scheduledFor = params.scheduledFor;
    // Sem isDraft: false, um rascunho continua rascunho mesmo recebendo data.
    // O contrato é explícito sobre isso, e sem a linha o agendamento respondia
    // 200 sem agendar nada.
    payload.isDraft = false;
    if (params.timezone && !/z$/i.test(params.scheduledFor)) {
      payload.timezone = params.timezone;
    }
  }

  try {
    const { data } = await client(setting.apiKey).put(`/posts/${postId}`, payload);
    const post = data?.post || data?.data || data;
    return {
      postId: post?._id || post?.id || postId,
      status:
        post?.status || (params.publishNow ? "publishing" : "scheduled"),
      raw: data
    };
  } catch (err: any) {
    const message = describeError(err);
    logger.error(
      `[Zernio] falha ao atualizar post ${postId} companyId=${setting.companyId}: ${message}`
    );
    throw new AppError(`[Zernio] ${message}`, err?.response?.status || 502);
  }
};

// Estado atual de um post no Zernio (usado para sincronizar o histórico local)
export const getPost = async (
  setting: CompanyChannelHubSetting,
  postId: string
): Promise<any | null> => {
  try {
    const { data } = await client(setting.apiKey).get(`/posts/${postId}`);
    return data?.post || data?.data || data || null;
  } catch (err: any) {
    logger.warn(
      `[Zernio] falha ao consultar post ${postId} companyId=${setting.companyId}: ${describeError(err)}`
    );
    return null;
  }
};

// Remove um post ainda não publicado (rascunho/agendado) no Zernio.
export const deletePost = async (
  setting: CompanyChannelHubSetting,
  postId: string
): Promise<void> => {
  try {
    await client(setting.apiKey).delete(`/posts/${postId}`);
  } catch (err: any) {
    const status = err?.response?.status;
    // 404 = já removido no Zernio: o histórico local segue sendo removido.
    if (status === 404) return;
    throw new AppError(`[Zernio] ${describeError(err)}`, status || 502);
  }
};

// Sobe um arquivo para o storage do Zernio e devolve a URL pública usada em
// mediaItems. O binário nunca passa pelo disco do backend (multer em memória).
export const uploadMedia = async (
  setting: CompanyChannelHubSetting,
  file: { buffer: Buffer; originalname: string; mimetype: string; size: number }
): Promise<{ url: string; type: string; name: string; size: number }> => {
  try {
    // Contrato do endpoint (SDKs oficiais do Zernio): filename (obrigatório),
    // contentType (obrigatório) e size (opcional, em bytes). Os nomes são
    // exatamente estes — fileName/fileSize fazem a validação recusar o corpo.
    const { data } = await client(setting.apiKey).post("/media/presign", {
      filename: file.originalname,
      contentType: file.mimetype,
      size: file.size
    });

    const uploadUrl = data?.uploadUrl || data?.upload_url;
    const publicUrl = data?.publicUrl || data?.public_url || data?.url;

    if (!uploadUrl || !publicUrl) {
      throw new Error("Zernio não retornou as URLs de upload da mídia.");
    }

    await axios.put(uploadUrl, file.buffer, {
      headers: { "Content-Type": file.mimetype },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: 120000
    });

    return {
      url: String(publicUrl),
      type: file.mimetype,
      name: file.originalname,
      size: file.size
    };
  } catch (err: any) {
    const message = describeError(err);
    logger.error(
      `[Zernio] falha no upload de mídia companyId=${setting.companyId}: ${message}`
    );
    throw new AppError(`[Zernio] ${message}`, err?.response?.status || 502);
  }
};
