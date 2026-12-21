import { createHash } from "crypto";
import { ParsedKnowledgeCsv } from "./parseKnowledgeCsv";

const MAX_ROWS = 500;
const MAX_COLUMNS = 30;
const MAX_CONTENT = 100000;
const CHUNK_SIZE = 1200;
const CHUNK_OVERLAP = 150;
const MAX_CHUNKS = 650;

export interface CompanyKnowledgeTableIndex {
  version: 1;
  contentHash: string;
  headers: string[];
  rows: string[][];
}

export const createCompanyKnowledgeTableIndex = (
  parsed: ParsedKnowledgeCsv
): CompanyKnowledgeTableIndex => ({
  version: 1,
  contentHash: createHash("sha256").update(parsed.content.trim()).digest("hex"),
  headers: parsed.headers,
  rows: parsed.rows
});

/** Makes row-aware chunks only when the structured snapshot matches the canonical source text. */
export const buildCompanyKnowledgeTableChunks = (
  content: string,
  value: unknown
): string[] | null => {
  if (!value || typeof value !== "object") return null;
  const index = value as Partial<CompanyKnowledgeTableIndex>;
  const normalizedContent = String(content || "").trim();
  if (
    index.version !== 1 ||
    !/^[a-f0-9]{64}$/.test(String(index.contentHash || "")) ||
    createHash("sha256").update(normalizedContent).digest("hex") !== index.contentHash ||
    !Array.isArray(index.headers) ||
    !index.headers.length ||
    index.headers.length > MAX_COLUMNS ||
    !Array.isArray(index.rows) ||
    !index.rows.length ||
    index.rows.length > MAX_ROWS ||
    normalizedContent.length > MAX_CONTENT
  ) return null;

  const headers = index.headers.map(header => String(header || "").trim());
  if (headers.some(header => !header || header.length > 255)) return null;
  let tableCharacters = headers.reduce((sum, header) => sum + header.length, 0);
  for (const row of index.rows) {
    if (!Array.isArray(row) || row.length > headers.length || row.some(value => typeof value !== "string")) return null;
    tableCharacters += row.reduce((sum, value) => sum + value.length, 0);
    if (tableCharacters > MAX_CONTENT) return null;
  }
  const chunks: string[] = [];
  index.rows.forEach((rawRow, rowIndex) => {
    const fields = headers.map((header, column) => `${header}: ${String(rawRow[column] || "")}`);
    const row = `Linha ${rowIndex + 1}: ${fields.join(" | ")}`.replace(/\s+/g, " ").trim();
    if (row.length <= CHUNK_SIZE) {
      chunks.push(row);
      return;
    }
    for (let offset = 0, part = 1; offset < row.length; part += 1) {
      const prefix = `Linha ${rowIndex + 1} (parte ${part}): `;
      const capacity = CHUNK_SIZE - prefix.length;
      chunks.push(`${prefix}${row.slice(offset, offset + capacity)}`);
      offset += capacity - CHUNK_OVERLAP;
      if (chunks.length > MAX_CHUNKS) throw Object.assign(new Error("TABLE_TOO_MANY_CHUNKS"), { code: "TABLE_TOO_MANY_CHUNKS" });
    }
  });
  return chunks.length ? chunks : null;
};
