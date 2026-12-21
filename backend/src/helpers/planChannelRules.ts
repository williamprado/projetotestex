interface PlanLike {
  useWhatsapp?: boolean | null;
  useFacebook?: boolean | null;
  useInstagram?: boolean | null;
  notifica_mehub?: boolean | null;
  whatsapp_whatsmeow?: boolean | null;
  whatsapp_whaleys?: boolean | null;
  email?: boolean | null;
  useApiCanais?: boolean | null;
  useWhatsmeowVoip?: boolean | null;
}

interface ChannelTarget {
  channel?: string | null;
  notificameHub?: boolean | null;
  // Quem fornece a conexão. As do hub (Zernio) têm channel "instagram",
  // "facebook" ou "whatsapp" igual às da integração Meta oficial, mas são
  // liberadas por outro flag do plano.
  provider?: string | null;
}

export const getPlanChannelLabel = ({ channel, notificameHub }: ChannelTarget): string => {
  if (notificameHub) {
    return "Notifica MeHub";
  }

  switch (channel) {
    case "facebook":
      return "Facebook";
    case "instagram":
      return "Instagram";
    case "whatsapp_whaileys":
      return "WhatsApp Whaleys";
    case "whatsapp_whatsmeow":
      return "WhatsApp WhatsMeow";
    case "whatsapp_wacalls":
      return "Wacalls — ligações WhatsApp";
    case "email":
      return "E-mail";
    case "whatsapp":
    default:
      return "WhatsApp";
  }
};

export const isPlanChannelEnabled = (
  plan: PlanLike | null | undefined,
  { channel, notificameHub, provider }: ChannelTarget
): boolean => {
  // Legacy WhatsMeow stays suspended; Wacalls is controlled by its plan flag.
  if (channel === "whatsapp_whatsmeow") return false;
  if (!plan) {
    return true;
  }

  if (notificameHub) {
    return Boolean(plan.notifica_mehub);
  }

  // Conexão do hub é governada pela API Canais, e não por useInstagram e
  // useFacebook, que são os flags da integração Meta oficial. Sem esta regra
  // a conexão do Instagram existia no banco e sumia da lista de canais: o
  // gestor conectava o Instagram e, na hora de vincular o agente, só via o
  // WhatsApp.
  if (String(provider || "").toLowerCase() === "zernio") {
    return Boolean(plan.useApiCanais);
  }

  switch (channel) {
    case "facebook":
      return plan.useFacebook !== false;
    case "instagram":
      return plan.useInstagram !== false;
    case "whatsapp_whaileys":
      return Boolean(plan.whatsapp_whaleys);
    case "whatsapp_whatsmeow":
      return false; // Integração preservada no código, desativada durante a nova arquitetura.
    case "whatsapp_wacalls":
      return Boolean(plan.useWhatsmeowVoip);
    case "email":
      return Boolean(plan.email);
    case "whatsapp":
      return plan.useWhatsapp !== false;
    default:
      return true;
  }
};
