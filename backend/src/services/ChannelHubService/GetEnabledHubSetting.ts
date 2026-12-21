import AppError from "../../errors/AppError";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import CompanyChannelHubSetting from "../../models/CompanyChannelHubSetting";
import { getCompanyHubSetting, getAccountHubSetting } from "./ZernioService";

// Porta de entrada dos módulos que consomem o hub (Postagens, Análise):
// o plano precisa incluir a API Canais E a empresa precisa ter chave ativa
// atribuída pelo superadmin. Centralizado aqui para que a regra seja a mesma
// em todos os módulos.
export const getEnabledHubSetting = async (
  companyId: number,
  accountId?: string,
  settingId?: number
): Promise<CompanyChannelHubSetting> => {
  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan" }]
  });

  if (!(company as any)?.plan?.useApiCanais) {
    throw new AppError("Seu plano não inclui a API Canais.", 403);
  }

  const setting = accountId ? await getAccountHubSetting(companyId, accountId) : await getCompanyHubSetting(companyId, settingId);
  if (!setting || !setting.active) {
    throw new AppError(
      "API Canais não configurada para sua empresa. Contate o suporte.",
      400
    );
  }

  return setting;
};

export default getEnabledHubSetting;
