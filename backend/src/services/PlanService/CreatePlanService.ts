import * as Yup from "yup";
import AppError from "../../errors/AppError";
import Plan from "../../models/Plan";
import { normalizeIntroPrice } from "./IntroductoryPrice";

interface PlanData {
  name: string;
  users?: number;
  connections?: number;
  queues?: number;
  amount?: string;
  firstMonthAmount?: string | number | null;
  useWhatsapp?: boolean;
  useFacebook?: boolean;
  useInstagram?: boolean;
  useCampaigns?: boolean;
  useSchedules?: boolean;
  useInternalChat?: boolean;
  useExternalApi?: boolean;
  useKanban?: boolean;
  trial?: boolean;
  trialDays?: number;
  recurrence?: string;
  useOpenAi?: boolean;
  useIntegrations?: boolean;
  aiCredits?: number;
  aiEnabled?: boolean;
  aiDailyCredits?: number;
  aiAgentEnabled?: boolean;
  notifica_mehub?: boolean;
  whatsapp_whatsmeow?: boolean;
  whatsapp_whaleys?: boolean;
  email?: boolean;
  gestor_financas?: boolean;
  gestor_financeiro_ia?: boolean;
  isPublic?: boolean;
  usePropostas?: boolean;
  useFollowUps?: boolean;
  useWebphone?: boolean;
  useCopiloto?: boolean;
  useWhatsmeowVoip?: boolean;
  useApiCanais?: boolean;
  useAgentComputer?: boolean;
  paymentProvider?: string;
}

const CreatePlanService = async (planData: PlanData): Promise<Plan> => {
  const { name } = planData;
  const normalizedPlanData = {
    ...planData,
    // O plano controla a liberação comercial do módulo Wacalls.
    whatsapp_whatsmeow: false,
    aiCredits:
      typeof planData.aiDailyCredits === "number"
        ? planData.aiDailyCredits
        : planData.aiCredits,
    aiDailyCredits:
      typeof planData.aiDailyCredits === "number"
        ? planData.aiDailyCredits
        : planData.aiCredits,
    aiEnabled:
      typeof planData.aiEnabled === "boolean"
        ? planData.aiEnabled
        : Boolean(planData.useOpenAi),
    aiAgentEnabled:
      typeof planData.aiAgentEnabled === "boolean"
        ? planData.aiAgentEnabled
        : Boolean(planData.useOpenAi)
  };

  const planSchema = Yup.object().shape({
    name: Yup.string()
      .min(2, "ERR_PLAN_INVALID_NAME")
      .required("ERR_PLAN_INVALID_NAME")
      .test(
        "Check-unique-name",
        "ERR_PLAN_NAME_ALREADY_EXISTS",
        async value => {
          if (value) {
            const planWithSameName = await Plan.findOne({
              where: { name: value }
            });

            return !planWithSameName;
          }
          return false;
        }
      )
  });

  try {
    await planSchema.validate({ name });
  } catch (err) {
    throw new AppError(err.message);
  }

  const firstMonthAmount = normalizeIntroPrice(planData.firstMonthAmount, planData.amount, planData.recurrence || "MENSAL");
  const plan = await Plan.create({ ...normalizedPlanData, firstMonthAmount });

  return plan;
};

export default CreatePlanService;
