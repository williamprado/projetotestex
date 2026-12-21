import fs from "fs";
import path from "path";
import { Op } from "sequelize";
import { Request, Response } from "express";
import QuickReply from "../models/QuickReply";
import QuickReplyGroup from "../models/QuickReplyGroup";
import MediaFile from "../models/MediaFile";
import AppError from "../errors/AppError";
import {
  destination,
  locked,
  nextOrder,
  moveReply,
  owned,
  query
} from "../services/QuickReplyService/Organization";

const publicFolder = path.resolve(__dirname, "..", "..", "public");

const normalizeStoredPath = (value?: string | null) =>
  String(value || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");

const getQuickReplyAbsolutePath = (companyId: number, storedPath?: string | null) => {
  const normalizedPath = normalizeStoredPath(storedPath);

  if (!normalizedPath) {
    return "";
  }

  if (normalizedPath.startsWith("media-drive/") || normalizedPath.startsWith("quickReply/")) {
    return path.resolve(publicFolder, `company${companyId}`, normalizedPath);
  }

  return path.resolve(publicFolder, `company${companyId}`, "quickReply", normalizedPath);
};

const deleteUploadedMediaIfNeeded = async (quickReply: QuickReply, companyId: number) => {
  const storedPath = quickReply.getDataValue("mediaUrl");
  const normalizedPath = normalizeStoredPath(storedPath);

  if (
    !normalizedPath ||
    quickReply.mediaSource === "library" ||
    normalizedPath.startsWith("media-drive/")
  ) {
    return;
  }

  const absolutePath = getQuickReplyAbsolutePath(companyId, storedPath);

  if (absolutePath && fs.existsSync(absolutePath)) {
    fs.unlinkSync(absolutePath);
  }
};

const parseInteractiveConfig = (value: unknown) => {
  if (!value) return null;
  if (typeof value === "object") return value;

  try {
    return JSON.parse(String(value));
  } catch (_) {
    return null;
  }
};

const buildQuickReplyPayload = (body: Request["body"]) => {
  const interactiveType = String(body?.interactiveType || "text").trim();

  return {
    shortcut: String(body?.shortcut || "").trim(),
    message: String(body?.message || ""),
    groupId: body?.groupId ? Number(body.groupId) : null,
    interactiveType,
    interactiveConfig:
      interactiveType && interactiveType !== "text"
        ? parseInteractiveConfig(body?.interactiveConfig)
        : null
  };
};

const loadReplyWithGroup = async (id: number, companyId: number) =>
  QuickReply.findOne({
    where: { id, companyId },
    include: [
      {
        model: QuickReplyGroup,
        as: "group",
        attributes: ["id", "name", "sortOrder"]
      }
    ]
  });

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const {
    searchParam = "",
    pageNumber = "1",
    pageSize = "200"
  } = req.query as unknown as {
    searchParam?: string;
    pageNumber?: string;
    pageSize?: string;
  };

  const normalizedSearch = String(searchParam || "")
    .trim()
    .toLowerCase();
  const whereCondition: {
    companyId: number;
    [key: string]: unknown;
    [key: symbol]: unknown;
  } = { companyId };

  if (normalizedSearch) {
    whereCondition[Op.or] = [
      { shortcut: { [Op.iLike]: `%${normalizedSearch}%` } },
      { message: { [Op.iLike]: `%${normalizedSearch}%` } }
    ];
  }

  const limit = Math.min(Math.max(Math.floor(Number(pageSize) || 200), 1), 500);
  const page = Number(pageNumber);
  const offset = limit * ((Number.isSafeInteger(page) && page > 0 ? page : 1) - 1);

  const { count, rows: records } = await QuickReply.findAndCountAll({
    where: whereCondition,
    limit,
    offset,
    order: [
      ["sortOrder", "ASC"],
      ["shortcut", "ASC"],
      ["id", "ASC"]
    ],
    include: [
      {
        model: QuickReplyGroup,
        as: "group",
        attributes: ["id", "name", "sortOrder"]
      }
    ]
  });

  return res.json({
    records,
    count,
    hasMore: count > offset + records.length
  });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const createdBy = req.user.id;
  const payload = buildQuickReplyPayload(req.body);

  if (!payload.shortcut || payload.shortcut.length > 255)
    throw new AppError("Atalho obrigatório (até 255 caracteres).", 400);
  const quickReply = await locked(companyId, async transaction => {
    const classification = await destination(
      companyId,
      payload.groupId,
      req.body.stageId,
      transaction,
      true
    );
    return QuickReply.create(
      {
        ...payload,
        ...classification,
        companyId,
        createdBy,
        mediaType: null,
        mediaName: null,
        mediaSource: null,
        mediaFileId: null,
        sortOrder: await nextOrder(companyId, classification.stageId, transaction)
      },
      { transaction }
    );
  });
  const record = await loadReplyWithGroup(quickReply.id, companyId);
  return res.status(200).json(record);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;
  const quickReply = await QuickReply.findOne({ where: { id, companyId } });

  if (!quickReply) {
    return res.status(404).json({ error: "Quick reply not found" });
  }

  const payload = buildQuickReplyPayload(req.body);
  if (!payload.shortcut || payload.shortcut.length > 255)
    throw new AppError("Atalho obrigatório (até 255 caracteres).", 400);
  await locked(companyId, async transaction => {
    await quickReply.reload({ transaction });
    const requestedStage =
      req.body.stageId === undefined && payload.groupId === quickReply.groupId
        ? quickReply.stageId
        : req.body.stageId;
    const classification = await destination(
      companyId,
      payload.groupId,
      requestedStage,
      transaction,
      true
    );
    await quickReply.update(
      {
        ...payload,
        ...classification,
        sortOrder:
          classification.stageId !== quickReply.stageId
            ? await nextOrder(companyId, classification.stageId, transaction)
            : quickReply.sortOrder
      },
      { transaction }
    );
  });
  const record = await loadReplyWithGroup(quickReply.id, companyId);
  return res.status(200).json(record);
};

export const sort = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { replies = [] } = req.body as {
    replies?: Array<{ id: number; groupId?: number | null; sortOrder: number }>;
  };

  await locked(companyId, async transaction => {
    if (
      !Array.isArray(replies) ||
      replies.length > 5000 ||
      new Set(replies.map(r => Number(r.id))).size !== replies.length
    )
      throw new AppError("Lista inválida.", 400);
    for (const item of replies) {
      const current = await owned("quick_replies", companyId, item.id, transaction);
      const stage =
        (item as any).stageId ??
        (Number(item.groupId) === current.groupId ? current.stageId : undefined);
      const dest = await destination(companyId, item.groupId, stage, transaction, true);
      const position = Number(item.sortOrder);
      if (!Number.isInteger(position) || position < 0 || position > 1000000)
        throw new AppError("Ordenação inválida.", 400);
      await query(
        'UPDATE quick_replies SET "groupId"=:groupId,"stageId"=:stageId,"sortOrder"=:position WHERE id=:id AND "companyId"=:companyId RETURNING id',
        { ...dest, position, id: current.id, companyId },
        transaction
      );
    }
  });

  const { rows: records } = await QuickReply.findAndCountAll({
    where: { companyId },
    order: [
      ["sortOrder", "ASC"],
      ["shortcut", "ASC"]
    ],
    include: [
      {
        model: QuickReplyGroup,
        as: "group",
        attributes: ["id", "name", "sortOrder"]
      }
    ]
  });

  return res.status(200).json(records);
};

export const mediaUpload = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;
  const file = req.file as Express.Multer.File;

  if (!file) {
    return res.status(400).json({ error: "Media file not provided" });
  }

  const quickReply = await QuickReply.findOne({ where: { id, companyId } });
  if (!quickReply) {
    return res.status(404).json({ error: "Quick reply not found" });
  }

  await deleteUploadedMediaIfNeeded(quickReply, companyId);

  await quickReply.update({
    mediaUrl: `quickReply/${file.filename}`,
    mediaType: file.mimetype,
    mediaName: file.originalname,
    mediaSource: "upload",
    mediaFileId: null
  });

  const record = await loadReplyWithGroup(quickReply.id, companyId);
  return res.status(200).json(record);
};

export const mediaFromLibrary = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;
  const { mediaFileId } = req.body as { mediaFileId?: number };

  if (!mediaFileId) {
    return res.status(400).json({ error: "Media file id is required" });
  }

  const quickReply = await QuickReply.findOne({ where: { id, companyId } });
  if (!quickReply) {
    return res.status(404).json({ error: "Quick reply not found" });
  }

  const mediaFile = await MediaFile.findOne({
    where: {
      id: Number(mediaFileId),
      companyId
    }
  });

  if (!mediaFile) {
    return res.status(404).json({ error: "Library media not found" });
  }

  await deleteUploadedMediaIfNeeded(quickReply, companyId);

  await quickReply.update({
    mediaUrl: mediaFile.storagePath,
    mediaType: mediaFile.mimeType,
    mediaName: mediaFile.customName || mediaFile.originalName,
    mediaSource: "library",
    mediaFileId: mediaFile.id
  });

  const record = await loadReplyWithGroup(quickReply.id, companyId);
  return res.status(200).json(record);
};

export const deleteMedia = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;
  const quickReply = await QuickReply.findOne({ where: { id, companyId } });

  if (!quickReply) {
    return res.status(404).json({ error: "Quick reply not found" });
  }

  await deleteUploadedMediaIfNeeded(quickReply, companyId);

  await quickReply.update({
    mediaUrl: null,
    mediaType: null,
    mediaName: null,
    mediaSource: null,
    mediaFileId: null
  });

  const record = await loadReplyWithGroup(quickReply.id, companyId);
  return res.status(200).json(record);
};

export const mediaShow = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;

  const quickReply = await QuickReply.findOne({ where: { id, companyId } });
  if (!quickReply) {
    return res.status(404).json({ error: "Quick reply not found" });
  }

  const storedPath = quickReply.getDataValue("mediaUrl");
  if (!storedPath) {
    return res.status(404).json({ error: "Quick reply media not found" });
  }

  const mediaPath = getQuickReplyAbsolutePath(companyId, storedPath);
  if (!mediaPath || !fs.existsSync(mediaPath)) {
    return res.status(404).json({ error: "Quick reply media not found" });
  }

  if (quickReply.mediaType) {
    res.type(quickReply.mediaType);
  }

  res.sendFile(mediaPath);
  return res;
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { id } = req.params;

  const quickReply = await QuickReply.findOne({ where: { id, companyId } });
  if (!quickReply) {
    return res.status(404).json({ error: "Quick reply not found" });
  }

  await deleteUploadedMediaIfNeeded(quickReply, companyId);
  await quickReply.destroy();

  return res.status(200).json({ message: "Quick reply deleted" });
};

export const move = async (req: Request, res: Response): Promise<Response> => {
  if (!Object.prototype.hasOwnProperty.call(req.body, "groupId"))
    throw new AppError("Selecione um destino explícito.", 400);
  await moveReply(req.user.companyId, req.params.id, req.body);
  return res.json(await loadReplyWithGroup(Number(req.params.id), req.user.companyId));
};
