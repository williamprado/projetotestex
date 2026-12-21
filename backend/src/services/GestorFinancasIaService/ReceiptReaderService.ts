import AppError from "../../errors/AppError";
import logger from "../../utils/logger";
import { finalizeAIUsage } from "../AIProviderService/AIProviderService";
import { hasMediaChain, readMediaWithChain } from "../AIProviderService/AiMediaService";
import { resolveFinanceAi, runFinanceCompletion } from "./GestorFinancasAiRunnerService";

// Leitura de comprovante (PNG, JPG, GIF, WEBP ou PDF) para o Gestor
// Financeiro IA. Estratégia, em ordem:
//
// 1. PDF com texto: extrai o texto (pdf-parse) e manda para o modelo de
//    TEXTO do provedor global. Não gasta visão e funciona em qualquer
//    provedor.
// 2. Imagem, ou PDF escaneado (sem texto): usa a cadeia "IA de Mídia" do
//    SuperAdmin (OpenAI, OpenRouter, Groq, NVIDIA, Gemini ou Claude com
//    modelo de visão). PDF escaneado vira imagem da primeira página antes,
//    para os provedores compatíveis com OpenAI que não aceitam PDF.
// 3. Sem cadeia de mídia configurada: cai no provedor global de texto com a
//    imagem anexada (funciona quando o modelo do SuperAdmin enxerga imagem).

export interface ReceiptInput {
  companyId: number;
  base64: string;
  mimeType: string;
  fileName?: string;
  requestedProvider?: string | null;
  requestedModel?: string | null;
}

export interface ReceiptData {
  file_name: string;
  tipo: "receita" | "despesa";
  descricao: string;
  valor: number;
  categoria: string;
  data: string;
  confianca: number;
  status: "pending";
}

export interface ReceiptReadResult {
  data: ReceiptData;
  provider: string;
  model: string;
  source: "pdf_text" | "media_chain" | "general_provider";
  creditInfo: any;
}

const MAX_PDF_TEXT_CHARS = 12000;
const MIN_PDF_TEXT_CHARS = 40;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

const EXTRACTION_PROMPT = `Você lê comprovantes financeiros brasileiros (PIX, boleto, cartão, nota fiscal, recibo, extrato) e extrai os dados em JSON.

Responda SOMENTE com um JSON válido, sem comentários e sem markdown, neste formato:
{
  "tipo": "receita" ou "despesa",
  "descricao": "descrição curta e clara da transação (ex.: Pagamento PIX para Mercado Silva)",
  "valor": número em reais, com ponto decimal (ex.: 1250.50),
  "categoria": "categoria apropriada (ex.: Alimentação, Moradia, Transporte, Saúde, Salário, Vendas)",
  "data": "data da transação em YYYY-MM-DD",
  "confianca": número de 0 a 100 indicando sua certeza
}

Regras:
- "despesa" quando o dono do comprovante pagou/enviou dinheiro; "receita" quando recebeu.
- Se houver vários valores, use o valor total pago/recebido.
- Se a data não aparecer, use a data de hoje.
- Nunca invente valores: se não conseguir ler, use 0 e confianca baixa.`;

const extractJson = (content: string): Record<string, any> => {
  const clean = String(content || "").replace(/```json\s*|\s*```/g, "").trim();
  try {
    return JSON.parse(clean);
  } catch {
    const match = clean.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("A IA não devolveu um JSON com os dados do comprovante.");
    return JSON.parse(match[0]);
  }
};

const parseMoney = (raw: any): number => {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.abs(raw) : 0;
  let text = String(raw ?? "").replace(/[^\d.,-]/g, "");
  if (!text) return 0;
  if (text.includes(",") && text.lastIndexOf(",") > text.lastIndexOf(".")) {
    text = text.replace(/\./g, "").replace(",", ".");
  } else {
    text = text.replace(/,/g, "");
  }
  const value = Number(text);
  return Number.isFinite(value) ? Math.abs(value) : 0;
};

const todayIso = (): string => new Date().toISOString().slice(0, 10);

const parseDate = (raw: any): string => {
  const text = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const br = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/);
  if (br) {
    const year = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${year}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
  }
  const parsed = new Date(text);
  if (text && !Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return todayIso();
};

const normalizeReceipt = (analysis: Record<string, any>, fileName?: string): ReceiptData => {
  const tipoRaw = String(analysis.tipo || "").toLowerCase();
  const tipo: "receita" | "despesa" = tipoRaw.includes("receita") ? "receita" : "despesa";
  const confianca = Math.max(0, Math.min(100, Number(analysis.confianca || 0) || 0));
  return {
    file_name: fileName || "comprovante",
    tipo,
    descricao: String(analysis.descricao || "Comprovante").trim().slice(0, 255),
    valor: parseMoney(analysis.valor),
    categoria: String(analysis.categoria || "Sem categoria").trim().slice(0, 100),
    data: parseDate(analysis.data),
    confianca,
    status: "pending"
  };
};

interface PdfContent {
  text: string;
  firstPagePng: string | null;
}

// pdf-parse v2: classe PDFParse com getText() e getScreenshot() (renderiza a
// página com @napi-rs/canvas, sem depender de binário externo).
const readPdf = async (base64: string): Promise<PdfContent> => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PDFParse } = require("pdf-parse");
  const buffer = Buffer.from(base64, "base64");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const textResult = await parser.getText({ first: 3, pageJoiner: "" });
    const text = String(textResult?.text || "").replace(/\s+/g, " ").trim();

    let firstPagePng: string | null = null;
    if (text.length < MIN_PDF_TEXT_CHARS) {
      try {
        const shot = await parser.getScreenshot({ first: 1, desiredWidth: 1400, imageBuffer: false });
        const page: any = shot?.pages?.[0];
        const dataUrl: string = page?.dataUrl || "";
        firstPagePng = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl || null;
      } catch (err: any) {
        logger.warn(`[ReceiptReader] não foi possível renderizar o PDF em imagem: ${err?.message}`);
      }
    }
    return { text, firstPagePng };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
};

const registerUsage = async (
  companyId: number,
  provider: string,
  usageMode: "system" | "own",
  model: string,
  status: "success" | "error",
  metadata: Record<string, any>,
  errorCode?: string
) =>
  finalizeAIUsage({
    companyId,
    provider,
    usageMode,
    requestType: "gestor_financeiro_ia",
    model,
    status,
    errorCode: errorCode || null,
    metadata
  }).catch(() => undefined);

export const readReceipt = async (input: ReceiptInput): Promise<ReceiptReadResult> => {
  const { companyId, fileName } = input;
  const mimeType = String(input.mimeType || "").toLowerCase();
  const base64 = String(input.base64 || "").replace(/^data:[^;]+;base64,/, "");

  if (!base64) throw new AppError("Arquivo inválido para análise.", 400);
  if (mimeType !== "application/pdf" && !ACCEPTED_IMAGE_TYPES.includes(mimeType)) {
    throw new AppError("Formato não suportado. Envie PNG, JPG, GIF, WEBP ou PDF.", 400);
  }

  // ---------- 1. PDF com texto: modelo de texto do provedor global ----------
  let imageBase64 = base64;
  let imageMime = mimeType;
  let pdfText = "";

  if (mimeType === "application/pdf") {
    const pdf = await readPdf(base64);
    pdfText = pdf.text;
    if (pdfText.length >= MIN_PDF_TEXT_CHARS) {
      const { resolved, model } = await resolveFinanceAi(companyId, input.requestedProvider, input.requestedModel);
      try {
        const content = await runFinanceCompletion({
          resolved,
          model,
          systemPrompt: EXTRACTION_PROMPT,
          userText: `Texto extraído do comprovante "${fileName || "comprovante.pdf"}":\n\n${pdfText.slice(0, MAX_PDF_TEXT_CHARS)}`,
          temperature: 0.1,
          maxTokens: 500
        });
        const data = normalizeReceipt(extractJson(content), fileName);
        const creditInfo = await registerUsage(companyId, resolved.provider, resolved.usageMode, model, "success", {
          fileName,
          mimeType,
          source: "pdf_text"
        });
        return { data, provider: resolved.provider, model, source: "pdf_text", creditInfo };
      } catch (err: any) {
        await registerUsage(companyId, resolved.provider, resolved.usageMode, model, "error", { fileName, message: err?.message }, "provider_error");
        throw err;
      }
    }

    if (!pdf.firstPagePng) {
      throw new AppError(
        "Não foi possível ler este PDF (sem texto e sem imagem renderizável). Envie uma foto ou print do comprovante.",
        422
      );
    }
    imageBase64 = pdf.firstPagePng;
    imageMime = "image/png";
  }

  // ---------- 2. Imagem pela cadeia "IA de Mídia" do SuperAdmin ----------
  if (await hasMediaChain()) {
    const result = await readMediaWithChain(imageBase64, imageMime, {
      prompt: EXTRACTION_PROMPT,
      maxTokens: 500
    });
    if (result) {
      try {
        const data = normalizeReceipt(extractJson(result.text), fileName);
        const creditInfo = await registerUsage(companyId, result.provider, "system", result.model, "success", {
          fileName,
          mimeType,
          source: "media_chain"
        });
        return { data, provider: result.provider, model: result.model, source: "media_chain", creditInfo };
      } catch (err: any) {
        await registerUsage(companyId, result.provider, "system", result.model, "error", { fileName, message: err?.message }, "invalid_json");
        throw new AppError(
          "A IA de mídia leu o arquivo, mas não devolveu os campos do comprovante. Tente uma imagem mais nítida.",
          422
        );
      }
    }
    logger.warn(`[ReceiptReader] cadeia de mídia sem resposta para company=${companyId}; caindo para o provedor global`);
  }

  // ---------- 3. Sem cadeia: provedor global de texto com a imagem anexada ----------
  const { resolved, model } = await resolveFinanceAi(companyId, input.requestedProvider, input.requestedModel);
  try {
    const content = await runFinanceCompletion({
      resolved,
      model,
      systemPrompt: EXTRACTION_PROMPT,
      userText: `Leia o comprovante "${fileName || "comprovante"}" anexado e extraia os dados.`,
      image: { mimeType: imageMime, base64: imageBase64 },
      temperature: 0.1,
      maxTokens: 500
    });
    const data = normalizeReceipt(extractJson(content), fileName);
    const creditInfo = await registerUsage(companyId, resolved.provider, resolved.usageMode, model, "success", {
      fileName,
      mimeType,
      source: "general_provider"
    });
    return { data, provider: resolved.provider, model, source: "general_provider", creditInfo };
  } catch (err: any) {
    await registerUsage(companyId, resolved.provider, resolved.usageMode, model, "error", { fileName, message: err?.message }, "provider_error");
    logger.error(
      `[ReceiptReader] leitura falhou provider=${resolved.provider} model=${model}: ${err?.message}`
    );
    if (err instanceof AppError) throw err;
    throw new AppError(
      `Não foi possível ler o comprovante com o provedor ${resolved.provider} (${model}). Configure a "IA de Mídia" no SuperAdmin com um modelo de visão. Detalhe: ${String(err?.message || "").slice(0, 200)}`,
      502
    );
  }
};

export default { readReceipt };
