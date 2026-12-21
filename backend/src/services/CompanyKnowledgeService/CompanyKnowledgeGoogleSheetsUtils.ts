import AppError from "../../errors/AppError";

export const parseGoogleSpreadsheetId = (input: string): string => {
  const value = String(input || "").trim();
  let id = value;
  if (/^https:\/\//i.test(value)) {
    let url: URL;
    try { url = new URL(value); } catch { throw new AppError("Informe o ID ou link de uma planilha Google Sheets.", 400); }
    if (url.protocol !== "https:" || url.hostname !== "docs.google.com") throw new AppError("O link precisa ser uma planilha Google Sheets oficial.", 400);
    const match = url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{10,200})(?:\/|$)/);
    if (!match) throw new AppError("Não foi possível identificar a planilha no link informado.", 400);
    id = match[1];
  }
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) throw new AppError("ID de planilha inválido.", 400);
  return id;
};

export const quoteGoogleSheetRange = (sheetName: string): string => {
  const name = String(sheetName || "").trim();
  if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) throw new AppError("Informe o nome de uma aba válido (até 100 caracteres).", 400);
  return `'${name.replace(/'/g, "''")}'!A1:AD501`;
};

export const googleSheetRowsToCsv = (rows: unknown[][]): string => {
  const maxBytes = 1024 * 1024;
  let byteCount = 0;
  const lines: string[] = [];
  for (const row of rows) {
    const cells: string[] = [];
    for (const value of row) {
      const input = String(value ?? "");
      const inputBytes = Buffer.byteLength(input, "utf8");
      if (inputBytes > maxBytes || byteCount + inputBytes > maxBytes) throw new AppError("A aba excede o limite de 1 MB para esta importação.", 413);
      const raw = input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
      const cell = `"${raw.replace(/"/g, '""')}"`;
      const cellBytes = Buffer.byteLength(cell, "utf8");
      byteCount += cellBytes + (cells.length ? 1 : 0);
      if (byteCount > maxBytes) throw new AppError("A aba excede o limite de 1 MB para esta importação.", 413);
      cells.push(cell);
    }
    const line = cells.join(",");
    byteCount += lines.length ? 2 : 0;
    if (byteCount > maxBytes) throw new AppError("A aba excede o limite de 1 MB para esta importação.", 413);
    lines.push(line);
  }
  return lines.join("\r\n");
};
