import AppError from "../../errors/AppError";
import Company from "../../models/Company";
import Plan from "../../models/Plan";
import Whatsapp from "../../models/Whatsapp";
import { getRawCallProviderSettings } from "./CallProviderSettingsService";
import { StartCallProviderParams } from "./CallProviderTypes";
import {
  bridgeStartCall,
  isVoipBridgeConfigured
} from "./WhatsmeowVoipBridgeClient";
import logger from "../../utils/logger";

type WhatsmeowVoipStartResult = {
  provider: "whatsmeow";
  configured: boolean;
  started: boolean;
  callId?: string;
  message: string;
};

// Módulo Wacalls liberado no plano pelo super admin (Plan.useWhatsmeowVoip).
const assertPlanAllowsWhatsmeowVoip = async (companyId: number): Promise<void> => {
  const company = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan", attributes: ["id", "useWhatsmeowVoip"] }]
  });
  if (!(company as any)?.plan?.useWhatsmeowVoip) {
    throw new AppError(
      "Chamada WhatsMeow VoIP não está liberada no plano desta empresa. Peça ao administrador para habilitar o módulo no plano.",
      403
    );
  }
};

// Precisa existir uma conexão whatsmeow conectada para a empresa colocar a
// chamada nativa por ela.
const hasConnectedWhatsmeow = async (companyId: number): Promise<boolean> => {
  const count = await Whatsapp.count({
    where: { companyId, provider: "whatsmeow", status: "CONNECTED" }
  });
  return count > 0;
};

export const startWhatsmeowVoipCall = async (
  params: StartCallProviderParams
): Promise<WhatsmeowVoipStartResult> => {
  await assertPlanAllowsWhatsmeowVoip(params.companyId);

  const settings = await getRawCallProviderSettings(params.companyId);
  const connected = await hasConnectedWhatsmeow(params.companyId);

  logger.info(
    `[WhatsmeowVoip] start_requested companyId=${params.companyId} to=${String(params.toNumber).slice(-4)} runtimeEnabled=${Boolean((settings as any)?.whatsmeowVoipEnabled)} connected=${connected}`
  );

  if (!connected) {
    throw new AppError(
      "Nenhuma conexão WhatsMeow conectada para realizar a chamada.",
      409
    );
  }

  // Duplo gate: além do plano (acima), o toggle de runtime precisa estar
  // ligado (Configurações de Chamadas) e o voip-bridge (fork whatsmeow,
  // voip-bridge-server) precisa estar configurado via WHATSMEOW_VOIP_URL.
  if (!(settings as any)?.whatsmeowVoipEnabled) {
    throw new AppError(
      "Chamada WhatsMeow VoIP liberada no plano, mas desativada nas Configurações de Chamadas desta empresa.",
      501
    );
  }

  if (!isVoipBridgeConfigured()) {
    throw new AppError(
      "Serviço de voz WhatsMeow não configurado neste servidor (WHATSMEOW_VOIP_URL).",
      501
    );
  }

  const callId = await bridgeStartCall(params.toNumber);

  logger.info(
    `[WhatsmeowVoip] call_started companyId=${params.companyId} callId=${callId}`
  );

  return {
    provider: "whatsmeow",
    configured: true,
    started: true,
    callId,
    message: "Chamada WhatsMeow iniciada — aguardando o destino atender."
  };
};

// Guarda comum dos endpoints de sinalização (SDP/accept/reject/end):
// mesmo plano + toggle exigidos no start.
export const assertWhatsmeowVoipAllowed = async (
  companyId: number
): Promise<void> => {
  await assertPlanAllowsWhatsmeowVoip(companyId);
  const settings = await getRawCallProviderSettings(companyId);
  if (!(settings as any)?.whatsmeowVoipEnabled) {
    throw new AppError(
      "WhatsMeow VoIP está desativado nas Configurações de Chamadas desta empresa.",
      403
    );
  }
};
