// Legacy Baileys sessions persist "stable" / "beta" in Whatsapps.provider.
// Explicit HTTP channels take precedence over that historical default.
export const groupProviderType = (wa: { provider?: string; channel?: string }): string | null => {
  const channel = String(wa.channel || "whatsapp").trim().toLowerCase();
  if (channel === "whatsapp_wacalls") return "wacalls";
  if (channel === "whatsapp_whatsmeow") return "whatsmeow";
  if (channel !== "whatsapp") return null;
  const provider = String(wa.provider || "").trim().toLowerCase();
  if (["", "stable", "beta", "baileys"].includes(provider)) return "baileys";
  return ["whaileys", "wacalls", "whatsmeow"].includes(provider) ? provider : null;
};
