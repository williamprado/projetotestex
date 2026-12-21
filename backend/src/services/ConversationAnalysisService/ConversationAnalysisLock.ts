import { randomBytes } from "crypto";

export interface AnalysisLockRedis {
  set(key: string, value: string, mode: "PX", ttl: number, condition: "NX"): Promise<string | null>;
  eval(script: string, keyCount: number, key: string, token: string): Promise<unknown>;
}

const RELEASE_SCRIPT = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

export const acquireConversationAnalysisLock = async (
  redis: AnalysisLockRedis,
  key: string,
  ttlMs = 120000
): Promise<null | { release: () => Promise<void> }> => {
  const token = randomBytes(24).toString("hex");
  const acquired = await redis.set(key, token, "PX", ttlMs, "NX");
  if (acquired !== "OK") return null;
  let released = false;
  return {
    release: async () => {
      if (released) return;
      released = true;
      await redis.eval(RELEASE_SCRIPT, 1, key, token);
    }
  };
};
