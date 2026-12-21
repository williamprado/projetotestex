/** True when a Baileys message carries audio, image, or document content. */
const hasInboundAIAttachment = (message: any): boolean => {
  const payload = message?.ephemeralMessage?.message ||
    message?.viewOnceMessageV2?.message ||
    message?.viewOnceMessage?.message ||
    message;
  return Boolean(
    payload?.audioMessage ||
    payload?.imageMessage ||
    payload?.documentMessage ||
    payload?.documentWithCaptionMessage?.message?.documentMessage
  );
};

export default hasInboundAIAttachment;
