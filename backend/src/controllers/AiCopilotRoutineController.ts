import { Request, Response } from "express";
import * as Yup from "yup";
import AiCopilotRoutine from "../models/AiCopilotRoutine";
import AppError from "../errors/AppError";
import {
  executeRoutine
} from "../services/AiCopilotService/AiCopilotRoutineService";

const routineSchema = Yup.object().shape({
  name: Yup.string().trim().min(2).max(100).required(),
  template: Yup.string()
    .oneOf(["morning_briefing", "eod_summary", "weekly_summary", "custom"])
    .required(),
  prompt: Yup.string().nullable().max(4000),
  time: Yup.string()
    .matches(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (use HH:MM)")
    .required(),
  frequency: Yup.string()
    .oneOf(["daily", "weekdays", "weekly", "monthly", "once"])
    .required(),
  weekday: Yup.number().min(0).max(6).nullable(),
  monthDay: Yup.number().min(1).max(31).nullable(),
  runDate: Yup.string().nullable(),
  deliveryChannel: Yup.string().oneOf(["whatsapp", "none"]).required(),
  whatsappNumber: Yup.string().nullable().max(30),
  // Conexão de saída. Nulo mantém a conexão padrão da empresa.
  whatsappId: Yup.number().nullable(),
  active: Yup.boolean()
});

const validatePayload = async (body: any) => {
  const payload = await routineSchema.validate(body, {
    abortEarly: false,
    stripUnknown: true
  });

  if (payload.template === "custom" && !payload.prompt?.trim()) {
    throw new AppError("Rotina personalizada exige um prompt.", 400);
  }

  if (payload.frequency === "weekly" && (payload.weekday === null || payload.weekday === undefined)) {
    throw new AppError("Rotina semanal exige o dia da semana.", 400);
  }

  if (payload.frequency === "monthly" && !payload.monthDay) {
    throw new AppError("Rotina mensal exige o dia do mês.", 400);
  }

  if (payload.frequency === "once") {
    const date = String(payload.runDate || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new AppError("Informe a data do envio.", 400);
    }
    payload.runDate = date;
  }

  if (payload.deliveryChannel === "whatsapp") {
    const digits = String(payload.whatsappNumber || "").replace(/\D/g, "");
    if (digits.length < 10) {
      throw new AppError("Informe um número de WhatsApp válido para entrega.", 400);
    }
    payload.whatsappNumber = digits;
  }

  return payload;
};

const findRoutineOrFail = async (
  routineId: number,
  companyId: number
): Promise<AiCopilotRoutine> => {
  const routine = await AiCopilotRoutine.findOne({
    where: { id: routineId, companyId }
  });
  if (!routine) {
    throw new AppError("Rotina não encontrada", 404);
  }
  return routine;
};

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;

  const routines = await AiCopilotRoutine.findAll({
    where: { companyId },
    order: [["time", "ASC"], ["id", "ASC"]]
  });

  return res.status(200).json(routines);
};

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;

  const count = await AiCopilotRoutine.count({ where: { companyId } });
  if (count >= 10) {
    throw new AppError("Limite de 10 rotinas por empresa atingido.", 400);
  }

  const payload = await validatePayload(req.body);

  const routine = await AiCopilotRoutine.create({
    ...payload,
    companyId,
    userId: Number(userId)
  } as any);

  return res.status(201).json(routine);
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const routine = await findRoutineOrFail(parseInt(req.params.routineId, 10), companyId);

  const payload = await validatePayload(req.body);
  await routine.update(payload as any);

  return res.status(200).json(routine);
};

export const toggle = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const routine = await findRoutineOrFail(parseInt(req.params.routineId, 10), companyId);

  await routine.update({ active: !routine.active } as any);
  return res.status(200).json(routine);
};

export const remove = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const routine = await findRoutineOrFail(parseInt(req.params.routineId, 10), companyId);

  await routine.destroy();
  return res.status(200).json({ success: true });
};

export const runNow = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const routine = await findRoutineOrFail(parseInt(req.params.routineId, 10), companyId);

  const result = await executeRoutine(routine);

  if (result.status !== "success") {
    return res.status(500).json({
      error: "ROUTINE_FAILED",
      message: routine.lastStatus || "Falha ao executar a rotina."
    });
  }

  return res.status(200).json({ success: true, reply: result.reply });
};
