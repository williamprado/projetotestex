import AppError from "../../errors/AppError";

// Limit paid media processing even for companies with unlimited AI credits.
// INCR and expiry are atomic to prevent permanent counters on process failure.
const SCRIPT = `local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
return n`;

export const enforceAgentTestAttachmentRateLimit = async (
  redis: { eval: (...args: any[]) => Promise<unknown> }, companyId: number
): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let count: number;
  try {
    count = Number(await Promise.race([
      redis.eval(SCRIPT, 1, `agent-test:media:${companyId}`),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("redis timeout")), 2000); })
    ]));
    if (!Number.isSafeInteger(count) || count < 1) throw new Error("invalid redis response");
  } catch (_) {
    throw new AppError("Não foi possível verificar o limite de anexos. Tente novamente.", 503);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (count > 10) throw new AppError("Limite de 10 testes com anexos por minuto atingido. Aguarde e tente novamente.", 429);
};
