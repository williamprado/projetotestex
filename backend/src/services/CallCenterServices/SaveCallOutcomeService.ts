import CallRecord from "../../models/CallRecord";
import CrmLead from "../../models/CrmLead";
import AppError from "../../errors/AppError";
import Opportunity from "../../models/Opportunity";

export const COMMERCIAL_OUTCOMES = ["pending", "qualified", "proposal", "sale", "not_interested", "callback", "invalid_number"];

export default async function SaveCallOutcomeService({ companyId, userId, profile, callRecordId, body }: {
  companyId: number; userId: number; profile: string; callRecordId: number; body: any;
}): Promise<CallRecord> {
  if (!Number.isSafeInteger(callRecordId) || callRecordId <= 0) throw new AppError("Identificador de chamada inválido.", 400);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError("Informe os dados do resultado.", 400);
  const where: any = { id: callRecordId, companyId };
  if (!["admin", "super"].includes(profile)) where.userId = userId;
  const record = await CallRecord.findOne({ where });
  if (!record) throw new AppError("Chamada não encontrada.", 404);
  const outcome = String(body.outcome || "pending");
  const note = String(body.note || "").trim();
  if (!COMMERCIAL_OUTCOMES.includes(outcome) || note.length > 5000) throw new AppError("Resultado ou anotação inválidos.", 400);
  const followUpAt = body.followUpAt ? new Date(body.followUpAt) : null;
  if (followUpAt && (!Number.isFinite(followUpAt.getTime()) || followUpAt.getTime() <= Date.now())) throw new AppError("O retorno precisa ter uma data futura válida.", 400);
  if (outcome === "callback" && !followUpAt) throw new AppError("Informe a data do retorno.", 400);
  let leadId = record.leadId;
  if (body.leadId !== undefined) {
    if (body.leadId === null || body.leadId === "") leadId = null;
    else {
      const id = Number(body.leadId);
      if (!Number.isSafeInteger(id) || id <= 0) throw new AppError("Lead inválido.", 400);
      const leadWhere: any = { id, companyId };
      if (!["admin", "super"].includes(profile)) leadWhere.ownerUserId = userId;
      const lead = await CrmLead.findOne({ where: leadWhere });
      if (!lead) throw new AppError("Lead não encontrado ou não autorizado.", 404);
      leadId = lead.id;
    }
  }
  if (leadId !== record.leadId && record.opportunityId) {
    const opportunity = await Opportunity.findOne({ where: { id: record.opportunityId, companyId } });
    if (opportunity && opportunity.leadId !== leadId) throw new AppError("Esta chamada já está vinculada a uma oportunidade de outro lead. Mantenha o vínculo original.", 409);
  }
  // Commercial follow-up is independent of the technical status. It does not
  // replay call-ended events or alter provider timing, recording and metadata.
  await record.update({ leadId, disposition: outcome, metadata: {
    ...(record.metadata || {}), commercialOutcome: { outcome, note, followUpAt: followUpAt?.toISOString() || null, updatedBy: userId, updatedAt: new Date().toISOString() }
  } });
  return record;
}
