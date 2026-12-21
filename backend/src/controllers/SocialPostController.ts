import { Request, Response } from "express";
import * as Yup from "yup";
import { Op } from "sequelize";
import AppError from "../errors/AppError";
import Company from "../models/Company";
import Plan from "../models/Plan";
import User from "../models/User";
import SocialPost, {
  SocialPostFormat,
  SocialPostMediaItem,
  SocialPostStatus,
  SocialPostTarget
} from "../models/SocialPost";
import CompanyChannelHubSetting from "../models/CompanyChannelHubSetting";
import {
  getCompanyHubSetting,
  getCompanyHubSettings,
  getAccountHubSetting,
  listAccounts
} from "../services/ChannelHubService/ZernioService";
import { getEnabledHubSetting } from "../services/ChannelHubService/GetEnabledHubSetting";
import {
  POST_PLATFORMS,
  createPost,
  updatePost as updateZernioPost,
  deletePost as deleteZernioPost,
  getPost,
  supportsFormat,
  uploadMedia
} from "../services/ChannelHubService/ZernioPostService";
import {
  AUTOMATION_PLATFORMS,
  createCommentAutomation,
  deleteCommentAutomation,
  type CommentAutomationInput
} from "../services/ChannelHubService/ZernioCommentAutomationService";
import { generateSocialPostContent } from "../services/SocialPostService/GenerateSocialPostContentService";
import { getCreditInfo } from "../services/AiCreditService/AiCreditService";
import logger from "../utils/logger";

// Módulo "Postagens": cria, agenda e acompanha publicações nas redes sociais
// conectadas pela empresa no hub Zernio (mesma API key do módulo Canais).
// O post é persistido localmente para histórico/auditoria e despachado ao
// Zernio, que cuida do agendamento e da entrega em cada plataforma.

const MAX_MEDIA_ITEMS = 10;
const SYNC_BATCH = 10;

// A regra de liberação (plano + chave ativa) vive em um único lugar, para
// Postagens e Análise nunca divergirem.
const getEnabledSetting = async (
  companyId: number, accountId?: string
): Promise<CompanyChannelHubSetting> => getEnabledHubSetting(companyId, accountId);

const mapAccounts = (accounts: any[]) =>
  accounts
    .map((account: any) => ({
      id: String(account._id || account.id || ""),
      platform: String(account.platform || "").toLowerCase(),
      username: account.username || account.name || "",
      avatarUrl: account.profileImageUrl || account.avatarUrl || null,
      status: account.status || "connected"
    }))
    .filter(account => account.id && account.platform);

// Só contas de plataformas que a API de posts do Zernio publica podem ser
// selecionadas (o hub também conecta WhatsApp, que não é rede de postagem).
const isPostablePlatform = (platform: string): boolean =>
  (POST_PLATFORMS as readonly string[]).includes(platform);

const POST_FORMATS: SocialPostFormat[] = ["post", "story", "reel", "carousel"];

const FORMAT_LABELS: Record<SocialPostFormat, string> = {
  post: "Publicação",
  story: "Story",
  reel: "Reels",
  carousel: "Carrossel"
};

const isImage = (item: SocialPostMediaItem) =>
  String(item.type || "").startsWith("image");
const isVideo = (item: SocialPostMediaItem) =>
  String(item.type || "").startsWith("video");

// Regras de mídia de cada formato. Barramos aqui para o usuário ver o motivo
// na tela, em vez de receber a recusa crua da API depois do envio.
const assertFormatMedia = (
  format: SocialPostFormat,
  media: SocialPostMediaItem[]
): void => {
  if (format === "story") {
    if (media.length !== 1) {
      throw new AppError("O Story aceita exatamente uma imagem ou vídeo.", 400);
    }
    return;
  }

  if (format === "reel") {
    if (media.length !== 1 || !isVideo(media[0])) {
      throw new AppError("O Reels precisa de exatamente um vídeo.", 400);
    }
    return;
  }

  if (format === "carousel") {
    if (media.length < 2) {
      throw new AppError("O carrossel precisa de pelo menos duas imagens.", 400);
    }
    if (media.length > MAX_MEDIA_ITEMS) {
      throw new AppError(
        `O carrossel aceita no máximo ${MAX_MEDIA_ITEMS} imagens.`,
        400
      );
    }
    if (!media.every(isImage)) {
      throw new AppError("O carrossel aceita somente imagens.", 400);
    }
  }
};

const assertFormatPlatforms = (
  format: SocialPostFormat,
  targets: SocialPostTarget[]
): void => {
  const unsupported = targets
    .filter(target => !supportsFormat(target.platform, format))
    .map(target => target.username || target.platform);

  if (unsupported.length) {
    throw new AppError(
      `${FORMAT_LABELS[format]} não é aceito por: ${unsupported.join(", ")}.`,
      400
    );
  }
};

const serializePost = (post: SocialPost) => ({
  id: post.id,
  content: post.content,
  mediaItems: post.mediaItems || [],
  targets: post.targets || [],
  status: post.status,
  contentFormat: post.contentFormat || "post",
  scheduledFor: post.scheduledFor,
  timezone: post.timezone,
  zernioPostId: post.zernioPostId,
  errorMessage: post.errorMessage,
  aiGenerated: post.aiGenerated,
  automation: (post.metadata as any)?.automation || null,
  createdAt: post.createdAt,
  updatedAt: post.updatedAt,
  user: (post as any).user
    ? { id: (post as any).user.id, name: (post as any).user.name }
    : null
});

// Leitura de um alvo (platforms[]) como o hub devolve. O accountId vem ora
// como string, ora como o objeto da conta — o contrato declara os dois —, e
// String() em cima do objeto daria "[object Object]", que nunca casaria com o
// alvo local.
const accountIdOf = (item: any): string =>
  String(
    item?.accountId?._id ||
      item?.accountId?.id ||
      item?.accountId ||
      item?.account_id ||
      ""
  );

// Id nativo do post na rede (media id do Instagram, por exemplo). O nome do
// campo no contrato é platformPostId; os outros ficam como reserva para
// respostas antigas.
const platformPostIdOf = (item: any): string | null => {
  const value =
    item?.platformPostId || item?.platform_post_id || item?.postId || null;
  return value ? String(value) : null;
};

// Traz do Zernio o estado atual dos posts ainda em trânsito (agendado ou
// publicando) — webhooks podem atrasar, então a listagem reconcilia.
const syncPendingPosts = async (
  setting: CompanyChannelHubSetting,
  posts: SocialPost[]
): Promise<void> => {
  const pending = posts
    .filter(
      post =>
        post.zernioPostId &&
        ["scheduled", "publishing"].includes(post.status)
    )
    .slice(0, SYNC_BATCH);

  await Promise.all(
    pending.map(async post => {
      try {
        const owner = post.targets?.[0]?.accountId ? await getAccountHubSetting(post.companyId, post.targets[0].accountId) : setting;
        const remote = await getPost(owner, String(post.zernioPostId));
        if (!remote) return;

        const remoteStatus = String(remote.status || "").toLowerCase();
        const statusMap: Record<string, SocialPostStatus> = {
          scheduled: "scheduled",
          pending: "scheduled",
          processing: "publishing",
          publishing: "publishing",
          published: "published",
          completed: "published",
          failed: "failed",
          error: "failed"
        };
        const nextStatus = statusMap[remoteStatus];
        if (!nextStatus || nextStatus === post.status) return;

        const remoteTargets = Array.isArray(remote.platforms)
          ? remote.platforms
          : [];
        const targets = (post.targets || []).map(target => {
          const match = remoteTargets.find(
            (item: any) => accountIdOf(item) === target.accountId
          );
          if (!match) return target;
          return {
            ...target,
            status: match.status || target.status,
            // É este id que amarra a automação de comentário ao post já no ar.
            externalId: platformPostIdOf(match) || target.externalId,
            error: match.error || match.errorMessage || null
          };
        });

        await post.update({
          status: nextStatus,
          targets,
          errorMessage:
            nextStatus === "failed"
              ? remote.error || remote.errorMessage || post.errorMessage
              : null
        });
      } catch (err: any) {
        logger.warn(
          `[Postagens] falha ao sincronizar post ${post.id}: ${err?.message}`
        );
      }
    })
  );
};

// Automação de comentário da publicação ("comenta AQUI que eu te mando").
// O hub configura uma automação por conta; nós criamos uma para cada conta da
// publicação que aceite o recurso e guardamos os ids no metadata do post, para
// a tela mostrar o selo e para a exclusão do post levar a automação junto.
const isAutomationPlatform = (platform: string): boolean =>
  (AUTOMATION_PLATFORMS as readonly string[]).includes(platform);

interface PostAutomationInput {
  enabled?: boolean;
  keywords?: string[];
  matchMode?: "exact" | "contains" | "word";
  dmMessage?: string;
  commentReply?: string | null;
  buttons?: { title: string; url: string }[];
  dmDelaySeconds?: number | null;
  alsoMatchInDms?: boolean;
  typoTolerance?: boolean;
}

const attachPostAutomation = async (
  setting: CompanyChannelHubSetting,
  post: SocialPost,
  zernioPostId: string | null,
  targets: SocialPostTarget[],
  input: PostAutomationInput,
  // Id da mídia na rede, por conta, quando a publicação já está no ar. Ver
  // resolvePlatformPostIds: é por ele que o hub amarra a automação a um post
  // que já existe no Instagram/Facebook.
  platformPostIds: Record<string, string> = {}
): Promise<{ created: any[]; failed: string[] }> => {
  const dmMessage = String(input.dmMessage || "").trim();
  if (!dmMessage) {
    throw new AppError("Escreva a mensagem que a automação vai enviar.", 400);
  }

  const eligible = targets.filter(target => isAutomationPlatform(target.platform));
  if (!eligible.length) {
    throw new AppError(
      "A automação por comentário funciona em contas do Instagram e do Facebook. Selecione uma dessas contas ou desligue a automação.",
      400
    );
  }

  const label =
    (post.content || "").trim().slice(0, 60) ||
    `Publicação ${post.id}`;

  const created: any[] = [];
  const failed: string[] = [];

  for (const target of eligible) {
    const platformPostId = platformPostIds[target.accountId] || null;

    if (!platformPostId && !zernioPostId) {
      failed.push(
        `${target.username || target.platform}: não foi possível identificar a publicação nessa conta.`
      );
      // eslint-disable-next-line no-continue
      continue;
    }

    const payload: CommentAutomationInput = {
      accountId: target.accountId,
      name: `Post ${post.id} — ${label}`,
      trigger: "comment",
      // Publicação já no ar entra por platformPostId (o id da mídia na rede).
      // Publicação que ainda vai sair entra por postId, o id no hub: a
      // automação fica pendente e se arma sozinha quando o post publica.
      // Mandar os dois é recusado pela API.
      ...(platformPostId ? { platformPostId } : { postId: zernioPostId }),
      postTitle: label,
      keywords: input.keywords,
      matchMode: input.matchMode || "contains",
      typoTolerance: input.typoTolerance,
      dmMessage,
      commentReply: input.commentReply,
      buttons: (input.buttons || []).map(button => ({
        type: "url" as const,
        title: button.title,
        url: button.url
      })),
      dmDelaySeconds: input.dmDelaySeconds,
      alsoMatchInDms: input.alsoMatchInDms
    };

    try {
      // eslint-disable-next-line no-await-in-loop
      const automation = await createCommentAutomation(setting, payload);
      created.push({
        id: automation?.id || automation?._id || null,
        accountId: target.accountId,
        platform: target.platform,
        username: target.username || null
      });
    } catch (err: any) {
      failed.push(`${target.username || target.platform}: ${err?.message || "falha"}`);
      logger.error(
        `[Postagens] falha ao criar automação do post ${post.id} conta=${target.accountId}: ${err?.message}`
      );
    }
  }

  await post.update({
    metadata: {
      ...((post.metadata as any) || {}),
      automation: {
        enabled: created.length > 0,
        keywords: (input.keywords || []).filter(Boolean),
        matchMode: input.matchMode || "contains",
        dmMessage,
        commentReply: input.commentReply || null,
        buttons: input.buttons || [],
        accounts: created,
        // A publicação não é desfeita por causa da automação: o post já está
        // no ar. O que falhou fica registrado para a tela avisar.
        failures: failed
      }
    }
  });

  return { created, failed };
};

// Contexto da tela: contas conectadas aptas a postar e saldo de créditos de IA
export const context = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan" }]
  });
  const planEnabled = Boolean((company as any)?.plan?.useApiCanais);
  const setting = planEnabled ? await getCompanyHubSetting(companyId) : null;

  if (!planEnabled || !setting || !setting.active) {
    return res.json({
      enabled: false,
      accounts: [],
      platforms: POST_PLATFORMS,
      formats: POST_FORMATS,
      creditInfo: null
    });
  }

  const settings = await getCompanyHubSettings(companyId);
  const accounts = mapAccounts((await Promise.all(settings.map(item => listAccounts(item)))).flat()).filter(account =>
    isPostablePlatform(account.platform)
  );

  const creditInfo = await getCreditInfo(companyId).catch(() => null);

  return res.json({
    enabled: true,
    accounts,
    platforms: POST_PLATFORMS,
    formats: POST_FORMATS,
    creditInfo
  });
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const {
    status,
    searchParam,
    pageNumber = "1",
    from,
    to
  } = req.query as Record<string, string>;

  // O calendário pede um intervalo inteiro (mês ou semana) de uma vez, em vez
  // de paginar: o limite maior cobre a janela sem obrigar o usuário a rolar.
  const isRangeQuery = Boolean(from && to);
  const limit = isRangeQuery ? 500 : 20;
  const page = Math.max(1, Number(pageNumber) || 1);
  const offset = isRangeQuery ? 0 : limit * (page - 1);

  const where: any = { companyId };
  if (status && status !== "all") where.status = status;
  if (searchParam && searchParam.trim()) {
    where.content = { [Op.iLike]: `%${searchParam.trim()}%` };
  }

  if (isRangeQuery) {
    const range = { [Op.gte]: new Date(from), [Op.lte]: new Date(to) };
    // A publicação entra no dia em que foi agendada; sem agendamento (rascunho
    // ou envio imediato), vale a data de criação.
    where[Op.or] = [{ scheduledFor: range }, { scheduledFor: null, createdAt: range }];
  }

  const { count, rows } = await SocialPost.findAndCountAll({
    where,
    include: [{ model: User, as: "user", attributes: ["id", "name"] }],
    order: isRangeQuery
      ? [["scheduledFor", "ASC"], ["createdAt", "ASC"]]
      : [["createdAt", "DESC"]],
    limit,
    offset
  });

  const setting = await getCompanyHubSetting(companyId);
  if (setting && setting.active) {
    await syncPendingPosts(setting, rows);
  }

  return res.json({
    posts: rows.map(serializePost),
    count,
    hasMore: count > offset + rows.length
  });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const userId = Number(req.user.id);

  const schema = Yup.object().shape({
    content: Yup.string().max(20000),
    publishMode: Yup.string()
      .oneOf(["now", "schedule", "draft"])
      .required("Informe o modo de publicação."),
    contentFormat: Yup.string().oneOf(POST_FORMATS)
  });

  try {
    await schema.validate(req.body);
  } catch (err: any) {
    throw new AppError(err.message, 400);
  }

  const {
    content = "",
    mediaItems = [],
    targets = [],
    publishMode,
    contentFormat = "post",
    scheduledFor = null,
    timezone = null,
    aiGenerated = false,
    automation = null
  } = req.body as {
    content?: string;
    mediaItems?: SocialPostMediaItem[];
    targets?: SocialPostTarget[];
    publishMode: "now" | "schedule" | "draft";
    contentFormat?: SocialPostFormat;
    scheduledFor?: string | null;
    timezone?: string | null;
    aiGenerated?: boolean;
    automation?: PostAutomationInput | null;
  };

  const format: SocialPostFormat = POST_FORMATS.includes(contentFormat)
    ? contentFormat
    : "post";

  const cleanMedia = (Array.isArray(mediaItems) ? mediaItems : [])
    .filter(item => item && item.url)
    .slice(0, MAX_MEDIA_ITEMS);

  if (!content.trim() && cleanMedia.length === 0) {
    throw new AppError("Escreva um texto ou adicione uma mídia.", 400);
  }

  // Rascunho fica só no histórico local — nada é enviado ao Zernio.
  if (publishMode === "draft") {
    const draft = await SocialPost.create({
      companyId,
      userId,
      content,
      mediaItems: cleanMedia,
      targets: Array.isArray(targets) ? targets : [],
      status: "draft",
      contentFormat: format,
      scheduledFor: scheduledFor ? new Date(scheduledFor) : null,
      timezone,
      aiGenerated: Boolean(aiGenerated)
    } as any);

    return res.status(201).json(serializePost(draft));
  }

  const setting = await getEnabledSetting(companyId, String(targets?.[0]?.accountId || "") || undefined);
  const accounts = mapAccounts(await listAccounts(setting));

  const cleanTargets: SocialPostTarget[] = (Array.isArray(targets) ? targets : [])
    .map(target => {
      const account = accounts.find(
        item => item.id === String(target?.accountId || "")
      );
      if (!account) return null;
      if (!isPostablePlatform(account.platform)) return null;
      return {
        platform: account.platform,
        accountId: account.id,
        username: account.username,
        status: "pending" as const,
        externalId: null,
        error: null
      };
    })
    .filter(Boolean) as SocialPostTarget[];

  if (cleanTargets.length !== targets.length) throw new AppError("Selecione contas da mesma configuração Zernio para cada publicação.", 400);
  if (cleanTargets.length === 0) {
    throw new AppError(
      "Selecione ao menos uma conta conectada para publicar.",
      400
    );
  }

  // Story/Reels/carrossel têm exigências de mídia e de plataforma próprias.
  if (format !== "post") {
    assertFormatPlatforms(format, cleanTargets);
    assertFormatMedia(format, cleanMedia);
  }

  if (publishMode === "schedule") {
    if (!scheduledFor) {
      throw new AppError("Informe a data e a hora do agendamento.", 400);
    }
    if (new Date(scheduledFor).getTime() <= Date.now()) {
      throw new AppError("O agendamento precisa ser no futuro.", 400);
    }
  }

  const post = await SocialPost.create({
    companyId,
    userId,
    content,
    mediaItems: cleanMedia,
    targets: cleanTargets,
    status: publishMode === "now" ? "publishing" : "scheduled",
    contentFormat: format,
    scheduledFor: publishMode === "schedule" ? new Date(scheduledFor) : null,
    timezone,
    aiGenerated: Boolean(aiGenerated)
  } as any);

  try {
    const result = await createPost(setting, {
      content,
      targets: cleanTargets.map(target => ({
        platform: target.platform,
        accountId: target.accountId
      })),
      mediaUrls: cleanMedia.map(item => item.url),
      format,
      scheduledFor: publishMode === "schedule" ? scheduledFor : null,
      timezone,
      publishNow: publishMode === "now"
    });

    await post.update({
      zernioPostId: result.postId,
      status: publishMode === "now" ? "publishing" : "scheduled",
      errorMessage: null
    });

    // A automação vem depois da publicação de propósito: ela precisa do id do
    // post no hub. Se falhar, o post permanece — o erro é devolvido ao usuário
    // para ele reconfigurar a automação, não para desfazer o que já foi ao ar.
    if (automation?.enabled && result.postId) {
      await attachPostAutomation(
        setting,
        post,
        String(result.postId),
        cleanTargets,
        automation
      );
    }
  } catch (err: any) {
    await post.update({
      status: "failed",
      errorMessage: err?.message || "Falha ao enviar a publicação."
    });
    throw err;
  }

  return res.status(201).json(serializePost(post));
};

// Toda publicação é editável; o que muda é o alcance.
//
// "full": o post ainda não foi ao ar, então texto, mídia, contas, formato,
// agendamento e automação são reescritos.
//
// "automation": o post já está no ar (ou saindo). O conteúdo não volta atrás —
// a Meta não reescreve publicação do Instagram e o endpoint de edição de
// publicado do Zernio não cobre essa rede —, mas a automação de comentário não
// vive dentro do post: é um registro separado no hub, amarrado à publicação
// pelo id da mídia na rede. Ela continua editável depois de publicado, e é
// justamente aí que mais se mexe nela: trocar o link do material, acrescentar
// palavra-chave, corrigir a mensagem do direct.
const CONTENT_EDITABLE_STATUSES = ["draft", "scheduled", "failed", "cancelled"];

export type PostEditScope = "full" | "automation";

const editScopeOf = (status: string): PostEditScope =>
  CONTENT_EDITABLE_STATUSES.includes(status) ? "full" : "automation";

// Id da mídia na rede, por conta. É assim que o hub amarra uma automação a um
// post que já está publicado (platformPostId), em vez do id do post no hub.
//
// O valor chega pela sincronização da listagem; quando ainda não chegou,
// consultamos o hub uma vez e guardamos no alvo, para não repetir a consulta a
// cada edição da automação.
const resolvePlatformPostIds = async (
  setting: CompanyChannelHubSetting,
  post: SocialPost
): Promise<Record<string, string>> => {
  const targets = post.targets || [];
  const map: Record<string, string> = {};

  targets.forEach(target => {
    if (target.externalId) map[target.accountId] = String(target.externalId);
  });

  const missing = targets.filter(target => !map[target.accountId]);
  if (!missing.length || !post.zernioPostId) return map;

  const remote = await getPost(setting, String(post.zernioPostId));
  const remoteTargets = Array.isArray(remote?.platforms) ? remote.platforms : [];
  if (!remoteTargets.length) return map;

  let changed = false;
  const updated = targets.map(target => {
    if (map[target.accountId]) return target;

    const match = remoteTargets.find(
      (item: any) => accountIdOf(item) === target.accountId
    );
    const platformPostId = match ? platformPostIdOf(match) : null;
    if (!platformPostId) return target;

    map[target.accountId] = platformPostId;
    changed = true;
    return { ...target, externalId: platformPostId };
  });

  if (changed) {
    await post.update({ targets: updated } as any);
  }

  return map;
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const post = await SocialPost.findOne({
    where: { id: req.params.id, companyId },
    include: [{ model: User, as: "user", attributes: ["id", "name"] }]
  });

  if (!post) {
    throw new AppError("Publicação não encontrada.", 404);
  }

  return res.json({
    ...serializePost(post),
    editable: true,
    editScope: editScopeOf(post.status)
  });
};

// Edição de uma publicação que já está no ar: só a automação muda.
//
// As automações são refeitas, não atualizadas em cima: o usuário pode ter
// mudado palavra-chave, mensagem e botões de uma vez, e cada automação do hub
// pertence a uma conta. Refazer mantém o conjunto coerente com as contas da
// publicação.
const updatePostAutomationOnly = async (
  res: Response,
  companyId: number,
  post: SocialPost,
  automation: PostAutomationInput | null
): Promise<Response> => {
  const setting = await getEnabledSetting(companyId, post.targets?.[0]?.accountId);

  const existingAutomation: any[] =
    (post.metadata as any)?.automation?.accounts || [];

  await Promise.all(
    existingAutomation
      .filter(item => item?.id)
      .map(item =>
        deleteCommentAutomation(setting, String(item.id)).catch(err =>
          logger.warn(
            `[Postagens] falha ao remover automação ${item.id}: ${err?.message}`
          )
        )
      )
  );

  await post.update({
    metadata: { ...((post.metadata as any) || {}), automation: null }
  } as any);

  // Desligar a automação é uma edição legítima: as antigas já saíram acima e
  // a publicação continua no ar, intocada.
  if (!automation?.enabled) {
    return res.json({ ...serializePost(post), editScope: "automation" });
  }

  const platformPostIds = await resolvePlatformPostIds(setting, post);

  const { created, failed } = await attachPostAutomation(
    setting,
    post,
    post.zernioPostId ? String(post.zernioPostId) : null,
    post.targets || [],
    automation,
    platformPostIds
  );

  // Na criação, uma automação que falha não desfaz a publicação, que já foi ao
  // ar. Aqui a automação é a única coisa que o usuário veio fazer: se nenhuma
  // foi criada, ele precisa saber, senão fecharia a tela achando que gravou.
  if (!created.length) {
    throw new AppError(
      failed.length
        ? `Não foi possível salvar a automação. ${failed.join("; ")}`
        : "Não foi possível salvar a automação nesta publicação.",
      502
    );
  }

  return res.json({ ...serializePost(post), editScope: "automation" });
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { id } = req.params;

  const post = await SocialPost.findOne({ where: { id, companyId } });
  if (!post) {
    throw new AppError("Publicação não encontrada.", 404);
  }

  // Publicação no ar entra por outro caminho: nada do conteúdo é validado nem
  // reenviado ao hub, só a automação é refeita.
  if (editScopeOf(post.status) === "automation") {
    return updatePostAutomationOnly(
      res,
      companyId,
      post,
      (req.body?.automation as PostAutomationInput | null) || null
    );
  }

  const schema = Yup.object().shape({
    content: Yup.string().max(20000),
    publishMode: Yup.string()
      .oneOf(["now", "schedule", "draft"])
      .required("Informe o modo de publicação."),
    contentFormat: Yup.string().oneOf(POST_FORMATS)
  });

  try {
    await schema.validate(req.body);
  } catch (err: any) {
    throw new AppError(err.message, 400);
  }

  const {
    content = "",
    mediaItems = [],
    targets = [],
    publishMode,
    contentFormat = "post",
    scheduledFor = null,
    timezone = null,
    automation = null
  } = req.body as {
    content?: string;
    mediaItems?: SocialPostMediaItem[];
    targets?: SocialPostTarget[];
    publishMode: "now" | "schedule" | "draft";
    contentFormat?: SocialPostFormat;
    scheduledFor?: string | null;
    timezone?: string | null;
    automation?: PostAutomationInput | null;
  };

  const format: SocialPostFormat = POST_FORMATS.includes(contentFormat)
    ? contentFormat
    : "post";

  const cleanMedia = (Array.isArray(mediaItems) ? mediaItems : [])
    .filter(item => item && item.url)
    .slice(0, MAX_MEDIA_ITEMS);

  if (!content.trim() && cleanMedia.length === 0) {
    throw new AppError("Escreva um texto ou adicione uma mídia.", 400);
  }

  const setting = await getEnabledSetting(companyId, String(targets?.[0]?.accountId || "") || undefined);
  const accounts = mapAccounts(await listAccounts(setting));

  const cleanTargets: SocialPostTarget[] = (Array.isArray(targets) ? targets : [])
    .map(target => {
      const account = accounts.find(
        item => item.id === String(target?.accountId || "")
      );
      if (!account) return null;
      if (!isPostablePlatform(account.platform)) return null;
      return {
        platform: account.platform,
        accountId: account.id,
        username: account.username,
        status: "pending" as const,
        externalId: null,
        error: null
      };
    })
    .filter(Boolean) as SocialPostTarget[];

  if (publishMode !== "draft" && cleanTargets.length !== targets.length) throw new AppError("Selecione contas da mesma configuração Zernio para cada publicação.", 400);
  if (publishMode !== "draft" && cleanTargets.length === 0) {
    throw new AppError(
      "Selecione ao menos uma conta conectada para publicar.",
      400
    );
  }

  if (format !== "post" && cleanTargets.length) {
    assertFormatPlatforms(format, cleanTargets);
    assertFormatMedia(format, cleanMedia);
  }

  if (publishMode === "schedule") {
    if (!scheduledFor) {
      throw new AppError("Informe a data e a hora do agendamento.", 400);
    }
    if (new Date(scheduledFor).getTime() <= Date.now()) {
      throw new AppError("O agendamento precisa ser no futuro.", 400);
    }
  }

  // As automações do hub são refeitas do zero a cada edição. Elas apontam para
  // contas específicas, e o usuário pode ter trocado as contas da publicação:
  // atualizar em cima deixaria automação órfã ligada a uma conta que saiu.
  const existingAutomation: any[] =
    (post.metadata as any)?.automation?.accounts || [];

  if (post.zernioPostId && post.targets?.[0]?.accountId) {
    const owner = await getAccountHubSetting(companyId, post.targets[0].accountId);
    if (owner.id !== setting.id) throw new AppError("As contas de uma publicação existente devem usar a configuração Zernio original. Crie outra publicação para outra chave.", 400);
  }
  const previousMode = post.status;

  await post.update({
    content,
    mediaItems: cleanMedia,
    targets: cleanTargets,
    contentFormat: format,
    scheduledFor: publishMode === "schedule" ? new Date(scheduledFor) : null,
    timezone,
    errorMessage: null
  } as any);

  // Rascunho continua só no histórico local: nada vai para o hub enquanto o
  // usuário não escolher publicar ou agendar.
  if (publishMode === "draft") {
    await Promise.all(
      existingAutomation
        .filter(item => item?.id)
        .map(item =>
          deleteCommentAutomation(setting, String(item.id)).catch(err =>
            logger.warn(
              `[Postagens] falha ao remover automação ${item.id}: ${err?.message}`
            )
          )
        )
    );

    if (post.zernioPostId) {
      await deleteZernioPost(setting, post.zernioPostId).catch(err =>
        logger.warn(
          `[Postagens] falha ao remover post no hub ${post.zernioPostId}: ${err?.message}`
        )
      );
    }

    await post.update({
      status: "draft",
      zernioPostId: null,
      metadata: { ...((post.metadata as any) || {}), automation: null }
    } as any);

    return res.json(serializePost(post));
  }

  try {
    await Promise.all(
      existingAutomation
        .filter(item => item?.id)
        .map(item =>
          deleteCommentAutomation(setting, String(item.id)).catch(err =>
            logger.warn(
              `[Postagens] falha ao remover automação ${item.id}: ${err?.message}`
            )
          )
        )
    );
    await post.update({
      metadata: { ...((post.metadata as any) || {}), automation: null }
    } as any);

    // Rascunho promovido não existe no hub ainda: nesse caso é criação.
    const result = post.zernioPostId
      ? await updateZernioPost(setting, post.zernioPostId, {
          content,
          targets: cleanTargets.map(target => ({
            platform: target.platform,
            accountId: target.accountId
          })),
          mediaUrls: cleanMedia.map(item => item.url),
          format,
          scheduledFor: publishMode === "schedule" ? scheduledFor : null,
          timezone,
          publishNow: publishMode === "now"
        })
      : await createPost(setting, {
          content,
          targets: cleanTargets.map(target => ({
            platform: target.platform,
            accountId: target.accountId
          })),
          mediaUrls: cleanMedia.map(item => item.url),
          format,
          scheduledFor: publishMode === "schedule" ? scheduledFor : null,
          timezone,
          publishNow: publishMode === "now"
        });

    await post.update({
      zernioPostId: result.postId,
      status: publishMode === "now" ? "publishing" : "scheduled",
      errorMessage: null
    } as any);

    if (automation?.enabled && result.postId) {
      await attachPostAutomation(
        setting,
        post,
        String(result.postId),
        cleanTargets,
        automation
      );
    }
  } catch (err: any) {
    // O registro local já guarda o texto novo. Voltar o status para o que era
    // evita a publicação aparecer como agendada quando o hub recusou a edição.
    await post.update({
      status: previousMode === "draft" ? "draft" : "failed",
      errorMessage: err?.message || "Falha ao atualizar a publicação."
    } as any);
    throw err;
  }

  return res.json(serializePost(post));
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { id } = req.params;

  const post = await SocialPost.findOne({ where: { id, companyId } });
  if (!post) {
    throw new AppError("Publicação não encontrada.", 404);
  }

  const automationAccounts: any[] =
    (post.metadata as any)?.automation?.accounts || [];

  if ((post.zernioPostId && post.status !== "published") || automationAccounts.length) {
    const setting = post.targets?.[0]?.accountId ? await getAccountHubSetting(companyId, post.targets[0].accountId) : await getCompanyHubSetting(companyId);
    if (setting && setting.active) {
      // A automação vive no hub e sobreviveria ao post apagado aqui, ficando
      // ativa para sempre num post que o usuário já considerou removido.
      await Promise.all(
        automationAccounts
          .filter(item => item?.id)
          .map(item =>
            deleteCommentAutomation(setting, String(item.id)).catch(err =>
              logger.warn(
                `[Postagens] falha ao remover automação ${item.id}: ${err?.message}`
              )
            )
          )
      );

      if (post.zernioPostId && post.status !== "published") {
        await deleteZernioPost(setting, post.zernioPostId);
      }
    }
  }

  await post.destroy();
  return res.status(200).json({ ok: true });
};

export const media = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const setting = await getEnabledSetting(companyId);

  const file = (req as any).file;
  if (!file) {
    throw new AppError("Nenhum arquivo enviado.", 400);
  }

  const uploaded = await uploadMedia(setting, {
    buffer: file.buffer,
    originalname: file.originalname,
    mimetype: file.mimetype,
    size: file.size
  });

  return res.json(uploaded);
};

export const generate = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { prompt, platforms, tone, currentContent } = req.body as {
    prompt: string;
    platforms?: string[];
    tone?: string;
    currentContent?: string;
  };

  const result = await generateSocialPostContent({
    companyId,
    prompt,
    platforms: Array.isArray(platforms) ? platforms : [],
    tone,
    currentContent
  });

  return res.json(result);
};
