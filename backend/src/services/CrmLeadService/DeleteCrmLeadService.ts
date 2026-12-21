import AppError from "../../errors/AppError";
import CrmLead from "../../models/CrmLead";
import Opportunity from "../../models/Opportunity";

interface Request {
  id: number | string;
  companyId: number;
}

const DeleteCrmLeadService = async ({ id, companyId }: Request): Promise<void> => {
  const lead = await CrmLead.findOne({
    where: { id, companyId }
  });

  if (!lead) {
    throw new AppError("Lead não encontrado.", 404);
  }

  const opportunity = await Opportunity.findOne({
    where: { leadId: lead.id, companyId, status: "OPEN" },
    order: [["updatedAt", "DESC"]]
  });

  await lead.destroy();

  const publishCrmLeadEvent = (await import(
    "../PipelineServices/PublishCrmLeadEventService"
  )).default;
  await publishCrmLeadEvent({
    event: "lead.deleted",
    companyId,
    leadId: lead.id,
    opportunityId: opportunity?.id,
    fromStageId: opportunity?.stageId
  });
};

export default DeleteCrmLeadService;
