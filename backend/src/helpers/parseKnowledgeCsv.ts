const MAX_ROWS = 500;
const MAX_COLUMNS = 30;
const MAX_CONTENT_CHARACTERS = 100000;

const csvError = (code: string): Error => Object.assign(new Error(code), { code });

export interface ParsedKnowledgeCsv {
  content: string;
  rowCount: number;
  columnCount: number;
  headers: string[];
  rows: string[][];
}

/** Parses a bounded UTF-8 CSV as data only; no formulas are evaluated. */
export const parseKnowledgeCsv = (buffer: Buffer): ParsedKnowledgeCsv => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw csvError("EMPTY_CSV");
  if (buffer.length > 15 * 1024 * 1024) throw csvError("CSV_TOO_LARGE");
  if (buffer.includes(0)) throw csvError("INVALID_CSV_ENCODING");

  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
  catch { throw csvError("INVALID_CSV_ENCODING"); }
  text = text.replace(/^\uFEFF/, "");

  let commas = 0, semicolons = 0, inHeaderQuotes = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && text[index + 1] === '"' && inHeaderQuotes) { index += 1; continue; }
    if (char === '"') inHeaderQuotes = !inHeaderQuotes;
    else if (!inHeaderQuotes && (char === "\r" || char === "\n")) break;
    else if (!inHeaderQuotes && char === ",") commas += 1;
    else if (!inHeaderQuotes && char === ";") semicolons += 1;
  }
  const delimiter = semicolons > commas ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closedQuote = false;
  let totalCharacters = 0;

  const pushCell = () => {
    row.push(cell);
    if (row.length > MAX_COLUMNS) throw csvError("CSV_TOO_MANY_COLUMNS");
    cell = "";
    closedQuote = false;
  };
  const pushRow = () => {
    pushCell();
    if (row.some(value => value.trim())) {
      rows.push(row);
      if (rows.length > MAX_ROWS + 1) throw csvError("CSV_TOO_MANY_ROWS");
    }
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"'; index += 1;
      } else if (char === '"') {
        quoted = false; closedQuote = true;
      } else {
        cell += char;
      }
    } else if (closedQuote && char !== delimiter && char !== "\r" && char !== "\n" && char !== " " && char !== "\t") {
      throw csvError("INVALID_CSV_QUOTES");
    } else if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === '"') {
      throw csvError("INVALID_CSV_QUOTES");
    } else if (char === delimiter) {
      pushCell();
    } else if (char === "\r" || char === "\n") {
      pushRow();
      if (char === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      cell += char;
    }
    totalCharacters += 1;
    if (totalCharacters > MAX_CONTENT_CHARACTERS * 2) throw csvError("CSV_CONTENT_TOO_LARGE");
    if (cell.length > MAX_CONTENT_CHARACTERS) throw csvError("CSV_CONTENT_TOO_LARGE");
  }
  if (quoted) throw csvError("INVALID_CSV_QUOTES");
  if (cell.length || row.length) pushRow();

  if (!rows.length) throw csvError("CSV_EMPTY_TABLE");
  const headers = rows[0].map(value => value.trim());
  if (!headers.some(Boolean)) throw csvError("CSV_MISSING_HEADERS");
  if (headers.some(header => !header)) throw csvError("CSV_EMPTY_HEADER");
  if (headers.some(header => header.length > 255)) throw csvError("CSV_HEADER_TOO_LONG");
  if (new Set(headers.map(header => header.toLocaleLowerCase())).size !== headers.length) throw csvError("CSV_DUPLICATE_HEADERS");

  const normalizedRows = rows.slice(1).map(values => {
    if (values.length > headers.length && values.slice(headers.length).some(value => value.trim())) {
      throw csvError("CSV_ROW_WIDTH_MISMATCH");
    }
    return headers.map((header, columnIndex) => {
      const value = String(values[columnIndex] || "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").trim();
      return value;
    });
  });
  const lines = normalizedRows.map(values => headers.map((header, columnIndex) => `${header}: ${values[columnIndex]}`).join(" | "));
  const content = lines.join("\n");
  if (!content) throw csvError("CSV_EMPTY_TABLE");
  if (content.length > MAX_CONTENT_CHARACTERS) throw csvError("CSV_CONTENT_TOO_LARGE");

  return { content, rowCount: lines.length, columnCount: headers.length, headers, rows: normalizedRows };
};
