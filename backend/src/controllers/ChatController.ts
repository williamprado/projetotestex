import * as Yup from "yup";
import { Request, Response } from "express";
import { getIO } from "../libs/socket";

import CreateService from "../services/ChatService/CreateService";
import ListService from "../services/ChatService/ListService";
import ShowFromUuidService from "../services/ChatService/ShowFromUuidService";
import DeleteService from "../services/ChatService/DeleteService";
import FindMessages from "../services/ChatService/FindMessages";
import UpdateService from "../services/ChatService/UpdateService";
import SearchMessagesService from "../services/ChatService/SearchMessagesService";

import Chat from "../models/Chat";
import CreateMessageService from "../services/ChatService/CreateMessageService";
import User from "../models/User";
import ChatUser from "../models/ChatUser";
import UpdateMessageService from "../services/ChatService/UpdateMessageService";
import DeleteMessageService from "../services/ChatService/DeleteMessageService";

type IndexQuery = {
  pageNumber: string;
  companyId: string | number;
  ownerId?: number;
};

type StoreData = {
  users: any[];
  title: string;
};

type FindParams = {
  companyId: number;
  ownerId?: number;
};

type MessageSearchQuery = {
  q?: string;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { pageNumber } = req.query as unknown as IndexQuery;
  const { companyId } = req.user;
  const ownerId = +req.user.id;

  const { records, count, hasMore } = await ListService({
    ownerId,
    companyId,
    pageNumber
  });

  return res.json({ records, count, hasMore });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const ownerId = +req.user.id;
  const data = req.body as StoreData;

  const record = await CreateService({
    ...data,
    ownerId,
    companyId
  });

  const io = getIO();

  record.users.forEach(user => {
    console.log(user.id);
    io.of(String(companyId)).emit(`company-${companyId}-chat-user-${user.id}`, {
      action: "create",
      record
    });
  });

  return res.status(200).json(record);
};

export const update = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const data = req.body;
  const { id } = req.params;

  const record = await UpdateService({
    ...data,
    id: +id,
    companyId
  });

  const io = getIO();

  record.users.forEach(user => {
    io.of(String(companyId)).emit(`company-${companyId}-chat-user-${user.id}`, {
      action: "update",
      record,
      userId: user.userId
    });
  });

  return res.status(200).json(record);
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const { id } = req.params;
  const { companyId } = req.user;

  const record = await ShowFromUuidService(id, companyId);

  return res.status(200).json(record);
};

export const remove = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { id } = req.params;
  const { companyId } = req.user;

  await DeleteService(id, companyId);

  const io = getIO();
  io.of(String(companyId)).emit(`company-${companyId}-chat`, {
    action: "delete",
    id
  });

  return res.status(200).json({ message: "Chat deleted" });
};

export const saveMessage = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const { message } = req.body;
  const { id } = req.params;
  const senderId = +req.user.id;
  const chatId = +id;
  const medias = req.files as Express.Multer.File[];

  const io = getIO();
  const createdMessages: any[] = [];

  const emitMessage = (msg: any) => {
    io.of(String(companyId)).emit(`company-${companyId}-chat-${chatId}`, {
      action: "new-message",
      newMessage: msg
    });
    io.of(String(companyId)).emit(`company-${companyId}-chat`, {
      action: "new-message",
      newMessage: msg
    });
  };

  if (medias && medias.length > 0) {
    // Cria uma mensagem por arquivo de mídia
    for (const media of medias) {
      const mediaMessage = await CreateMessageService({
        chatId,
        senderId,
        companyId,
        message: " ",
        medias: [media]
      });
      emitMessage(mediaMessage);
      createdMessages.push(mediaMessage);
    }

    // Cria mensagem de texto se houver conteúdo além do espaço
    if (message && message.trim() && message.trim() !== " ") {
      const textMessage = await CreateMessageService({
        chatId,
        senderId,
        companyId,
        message,
        medias: []
      });
      emitMessage(textMessage);
      createdMessages.push(textMessage);
    }
  } else {
    // Somente texto
    const textMessage = await CreateMessageService({
      chatId,
      senderId,
      companyId,
      message,
      medias: []
    });
    emitMessage(textMessage);
    createdMessages.push(textMessage);
  }

  return res.json(createdMessages[createdMessages.length - 1]);
};

export const checkAsRead = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const { userId } = req.body;
  const { id } = req.params;

  const chatUser = await ChatUser.findOne({ where: { chatId: id, userId, companyId } });
  await chatUser.update({ unreads: 0 });

  const chat = await Chat.findOne({
    where: { id, companyId },
    include: [
      { model: User, as: "owner" },
      { model: ChatUser, as: "users" }
    ]
  });

  const io = getIO();
  io.of(String(companyId)).emit(`company-${companyId}-chat-${id}`, {
    action: "update",
    chat
  });

  io.of(String(companyId)).emit(`company-${companyId}-chat`, {
    action: "update",
    chat
  });

  return res.json(chat);
};

export const messages = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { pageNumber } = req.query as unknown as IndexQuery;
  const { id: chatId } = req.params;
  const { companyId } = req.user;
  const ownerId = +req.user.id;

  const { records, count, hasMore } = await FindMessages({
    chatId,
    ownerId,
    companyId,
    pageNumber
  });

  return res.json({ records, count, hasMore });
};

export const searchMessages = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { q } = req.query as MessageSearchQuery;
  const { companyId } = req.user;
  const ownerId = +req.user.id;

  const { records, count } = await SearchMessagesService({
    ownerId,
    companyId,
    searchParam: q || ""
  });

  return res.json({ records, count });
};

export const updateMessage = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const userId = +req.user.id;
  const { id, messageId } = req.params;
  const { message } = req.body;

  const result = await UpdateMessageService({
    chatId: +id,
    messageId: +messageId,
    companyId,
    userId,
    message
  });

  const io = getIO();

  io.of(String(companyId)).emit(`company-${companyId}-chat-${id}`, {
    action: "update-message",
    chat: result.chat,
    message: result.message
  });

  io.of(String(companyId)).emit(`company-${companyId}-chat`, {
    action: "update",
    chat: result.chat
  });

  return res.status(200).json(result.message);
};

export const deleteMessage = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const { companyId } = req.user;
  const userId = +req.user.id;
  const { id, messageId } = req.params;

  const result = await DeleteMessageService({
    chatId: +id,
    messageId: +messageId,
    companyId,
    userId
  });

  const io = getIO();

  io.of(String(companyId)).emit(`company-${companyId}-chat-${id}`, {
    action: "delete-message",
    chat: result.chat,
    messageId: result.deletedMessageId
  });

  io.of(String(companyId)).emit(`company-${companyId}-chat`, {
    action: "update",
    chat: result.chat
  });

  return res.status(200).json({ deletedMessageId: result.deletedMessageId });
};
