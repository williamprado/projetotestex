export const REDIS_URI_CONNECTION = process.env.REDIS_URI || "";
export const REDIS_OPT_LIMITER_MAX = process.env.REDIS_OPT_LIMITER_MAX || 1;
export const REDIS_OPT_LIMITER_DURATION =
  process.env.REDIS_OPT_LIMITER_DURATION || 3000;

// REDIS_SECRET_KEY é config legada (não há uso de segredo nas conexões atuais
// de cache/queue). Opcional: NÃO derrubar o boot se ausente — producao nao a
// define e um throw aqui viraria crash loop sem ganho de seguranca algum.
const redisSecretKey = process.env.REDIS_SECRET_KEY || "";
if (!redisSecretKey) {
  console.warn("REDIS_SECRET_KEY não definido — seguindo sem ele (config legada, sem uso atual).");
}
export const REDIS_SECRET_KEY = redisSecretKey;

export const REDIS_URI_MSG_CONN = process.env.REDIS_URI_ACK || "";
export const INTERNAL_MESSAGE_SYNC_REDIS_URI =
  process.env.INTERNAL_MESSAGE_SYNC_REDIS_URI || process.env.REDIS_URI || "";
