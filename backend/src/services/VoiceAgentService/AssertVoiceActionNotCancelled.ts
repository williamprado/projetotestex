import AppError from "../../errors/AppError";

export const assertVoiceActionNotCancelled = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new AppError("Ação de voz cancelada.", 499);
};
