import axios from "axios";
import puppeteer, { type Browser, type Page } from "puppeteer";
import {
  getStreamSession,
  removeStreamSession
} from "./stream";

const backendUrl = process.env.BACKEND_URL || "http://localhost:3333";
const workerSecret = process.env.WORKER_SECRET || "";

// Navegadores e paginas abertas por sessao
const activeBrowsers = new Map<number, Browser>();
const activePages = new Map<number, Page>();

async function reportWorker(
  sessionId: number,
  payload: { status?: string; workerUrl?: string | null; streamUrl?: string | null }
): Promise<void> {
  try {
    await axios.patch(
      `${backendUrl}/agent-computer/sessions/${sessionId}/worker`,
      payload,
      { headers: { "x-worker-secret": workerSecret }, timeout: 10000 }
    );
  } catch (err: any) {
    // eslint-disable-next-line no-console
    console.error(
      `[worker] falha ao reportar sessao ${sessionId}: ${err?.message || err}`
    );
  }
}

export async function handleStart({
  sessionId,
  companyId,
  userId,
  agentKey
}: {
  sessionId: number;
  companyId: number;
  userId: number;
  agentKey: string;
}): Promise<void> {
  await reportWorker(sessionId, { status: "starting" });

  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--window-size=1280,720"
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });

  // Pagina inicial: login do painel (o agente navega a partir daqui)
  await page.goto("https://chat.wapainel.com.br/login", {
    waitUntil: "domcontentloaded"
  });

  activeBrowsers.set(sessionId, browser);
  activePages.set(sessionId, page);

  // CDP screencast
  const client = await page.target().createCDPSession();
  await client.send("Page.startScreencast", {
    format: "jpeg",
    quality: 70,
    maxWidth: 1280
  });

  client.on("Page.screencastFrame", (params: any) => {
    const sess = getStreamSession(sessionId);
    if (sess) {
      sess.sendFrame(params.data);
    }
    void client.send("Page.screencastFrameAck", {
      sessionId: params.sessionId
    });
  });

  const host = process.env.WORKER_HOST || "localhost";
  const port = process.env.WORKER_PORT || "8080";
  const streamUrl = `ws://${host}:${port}/stream/${sessionId}`;
  const workerUrl = `http://${host}:${port}`;

  await reportWorker(sessionId, {
    status: "running",
    workerUrl,
    streamUrl
  });

  // eslint-disable-next-line no-console
  console.log(
    `[worker] sessao ${sessionId} rodando — stream ${streamUrl}`
  );
}

export async function handleStop(sessionId: number): Promise<void> {
  const browser = activeBrowsers.get(sessionId);
  if (browser) {
    try {
      await browser.close();
    } catch {
      // ignora erro ao fechar
    }
    activeBrowsers.delete(sessionId);
  }
  activePages.delete(sessionId);
  removeStreamSession(sessionId);

  await reportWorker(sessionId, { status: "stopped" });

  // eslint-disable-next-line no-console
  console.log(`[worker] sessao ${sessionId} encerrada`);
}
