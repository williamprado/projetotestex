import { google } from "googleapis";
import { randomBytes } from "crypto";
import { Op } from "sequelize";
import AppError from "../../errors/AppError";
import GoogleSheetsToken from "../../models/GoogleSheetsToken";
import CompanyKnowledgeSource from "../../models/CompanyKnowledgeSource";
import { parseKnowledgeCsv } from "../../helpers/parseKnowledgeCsv";
import { createCompanyKnowledgeTableIndex } from "../../helpers/companyKnowledgeTableIndex";
import { saveCompanyKnowledge } from "./CompanyKnowledgeService";
import { googleSheetRowsToCsv, parseGoogleSpreadsheetId, quoteGoogleSheetRange } from "./CompanyKnowledgeGoogleSheetsUtils";
import cache from "../../libs/cache";

const createOAuthClient = () => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) throw new AppError("Integração Google Sheets não configurada no servidor.", 503);
  return new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET);
};

export const importCompanyKnowledgeFromGoogleSheet = async (
  companyId: number,
  input: { spreadsheet?: string; sheetName?: string }
) => {
  if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Empresa inválida.", 400);
  const spreadsheetId = parseGoogleSpreadsheetId(String(input?.spreadsheet || ""));
  const sheetRange = quoteGoogleSheetRange(String(input?.sheetName || ""));
  const sheetName = String(input.sheetName).trim();
  const token = await GoogleSheetsToken.findOne({ where: { companyId } });
  if (!token?.accessToken) throw new AppError("Conecte o Google Sheets da empresa no Construtor de Fluxo antes de importar.", 409);

  const client = createOAuthClient();
  client.setCredentials({
    access_token: token.accessToken,
    refresh_token: token.refreshToken || undefined,
    expiry_date: token.expiryDate ? new Date(token.expiryDate).getTime() : undefined
  });
  const expiry = token.expiryDate ? new Date(token.expiryDate).getTime() : null;
  if (expiry && Date.now() >= expiry - 60_000) {
    try {
      const { credentials } = await client.refreshAccessToken();
      await token.update({
        accessToken: credentials.access_token || token.accessToken,
        refreshToken: credentials.refresh_token || token.refreshToken,
        expiryDate: credentials.expiry_date ? new Date(credentials.expiry_date) : token.expiryDate,
        rawTokens: credentials
      });
    } catch {
      throw new AppError("A conexão Google Sheets expirou. Reconecte a conta e tente novamente.", 409);
    }
  }

  let spreadsheetTitle = "Planilha Google";
  let values: unknown[][];
  try {
    const sheets = google.sheets({ version: "v4", auth: client });
    const metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: "properties.title,sheets.properties.title" }, { timeout: 15000, maxContentLength: 256 * 1024 });
    spreadsheetTitle = String(metadata.data.properties?.title || spreadsheetTitle);
    const availableSheets = (metadata.data.sheets || []).map(sheet => String(sheet.properties?.title || ""));
    if (!availableSheets.includes(sheetName)) throw new AppError("A aba informada não existe nessa planilha.", 400);
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: sheetRange,
      majorDimension: "ROWS",
      valueRenderOption: "FORMATTED_VALUE",
      dateTimeRenderOption: "FORMATTED_STRING"
    }, { timeout: 15000, maxContentLength: 8 * 1024 * 1024 });
    values = (response.data.values || []) as unknown[][];
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    const status = Number(error?.code || error?.response?.status || 0);
    if (status === 401 || String(error?.response?.data?.error || "") === "invalid_grant") throw new AppError("A conexão Google Sheets expirou. Reconecte a conta e tente novamente.", 409);
    if (status === 403) throw new AppError("A conta Google conectada não tem acesso a essa planilha.", 403);
    if (status === 404) throw new AppError("Planilha não encontrada ou sem acesso para a conta conectada.", 404);
    throw new AppError("Não foi possível ler a planilha no Google Sheets. Tente novamente mais tarde.", 502);
  }

  const csv = googleSheetRowsToCsv(values);
  if (Buffer.byteLength(csv, "utf8") > 1024 * 1024) throw new AppError("A aba excede o limite de 1 MB para esta importação.", 413);
  let parsed;
  try { parsed = parseKnowledgeCsv(Buffer.from(csv, "utf8")); }
  catch (error: any) {
    const messages: Record<string, string> = {
      CSV_EMPTY_TABLE: "A aba precisa ter uma linha de cabeçalho e ao menos uma linha de dados.",
      CSV_MISSING_HEADERS: "A primeira linha precisa conter os nomes das colunas.",
      CSV_EMPTY_HEADER: "Todas as colunas precisam ter um cabeçalho.",
      CSV_DUPLICATE_HEADERS: "Os cabeçalhos das colunas precisam ser únicos.",
      CSV_TOO_MANY_ROWS: "A aba pode ter no máximo 500 linhas de dados.",
      CSV_TOO_MANY_COLUMNS: "A aba pode ter no máximo 30 colunas.",
      CSV_CONTENT_TOO_LARGE: "O texto convertido excede o limite de 100 mil caracteres.",
      CSV_HEADER_TOO_LONG: "Os nomes das colunas podem ter no máximo 255 caracteres."
    };
    throw new AppError(messages[String(error?.code)] || "A aba não está em um formato de tabela compatível.", 422);
  }

  const metadataRecord = {
    googleSheets: { spreadsheetId, sheetName, importedAt: new Date().toISOString() }
  };
  const lockKey = `company-knowledge-sheet-import:${Buffer.from(JSON.stringify([companyId, spreadsheetId, sheetName])).toString("base64url")}`;
  const lockToken = randomBytes(16).toString("hex");
  const redis = cache.getRedisInstance();
  const locked = await redis.set(lockKey, lockToken, "EX", 120, "NX");
  if (locked !== "OK") throw new AppError("Esta aba já está sendo importada. Aguarde e tente novamente.", 409);
  try {
    const existing = await CompanyKnowledgeSource.findOne({
      where: { companyId, type: "table", metadata: { [Op.contains]: { googleSheets: { spreadsheetId, sheetName } } } as any }
    });
    const safeTitle = `${spreadsheetTitle} — ${sheetName}`.slice(0, 255);
    const source = await saveCompanyKnowledge(companyId, {
      type: "table",
      title: safeTitle,
      content: parsed.content,
      metadata: {
        fileName: safeTitle,
        rowCount: parsed.rowCount,
        columnCount: parsed.columnCount,
        tableIndex: createCompanyKnowledgeTableIndex(parsed),
        googleSheets: metadataRecord.googleSheets
      }
    }, existing?.id, { trustedTableIndex: true });
    return { source, rowCount: parsed.rowCount, columnCount: parsed.columnCount, updated: Boolean(existing) };
  } finally {
    await redis.eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", 1, lockKey, lockToken);
  }
};
