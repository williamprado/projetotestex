import Whatsapp from "../../models/Whatsapp";
import { getCompanyHubSettings, listAccounts } from "./ZernioService";
import logger from "../../utils/logger";

// Espelha localmente as contas conectadas no hub (Instagram, Facebook,
// WhatsApp oficial).
//
// Por que isto existe: a linha de conexão do hub nascia preguiçosa, no PRIMEIRO
// webhook de mensagem. Funciona para atender, mas quebra tudo o que precisa da
// conexão ANTES de alguém falar com a empresa — e o caso concreto é vincular o
// agente de IA ao canal. O gestor conectava o Instagram, abria o agente, e na
// lista de canais só aparecia o WhatsApp. Ele concluía, com razão, que o agente
// não funcionava fora do WhatsApp.
//
// A conta já foi conectada pelo gestor: criar o espelho dela não conecta nada
// novo nem fala com cliente nenhum. É só deixar de esconder o que existe.

const NOMES: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp API",
  tiktok: "TikTok"
};

const nomeDaConta = (platform: string, username?: string | null): string => {
  const base = NOMES[platform] || platform;
  const perfil = String(username || "").trim();
  // Duas contas do mesmo canal viram duas linhas com o mesmo nome se o perfil
  // não entrar: na hora de escolher o canal do agente, não dá para saber qual
  // é qual.
  return perfil ? `${base} · ${perfil}` : base;
};

export const syncHubConnections = async (
  companyId: number
): Promise<Whatsapp[]> => {
  const settings = await getCompanyHubSettings(companyId);
  if (!settings.length) {
    logger.info(`[HubConexões] empresa ${companyId} sem API Canais ativa; nada a espelhar`);
    return [];
  }

  const resultado: Whatsapp[] = [];
  for (const setting of settings) {
    const accounts = await listAccounts(setting).catch((err: any) => {
      logger.warn(
        `[HubConexões] falha ao listar contas da empresa ${companyId}: ${err?.message}`
      );
      return [] as any[];
    });

    for (const account of accounts) {
      const accountId = String(account?._id || account?.id || "").trim();
      if (!accountId) continue;

      const platform = String(account?.platform || "").toLowerCase();
      const nome = nomeDaConta(platform, account?.username || account?.name);

      // eslint-disable-next-line no-await-in-loop
      const existente = await Whatsapp.findOne({
        where: { companyId, zernioAccountId: accountId }
      });

      if (existente) {
        // Conta presente no hub = conectada: reativa o espelho que foi marcado
        // como desconectado ao sair e voltou a ser conectado depois.
        if (
          existente.name !== nome ||
          existente.channel !== platform ||
          existente.status !== "CONNECTED" || existente.channelHubSettingId !== setting.id
        ) {
          // eslint-disable-next-line no-await-in-loop
          await existente.update({ name: nome, channel: platform, status: "CONNECTED", channelHubSettingId: setting.id });
        }
        resultado.push(existente);
        // eslint-disable-next-line no-continue
        continue;
      }

      try {
        // eslint-disable-next-line no-await-in-loop
        const criada = await Whatsapp.create({
          companyId,
          zernioAccountId: accountId,
          channelHubSettingId: setting.id,
          name: nome,
          number: `zernio:${accountId}`,
          channel: platform,
          provider: "zernio",
          status: "CONNECTED",
          session: "zernio",
          token: "",
          isDefault: false,
          allowGroup: false
        } as any);
        resultado.push(criada);
      } catch (err: any) {
        // Uma conta que falha não impede as outras: o gestor prefere ver três de
        // quatro canais a ver a tela vazia.
        logger.warn(
          `[HubConexões] falha ao espelhar a conta ${accountId} da empresa ${companyId}: ${err?.message}`
        );
      }
    }

    logger.info(
      `[HubConexões] empresa ${companyId}: ${accounts.length} conta(s) no hub, ${resultado.length} espelhada(s)`
    );

  }
  return resultado;
};

export default syncHubConnections;
