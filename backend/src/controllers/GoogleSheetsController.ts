import { Request, Response } from "express";
import AppError from "../errors/AppError";
import { google } from "googleapis";
import { randomBytes } from "crypto";
import logger from "../utils/logger";
import GoogleSheetsToken from "../models/GoogleSheetsToken";
import cache from "../libs/cache";

const createOAuthClient = () => {
  const redirectUri =
    process.env.GOOGLE_SHEETS_REDIRECT_URI || process.env.GOOGLE_REDIRECT_URI;

  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );
};

const getTokenRecord = async (companyId: number) =>
  GoogleSheetsToken.findOne({ where: { companyId } });

const oauthStateKey = (state: string) => `google-sheets-oauth-state:${state}`;
const oauthPendingKey = (state: string) => `google-sheets-oauth-pending:${state}`;
const oauthClaimKey = (state: string) => `google-sheets-oauth-claim:${state}`;
const oauthCookieName = (state: string) => `gs_oauth_${state}`;

const createOAuthState = async (companyId: number, userId: number): Promise<string> => {
  const state = randomBytes(32).toString("hex");
  await cache.set(oauthStateKey(state), JSON.stringify({ companyId, userId }), "EX", 600);
  return state;
};

const readOAuthState = async (state: unknown): Promise<{ companyId: number; userId: number } | null> => {
  const value = String(state || "");
  if (!/^[a-f0-9]{64}$/.test(value)) return null;
  const stored = await cache.get(oauthStateKey(value));
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored);
    if (!Number.isSafeInteger(parsed.companyId) || parsed.companyId < 1 || !Number.isSafeInteger(parsed.userId) || parsed.userId < 1) return null;
    return { companyId: parsed.companyId, userId: parsed.userId };
  } catch { return null; }
};

const setCredentialsFromRecord = (client: any, record: GoogleSheetsToken) => {
  client.setCredentials({
    access_token: record.accessToken,
    refresh_token: record.refreshToken || undefined,
    expiry_date: record.expiryDate ? new Date(record.expiryDate).getTime() : undefined
  });
};

const refreshTokensIfNeeded = async (
  client: any,
  record: GoogleSheetsToken
): Promise<GoogleSheetsToken> => {
  const expiry = record.expiryDate ? new Date(record.expiryDate).getTime() : null;

  if (!expiry || Date.now() < expiry - 60 * 1000) {
    return record;
  }

  const { credentials } = await client.refreshAccessToken();

  await record.update({
    accessToken: credentials.access_token || record.accessToken,
    refreshToken: credentials.refresh_token || record.refreshToken,
    expiryDate: credentials.expiry_date
      ? new Date(credentials.expiry_date)
      : record.expiryDate,
    rawTokens: credentials
  });

  return record;
};

const saveCompanyTokens = async (
  companyId: number,
  tokens: any,
  extra?: { googleUserId?: string; email?: string }
) => {
  const existing = await getTokenRecord(companyId);

  const payload = {
    companyId,
    googleUserId: extra?.googleUserId || existing?.googleUserId || "",
    email: extra?.email || existing?.email || "",
    accessToken: tokens.access_token || existing?.accessToken,
    refreshToken: tokens.refresh_token || existing?.refreshToken,
    expiryDate: tokens.expiry_date
      ? new Date(tokens.expiry_date)
      : existing?.expiryDate,
    rawTokens: tokens
  };

  if (!payload.accessToken) {
    throw new AppError("Token de acesso inválido.");
  }

  if (existing) {
    await existing.update(payload);
    return existing;
  }

  return GoogleSheetsToken.create(payload);
};

const ensureAuthenticatedClient = async (companyId: number) => {
  const record = await getTokenRecord(companyId);

  if (!record || !record.accessToken) {
    throw new AppError("Não autenticado. Faça a autenticação primeiro.");
  }

  const client = createOAuthClient();
  setCredentialsFromRecord(client, record);
  await refreshTokensIfNeeded(client, record);

  return { client, record };
};

export const authenticate = async (req: Request, res: Response): Promise<Response> => {
  try {
    const companyId = Number(req.user.companyId);
    const userId = Number(req.user.id);
    if (!Number.isSafeInteger(companyId) || companyId < 1 || !Number.isSafeInteger(userId) || userId < 1) throw new AppError("Sessão inválida para conectar o Google Sheets.", 401);
    
    // Gerar URL de autenticação
    const state = await createOAuthState(companyId, userId);
    res.cookie(oauthCookieName(state), state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 10 * 60 * 1000,
      path: "/"
    });
    const oauth2Client = createOAuthClient();
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/spreadsheets'],
      prompt: 'consent',
      state,
    });

    logger.info(`Google Sheets: URL de autenticação gerada para companyId: ${companyId}`);
    
    return res.json({
      authUrl,
      state,
      message: "Use esta URL para autenticar com Google"
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("Google Sheets: Erro ao gerar URL de autenticação:", error);
    throw new AppError("Erro ao gerar URL de autenticação");
  }
};

export const authCallback = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { code, state, error: oauthError } = req.query;

    if (oauthError) throw new AppError("A autorização Google Sheets foi cancelada.", 400);

    if (!code) {
      throw new AppError("Código de autorização não fornecido");
    }

    const stateData = await readOAuthState(state);
    if (!stateData) throw new AppError("Estado OAuth inválido ou expirado. Inicie a conexão novamente.", 400);
    const callbackState = String(state || "");
    if (req.cookies?.[oauthCookieName(callbackState)] !== callbackState) throw new AppError("O fluxo OAuth não pertence a este navegador. Inicie a conexão novamente.", 403);
    res.clearCookie(oauthCookieName(callbackState), { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });

    const oauth2Client = createOAuthClient();

    // Trocar código por tokens
    const tokenResponse = await oauth2Client.getToken(code as string);
    const { tokens } = tokenResponse;
    
    await cache.set(oauthPendingKey(String(state)), JSON.stringify(tokens), "EX", 600);
    logger.info(`Google Sheets: autorização concluída e aguardando confirmação da empresa ${stateData.companyId}`);

    // Redirecionar para página de sucesso
    return res.send(`
      <html>
        <head>
          <title>Autenticação Concluída</title>
          <style>
            body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
            .success { color: #4CAF50; font-size: 24px; }
            .info { color: #666; margin-top: 20px; }
          </style>
        </head>
        <body>
          <div class="success">✅ Autenticação com Google Sheets concluída!</div>
          <div class="info">Você pode fechar esta janela e voltar para o sistema.</div>
          <script>
            setTimeout(() => window.close(), 3000);
          </script>
        </body>
      </html>
    `);
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("Google Sheets: Erro no callback de autenticação:", error);
    throw new AppError("Erro na autenticação com Google");
  }
};

export const getAuthStatus = async (req: Request, res: Response): Promise<Response> => {
  try {
    const companyId = Number(req.user.companyId);
    if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Sessão inválida.", 401);
    
    const state = String(req.query.state || "");
    if (state) {
      const stateData = await readOAuthState(state);
      if (!stateData || stateData.companyId !== companyId || stateData.userId !== Number(req.user.id)) throw new AppError("Esta autorização pertence a outra sessão ou expirou.", 403);
      const pendingTokens = await cache.get(oauthPendingKey(state));
      if (!pendingTokens) return res.json({ authenticated: false, message: "Aguardando autorização do Google" });
      const claimToken = randomBytes(16).toString("hex");
      const redis = cache.getRedisInstance();
      const claimed = await redis.set(oauthClaimKey(state), claimToken, "EX", 60, "NX");
      if (claimed !== "OK") return res.json({ authenticated: false, message: "Finalizando autorização do Google" });
      try {
        const currentState = await readOAuthState(state);
        const currentTokens = await cache.get(oauthPendingKey(state));
        if (!currentState || currentState.companyId !== companyId || currentState.userId !== Number(req.user.id) || !currentTokens) {
          throw new AppError("A autorização Google expirou. Conecte novamente.", 409);
        }
        await saveCompanyTokens(companyId, JSON.parse(currentTokens));
        await cache.del(oauthPendingKey(state));
        await cache.del(oauthStateKey(state));
        return res.json({ authenticated: true, message: "Autenticado" });
      } finally {
        await redis.eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", 1, oauthClaimKey(state), claimToken);
      }
    }
    const record = await getTokenRecord(companyId);
    const isAuthenticated = !!record?.accessToken;
    
    logger.info(`Google Sheets: Verificação de status para companyId: ${companyId}`);
    
    return res.json({
      authenticated: isAuthenticated,
      message: isAuthenticated ? "Autenticado" : "Não autenticado"
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("Google Sheets: Erro ao verificar status da autenticação:", error);
    throw new AppError("Erro ao verificar status da autenticação");
  }
};

export const testConnection = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { spreadsheetId, sheetName } = req.body;
    const companyId = Number(req.user.companyId);
    if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Sessão inválida.", 401);

    if (!spreadsheetId) {
      throw new AppError("ID da planilha não fornecido");
    }

    logger.info(`Google Sheets: Testando conexão para companyId: ${companyId}, planilha: ${spreadsheetId}`);

    const { client, record } = await ensureAuthenticatedClient(Number(companyId));

    const sheets = google.sheets({ version: 'v4', auth: client });

    // Tentar ler metadados da planilha
    const spreadsheetResponse = await sheets.spreadsheets.get({
      spreadsheetId,
    });

    // Tentar ler a aba especificada
    const sheetResponse = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${String(sheetName || "Sheet1").replace(/'/g, "''")}'!A1:Z1`,
    });

    const spreadsheetName = spreadsheetResponse.data.properties?.title || "Planilha";
    const sheetExists = sheetResponse.data.values !== undefined;

    logger.info(`Google Sheets: Teste concluído - Planilha: ${spreadsheetName}, Aba: ${sheetName}`);

    return res.json({
      success: true,
      spreadsheetName,
      sheetName: sheetName || 'Sheet1',
      sheetExists,
      columns: sheetResponse.data.values?.[0] || [],
      message: "Conexão testada com sucesso"
    });
  } catch (error: any) {
    logger.error("Google Sheets: Erro ao testar conexão:", error);
    
    // Tratar erros específicos do Google Sheets
    if (error.code === 403) {
      return res.status(403).json({
        error: "Permissão negada. Verifique se o Google Sheets está ativado no seu projeto Google Cloud."
      });
    }
    
    if (error.code === 404) {
      return res.status(404).json({
        error: "Planilha não encontrada. Verifique o ID da planilha."
      });
    }

    if (error.message?.includes('Unable to parse range')) {
      return res.status(400).json({
        error: "Aba não encontrada. Verifique o nome da aba."
      });
    }

    return res.status(500).json({
      error: error.message || "Erro ao testar conexão com a planilha"
    });
  }
};

export const executeOperation = async (req: Request, res: Response): Promise<Response> => {
  try {
    const { 
      spreadsheetId, 
      sheetName, 
      operation, 
      searchColumn, 
      searchValue, 
      rowData, 
      range,
      variables,
    } = req.body;

    const companyId = Number(req.user.companyId);
    if (!Number.isSafeInteger(companyId) || companyId < 1) throw new AppError("Sessão inválida.", 401);

    const { client } = await ensureAuthenticatedClient(Number(companyId));

    const sheets = google.sheets({ version: 'v4', auth: client });

    // Substituir variáveis
    const replaceVariables = (text: string) => {
      if (!variables || !text) return text;
      let result = text;
      Object.keys(variables).forEach(key => {
        const placeholder = `{{${key}}}`;
        result = result.split(placeholder).join(variables[key] || '');
      });
      return result;
    };

    let result;

    switch (operation) {
      case 'list':
        const listRange = `${sheetName}!${range || 'A:Z'}`;
        const listResponse = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: listRange,
        });
        
        const rows = listResponse.data.values || [];
        
        // Converter para objetos se tiver cabeçalho
        if (rows.length > 0) {
          const headers = rows[0];
          const data = rows.slice(1).map(row => {
            const obj: any = {};
            headers.forEach((header, index) => {
              obj[header] = replaceVariables(row[index] || '');
            });
            return obj;
          });
          result = data;
        } else {
          result = [];
        }
        break;

      case 'add':
        // Obter cabeçalhos
        const headersResponse = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `${sheetName}!1:1`,
        });
        
        const headers = headersResponse.data.values?.[0] || [];
        const processedRowData = rowData || {};
        
        // Preparar valores na ordem das colunas
        const values = headers.map(header => 
          replaceVariables(processedRowData[header]?.toString() || '')
        );
        
        const addResponse = await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: `${sheetName}!A:Z`,
          valueInputOption: 'USER_ENTERED',
          insertDataOption: 'INSERT_ROWS',
          requestBody: {
            values: [values],
          },
        });
        
        result = { success: true, updatedRows: addResponse.data.updates?.updatedRows || 0 };
        break;

      case 'search':
        // Listar todos e filtrar
        const searchResponse = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `${sheetName}!${range || 'A:Z'}`,
        });
        
        const allRows = searchResponse.data.values || [];
        
        if (allRows.length > 0) {
          const headers = allRows[0];
          const searchColIndex = headers.indexOf(searchColumn);
          
          if (searchColIndex === -1) {
            throw new AppError(`Coluna "${searchColumn}" não encontrada`);
          }
          
          const searchValueProcessed = replaceVariables(searchValue);
          
          const filteredData = allRows.slice(1)
            .filter(row => row[searchColIndex] && 
              row[searchColIndex].toString().toLowerCase().includes(searchValueProcessed.toLowerCase()))
            .map(row => {
              const obj: any = {};
              headers.forEach((header, index) => {
                obj[header] = row[index] || '';
              });
              return obj;
            });
          
          result = filteredData;
        } else {
          result = [];
        }
        break;

      default:
        throw new AppError(`Operação "${operation}" não implementada`);
    }

    logger.info(`Google Sheets: Operação "${operation}" executada com sucesso`);

    return res.json({
      success: true,
      operation,
      result,
      message: "Operação executada com sucesso"
    });
  } catch (error: any) {
    logger.error("Google Sheets: Erro ao executar operação:", error);
    throw new AppError(`Erro ao executar operação: ${error.message}`);
  }
};
