import { BaileysProvider } from "./BaileysProvider";
import { WhaileysProvider } from "./WhaileysProvider";
import { WhatsMeowProvider } from "./WhatsMeowProvider";
import { WaCallsProvider } from "./WaCallsProvider";
import { BaseProvider } from "./BaseProvider";
import { groupProviderType } from "./GroupProviderType";

export class ProviderFactory {
  static createProvider(whatsapp: any, wbot: any, tenantId?: number | string): BaseProvider {
    const providerType = groupProviderType(whatsapp || {}) ||
      whatsapp?.provider ||
      (whatsapp?.channel === "whatsapp_wacalls"
        ? "wacalls"
        : whatsapp?.channel === "whatsapp_whatsmeow"
        ? "whatsmeow"
        : "baileys");

    switch (providerType) {
      case "wacalls":
        return new WaCallsProvider(whatsapp, tenantId);
      case "baileys":
        return new BaileysProvider(wbot, tenantId);
      case "whaileys":
        return new WhaileysProvider(wbot, tenantId);
      case "whatsmeow":
        return new WhatsMeowProvider(whatsapp, tenantId);
      default:
        // By default use Baileys
        return new BaileysProvider(wbot, tenantId);
    }
  }
}
