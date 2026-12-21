import { Request, Response } from "express";
import * as Yup from "yup";
import { Op } from "sequelize";
import AppError from "../errors/AppError";
import AiCopilotChannel from "../models/AiCopilotChannel";
import Whatsapp from "../models/Whatsapp";

// Configuração do Copiloto por canal: por qual conexão o gestor conversa com
// o Copiloto de fora da plataforma e quais números têm essa permissão.

const schema = Yup.object().shape({
  whatsappId: Yup.number().required(),
  allowedNumbers: Yup.array().of(Yup.string()),
  keyword: Yup.string().nullable().max(30),
  active: Yup.boolean()
});

const updateSchema = Yup.object().shape({
  allowedNumbers: Yup.array().of(Yup.string()),
  keyword: Yup.string().nullable().max(30),
  active: Yup.boolean()
});

const onlyDigits = (value: any): string => String(value || "").replace(/\D/g, "");

const normalizeNumbers = (input: any): string[] =>
  Array.from(
    new Set(
      (Array.isArray(input) ? input : [])
        .map(onlyDigits)
        .filter(n => n.length >= 8)
    )
  );

export const index = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  const [channels, connections] = await Promise.all([
    AiCopilotChannel.findAll({
      where: { companyId },
      include: [
        { model: Whatsapp, attributes: ["id", "name", "channel", "provider"] }
      ],
      order: [["id", "ASC"]]
    }),
    Whatsapp.findAll({
      where: { companyId, status: { [Op.ne]: "DISCONNECTED" } },
      attributes: ["id", "name", "channel", "provider", "status"],
      order: [["name", "ASC"]]
    })
  ]);

  return res.json({ channels, connections });
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const userId = Number(req.user.id);

  const payload = await schema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true
  });

  const connection = await Whatsapp.findOne({
    where: { id: Number(payload.whatsappId), companyId }
  });
  if (!connection) {
    throw new AppError("Conexão não encontrada.", 404);
  }

  const allowedNumbers = normalizeNumbers(payload.allowedNumbers);
  if (!allowedNumbers.length) {
    throw new AppError(
      "Informe ao menos um número autorizado a falar com o Copiloto.",
      400
    );
  }

  const keyword = String(payload.keyword || "").trim() || null;

  // Uma conexão fala com um Copiloto só: reconfigurar a mesma conexão
  // substitui o vínculo, em vez de criar um segundo que nunca dispararia.
  const existing = await AiCopilotChannel.findOne({
    where: { companyId, whatsappId: connection.id }
  });

  const record = existing
    ? await existing.update({
        userId,
        allowedNumbers,
        keyword,
        active: payload.active !== false
      } as any)
    : await AiCopilotChannel.create({
        companyId,
        userId,
        whatsappId: connection.id,
        allowedNumbers,
        keyword,
        active: payload.active !== false
      } as any);

  return res.status(existing ? 200 : 201).json(record);
};

// Edição do canal já criado. A conexão não entra aqui de propósito: é ela que
// identifica o vínculo, e o formulário a mantém travada. Sem esta rota, salvar
// a edição dependia do id da conexão vindo de um campo desabilitado — bastava a
// conexão não estar na lista (desconectada, por exemplo) para o formulário
// tentar criar outro canal em vez de atualizar este.
export const update = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const userId = Number(req.user.id);

  const record = await AiCopilotChannel.findOne({
    where: { id: Number(req.params.id), companyId }
  });
  if (!record) {
    throw new AppError("Canal do Copiloto não encontrado.", 404);
  }

  const payload = await updateSchema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true
  });

  const allowedNumbers = normalizeNumbers(payload.allowedNumbers);
  if (!allowedNumbers.length) {
    throw new AppError(
      "Informe ao menos um número autorizado a falar com o Copiloto.",
      400
    );
  }

  await record.update({
    userId,
    allowedNumbers,
    keyword: String(payload.keyword || "").trim() || null,
    active: payload.active !== false
  } as any);

  const saved = await AiCopilotChannel.findOne({
    where: { id: record.id, companyId },
    include: [
      { model: Whatsapp, attributes: ["id", "name", "channel", "provider"] }
    ]
  });

  return res.json(saved);
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const record = await AiCopilotChannel.findOne({
    where: { id: Number(req.params.id), companyId }
  });
  if (!record) {
    throw new AppError("Canal do Copiloto não encontrado.", 404);
  }
  await record.destroy();
  return res.json({ ok: true });
};
