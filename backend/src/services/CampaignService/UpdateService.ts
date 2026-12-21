import AppError from "../../errors/AppError";
import ContactList from "../../models/ContactList";
import Queue from "../../models/Queue";
import User from "../../models/User";
import Whatsapp from "../../models/Whatsapp";
import Campaign from "../../models/Campaign";
import {
  assertCampaignBelongsToCompany,
  assertCampaignRelationshipsBelongToCompany
} from "./ValidateCampaignOwnershipService";

interface Data {
  id: number | string;
  name: string;
  status: string;
  confirmation: boolean;
  scheduledAt: string;
  companyId: number;
  contactListId: number;
  message1?: string;
  message2?: string;
  message3?: string;
  message4?: string;
  message5?: string;
  confirmationMessage1?: string;
  confirmationMessage2?: string;
  confirmationMessage3?: string;
  confirmationMessage4?: string;
  confirmationMessage5?: string;
  userId: number | string;
  queueId: number | string;
  statusTicket: string;
  openTicket: string;
  messageType?: string;
  buttons?: object[];
  carouselCards?: object[];
  listSections?: object[];
  listButtonText?: string;
  listFooter?: string;
  campaignType?: string;
  emailSubject?: string;
  emailBody?: string;
  randomizedDispatch?: boolean;
  dispatchMinDelaySeconds?: number | null;
  dispatchMaxDelaySeconds?: number | null;
  dailyLimit?: number | null;
  enableTypingIndicator?: boolean;
  typingDurationSeconds?: number;
  enableAiMessageVariation?: boolean;
}

const UpdateService = async (data: Data): Promise<Campaign> => {
  const { id, companyId } = data;
  const record = await assertCampaignBelongsToCompany(id, companyId);

  // Campanha sempre editável (inclusive rascunhos da IA/funil e finalizadas sem
  // envio). Somente enquanto o disparo está EM ANDAMENTO a edição é bloqueada
  // para não corromper o envio em curso.
  if (record.status === "EM_ANDAMENTO") {
    throw new AppError(
      "ERR_CAMPAIGN_UPDATE_NOT_ALLOWED",
      400
    );
  }

  await assertCampaignRelationshipsBelongToCompany(data, companyId);

  // Ao definir um agendamento, uma campanha parada (rascunho, cancelada ou
  // finalizada) volta a ficar PROGRAMADA e será disparada na data escolhida.
  if (
    data.scheduledAt != null &&
    data.scheduledAt != "" &&
    ["INATIVA", "CANCELADA", "FINALIZADA"].indexOf(data.status) !== -1
  ) {
    data.status = "PROGRAMADA";
  }

  await record.update({
    ...data,
    companyId
  });

  await record.reload({
    include: [
      { model: ContactList },
      { model: Whatsapp, attributes: ["id", "name"] },
      { model: User, attributes: ["id", "name"] },
      { model: Queue, attributes: ["id", "name"] },
    ]
  });

  return record;
};

export default UpdateService;
