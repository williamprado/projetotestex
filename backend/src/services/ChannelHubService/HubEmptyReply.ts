// A provider can return an empty answer even after a tool has run. Avoid
// asserting that the underlying action succeeded or failed in this fallback.
export const HUB_EMPTY_REPLY = "Desculpe, não consegui formular uma resposta agora. Nossa equipe pode verificar sua solicitação.";

export const resolveHubEmptyReply = (reply: string, sentMediaCount: number): string => {
  const cleaned = String(reply || "").trim();
  return cleaned || (sentMediaCount > 0 ? "" : HUB_EMPTY_REPLY);
};

/** Count only attachments whose transport accepted the send. */
export const countSentHubMedia = async <T>(
  media: T[],
  send: (item: T) => Promise<unknown>,
  onError: (error: unknown) => void
): Promise<number> => {
  let sent = 0;
  for (const item of media) {
    try {
      // Keep sends sequential to preserve message order.
      // eslint-disable-next-line no-await-in-loop
      await send(item);
      sent += 1;
    } catch (error) {
      onError(error);
    }
  }
  return sent;
};
