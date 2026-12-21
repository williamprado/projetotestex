import Opportunity from "../../models/Opportunity";
import Contact from "../../models/Contact";
import CrmLead from "../../models/CrmLead";
import OpportunityPrediction from "../../models/OpportunityPrediction";
import { getIO } from "../../libs/socket";
import { serializeCrmLead } from "../CrmLeadService/helpers/serializeCrmLead";
import logger from "../../utils/logger";

export type CrmLeadRealtimeEvent =
  | "lead.created"
  | "lead.updated"
  | "lead.deleted"
  | "lead.moved";

interface Request {
  event: CrmLeadRealtimeEvent;
  companyId: number;
  leadId?: number | null;
  opportunityId?: number | null;
  fromStageId?: number | null;
}

/**
 * Publica um card já autorizado pelo backend. O payload é enriquecido aqui,
 * depois do commit do chamador, para que o Kanban nunca receba um registro
 * que ainda possa ser revertido pela transação.
 */
const PublishCrmLeadEventService = async ({
  event,
  companyId,
  leadId,
  opportunityId,
  fromStageId
}: Request): Promise<void> => {
  try {
    const lead = leadId
      ? await CrmLead.findOne({ where: { id: leadId, companyId } })
      : null;
    const opportunity = opportunityId || lead?.id
      ? await Opportunity.findOne({
          where: {
            companyId,
            ...(opportunityId
              ? { id: opportunityId }
              : { leadId: leadId as number, status: "OPEN" })
          },
          order: [["updatedAt", "DESC"]],
          include: [
            { model: Contact, as: "contact", where: { companyId }, required: false },
            { model: CrmLead, as: "lead", where: { companyId }, required: false },
            { model: OpportunityPrediction, as: "prediction", required: false }
          ]
        })
      : null;

    const payload = {
      event,
      eventId: `${event}:${lead?.id || leadId || "unknown"}:${
        opportunity?.updatedAt?.getTime?.() || Date.now()
      }`,
      tenantId: String(companyId),
      companyId,
      pipelineId: opportunity?.pipelineId || lead?.pipelineId || null,
      stageId: opportunity?.stageId || lead?.stageId || null,
      fromStageId: fromStageId || null,
      occurredAt: new Date().toISOString(),
      lead: lead ? serializeCrmLead(lead) : null,
      opportunity: opportunity ? opportunity.toJSON() : null
    };

    // A room is created by the authenticated socket handshake, never by an
    // arbitrary client-supplied company id.
    getIO().to(String(companyId)).emit(`company-${companyId}-crmLead`, payload);
  } catch (error: any) {
    logger.warn(`[CRM realtime] evento ${event} não publicado: ${error?.message || error}`);
  }
};

export default PublishCrmLeadEventService;
