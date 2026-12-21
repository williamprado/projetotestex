import { Op } from "sequelize";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import AiFollowUpPolicy from "../../models/AiFollowUpPolicy";
import { getPlanAiSnapshot } from "../AIProviderService/AIProviderService";
import logger from "../../utils/logger";
import { dueSlots, getLocalNow } from "./AiFollowUpPolicyService";
import { runAiFollowUpAnalysis } from "./AiFollowUpAnalysisService";
import { runAiFollowUpDispatch } from "./AiFollowUpDispatchService";

// Agendador (roda a cada minuto): para cada empresa com o follow-up autônomo
// ligado, executa a ANÁLISE e o DISPARO nos horários configurados (fuso da
// empresa), com trava por slot (data + hora) para não repetir.

let running = false;

export const runAiFollowUpScheduler = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    const policies = await AiFollowUpPolicy.findAll({
      where: { enabled: true },
      include: [
        {
          model: Company,
          as: "company",
          attributes: ["id", "status", "name"],
          include: [{ model: Plan, as: "plan" }]
        }
      ]
    }).catch(() => [] as AiFollowUpPolicy[]);

    // Instante do tick congelado: uma empresa lenta não pode fazer a
    // seguinte perder o horário. Empresas rodam em paralelo (cada uma tem a
    // própria trava de análise/disparo).
    const tickAt = new Date();

    await Promise.allSettled(
      policies.map(async policy => {
        const company: any = (policy as any).company;
        if (!company?.status) return;
        const planInfo = getPlanAiSnapshot(company.plan);
        if (!planInfo.aiEnabled || !planInfo.aiAgentEnabled) return;

        const now = getLocalNow(policy.timezone, tickAt);
        // Chaves "YYYY-MM-DD HH:MM" comparam em ordem cronológica: só slots
        // posteriores ao último executado contam (evita alternar entre dois
        // horários próximos dentro da tolerância).
        const isNew = (last: string | null, slot: string) => !last || `${now.isoDate} ${slot}` > last;

        const analysisDue = dueSlots(policy.analysisTimes || [], now)
          .filter(slot => isNew(policy.lastAnalysisSlot, slot))
          .pop();
        if (analysisDue) {
          const key = `${now.isoDate} ${analysisDue}`;
          // Marca o slot de forma atômica antes de rodar: a análise leva
          // minutos e o agendador voltaria no minuto seguinte (ou noutra
          // instância).
          const [claimed] = await AiFollowUpPolicy.update(
            { lastAnalysisSlot: key },
            { where: { id: policy.id, [Op.or]: [{ lastAnalysisSlot: null }, { lastAnalysisSlot: { [Op.lt]: key } }] } }
          );
          if (claimed) {
            logger.info(`[AiFollowUp] análise agendada companyId=${policy.companyId} slot=${analysisDue}`);
            await runAiFollowUpAnalysis(policy.companyId, { trigger: "scheduled" }).catch(err =>
              logger.error(`[AiFollowUp] análise agendada falhou companyId=${policy.companyId}: ${err?.message}`)
            );
          }
        }

        const dispatchDue = dueSlots(policy.dispatchTimes || [], now)
          .filter(slot => isNew(policy.lastDispatchSlot, slot))
          .pop();
        if (dispatchDue) {
          const key = `${now.isoDate} ${dispatchDue}`;
          const [claimed] = await AiFollowUpPolicy.update(
            { lastDispatchSlot: key },
            { where: { id: policy.id, [Op.or]: [{ lastDispatchSlot: null }, { lastDispatchSlot: { [Op.lt]: key } }] } }
          );
          if (claimed) {
            logger.info(`[AiFollowUp] disparo agendado companyId=${policy.companyId} slot=${dispatchDue}`);
            await runAiFollowUpDispatch(policy.companyId, { trigger: "scheduled" }).catch(err =>
              logger.error(`[AiFollowUp] disparo agendado falhou companyId=${policy.companyId}: ${err?.message}`)
            );
          }
        }
      })
    );
  } finally {
    running = false;
  }
};
