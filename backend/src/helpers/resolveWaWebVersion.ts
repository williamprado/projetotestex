import logger from "../utils/logger";
import { loadBaileys } from "../utils/loadBaileys";

/**
 * Resolve a versão do WhatsApp Web anunciada no handshake.
 *
 * Contexto (incidente de 06/12/2026): o backend usava apenas
 * `fetchLatestBaileysVersion()`, que lê a versão do repositório do Baileys no
 * GitHub. Quando o WhatsApp sobe a versão mínima aceita, essa fonte pode ficar
 * defasada por dias e o servidor passa a fechar todo login com
 * `<failure reason="405">` (client_too_old). O fork instalado já expõe
 * `fetchLatestWaWebVersion()`, que lê a revisão viva de `web.whatsapp.com`.
 *
 * Ordem de resolução:
 *   1. versão viva do WhatsApp Web (fonte correta);
 *   2. versão publicada no GitHub do Baileys (fallback histórico);
 *   3. última versão válida em cache (se as duas fontes falharem).
 *
 * O resultado fica em cache por 6h para não bater na rede a cada reconexão.
 * Em caso de 405 a aplicação chama `invalidateWaWebVersionCache()` antes de
 * reagendar, forçando uma nova consulta.
 */

export type WaWebVersion = [number, number, number];

export type WaWebVersionResult = {
  version: WaWebVersion;
  isLatest: boolean;
  source: "live" | "baileys" | "cache";
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

let cached: { result: WaWebVersionResult; fetchedAt: number } | null = null;
let inFlight: Promise<WaWebVersionResult> | null = null;
let cacheGeneration = 0;

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} excedeu ${ms}ms`)),
      ms
    );
    timer.unref?.();

    promise.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });

const normalizeVersion = (version: unknown): WaWebVersion | null => {
  if (!Array.isArray(version) || version.length < 3) {
    return null;
  }

  const parsed = version.slice(0, 3).map(value => Number(value));
  if (parsed.some(value => !Number.isFinite(value) || value <= 0)) {
    return null;
  }

  return parsed as WaWebVersion;
};

const tryFetch = async (
  source: "live" | "baileys",
  fetcher: unknown
): Promise<WaWebVersionResult | null> => {
  if (typeof fetcher !== "function") {
    return null;
  }

  try {
    const result = await withTimeout(
      (fetcher as () => Promise<any>)(),
      FETCH_TIMEOUT_MS,
      source
    );

    const version = normalizeVersion(result?.version);
    if (!result?.isLatest || !version) {
      logger.warn(
        `[WaVersion] Fonte ${source} não retornou versão válida` +
          (result?.error?.message ? `: ${result.error.message}` : "")
      );
      return null;
    }

    return { version, isLatest: true, source };
  } catch (error: any) {
    logger.warn(`[WaVersion] Falha ao consultar fonte ${source}: ${error?.message || error}`);
    return null;
  }
};

const store = (
  result: WaWebVersionResult,
  generation: number
): WaWebVersionResult => {
  if (generation !== cacheGeneration) {
    // Um 405 invalidou o cache enquanto esta resolução estava em andamento:
    // não repopula o cache com uma versão possivelmente rejeitada.
    logger.warn(
      `[WaVersion] Versão v${result.version.join(".")} (fonte=${result.source}) descartada do cache: invalidação concorrente`
    );
    return result;
  }

  cached = { result, fetchedAt: Date.now() };
  logger.info(
    `[WaVersion] Versão do WhatsApp Web resolvida: v${result.version.join(".")} (fonte=${result.source})`
  );
  return result;
};

/** Descarta o cache. Deve ser chamado quando o WhatsApp responde 405. */
export const invalidateWaWebVersionCache = (): void => {
  if (cached) {
    logger.warn(
      `[WaVersion] Invalidando cache (v${cached.result.version.join(".")}) após rejeição do WhatsApp`
    );
  }
  cached = null;
  cacheGeneration += 1;
};

export const resolveWaWebVersion = async (
  options: { forceRefresh?: boolean } = {}
): Promise<WaWebVersionResult> => {
  if (
    !options.forceRefresh &&
    cached &&
    Date.now() - cached.fetchedAt < CACHE_TTL_MS
  ) {
    return { ...cached.result, source: "cache" };
  }

  if (inFlight) {
    return inFlight;
  }

  inFlight = (async () => {
    const generation = cacheGeneration;
    const baileys: any = await loadBaileys();

    const live = await tryFetch("live", baileys.fetchLatestWaWebVersion);
    if (live) {
      return store(live, generation);
    }

    const fromGithub = await tryFetch("baileys", baileys.fetchLatestBaileysVersion);
    if (fromGithub) {
      return store(fromGithub, generation);
    }

    if (cached) {
      logger.warn(
        "[WaVersion] Nenhuma fonte disponível; reutilizando a última versão válida em cache"
      );
      return cached.result;
    }

    // Último recurso: aceita a versão empacotada devolvida pelas duas funções
    // (mesmo com isLatest=false) em vez de falhar a inicialização. Sem isso a
    // sessão ficaria presa em OPENING quando as duas fontes de rede falhassem.
    // Não cacheamos, para tentar a fonte viva na próxima conexão.
    const bundledCandidates = [
      baileys.fetchLatestWaWebVersion,
      baileys.fetchLatestBaileysVersion
    ];

    for (const fetcher of bundledCandidates) {
      if (typeof fetcher !== "function") {
        continue;
      }

      try {
        // Timeout também aqui: sem ele, um fetch pendurado no fallback trava
        // `initWASocket` para sempre e a sessão nunca sai de OPENING.
        const raw = await withTimeout(
          (fetcher as () => Promise<any>)(),
          FETCH_TIMEOUT_MS,
          "bundled"
        );
        const bundled = normalizeVersion(raw?.version);

        if (bundled) {
          logger.error(
            `[WaVersion] Nenhuma fonte confirmada; usando versão empacotada v${bundled.join(".")} — risco de 405`
          );
          return { version: bundled, isLatest: false, source: "cache" };
        }
      } catch (error: any) {
        logger.warn(
          `[WaVersion] Falha ao obter versão empacotada: ${error?.message || error}`
        );
      }
    }

    throw new Error("Não foi possível resolver a versão do WhatsApp Web");
  })();

  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
};
