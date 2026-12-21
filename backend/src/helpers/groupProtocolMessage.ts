// Use protocol fields, never MIME or caption text, to distinguish stickers,
// documents and other categories used by group moderation.
export const unwrapGroupProtocolMessage = (value: any): any => {
  let message = value || {};
  for (let depth = 0; depth < 5; depth++) {
    const nested = message.ephemeralMessage?.message || message.viewOnceMessage?.message ||
      message.viewOnceMessageV2?.message || message.documentWithCaptionMessage?.message;
    if (!nested) break;
    message = nested;
  }
  return message;
};

const kinds: Array<[string, string]> = [
  ["stickerMessage", "sticker"], ["documentMessage", "document"],
  ["audioMessage", "audio"], ["imageMessage", "image"], ["videoMessage", "video"],
  ["contactMessage", "contact"], ["contactsArrayMessage", "contact"],
  ["locationMessage", "location"], ["liveLocationMessage", "location"],
  ["pollCreationMessage", "poll"], ["pollCreationMessageV2", "poll"], ["pollCreationMessageV3", "poll"],
  ["eventMessage", "event"], ["productMessage", "product"],
  ["requestPaymentMessage", "payment"], ["sendPaymentMessage", "payment"]
];
export const groupProtocolMessageKind = (raw: any): string | null => {
  const message = unwrapGroupProtocolMessage(raw);
  return kinds.find(([field]) => message[field] && typeof message[field] === "object")?.[1] || null;
};
export const groupProtocolMessageText = (raw: any): string => {
  const message = unwrapGroupProtocolMessage(raw);
  const text = message.conversation || message.extendedTextMessage?.text || message.imageMessage?.caption || message.videoMessage?.caption || message.documentMessage?.caption;
  return typeof text === "string" ? text : "";
};
export const groupProtocolMessageLabel = (kind: string): string => ({
  sticker: "Figurinha", document: "Documento", audio: "Áudio", image: "Imagem", video: "Vídeo",
  contact: "Contato compartilhado", location: "Localização compartilhada", poll: "Enquete",
  event: "Evento", product: "Produto", payment: "Pagamento"
} as Record<string, string>)[kind] || "Mídia recebida";
