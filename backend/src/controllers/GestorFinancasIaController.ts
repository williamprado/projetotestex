import { Request, Response } from "express";
import { getCompanyTimezone } from "../helpers/GetCompanyTimezone";
import { Includeable, Op } from "sequelize";
import AppError from "../errors/AppError";
import GfCategoria from "../models/GfCategoria";
import GfCategoriaMercado from "../models/GfCategoriaMercado";
import GfCategoriaMeta from "../models/GfCategoriaMeta";
import GfDespesa from "../models/GfDespesa";
import GfDivida from "../models/GfDivida";
import GfIaAnalysisResult from "../models/GfIaAnalysisResult";
import GfIaConfiguracao from "../models/GfIaConfiguracao";
import GfIaUpload from "../models/GfIaUpload";
import GfItemMercado from "../models/GfItemMercado";
import GfManutencao from "../models/GfManutencao";
import GfMeta from "../models/GfMeta";
import GfOrcamentoMercado from "../models/GfOrcamentoMercado";
import GfProfile from "../models/GfProfile";
import GfReceita from "../models/GfReceita";
import GfTipoManutencao from "../models/GfTipoManutencao";
import GfTransacao from "../models/GfTransacao";
import Company from "../models/Company";
import User from "../models/User";
import GfVeiculo from "../models/GfVeiculo";
import { finalizeAIUsage } from "../services/AIProviderService/AIProviderService";
import {
  resolveFinanceAi,
  runFinanceCompletion,
  runFinanceAgent
} from "../services/GestorFinancasIaService/GestorFinancasAiRunnerService";
import {
  FINANCE_AGENT_RULES,
  FINANCE_TOOLS,
  executeFinanceTool,
  summarizeExecutedActions
} from "../services/GestorFinancasIaService/GestorFinancasAiToolsService";
import {
  buildFinanceSnapshotContext,
  getFinanceSnapshot,
  todayInTimezone
} from "../services/GestorFinancasIaService/GestorFinancasActionService";

const resources: Record<string, any> = {
  profiles: GfProfile,
  categorias: GfCategoria,
  receitas: GfReceita,
  despesas: GfDespesa,
  transacoes: GfTransacao,
  dividas: GfDivida,
  categorias_metas: GfCategoriaMeta,
  metas: GfMeta,
  categorias_mercado: GfCategoriaMercado,
  itens_mercado: GfItemMercado,
  orcamentos_mercado: GfOrcamentoMercado,
  veiculos: GfVeiculo,
  tipos_manutencao: GfTipoManutencao,
  manutencoes: GfManutencao,
  ia_configuracoes: GfIaConfiguracao,
  ia_uploads: GfIaUpload,
  ia_analysis_results: GfIaAnalysisResult
};

// Colunas de referência (FK) que o cliente pode mandar no payload: cada uma
// precisa apontar para um registro DO MESMO usuário e empresa. Sem isso, um
// id de categoria de outra empresa era aceito e vazava pelo include.
const FK_OWNERSHIP: Record<string, any> = {
  categoriaId: GfCategoria,
  categoriaMetaId: GfCategoriaMeta,
  categoriaMercadoId: GfCategoriaMercado,
  veiculoId: GfVeiculo,
  tipoManutencaoId: GfTipoManutencao,
  uploadId: GfIaUpload
};

// Colunas que nunca saem nem entram pelo endpoint genérico.
const HIDDEN_COLUMNS: Record<string, string[]> = {
  ia_configuracoes: ["apiKey"]
};

const MAX_INSERT_ROWS = 100;
const MAX_FILTER_VALUES = 500;

const snakeToCamel = (value: string): string =>
  value.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());

const camelToSnake = (value: string): string =>
  value.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);

const normalizeInput = (payload: any): any => {
  if (Array.isArray(payload)) return payload.map(normalizeInput);
  if (!payload || typeof payload !== "object") return payload;

  return Object.entries(payload).reduce((acc, [key, value]) => {
    if (["id", "company_id", "companyId", "user_id", "userId", "created_at", "updated_at"].includes(key)) {
      return acc;
    }
    acc[snakeToCamel(key)] = value;
    return acc;
  }, {} as Record<string, any>);
};

// Tipos de coluna que o Postgres devolve como TEXTO pelo driver (DECIMAL e
// BIGINT chegam como "3000.00"). O front somava isso com "+" e a tela mostrava
// "R$ 03000.00" e "R$ 0600.00125.00174..." (concatenação), com saldo NaN.
// Convertemos aqui, na saída do backend, para todos os recursos de uma vez.
const NUMERIC_TYPE_KEYS = new Set(["DECIMAL", "FLOAT", "DOUBLE", "REAL", "BIGINT", "INTEGER", "NUMBER"]);

const numericFieldsOf = (record: any): Set<string> => {
  const attrs = record?.constructor?.rawAttributes;
  const fields = new Set<string>();
  if (!attrs) return fields;
  Object.entries(attrs).forEach(([name, attr]: [string, any]) => {
    const typeKey = String(attr?.type?.key || attr?.type?.constructor?.key || "").toUpperCase();
    if (NUMERIC_TYPE_KEYS.has(typeKey)) fields.add(name);
  });
  return fields;
};

const castNumeric = (value: any): any => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return value;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : value;
};

const normalizeOutput = (record: any): any => {
  if (Array.isArray(record)) return record.map(normalizeOutput);
  if (!record) return record;

  const numericFields = numericFieldsOf(record);
  const plain = typeof record.toJSON === "function" ? record.toJSON() : record;
  const output: Record<string, any> = {};

  Object.entries(plain).forEach(([key, rawValue]) => {
    if (key === "company" || key === "user") return;
    const value = numericFields.has(key) ? castNumeric(rawValue) : rawValue;

    if (key === "categoria") {
      output.categorias = value ? normalizeOutput(value) : null;
      return;
    }

    if (key === "categoriaMeta") {
      output.categorias_metas = value ? normalizeOutput(value) : null;
      return;
    }

    if (key === "categoriaMercado") {
      output.categorias_mercado = value ? normalizeOutput(value) : null;
      return;
    }

    output[camelToSnake(key)] = value;
  });

  return output;
};

const buildIncludes = (resource: string, select: string | undefined, companyId: number): Includeable[] => {
  const includes: Includeable[] = [];
  const wants = typeof select === "string" ? select : "";
  // O include fica preso à empresa: mesmo que um registro antigo aponte para
  // uma categoria de fora, ela não é devolvida.
  const tenant = { where: { companyId }, required: false };

  if (["receitas", "despesas", "transacoes", "dividas"].includes(resource) && wants.includes("categorias")) {
    includes.push({ model: GfCategoria, as: "categoria", attributes: ["nome", "cor", "icone"], ...tenant });
  }

  if (resource === "metas" && wants.includes("categorias_metas")) {
    includes.push({ model: GfCategoriaMeta, as: "categoriaMeta", attributes: ["nome", "cor", "descricao"], ...tenant });
  }

  if (resource === "itens_mercado" && wants.includes("categorias_mercado")) {
    includes.push({ model: GfCategoriaMercado, as: "categoriaMercado", attributes: ["nome", "cor", "descricao"], ...tenant });
  }

  return includes;
};

const modelColumns = (Model: any): Set<string> => new Set(Object.keys(Model?.rawAttributes || {}));

const isScalar = (value: any): boolean =>
  value === null || ["string", "number", "boolean"].includes(typeof value);

// Só colunas reais do modelo, com valor escalar (ou lista de escalares no
// "in"). Coluna desconhecida, operador desconhecido ou objeto no valor viram
// 400 em vez de virar SQL inesperado.
const buildWhere = (
  Model: any,
  filters: Array<{ column: string; operator: string; value: any }>,
  companyId: number,
  userId: number
) => {
  const where: Record<string, any> = { companyId, userId };
  const columns = modelColumns(Model);

  filters.forEach(filter => {
    if (!filter || typeof filter.column !== "string") {
      throw new AppError("Filtro inválido.", 400);
    }
    const column = snakeToCamel(filter.column);
    if (["companyId", "userId"].includes(column)) return;
    if (!columns.has(column)) {
      throw new AppError(`Coluna de filtro desconhecida: ${filter.column}.`, 400);
    }

    if (filter.operator === "eq") {
      if (!isScalar(filter.value)) throw new AppError(`Valor inválido para o filtro ${filter.column}.`, 400);
      where[column] = filter.value;
      return;
    }

    if (filter.operator === "in") {
      if (!Array.isArray(filter.value) || filter.value.length > MAX_FILTER_VALUES || !filter.value.every(isScalar)) {
        throw new AppError(`Lista inválida para o filtro ${filter.column}.`, 400);
      }
      where[column] = { [Op.in]: filter.value };
      return;
    }

    throw new AppError(`Operador de filtro não suportado: ${String(filter.operator)}.`, 400);
  });

  return where;
};

const normalizeFilters = (filters: any): Array<{ column: string; operator: string; value: any }> => {
  if (filters === undefined || filters === null) return [];
  if (!Array.isArray(filters)) throw new AppError("Filtros inválidos.", 400);
  return filters;
};

const buildOrder = (Model: any, order: any): any => {
  if (!order || typeof order !== "object" || typeof order.column !== "string") return undefined;
  const column = snakeToCamel(order.column);
  if (!modelColumns(Model).has(column)) {
    throw new AppError(`Coluna de ordenação desconhecida: ${order.column}.`, 400);
  }
  return [[column, order.ascending === false ? "DESC" : "ASC"]];
};

// Mantém só colunas do modelo (nada de "company", "user" ou chaves fora da
// tabela) e derruba colunas escondidas do recurso.
const sanitizeRow = (Model: any, resource: string, row: any): Record<string, any> => {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new AppError("Payload inválido.", 400);
  }
  const columns = modelColumns(Model);
  const hidden = HIDDEN_COLUMNS[resource] || [];
  const output: Record<string, any> = {};
  Object.entries(row).forEach(([key, value]) => {
    if (!columns.has(key) || hidden.includes(key)) return;
    if (value !== undefined && !isScalar(value)) {
      throw new AppError(`Valor inválido para a coluna ${camelToSnake(key)}.`, 400);
    }
    output[key] = value;
  });
  return output;
};

const assertOwnedReferences = async (row: Record<string, any>, companyId: number, userId: number) => {
  for (const [column, RefModel] of Object.entries(FK_OWNERSHIP)) {
    const value = row[column];
    if (value === undefined || value === null || value === "") continue;
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(`Referência inválida em ${camelToSnake(column)}.`, 400);
    }
    const count = await RefModel.count({ where: { id, companyId, userId } });
    if (!count) {
      throw new AppError(`O registro informado em ${camelToSnake(column)} não pertence a este usuário.`, 403);
    }
  }
};

const stripHidden = (resource: string, data: any): any => {
  const hidden = HIDDEN_COLUMNS[resource] || [];
  if (!hidden.length || !data) return data;
  const clean = (row: any) => {
    if (!row || typeof row !== "object") return row;
    const copy = { ...row };
    hidden.forEach(key => {
      delete copy[camelToSnake(key)];
      delete copy[key];
    });
    return copy;
  };
  return Array.isArray(data) ? data.map(clean) : clean(data);
};

// Dívida "pendente" com vencimento no passado é devolvida como "vencida":
// o status gravado só mudava quando alguém editava a dívida.
const withDerivedStatus = async (resource: string, data: any, companyId: number): Promise<any> => {
  if (resource !== "dividas" || !data) return data;
  const today = todayInTimezone(await getCompanyTimezone(companyId));
  const derive = (row: any) =>
    row && row.status === "pendente" && String(row.data_vencimento || "").slice(0, 10) < today
      ? { ...row, status: "vencida" }
      : row;
  return Array.isArray(data) ? data.map(derive) : derive(data);
};

export const query = async (req: Request, res: Response): Promise<Response> => {
  const { resource } = req.params;
  const Model = resources[resource];

  if (!Model) {
    throw new AppError("Recurso do Gestor Financeiro IA não encontrado.", 404);
  }

  const userId = Number(req.user.id);
  const companyId = Number(req.user.companyId);
  const {
    action = "select",
    filters = [],
    order,
    payload,
    select,
    single = false,
    maybeSingle = false
  } = req.body || {};

  const filterList = normalizeFilters(filters);
  const where = buildWhere(Model, filterList, companyId, userId);
  const include = buildIncludes(resource, select, companyId);

  if (action === "select") {
    const rows = await Model.findAll({ where, include, order: buildOrder(Model, order) });
    const data = await withDerivedStatus(resource, stripHidden(resource, normalizeOutput(rows)), companyId);
    return res.json({ data: single || maybeSingle ? data[0] || null : data, error: null });
  }

  if (action === "insert") {
    const normalized = normalizeInput(payload);
    const rows = (Array.isArray(normalized) ? normalized : [normalized]).map(row =>
      sanitizeRow(Model, resource, row)
    );
    if (!rows.length || rows.length > MAX_INSERT_ROWS) {
      throw new AppError(`Informe entre 1 e ${MAX_INSERT_ROWS} registros por inserção.`, 400);
    }
    for (const row of rows) await assertOwnedReferences(row, companyId, userId);
    const created = await Promise.all(rows.map(row => Model.create({ ...row, companyId, userId })));
    const data = stripHidden(resource, normalizeOutput(created));
    return res.status(201).json({ data: single ? data[0] : data, error: null });
  }

  if (action === "update") {
    // Sem filtro, o update atingiria TODOS os registros do usuário.
    if (!filterList.length) throw new AppError("Informe um filtro para atualizar.", 400);
    const changes = sanitizeRow(Model, resource, normalizeInput(payload));
    if (!Object.keys(changes).length) throw new AppError("Nada para atualizar.", 400);
    await assertOwnedReferences(changes, companyId, userId);
    await Model.update(changes, { where });
    const rows = await Model.findAll({ where, include });
    const data = await withDerivedStatus(resource, stripHidden(resource, normalizeOutput(rows)), companyId);
    return res.json({ data: single || maybeSingle ? data[0] || null : data, error: null });
  }

  if (action === "delete") {
    if (!filterList.length) throw new AppError("Informe um filtro para excluir.", 400);
    await Model.destroy({ where });
    return res.json({ data: null, error: null });
  }

  throw new AppError("Ação do Gestor Financeiro IA inválida.", 400);
};

export const me = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const userId = Number(req.user.id);
  // Nome do usuário e da empresa (Configurações > Empresa) para o cabeçalho
  // do dashboard: antes o módulo tentava ler de GfProfiles, que nunca é
  // preenchida, e caía sempre em "Olá, Usuário".
  const [user, company] = await Promise.all([
    User.findOne({ where: { id: userId, companyId }, attributes: ["id", "name", "email"] }).catch(() => null),
    Company.findByPk(companyId, { attributes: ["id", "name"] }).catch(() => null)
  ]);
  return res.json({
    data: {
      user: {
        id: String(req.user.id),
        company_id: req.user.companyId,
        name: user?.name || null,
        email: user?.email || null,
        company_name: company?.name || null
      }
    },
    error: null
  });
};

const RECEIPT_MIME_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "application/pdf"];
const RECEIPT_MAX_BASE64_CHARS = 20 * 1024 * 1024;
const CHAT_PROMPT_MAX_CHARS = 4000;
const CHAT_MESSAGE_MAX_CHARS = 8000;

// Leitura de comprovante (imagem ou PDF): estratégia completa no
// ReceiptReaderService (texto do PDF, cadeia "IA de Mídia" do SuperAdmin,
// fallback no provedor global).
export const analyzeReceipt = async (req: Request, res: Response): Promise<Response> => {
  const { companyId } = req.user;
  const { fileName, mimeType, base64, provider, model } = req.body || {};

  if (!base64 || typeof base64 !== "string" || !mimeType || typeof mimeType !== "string") {
    throw new AppError("Arquivo inválido para análise.", 400);
  }
  if (!RECEIPT_MIME_TYPES.includes(String(mimeType).toLowerCase())) {
    throw new AppError("Formato não suportado. Envie PNG, JPG, GIF, WEBP ou PDF.", 400);
  }
  // base64 cresce ~33%: 20M caracteres ≈ 15 MB de arquivo.
  if (base64.length > RECEIPT_MAX_BASE64_CHARS) {
    throw new AppError("Arquivo muito grande para análise (máximo 15 MB).", 413);
  }
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64.slice(0, 4096))) {
    throw new AppError("Conteúdo do arquivo inválido.", 400);
  }

  const { readReceipt } = await import("../services/GestorFinancasIaService/ReceiptReaderService");
  const result = await readReceipt({
    companyId: Number(companyId),
    base64: String(base64),
    mimeType: String(mimeType),
    fileName: fileName ? String(fileName).slice(0, 200) : undefined,
    requestedProvider: provider || null,
    requestedModel: model || null
  });

  return res.status(200).json({
    data: result.data,
    provider: result.provider,
    model: result.model,
    source: result.source,
    creditInfo: result.creditInfo
  });
};

// Resumo financeiro do CRM para o dashboard do Gestor (empresa toda,
// escopado pelo companyId do token — nunca do cliente).
export const crmSummary = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { getCrmFinanceSummary } = await import(
    "../services/GestorFinancasIaService/CrmFinanceSummaryService"
  );
  // Fuso horário: configuração geral da empresa (Sistema > Configurações)
  const timezone = await getCompanyTimezone(companyId);
  const summary = await getCrmFinanceSummary(companyId, timezone);
  return res.status(200).json({ data: summary, timezone });
};

const DEFAULT_CHAT_PROMPT =
  "Você é o WA Gestor Financeiro IA, um assistente financeiro do CRM. Ajude com orçamento, receitas, despesas, metas, dívidas, organização financeira e decisões práticas. Responda em português do Brasil, de forma objetiva e segura. Não prometa retornos financeiros.";

export const chat = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { message, messages = [], systemPrompt, model, provider } = req.body || {};

  if (!message || typeof message !== "string" || message.length > CHAT_MESSAGE_MAX_CHARS) {
    throw new AppError("Mensagem inválida para o assistente financeiro.", 400);
  }

  const { resolved, model: selectedModel } = await resolveFinanceAi(companyId, provider, model);
  const scope = { companyId, userId: Number(req.user.id) };
  const timezone = await getCompanyTimezone(companyId);
  // Personalização do usuário (painel "Instruções do Sistema"): limitada em
  // tamanho e sempre seguida pelas regras de execução, que prevalecem.
  const customPrompt = typeof systemPrompt === "string" ? systemPrompt.trim().slice(0, CHAT_PROMPT_MAX_CHARS) : "";
  let basePrompt = customPrompt || DEFAULT_CHAT_PROMPT;

  // Superpoderes: regras de execução + ferramentas (lançamentos, categorias,
  // metas, dívidas, faturas e cobrança pelo WhatsApp).
  basePrompt = `${basePrompt}\n\n${FINANCE_AGENT_RULES(todayInTimezone(timezone), timezone)}`;

  // Injeta os dados financeiros REAIS do CRM (faturas, baixas, funil, vendas,
  // catálogo) e do Gestor do usuário (mês, categorias com ids, metas e
  // dívidas) no contexto — montado server-side com o companyId do token.
  try {
    const { getCrmFinanceSummary, buildCrmFinanceContext } = await import(
      "../services/GestorFinancasIaService/CrmFinanceSummaryService"
    );
    const [summary, snapshot] = await Promise.all([
      getCrmFinanceSummary(companyId, timezone),
      getFinanceSnapshot(scope, timezone)
    ]);
    basePrompt = `${basePrompt}\n\n${buildCrmFinanceContext(summary)}\n\n${buildFinanceSnapshotContext(snapshot)}`;
  } catch (contextError: any) {
    console.warn(
      `[GestorFinancasIA] falha ao montar contexto do CRM: ${contextError?.message}`
    );
  }

  const history = (Array.isArray(messages) ? messages : [])
    .slice(-12)
    .filter((item: any) => item && typeof item.content === "string" && item.content.trim())
    .map((item: any) => ({
      role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(item.content).slice(0, CHAT_MESSAGE_MAX_CHARS)
    }));

  try {
    const { content, toolCalls } = await runFinanceAgent({
      resolved,
      model: selectedModel,
      systemPrompt: basePrompt,
      history,
      userText: message,
      temperature: 0.3,
      maxTokens: 900,
      tools: FINANCE_TOOLS,
      executeTool: (name, args) => executeFinanceTool(scope, timezone, name, args)
    });
    const actions = summarizeExecutedActions(toolCalls);

    const creditInfo = await finalizeAIUsage({
      companyId,
      provider: resolved.provider,
      usageMode: resolved.usageMode,
      requestType: "gestor_financeiro_ia_chat",
      model: selectedModel,
      status: "success",
      metadata: { source: "financial_assistant", toolCallCount: toolCalls.length }
    });

    return res.status(200).json({
      data: {
        content: content || "Não consegui gerar uma resposta agora.",
        provider: resolved.provider,
        model: selectedModel,
        toolCalls: toolCalls.map(call => ({ name: call.name, args: call.args })),
        actions,
        dataChanged: actions.some(action => action.ok)
      },
      creditInfo
    });
  } catch (err: any) {
    await finalizeAIUsage({
      companyId,
      provider: resolved.provider,
      usageMode: resolved.usageMode,
      requestType: "gestor_financeiro_ia_chat",
      model: selectedModel,
      status: "error",
      errorCode: err?.status ? String(err.status) : "provider_error",
      metadata: { message: err?.message }
    }).catch(() => undefined);

    console.error(
      `[GestorFinancasIA] chat falhou provider=${resolved.provider} model=${selectedModel}: ${err?.message}`
    );
    throw err;
  }
};
