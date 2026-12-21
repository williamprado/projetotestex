import Company from "../../models/Company";
import Plan from "../../models/Plan";
import { companyAccessDate } from "../SaasBillingService/CompanyBillingState";

const ShowPlanCompanyService = async (id: string | number): Promise<Company> => {
    const companies = await Company.findOne({
        where: { id },
        attributes: ["id", "name", "email", "status", "dueDate", "expiration_date", "recurrence", "billing_cycle", "createdAt", "phone", "document", "lastLogin"],
        order: [["name", "ASC"]],
        include: [
            {
                model: Plan, as: "plan",
                attributes: [
                    "id",
                    "name",
                    "users",
                    "connections",
                    "queues",
                    "amount",
                    "useWhatsapp",
                    "useFacebook",
                    "useInstagram",
                    "useCampaigns",
                    "useSchedules",
                    "useInternalChat",
                    "useExternalApi",
                    "useKanban",
                    "useOpenAi",
                    "useIntegrations",
                    "aiEnabled",
                    "aiDailyCredits",
                    "aiAgentEnabled",
                    "notifica_mehub",
                    "whatsapp_whatsmeow",
                    "whatsapp_whaleys",
                    "email",
                    "gestor_financas",
                    "gestor_financeiro_ia",
                    "usePropostas",
                    "useFollowUps",
                    "useWebphone",
                    "useWhatsmeowVoip",
                    "useAgentComputer",
                    "useCopiloto",
                    "recurrence",
                    "trial",
                    "trialDays"
                ]
            },
        ]
    });

    if (companies) companies.setDataValue("dueDate", companyAccessDate(companies));
    return companies;
};

export default ShowPlanCompanyService;
