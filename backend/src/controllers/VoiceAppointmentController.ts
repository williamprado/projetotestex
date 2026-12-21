import { Request, Response } from "express";
import { Op } from "sequelize";
import Appointment from "../models/Appointment";
import UserSchedule from "../models/UserSchedule";
import User from "../models/User";
import { assertScheduleAccess, checkVoiceAvailability, createVoiceAppointment, updateVoiceAppointment } from "../services/AppointmentServices/VoiceAppointmentService";

export const index = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId, profile } = req.user;
  const where: any = { companyId: Number(companyId), source: "voice_agent" };
  if (req.query.scheduleId) { await assertScheduleAccess(Number(companyId), Number(userId), profile, Number(req.query.scheduleId)); where.scheduleId = Number(req.query.scheduleId); }
  if (req.query.status) where.status = req.query.status;
  if (req.query.startDate || req.query.endDate) where.startDatetime = { ...(req.query.startDate ? { [Op.gte]: new Date(String(req.query.startDate)) } : {}), ...(req.query.endDate ? { [Op.lte]: new Date(String(req.query.endDate)) } : {}) };
  const include: any[] = [{ model: UserSchedule, as: "schedule", where: { companyId: Number(companyId) }, include: ["admin", "super"].includes(profile) ? [] : [{ model: User, as: "users", where: { id: Number(userId) }, required: true }] }];
  const appointments = await Appointment.findAll({ where, include, order: [["startDatetime", "ASC"]] });
  return res.json({ appointments });
};
export const store = async (req: Request, res: Response): Promise<Response> => res.status(201).json(await createVoiceAppointment(Number(req.user.companyId), Number(req.user.id), req.user.profile, req.body));
export const availability = async (req: Request, res: Response): Promise<Response> => res.json(await checkVoiceAvailability(Number(req.user.companyId), Number(req.user.id), req.user.profile, req.query));
export const update = async (req: Request, res: Response): Promise<Response> => res.json(await updateVoiceAppointment(Number(req.user.companyId), Number(req.user.id), req.user.profile, Number(req.params.id), req.body));
export const cancel = async (req: Request, res: Response): Promise<Response> => res.json(await updateVoiceAppointment(Number(req.user.companyId), Number(req.user.id), req.user.profile, Number(req.params.id), { status: "cancelled" }));
