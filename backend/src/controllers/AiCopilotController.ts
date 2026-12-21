import { Request, Response } from "express";
import { Op } from "sequelize";
import fs from "fs";
import os from "os";
import path from "path";
import AiCopilotConversation from "../models/AiCopilotConversation";
import AiCopilotFolder from "../models/AiCopilotFolder";
import AiCopilotMessage from "../models/AiCopilotMessage";
import sequelize from "../database";
import AppError from "../errors/AppError";
import AiCopilotChatService from "../services/AiCopilotService/AiCopilotChatService";
import { COPILOT_AGENTS, normalizeAgentKeys } from "../services/AiCopilotService/AiCopilotAgents";
import {
  listMemories,
  deleteMemory
} from "../services/AiCopilotService/AiCopilotMemoryService";
import { listConversationActions } from "../services/AiCopilotService/AiCopilotActionService";
import Setting from "../models/Setting";
import { upsertCompanyAiSetting } from "../services/AIProviderService/AIProviderService";
import {
  getCompanyAiSettings,
  getProviderDisplayName
} from "../services/AIProviderService/AIProviderService";

export const speakReply = async (req: Request, res: Response): Promise<Response> => {
  const text = String(req.body?.text || "").trim();
  if (!text) throw new AppError("Informe uma resposta para gerar voz.", 400);
  if (text.length > 1200) throw new AppError("A resposta pode ter até 1.200 caracteres por geração.", 400);

  const { getCategoryAiChain } = await import("../services/AIProviderService/AIProviderService");
  const chain = await getCategoryAiChain("audio");
  if (!chain.length) throw new AppError("A cadeia global de IA de Áudio não está configurada.", 503);
  const { synthesizeSpeech } = await import("../services/AIProviderService/AiSpeechService");
  const result = await synthesizeSpeech({ text, companyId: Number(req.user.companyId), chain, timeoutMs: 60000 });

  res.setHeader("Content-Type", result.contentType || "audio/mpeg");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-AI-Provider", result.resolvedProvider);
  res.setHeader("X-AI-Model", result.model || "");
  return res.status(200).send(result.audio);
};

export const credits = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  try {
    const info = await getCompanyAiSettings(companyId);
    return res.status(200).json({
      ...info.creditInfo,
      usageMode: info.usageMode,
      preferredProvider: info.preferredProvider,
      planInfo: info.planInfo
    });
  } catch {
    return res.status(500).json({ error: "Erro ao consultar créditos" });
  }
};

export const listConversations = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;

  const conversations = await AiCopilotConversation.findAll({
    where: { companyId, userId: Number(userId) },
    attributes: [
      "id",
      "title",
      "agentKey",
      "agentKeys",
      "isPinned",
      "isArchived",
      "folderId",
      "createdAt",
      "updatedAt"
    ],
    order: [
      ["isPinned", "DESC"],
      ["updatedAt", "DESC"]
    ],
    limit: 200
  });

  return res.status(200).json(conversations);
};

export const listAgents = async (_req: Request, res: Response): Promise<Response> => {
  return res.status(200).json(
    COPILOT_AGENTS.map(agent => ({
      key: agent.key,
      name: agent.name,
      description: agent.description
    }))
  );
};

export const showSettings = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const setting = await Setting.findOne({
    where: { companyId, key: "copilotAutoApprove" }
  }).catch(() => null);

  return res.status(200).json({ autoApprove: setting?.value === "enabled" });
};

export const updateSettings = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, profile } = req.user;

  if (profile !== "admin" && profile !== "super") {
    throw new AppError("Apenas administradores podem alterar o modo autônomo.", 403);
  }

  const autoApprove = Boolean(req.body?.autoApprove);
  await upsertCompanyAiSetting(
    companyId,
    "copilotAutoApprove",
    autoApprove ? "enabled" : "disabled"
  );

  return res.status(200).json({ autoApprove });
};

export const memories = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  // Sem agentKey: todas as memórias da empresa (a tela agrupa por agente).
  // Com agentKey: memória da empresa + memórias daquele agente.
  const agentKey = typeof req.query.agentKey === "string" ? req.query.agentKey : null;
  const items = await listMemories(companyId, 200, agentKey);
  return res.status(200).json(items);
};

export const removeMemory = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const memoryId = parseInt(req.params.memoryId, 10);

  const removed = await deleteMemory(companyId, memoryId);
  if (!removed) {
    throw new AppError("Memória não encontrada", 404);
  }
  return res.status(200).json({ success: true });
};

export const listMessages = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const conversationId = parseInt(req.params.conversationId, 10);

  const conversation = await AiCopilotConversation.findOne({
    where: { id: conversationId, companyId, userId: Number(userId) }
  });

  if (!conversation) {
    throw new AppError("Conversa não encontrada", 404);
  }

  const messages = await AiCopilotMessage.findAll({
    where: { conversationId },
    attributes: ["id", "role", "content", "toolCalls", "agentKey", "createdAt"],
    order: [["id", "ASC"]],
    limit: 200
  });

  const actions = await listConversationActions(companyId, conversationId).catch(() => []);

  return res.status(200).json({ conversation, messages, actions });
};

export const removeConversation = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const conversationId = parseInt(req.params.conversationId, 10);

  const conversation = await AiCopilotConversation.findOne({
    where: { id: conversationId, companyId, userId: Number(userId) }
  });

  if (!conversation) {
    throw new AppError("Conversa não encontrada", 404);
  }

  await AiCopilotMessage.destroy({ where: { conversationId } });
  await conversation.destroy();

  return res.status(200).json({ success: true });
};

// ---------------------------------------------------------------------------
// Organização da lista de conversas: fixar, renomear, arquivar e pastas.
// Ações em massa e gerenciamento de pastas são exclusivos do admin da empresa.
// ---------------------------------------------------------------------------

const assertCompanyAdmin = (req: Request) => {
  const profile = req.user?.profile;
  if (profile !== "admin" && profile !== "super" && !(req.user as any)?.super) {
    throw new AppError(
      "Apenas administradores da empresa podem executar esta ação.",
      403
    );
  }
};

const parseIdParam = (value: string, label: string): number => {
  const id = parseInt(String(value), 10);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AppError(`${label} inválido.`, 400);
  }
  return id;
};

// O ILIKE trata % e _ como curingas; escapar evita falso "já existe".
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const parseConversationIds = (value: unknown): number[] =>
  Array.isArray(value)
    ? Array.from(
        new Set(
          value
            .map(item => parseInt(String(item), 10))
            .filter(item => Number.isSafeInteger(item) && item > 0)
        )
      )
    : [];

export const updateConversation = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const conversationId = parseIdParam(
    req.params.conversationId,
    "Conversa"
  );

  const conversation = await AiCopilotConversation.findOne({
    where: { id: conversationId, companyId, userId: Number(userId) }
  });

  if (!conversation) {
    throw new AppError("Conversa não encontrada", 404);
  }

  const patch: any = {};

  if (typeof req.body?.title === "string") {
    // A conversa do Canal do Copiloto é localizada pelo título
    // ("Canal: <id>"). Renomear quebraria a continuidade do histórico.
    if (/^Canal: /.test(String(conversation.title || ""))) {
      throw new AppError(
        "Esta conversa é do Canal do Copiloto e não pode ser renomeada.",
        400
      );
    }
    const title = req.body.title.trim().slice(0, 120);
    if (!title) {
      throw new AppError("Informe um nome para a conversa.", 400);
    }
    patch.title = title;
  }

  if (typeof req.body?.isPinned === "boolean") {
    patch.isPinned = req.body.isPinned;
  }

  if (typeof req.body?.isArchived === "boolean") {
    patch.isArchived = req.body.isArchived;
  }

  if (Object.prototype.hasOwnProperty.call(req.body || {}, "folderId")) {
    const raw = req.body.folderId;
    if (raw === null || raw === "" || raw === "none") {
      patch.folderId = null;
    } else {
      const folderId = parseIdParam(String(raw), "Pasta");
      const folder = await AiCopilotFolder.findOne({
        where: { id: folderId, companyId }
      });
      if (!folder) {
        throw new AppError("Pasta não encontrada.", 404);
      }
      patch.folderId = folder.id;
    }
  }

  if (!Object.keys(patch).length) {
    throw new AppError("Nada para atualizar.", 400);
  }

  await conversation.update(patch, { silent: true });

  return res.status(200).json({
    id: conversation.id,
    title: conversation.title,
    isPinned: conversation.isPinned,
    isArchived: conversation.isArchived,
    folderId: conversation.folderId,
    updatedAt: conversation.updatedAt
  });
};

export const bulkConversations = async (
  req: Request,
  res: Response
): Promise<Response> => {
  assertCompanyAdmin(req);

  const { companyId, id: userId } = req.user;
  const action = String(req.body?.action || "");
  const conversationIds = parseConversationIds(req.body?.conversationIds);

  if (!conversationIds.length) {
    throw new AppError("Selecione ao menos uma conversa.", 400);
  }

  if (conversationIds.length > 200) {
    throw new AppError("Selecione no máximo 200 conversas por vez.", 400);
  }

  // O admin só alcança as próprias conversas (a lista é por usuário), o que
  // também evita que um id de outra empresa entre na operação.
  const conversations = await AiCopilotConversation.findAll({
    where: {
      id: { [Op.in]: conversationIds },
      companyId,
      userId: Number(userId)
    },
    attributes: ["id"]
  });

  const ids = conversations.map(conversation => conversation.id);
  if (!ids.length) {
    throw new AppError("Conversa não encontrada", 404);
  }

  switch (action) {
    case "delete":
      // Transação + cascade: se a exclusão das conversas falhar, as mensagens
      // não ficam órfãs pela metade.
      await sequelize.transaction(async transaction => {
        await AiCopilotMessage.destroy({
          where: { conversationId: { [Op.in]: ids } },
          transaction
        });
        await AiCopilotConversation.destroy({
          where: { id: { [Op.in]: ids } },
          transaction
        });
      });
      break;
    case "archive":
      await AiCopilotConversation.update(
        { isArchived: true } as any,
        { where: { id: { [Op.in]: ids } }, silent: true }
      );
      break;
    case "unarchive":
      await AiCopilotConversation.update(
        { isArchived: false } as any,
        { where: { id: { [Op.in]: ids } }, silent: true }
      );
      break;
    case "pin":
      await AiCopilotConversation.update(
        { isPinned: true } as any,
        { where: { id: { [Op.in]: ids } }, silent: true }
      );
      break;
    case "unpin":
      await AiCopilotConversation.update(
        { isPinned: false } as any,
        { where: { id: { [Op.in]: ids } }, silent: true }
      );
      break;
    case "move": {
      let folderId: number | null = null;
      const raw = req.body?.folderId;
      if (!(raw === null || raw === "" || raw === "none" || raw === undefined)) {
        const parsed = parseIdParam(String(raw), "Pasta");
        const folder = await AiCopilotFolder.findOne({
          where: { id: parsed, companyId }
        });
        if (!folder) {
          throw new AppError("Pasta não encontrada.", 404);
        }
        folderId = folder.id;
      }
      await AiCopilotConversation.update(
        { folderId } as any,
        { where: { id: { [Op.in]: ids } }, silent: true }
      );
      break;
    }
    default:
      throw new AppError("Ação inválida.", 400);
  }

  return res.status(200).json({ success: true, affected: ids.length });
};

export const listFolders = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;

  const folders = await AiCopilotFolder.findAll({
    where: { companyId },
    attributes: ["id", "name", "sortOrder", "createdAt"],
    order: [
      ["sortOrder", "ASC"],
      ["name", "ASC"]
    ]
  });

  return res.status(200).json(folders);
};

export const createFolder = async (
  req: Request,
  res: Response
): Promise<Response> => {
  assertCompanyAdmin(req);

  const { companyId, id: userId } = req.user;
  const name = String(req.body?.name || "").trim().slice(0, 80);

  if (!name) {
    throw new AppError("Informe um nome para a pasta.", 400);
  }

  const existing = await AiCopilotFolder.findOne({
    where: { companyId, name: { [Op.iLike]: escapeLike(name) } }
  });
  if (existing) {
    throw new AppError("Já existe uma pasta com esse nome.", 409);
  }

  try {
    const folder = await AiCopilotFolder.create({
      companyId,
      userId: Number(userId),
      name
    } as any);

    return res.status(201).json(folder);
  } catch (err: any) {
    // Corrida entre duas abas: o índice único decide e devolvemos 409.
    if (err?.name === "SequelizeUniqueConstraintError") {
      throw new AppError("Já existe uma pasta com esse nome.", 409);
    }
    throw err;
  }
};

export const updateFolder = async (
  req: Request,
  res: Response
): Promise<Response> => {
  assertCompanyAdmin(req);

  const { companyId } = req.user;
  const folderId = parseIdParam(req.params.folderId, "Pasta");
  const name = String(req.body?.name || "").trim().slice(0, 80);

  if (!name) {
    throw new AppError("Informe um nome para a pasta.", 400);
  }

  const folder = await AiCopilotFolder.findOne({
    where: { id: folderId, companyId }
  });
  if (!folder) {
    throw new AppError("Pasta não encontrada.", 404);
  }

  const duplicate = await AiCopilotFolder.findOne({
    where: {
      companyId,
      name: { [Op.iLike]: escapeLike(name) },
      id: { [Op.ne]: folder.id }
    }
  });
  if (duplicate) {
    throw new AppError("Já existe uma pasta com esse nome.", 409);
  }

  try {
    await folder.update({ name } as any);
  } catch (err: any) {
    if (err?.name === "SequelizeUniqueConstraintError") {
      throw new AppError("Já existe uma pasta com esse nome.", 409);
    }
    throw err;
  }

  return res.status(200).json(folder);
};

export const removeFolder = async (
  req: Request,
  res: Response
): Promise<Response> => {
  assertCompanyAdmin(req);

  const { companyId } = req.user;
  const folderId = parseIdParam(req.params.folderId, "Pasta");

  const folder = await AiCopilotFolder.findOne({
    where: { id: folderId, companyId }
  });
  if (!folder) {
    throw new AppError("Pasta não encontrada.", 404);
  }

  // As conversas voltam para "Recentes" em vez de serem excluídas.
  await AiCopilotConversation.update(
    { folderId: null } as any,
    { where: { folderId: folder.id, companyId }, silent: true }
  );
  await folder.destroy();

  return res.status(200).json({ success: true });
};

// Fase 2: adicionar/remover agentes de uma conversa em grupo. A conversa
// passa a ser grupo quando fica com 2+ membros.
export const updateAgents = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const conversationId = parseInt(req.params.conversationId, 10);

  const conversation = await AiCopilotConversation.findOne({
    where: { id: conversationId, companyId, userId: Number(userId) }
  });

  if (!conversation) {
    throw new AppError("Conversa não encontrada", 404);
  }

  const agentKeys = normalizeAgentKeys(req.body?.agentKeys);
  if (!agentKeys.length) {
    throw new AppError("Selecione ao menos um agente para a conversa.", 400);
  }

  await conversation.update({
    agentKeys: agentKeys.length > 1 ? agentKeys : null,
    agentKey: agentKeys.includes("geral") ? "geral" : agentKeys[0]
  } as any);

  return res.status(200).json(conversation);
};

export const chat = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;
  const { conversationId, message, agentKey, agentKeys, targetAgentKey, screenContext, attachments } = req.body;

  // Só anexos desta empresa (pasta copilot dela) ou URLs https públicas. Um
  // caminho de outra empresa não passa nem para leitura.
  const anexos = Array.isArray(attachments)
    ? attachments
        .filter((item: any) => item && typeof item.url === "string")
        .filter(
          (item: any) =>
            item.url.includes(`/public/company${companyId}/copilot/`) ||
            (/^https:\/\//i.test(item.url) && !item.url.includes("/public/company"))
        )
        .map((item: any) => ({
          url: String(item.url),
          mimetype: String(item.mimetype || "application/octet-stream"),
          name: String(item.name || "anexo")
        }))
    : [];

  try {
    const result = await AiCopilotChatService({
      companyId,
      userId: Number(userId),
      conversationId: conversationId ? parseInt(String(conversationId), 10) : null,
      message: String(message || ""),
      attachments: anexos,
      agentKey: agentKey ? String(agentKey) : null,
      agentKeys: Array.isArray(agentKeys) ? agentKeys.map(String) : null,
      targetAgentKey: targetAgentKey ? String(targetAgentKey) : null,
      screenContext:
        screenContext && typeof screenContext === "object"
          ? {
              ticketId: screenContext.ticketId
                ? parseInt(String(screenContext.ticketId), 10)
                : null,
              leadId: screenContext.leadId
                ? parseInt(String(screenContext.leadId), 10)
                : null,
              pipelineId: screenContext.pipelineId
                ? parseInt(String(screenContext.pipelineId), 10)
                : null
            }
          : null
    });

    const actions = await listConversationActions(companyId, result.conversationId).catch(
      () => []
    );

    return res.status(200).json({ ...result, actions });
  } catch (err: any) {
    if (err instanceof AppError && err.message === "NO_CREDITS") {
      return res.status(402).json({
        error: "NO_CREDITS",
        message: "Créditos de IA insuficientes. Contate o administrador."
      });
    }

    if (err instanceof AppError) {
      return res.status(err.statusCode || 400).json({ error: err.message });
    }

    const apiStatus = err?.status || err?.response?.status;
    const apiMessage =
      err?.response?.data?.error?.message || err?.message || "erro desconhecido";

    if (apiStatus === 429) {
      return res.status(429).json({
        error: "QUOTA_EXCEEDED",
        message: "Cota esgotada ou limite de taxa atingido na API do provedor de IA."
      });
    }

    if (apiStatus === 401 || apiStatus === 403) {
      return res.status(422).json({
        error: "INVALID_KEY",
        message: "Chave de API inválida. Revise a configuração de IA da empresa."
      });
    }

    try {
      const settings = await getCompanyAiSettings(companyId);
      console.error(
        `[AiCopilot] Provider: ${getProviderDisplayName(settings.preferredProvider)} | Error:`,
        apiMessage,
        "status:",
        apiStatus
      );
    } catch {
      console.error("[AiCopilot] Error:", apiMessage, "status:", apiStatus);
    }

    return res.status(500).json({ error: `Erro ao processar mensagem: ${apiMessage}` });
  }
};

// Upload de anexo do chat do Copiloto (imagem/PDF para analisar; vídeo para publicar).
export const uploadAttachment = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const file = (req as any).file;
  if (!file) {
    throw new AppError("Nenhum arquivo enviado.", 400);
  }
  const mimeType = String(file.mimetype || "").toLowerCase();
  const name = String(file.originalname || "").toLowerCase();
  if (!/^(image|video)\//i.test(mimeType) && mimeType !== "application/pdf" && !name.endsWith(".pdf")) {
    throw new AppError("Envie uma imagem, um PDF ou um vídeo.", 400);
  }
  const { saveCopilotAttachment } = await import(
    "../services/AiCopilotService/AiCopilotAttachmentService"
  );
  try {
    const saved = await saveCopilotAttachment({
      companyId: Number(companyId),
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname
    });
    return res.json(saved);
  } catch (err: any) {
    throw new AppError(err?.message || "Falha ao salvar o anexo.", 400);
  }
};

// A gravação é transitória e não é publicada junto aos anexos de postagem.
export const transcribeRecording = async (req: Request, res: Response): Promise<Response> => {
  const file = (req as any).file;
  if (!file?.buffer) throw new AppError("Envie um áudio de até 5 MB.", 400);
  const { detectAgentTestAttachmentType } = await import("../services/PromptServices/PrepareAgentTestAttachment");
  const type = detectAgentTestAttachmentType(file.buffer);
  const extensions: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/wav": "wav", "audio/mp4": "m4a", "audio/mpeg": "mp3" };
  if (!type || !extensions[type]) throw new AppError("Áudio inválido ou acima de 5 MB.", 400);
  const companyId = Number(req.user.companyId);
  if (!Number.isSafeInteger(companyId) || companyId <= 0) throw new AppError("Empresa inválida.", 403);
  // Janela compartilhada entre réplicas. Redis indisponível bloqueia a requisição.
  const { default: cache } = await import("../libs/cache");
  const count = Number(await cache.getRedisInstance().eval(
    "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end; return n",
    1, `copilot:stt:rate:${companyId}`
  ));
  if (count > 10) throw new AppError("Limite de transcrições atingido. Aguarde um minuto.", 429);
  const { getCategoryAiChain, registerAIUsage } = await import("../services/AIProviderService/AIProviderService");
  const chain = (await getCategoryAiChain("transcription")).filter(entry => ["openai", "groq"].includes(entry.provider));
  if (!chain.length) throw new AppError("Configure um provedor de transcrição global antes de gravar.", 422);
  const { consumeCredit } = await import("../services/AiCreditService/AiCreditService");
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "copilot-audio-"));
  let charged = false;
  try {
    const audioPath = path.join(directory, `audio.${extensions[type]}`);
    await fs.promises.writeFile(audioPath, file.buffer, { mode: 0o600 });
    const { transcribeAudioWithChain } = await import("../services/AIProviderService/AiMediaService");
    await consumeCredit(companyId);
    charged = true;
    const text = await transcribeAudioWithChain(audioPath);
    if (!text?.trim()) throw new AppError("Não foi possível transcrever o áudio. Confira a configuração global de transcrição.", 422);
    await registerAIUsage({ companyId, provider: "global_transcription_chain", usageMode: "system", requestType: "copilot_transcription", status: "success", creditsConsumed: 1, metadata: { mimeType: type, bytes: file.buffer.length } });
    return res.json({ text: text.trim().slice(0, 12000) });
  } catch (err: any) {
    if (charged) await registerAIUsage({ companyId, provider: "global_transcription_chain", usageMode: "system", requestType: "copilot_transcription", status: "error", creditsConsumed: 1, errorCode: "TRANSCRIPTION_FAILED", metadata: { mimeType: type, bytes: file.buffer.length } });
    throw err;
  } finally {
    await fs.promises.rm(directory, { recursive: true, force: true });
  }
};
