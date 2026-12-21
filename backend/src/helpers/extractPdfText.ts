export interface ExtractedPdfText {
  text: string;
  numpages: number;
  info?: { Author?: string; Keywords?: string };
}

// Shared local adapter for pdf-parse v2. Callers retain their own upload,
// tenant-path and network limits; this function never fetches a URL.
export const extractPdfText = async (buffer: Buffer, maxPages?: number): Promise<ExtractedPdfText> => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("EMPTY_PDF_BUFFER");
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PDFParse } = require("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const boundedPages = Number.isSafeInteger(maxPages) && Number(maxPages) > 0
      ? Number(maxPages)
      : undefined;
    const result = await parser.getText({ pageJoiner: "\n", ...(boundedPages ? { first: boundedPages } : {}) });
    // Metadata is optional: a malformed info dictionary must not discard text.
    const metadata = await parser.getInfo().catch(() => undefined);
    return {
      text: String(result?.text || ""),
      numpages: result?.total || 0,
      info: metadata?.info
    };
  } finally {
    await parser.destroy().catch(() => undefined);
  }
};
