import { Op } from "sequelize";
import GfTransacao from "../../models/GfTransacao";
import GfReceita from "../../models/GfReceita";
import GfDespesa from "../../models/GfDespesa";
import GfCategoria from "../../models/GfCategoria";
import GfMeta from "../../models/GfMeta";
import GfCategoriaMeta from "../../models/GfCategoriaMeta";
import GfDivida from "../../models/GfDivida";
import CrmClient from "../../models/CrmClient";
import CrmLead from "../../models/CrmLead";
import AppError from "../../errors/AppError";
import CreateFinanceiroFaturaService from "../FinanceiroFaturaService/CreateFinanceiroFaturaService";
import UpdateFinanceiroFaturaService from "../FinanceiroFaturaService/UpdateFinanceiroFaturaService";
import ListFinanceiroFaturasService from "../FinanceiroFaturaService/ListFinanceiroFaturasService";
import { sendInvoiceCharge } from "../FinanceiroFaturaService/FinanceiroFaturaCobrancaService";
import { getCrmFinanceSummary } from "./CrmFinanceSummaryService";

// Ações do Gestor Financeiro executáveis por IA (IA Financeira do módulo e
// Copiloto) ou por qualquer serviço do backend. Tudo aqui roda com escopo
// FORÇADO de empresa (e de usuário, no caso dos dados pessoais do Gestor:
// transações, categorias, metas e dívidas são por usuário). Faturas são da
// empresa (CRM). Nenhum id vindo da IA é aceito sem conferir o escopo.

export interface FinanceScope {
  companyId: number;
  userId: number;
}

export const TRANSACAO_TIPOS = ["receita", "despesa"] as const;
export const META_TIPOS = ["economia", "receita", "despesa", "investimento"] as const;
export const META_STATUS = ["ativa", "concluida", "pausada", "vencida"] as const;
export const DIVIDA_STATUS = ["pendente", "vencida", "quitada"] as const;
export const FATURA_STATUS = ["aberta", "paga", "vencida", "cancelada"] as const;
export const FATURA_RECORRENCIAS = ["unica", "semanal", "mensal", "trimestral", "anual", "ilimitado"] as const;
export const FATURA_FORMAS = ["pix", "cartao", "boleto"] as const;
export const FATURA_GATEWAYS = ["asaas", "mercadopago", "infinitepay"] as const;

// ── Helpers de parsing (a IA manda texto livre) ───────────────────────────

export const parseMoney = (value: unknown): number => {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  let text = String(value ?? "").trim().replace(/[R$\s]/gi, "");
  if (!text) return NaN;
  // "1.234,56" -> "1234.56"; "1234,56" -> "1234.56"; "1234.56" fica
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : NaN;
};

const pad = (n: number) => String(n).padStart(2, "0");

// Último dia real do mês ("2026-02" → "2026-02-28"). "${mes}-31" quebrava a
// consulta em Postgres nos meses com menos de 31 dias (data inválida).
export const endOfMonth = (mes: string): string => {
  const [y, m] = mes.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${mes}-${String(last).padStart(2, "0")}`;
};

export const todayInTimezone = (timezone: string): string => {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    const get = (type: string) => parts.find(p => p.type === type)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
};

const addDays = (isoDate: string, days: number): string => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
};

// Aceita YYYY-MM-DD, DD/MM/YYYY, DD/MM (ano atual), "hoje", "amanhã", "ontem".
export const parseDate = (value: unknown, timezone: string, fallback?: string): string | null => {
  const today = todayInTimezone(timezone);
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return fallback ?? null;
  if (["hoje", "today"].includes(text)) return today;
  if (["amanha", "amanhã", "tomorrow"].includes(text)) return addDays(today, 1);
  if (["ontem", "yesterday"].includes(text)) return addDays(today, -1);

  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) return `${match[3]}-${pad(Number(match[2]))}-${pad(Number(match[1]))}`;
  match = text.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (match) return `${today.slice(0, 4)}-${pad(Number(match[2]))}-${pad(Number(match[1]))}`;
  return fallback ?? null;
};

const isValidIsoDate = (value: string | null): value is string =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

const oneOf = <T extends readonly string[]>(list: T, value: unknown, fallback: T[number]): T[number] => {
  const text = String(value ?? "").trim().toLowerCase();
  return (list as readonly string[]).includes(text) ? (text as T[number]) : fallback;
};

const toNumberId = (value: unknown): number | null => {
  const parsed = parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const num = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const money = (value: unknown) =>
  num(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ── Categorias ────────────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<string, string[]> = {
  receita: ["#16a34a", "#0ea5e9", "#22c55e", "#14b8a6", "#84cc16"],
  despesa: ["#ef4444", "#f97316", "#dc2626", "#e11d48", "#f59e0b"]
};

const serializeCategoria = (c: GfCategoria) => ({
  id: c.id,
  nome: c.nome,
  tipo: c.tipo,
  cor: c.cor
});

export const listCategorias = async (scope: FinanceScope, tipo?: string | null) => {
  const where: any = { companyId: scope.companyId, userId: scope.userId };
  if (tipo && (TRANSACAO_TIPOS as readonly string[]).includes(String(tipo))) where.tipo = tipo;
  const rows = await GfCategoria.findAll({ where, order: [["nome", "ASC"]] });
  return rows.map(serializeCategoria);
};

export const findOrCreateCategoria = async (
  scope: FinanceScope,
  params: { nome: string; tipo: "receita" | "despesa"; cor?: string | null; icone?: string | null }
) => {
  const nome = String(params.nome || "").trim();
  if (nome.length < 2) throw new AppError("Informe o nome da categoria.", 400);

  const existing = await GfCategoria.findOne({
    where: {
      companyId: scope.companyId,
      userId: scope.userId,
      tipo: params.tipo,
      nome: { [Op.iLike]: nome }
    }
  });
  if (existing) return { categoria: serializeCategoria(existing), created: false };

  const count = await GfCategoria.count({
    where: { companyId: scope.companyId, userId: scope.userId, tipo: params.tipo }
  });
  const palette = CATEGORY_COLORS[params.tipo];
  const cor = /^#[0-9a-f]{6}$/i.test(String(params.cor || ""))
    ? String(params.cor)
    : palette[count % palette.length];

  const created = await GfCategoria.create({
    companyId: scope.companyId,
    userId: scope.userId,
    nome,
    tipo: params.tipo,
    cor,
    icone: String(params.icone || "").trim() || (params.tipo === "receita" ? "trending-up" : "trending-down")
  } as any);
  return { categoria: serializeCategoria(created), created: true };
};

export const createCategoriaAction = async (
  scope: FinanceScope,
  params: { nome: unknown; tipo: unknown; cor?: unknown }
) => {
  const tipo = oneOf(TRANSACAO_TIPOS, params.tipo, "" as any) as "receita" | "despesa" | "";
  if (!tipo) throw new AppError('Informe o tipo da categoria: "receita" ou "despesa".', 400);
  return findOrCreateCategoria(scope, {
    nome: String(params.nome || ""),
    tipo,
    cor: params.cor ? String(params.cor) : null
  });
};

const resolveCategoriaId = async (
  scope: FinanceScope,
  tipo: "receita" | "despesa",
  categoriaId?: unknown,
  categoriaNome?: unknown
): Promise<number | null> => {
  const id = toNumberId(categoriaId);
  if (id) {
    const found = await GfCategoria.findOne({
      where: { id, companyId: scope.companyId, userId: scope.userId }
    });
    if (found) return found.id;
  }
  const nome = String(categoriaNome || "").trim();
  if (nome) {
    const { categoria } = await findOrCreateCategoria(scope, { nome, tipo });
    return categoria.id;
  }
  return null;
};

// ── Transações (receitas e despesas) ──────────────────────────────────────

const serializeTransacao = (t: any, tipoFallback?: string) => ({
  id: t.id,
  tipo: t.tipo || tipoFallback,
  descricao: t.descricao,
  valor: num(t.valor),
  data: String(t.data || "").slice(0, 10),
  categoriaId: t.categoriaId || null,
  categoria: t.categoria?.nome || null
});

export const createTransacao = async (
  scope: FinanceScope,
  timezone: string,
  params: {
    tipo: unknown;
    descricao: unknown;
    valor: unknown;
    data?: unknown;
    categoriaId?: unknown;
    categoriaNome?: unknown;
  }
) => {
  const tipo = oneOf(TRANSACAO_TIPOS, params.tipo, "" as any) as "receita" | "despesa" | "";
  if (!tipo) throw new AppError('Informe o tipo: "receita" ou "despesa".', 400);
  const descricao = String(params.descricao || "").trim();
  if (descricao.length < 2) throw new AppError("Informe a descrição do lançamento.", 400);
  const valor = parseMoney(params.valor);
  if (!(valor > 0)) throw new AppError("Informe um valor maior que zero.", 400);
  const data = parseDate(params.data, timezone, todayInTimezone(timezone));
  if (!isValidIsoDate(data)) throw new AppError("Data inválida. Use DD/MM/AAAA.", 400);

  const categoriaId = await resolveCategoriaId(scope, tipo, params.categoriaId, params.categoriaNome);

  const row = await GfTransacao.create({
    companyId: scope.companyId,
    userId: scope.userId,
    tipo,
    descricao,
    valor,
    data,
    categoriaId
  } as any);
  const categoria = categoriaId ? await GfCategoria.findByPk(categoriaId) : null;
  return { ...serializeTransacao(row), categoria: categoria?.nome || null };
};

export const updateTransacao = async (
  scope: FinanceScope,
  timezone: string,
  id: unknown,
  fields: { descricao?: unknown; valor?: unknown; data?: unknown; categoriaId?: unknown; categoriaNome?: unknown; tipo?: unknown }
) => {
  const transacaoId = toNumberId(id);
  if (!transacaoId) throw new AppError("Informe o id do lançamento.", 400);
  const row = await GfTransacao.findOne({
    where: { id: transacaoId, companyId: scope.companyId, userId: scope.userId }
  });
  if (!row) throw new AppError("Lançamento não encontrado.", 404);

  const changes: any = {};
  if (fields.descricao !== undefined && String(fields.descricao).trim()) changes.descricao = String(fields.descricao).trim();
  if (fields.valor !== undefined) {
    const valor = parseMoney(fields.valor);
    if (!(valor > 0)) throw new AppError("Valor inválido.", 400);
    changes.valor = valor;
  }
  if (fields.data !== undefined) {
    const data = parseDate(fields.data, timezone);
    if (!isValidIsoDate(data)) throw new AppError("Data inválida. Use DD/MM/AAAA.", 400);
    changes.data = data;
  }
  if (fields.tipo !== undefined) {
    const tipo = oneOf(TRANSACAO_TIPOS, fields.tipo, row.tipo);
    changes.tipo = tipo;
  }
  if (fields.categoriaId !== undefined || fields.categoriaNome !== undefined) {
    changes.categoriaId = await resolveCategoriaId(
      scope,
      changes.tipo || row.tipo,
      fields.categoriaId,
      fields.categoriaNome
    );
  }
  if (!Object.keys(changes).length) throw new AppError("Nada para alterar.", 400);
  await row.update(changes);
  return serializeTransacao(row);
};

export const deleteTransacao = async (scope: FinanceScope, id: unknown) => {
  const transacaoId = toNumberId(id);
  if (!transacaoId) throw new AppError("Informe o id do lançamento.", 400);
  const deleted = await GfTransacao.destroy({
    where: { id: transacaoId, companyId: scope.companyId, userId: scope.userId }
  });
  if (!deleted) throw new AppError("Lançamento não encontrado.", 404);
  return { id: transacaoId, deleted: true };
};

// Lista unificada: GfTransacoes + GfReceitas + GfDespesas (mesma regra das
// telas do módulo), mais recentes primeiro.
export const listTransacoes = async (
  scope: FinanceScope,
  params: { tipo?: unknown; mes?: unknown; limit?: unknown; search?: unknown } = {}
) => {
  const tipo = oneOf(TRANSACAO_TIPOS, params.tipo, "" as any) as string;
  const mes = String(params.mes || "").trim(); // YYYY-MM
  const search = String(params.search || "").trim();
  const limit = Math.min(Math.max(parseInt(String(params.limit ?? 30), 10) || 30, 1), 100);

  const base: any = { companyId: scope.companyId, userId: scope.userId };
  if (/^\d{4}-\d{2}$/.test(mes)) {
    base.data = { [Op.gte]: `${mes}-01`, [Op.lte]: endOfMonth(mes) };
  }
  if (search) base.descricao = { [Op.iLike]: `%${search}%` };

  const include = [{ model: GfCategoria, as: "categoria", attributes: ["id", "nome"], required: false }];
  const queries: any[] = [];
  queries.push(
    GfTransacao.findAll({
      where: tipo ? { ...base, tipo } : base,
      include,
      order: [["data", "DESC"], ["id", "DESC"]],
      limit
    })
  );
  if (!tipo || tipo === "receita") {
    queries.push(GfReceita.findAll({ where: base, include, order: [["data", "DESC"]], limit }).then(rows => rows.map(r => ({ ...r.toJSON(), tipo: "receita" }))));
  }
  if (!tipo || tipo === "despesa") {
    queries.push(GfDespesa.findAll({ where: base, include, order: [["data", "DESC"]], limit }).then(rows => rows.map(r => ({ ...r.toJSON(), tipo: "despesa" }))));
  }
  const results = (await Promise.all(queries)).flat();
  return results
    .map(row => serializeTransacao(typeof row.toJSON === "function" ? row.toJSON() : row))
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : b.id - a.id))
    .slice(0, limit);
};

const sumByTipo = async (scope: FinanceScope, tipo: "receita" | "despesa", from?: string, to?: string) => {
  const where: any = { companyId: scope.companyId, userId: scope.userId };
  if (from && to) where.data = { [Op.gte]: from, [Op.lte]: to };
  const [a, b] = await Promise.all([
    GfTransacao.sum("valor", { where: { ...where, tipo } }),
    tipo === "receita" ? GfReceita.sum("valor", { where }) : GfDespesa.sum("valor", { where })
  ]);
  return num(a) + num(b);
};

// ── Metas ─────────────────────────────────────────────────────────────────

const serializeMeta = (m: GfMeta) => ({
  id: m.id,
  titulo: m.titulo,
  tipo: m.tipo,
  valorAlvo: num(m.valorAlvo),
  valorAtual: num(m.valorAtual),
  progresso: num(m.valorAlvo) > 0 ? Math.round((num(m.valorAtual) / num(m.valorAlvo)) * 100) : 0,
  dataInicio: String(m.dataInicio || "").slice(0, 10),
  dataLimite: String(m.dataLimite || "").slice(0, 10),
  status: m.status,
  descricao: m.descricao || null,
  categoriaMetaId: m.categoriaMetaId || null
});

export const listMetas = async (scope: FinanceScope, status?: unknown) => {
  const where: any = { companyId: scope.companyId, userId: scope.userId };
  const st = String(status || "").trim();
  if ((META_STATUS as readonly string[]).includes(st)) where.status = st;
  const rows = await GfMeta.findAll({ where, order: [["dataLimite", "ASC"]], limit: 100 });
  return rows.map(serializeMeta);
};

const resolveCategoriaMetaId = async (scope: FinanceScope, nome?: unknown): Promise<number | null> => {
  const text = String(nome || "").trim();
  if (!text) return null;
  const existing = await GfCategoriaMeta.findOne({
    where: { companyId: scope.companyId, userId: scope.userId, nome: { [Op.iLike]: text } }
  });
  if (existing) return existing.id;
  const created = await GfCategoriaMeta.create({
    companyId: scope.companyId,
    userId: scope.userId,
    nome: text,
    cor: "#10B981",
    ativa: true
  } as any);
  return created.id;
};

export const createMeta = async (
  scope: FinanceScope,
  timezone: string,
  params: {
    titulo: unknown;
    tipo?: unknown;
    valorAlvo: unknown;
    valorAtual?: unknown;
    dataInicio?: unknown;
    dataLimite: unknown;
    descricao?: unknown;
    categoriaMetaNome?: unknown;
  }
) => {
  const titulo = String(params.titulo || "").trim();
  if (titulo.length < 2) throw new AppError("Informe o título da meta.", 400);
  const valorAlvo = parseMoney(params.valorAlvo);
  if (!(valorAlvo > 0)) throw new AppError("Informe o valor alvo da meta.", 400);
  const valorAtual = params.valorAtual === undefined ? 0 : parseMoney(params.valorAtual);
  const today = todayInTimezone(timezone);
  const dataInicio = parseDate(params.dataInicio, timezone, today);
  const dataLimite = parseDate(params.dataLimite, timezone);
  if (!isValidIsoDate(dataInicio) || !isValidIsoDate(dataLimite)) {
    throw new AppError("Informe a data limite da meta (DD/MM/AAAA).", 400);
  }
  const row = await GfMeta.create({
    companyId: scope.companyId,
    userId: scope.userId,
    titulo,
    tipo: oneOf(META_TIPOS, params.tipo, "economia"),
    valorAlvo,
    valorAtual: Number.isFinite(valorAtual) ? valorAtual : 0,
    dataInicio,
    dataLimite,
    status: "ativa",
    descricao: String(params.descricao || "").trim() || null,
    categoriaMetaId: await resolveCategoriaMetaId(scope, params.categoriaMetaNome)
  } as any);
  return serializeMeta(row);
};

export const updateMeta = async (
  scope: FinanceScope,
  timezone: string,
  id: unknown,
  fields: { valorAtual?: unknown; adicionarValor?: unknown; status?: unknown; titulo?: unknown; valorAlvo?: unknown; dataLimite?: unknown }
) => {
  const metaId = toNumberId(id);
  if (!metaId) throw new AppError("Informe o id da meta.", 400);
  const row = await GfMeta.findOne({ where: { id: metaId, companyId: scope.companyId, userId: scope.userId } });
  if (!row) throw new AppError("Meta não encontrada.", 404);

  const changes: any = {};
  if (fields.titulo !== undefined && String(fields.titulo).trim()) changes.titulo = String(fields.titulo).trim();
  if (fields.valorAlvo !== undefined) {
    const v = parseMoney(fields.valorAlvo);
    if (!(v > 0)) throw new AppError("Valor alvo inválido.", 400);
    changes.valorAlvo = v;
  }
  if (fields.valorAtual !== undefined) {
    const v = parseMoney(fields.valorAtual);
    if (!(v >= 0)) throw new AppError("Valor atual inválido.", 400);
    changes.valorAtual = v;
  } else if (fields.adicionarValor !== undefined) {
    const v = parseMoney(fields.adicionarValor);
    if (!Number.isFinite(v)) throw new AppError("Valor a adicionar inválido.", 400);
    changes.valorAtual = Math.max(0, num(row.valorAtual) + v);
  }
  if (fields.dataLimite !== undefined) {
    const d = parseDate(fields.dataLimite, timezone);
    if (!isValidIsoDate(d)) throw new AppError("Data limite inválida.", 400);
    changes.dataLimite = d;
  }
  if (fields.status !== undefined) changes.status = oneOf(META_STATUS, fields.status, row.status);
  const alvo = changes.valorAlvo ?? num(row.valorAlvo);
  const atual = changes.valorAtual ?? num(row.valorAtual);
  if (changes.status === undefined && atual >= alvo && row.status === "ativa") changes.status = "concluida";
  if (!Object.keys(changes).length) throw new AppError("Nada para alterar.", 400);
  await row.update(changes);
  return serializeMeta(row);
};

// ── Dívidas ───────────────────────────────────────────────────────────────

const serializeDivida = (d: GfDivida) => ({
  id: d.id,
  descricao: d.descricao,
  credor: d.credor,
  valorTotal: num(d.valorTotal),
  valorPago: num(d.valorPago),
  valorRestante: num(d.valorRestante),
  dataVencimento: String(d.dataVencimento || "").slice(0, 10),
  parcelas: d.parcelas,
  parcelasPagas: d.parcelasPagas,
  status: d.status,
  categoriaId: d.categoriaId || null
});

export const listDividas = async (scope: FinanceScope, status?: unknown) => {
  const where: any = { companyId: scope.companyId, userId: scope.userId };
  const st = String(status || "").trim();
  if ((DIVIDA_STATUS as readonly string[]).includes(st)) where.status = st;
  const rows = await GfDivida.findAll({ where, order: [["dataVencimento", "ASC"]], limit: 100 });
  return rows.map(serializeDivida);
};

export const createDivida = async (
  scope: FinanceScope,
  timezone: string,
  params: {
    descricao: unknown;
    credor?: unknown;
    valorTotal: unknown;
    valorPago?: unknown;
    dataVencimento: unknown;
    parcelas?: unknown;
    parcelasPagas?: unknown;
    categoriaNome?: unknown;
  }
) => {
  const descricao = String(params.descricao || "").trim();
  if (descricao.length < 2) throw new AppError("Informe a descrição da dívida.", 400);
  const valorTotal = parseMoney(params.valorTotal);
  if (!(valorTotal > 0)) throw new AppError("Informe o valor total da dívida.", 400);
  const valorPago = params.valorPago === undefined ? 0 : Math.max(0, parseMoney(params.valorPago) || 0);
  const dataVencimento = parseDate(params.dataVencimento, timezone);
  if (!isValidIsoDate(dataVencimento)) throw new AppError("Informe a data de vencimento (DD/MM/AAAA).", 400);
  const parcelas = Math.max(1, parseInt(String(params.parcelas ?? 1), 10) || 1);
  const parcelasPagas = Math.max(0, parseInt(String(params.parcelasPagas ?? 0), 10) || 0);
  const today = todayInTimezone(timezone);
  const valorRestante = Math.max(0, valorTotal - valorPago);
  const status = valorRestante <= 0 ? "quitada" : dataVencimento < today ? "vencida" : "pendente";

  const row = await GfDivida.create({
    companyId: scope.companyId,
    userId: scope.userId,
    descricao,
    credor: String(params.credor || "").trim() || "Não informado",
    valorTotal,
    valorPago,
    valorRestante,
    dataVencimento,
    parcelas,
    parcelasPagas: Math.min(parcelasPagas, parcelas),
    status,
    categoriaId: await resolveCategoriaId(scope, "despesa", undefined, params.categoriaNome)
  } as any);
  return serializeDivida(row);
};

export const updateDivida = async (
  scope: FinanceScope,
  timezone: string,
  id: unknown,
  fields: { pagarValor?: unknown; pagarParcela?: unknown; valorPago?: unknown; status?: unknown; dataVencimento?: unknown; descricao?: unknown }
) => {
  const dividaId = toNumberId(id);
  if (!dividaId) throw new AppError("Informe o id da dívida.", 400);
  const row = await GfDivida.findOne({ where: { id: dividaId, companyId: scope.companyId, userId: scope.userId } });
  if (!row) throw new AppError("Dívida não encontrada.", 404);

  const changes: any = {};
  let valorPago = num(row.valorPago);
  let parcelasPagas = row.parcelasPagas || 0;
  if (fields.valorPago !== undefined) {
    const v = parseMoney(fields.valorPago);
    if (!(v >= 0)) throw new AppError("Valor pago inválido.", 400);
    valorPago = v;
  }
  if (fields.pagarValor !== undefined) {
    const v = parseMoney(fields.pagarValor);
    if (!(v > 0)) throw new AppError("Valor do pagamento inválido.", 400);
    valorPago += v;
  }
  if (fields.pagarParcela) {
    const parcelas = Math.max(1, row.parcelas || 1);
    parcelasPagas = Math.min(parcelas, parcelasPagas + 1);
    if (fields.pagarValor === undefined && fields.valorPago === undefined) {
      valorPago += num(row.valorTotal) / parcelas;
    }
  }
  valorPago = Math.min(valorPago, num(row.valorTotal));
  changes.valorPago = Number(valorPago.toFixed(2));
  changes.parcelasPagas = parcelasPagas;
  changes.valorRestante = Number(Math.max(0, num(row.valorTotal) - valorPago).toFixed(2));
  if (fields.dataVencimento !== undefined) {
    const d = parseDate(fields.dataVencimento, timezone);
    if (!isValidIsoDate(d)) throw new AppError("Data de vencimento inválida.", 400);
    changes.dataVencimento = d;
  }
  if (fields.descricao !== undefined && String(fields.descricao).trim()) changes.descricao = String(fields.descricao).trim();
  const today = todayInTimezone(timezone);
  const vencimento = changes.dataVencimento || String(row.dataVencimento || "").slice(0, 10);
  changes.status =
    fields.status !== undefined
      ? oneOf(DIVIDA_STATUS, fields.status, row.status)
      : changes.valorRestante <= 0
        ? "quitada"
        : vencimento < today
          ? "vencida"
          : "pendente";
  await row.update(changes);
  return serializeDivida(row);
};

// ── Visão geral (contexto para a IA) ──────────────────────────────────────

export const getFinanceSnapshot = async (scope: FinanceScope, timezone: string) => {
  const today = todayInTimezone(timezone);
  const mes = today.slice(0, 7);
  const [receitasMes, despesasMes, receitasTotal, despesasTotal, categorias, metas, dividas, crm] =
    await Promise.all([
      sumByTipo(scope, "receita", `${mes}-01`, endOfMonth(mes)),
      sumByTipo(scope, "despesa", `${mes}-01`, endOfMonth(mes)),
      sumByTipo(scope, "receita"),
      sumByTipo(scope, "despesa"),
      listCategorias(scope),
      listMetas(scope),
      listDividas(scope),
      getCrmFinanceSummary(scope.companyId, timezone).catch(() => null)
    ]);

  return {
    hoje: today,
    mesAtual: mes,
    fusoHorario: timezone,
    mes: { receitas: receitasMes, despesas: despesasMes, resultado: receitasMes - despesasMes },
    todoPeriodo: { receitas: receitasTotal, despesas: despesasTotal, saldo: receitasTotal - despesasTotal },
    categorias,
    metas,
    dividas: dividas.filter(d => d.status !== "quitada"),
    faturasEmpresa: crm?.faturas || null
  };
};

export const buildFinanceSnapshotContext = (snapshot: Awaited<ReturnType<typeof getFinanceSnapshot>>) => {
  const lines: string[] = [];
  lines.push(`### DADOS DO GESTOR FINANCEIRO DO USUÁRIO (reais, use-os):`);
  lines.push(`- Hoje: ${snapshot.hoje} (fuso ${snapshot.fusoHorario}); mês atual: ${snapshot.mesAtual}`);
  lines.push(
    `- Mês atual: receitas ${money(snapshot.mes.receitas)}, despesas ${money(snapshot.mes.despesas)}, resultado ${money(snapshot.mes.resultado)}`
  );
  lines.push(
    `- Todo o período: receitas ${money(snapshot.todoPeriodo.receitas)}, despesas ${money(snapshot.todoPeriodo.despesas)}, saldo ${money(snapshot.todoPeriodo.saldo)}`
  );
  const cats = snapshot.categorias.map(c => `${c.nome} (#${c.id}, ${c.tipo})`).join(", ");
  lines.push(`- Categorias cadastradas: ${cats || "nenhuma"}`);
  const metas = snapshot.metas
    .slice(0, 10)
    .map(m => `#${m.id} ${m.titulo}: ${money(m.valorAtual)} de ${money(m.valorAlvo)} (${m.progresso}%, ${m.status}, até ${m.dataLimite})`)
    .join("; ");
  lines.push(`- Metas: ${metas || "nenhuma"}`);
  const dividas = snapshot.dividas
    .slice(0, 10)
    .map(d => `#${d.id} ${d.descricao} (${d.credor}): resta ${money(d.valorRestante)}, vence ${d.dataVencimento}, ${d.status}`)
    .join("; ");
  lines.push(`- Dívidas em aberto: ${dividas || "nenhuma"}`);
  if (snapshot.faturasEmpresa) {
    const f = snapshot.faturasEmpresa;
    lines.push(
      `- Faturas da empresa (CRM): ${f.total} no total; abertas ${f.abertas.count} (${money(f.abertas.valor)}); vencidas ${f.vencidas.count} (${money(f.vencidas.valor)}); recebido no mês ${money(f.recebidoMes)}`
    );
  }
  return lines.join("\n");
};

// ── Clientes/leads e faturas (dados da EMPRESA, escopo companyId) ─────────

export const searchClients = async (companyId: number, search: unknown, limit = 10) => {
  const term = String(search || "").trim();
  const like = term ? `%${term}%` : "%";
  const [clients, leads] = await Promise.all([
    CrmClient.findAll({
      where: {
        companyId,
        [Op.or]: [
          { name: { [Op.iLike]: like } },
          { companyName: { [Op.iLike]: like } },
          { email: { [Op.iLike]: like } },
          { phone: { [Op.iLike]: like } }
        ]
      } as any,
      attributes: ["id", "name", "companyName", "email", "phone", "status"],
      order: [["name", "ASC"]],
      limit
    }),
    CrmLead.findAll({
      where: {
        companyId,
        [Op.or]: [{ name: { [Op.iLike]: like } }, { phone: { [Op.iLike]: like } }]
      } as any,
      attributes: ["id", "name", "phone", "status"],
      order: [["name", "ASC"]],
      limit
    })
  ]);
  return {
    clientes: clients.map(c => ({
      clientId: c.id,
      nome: c.name || c.companyName,
      empresa: c.companyName || null,
      email: c.email || null,
      telefone: c.phone || null,
      status: c.status
    })),
    leads: leads.map(l => ({ leadId: l.id, nome: l.name, telefone: l.phone || null, status: l.status }))
  };
};

export const resolveInvoiceTarget = async (
  companyId: number,
  params: { clientId?: unknown; leadId?: unknown; clienteNome?: unknown }
): Promise<{ clientId?: number; leadId?: number; nome: string }> => {
  const clientId = toNumberId(params.clientId);
  if (clientId) {
    const client = await CrmClient.findOne({ where: { id: clientId, companyId }, attributes: ["id", "name", "companyName"] });
    if (!client) throw new AppError("Cliente não encontrado nesta empresa.", 404);
    return { clientId: client.id, nome: client.name || client.companyName };
  }
  const leadId = toNumberId(params.leadId);
  if (leadId) {
    const lead = await CrmLead.findOne({ where: { id: leadId, companyId }, attributes: ["id", "name"] });
    if (!lead) throw new AppError("Lead não encontrado nesta empresa.", 404);
    return { leadId: lead.id, nome: lead.name };
  }
  const nome = String(params.clienteNome || "").trim();
  if (!nome) throw new AppError("Informe o cliente da fatura (nome, clientId ou leadId).", 400);

  const found = await searchClients(companyId, nome, 5);
  const exact = (list: { nome: string }[]) =>
    list.filter(item => String(item.nome || "").trim().toLowerCase() === nome.toLowerCase());
  const clientes = exact(found.clientes).length === 1 ? exact(found.clientes) : found.clientes;
  const leads = exact(found.leads).length === 1 ? exact(found.leads) : found.leads;

  if (clientes.length === 1) return { clientId: (clientes[0] as any).clientId, nome: clientes[0].nome };
  if (clientes.length === 0 && leads.length === 1) return { leadId: (leads[0] as any).leadId, nome: leads[0].nome };
  if (clientes.length + leads.length === 0) {
    throw new AppError(`Nenhum cliente ou lead chamado "${nome}" foi encontrado. Confira o nome ou cadastre o cliente antes.`, 404);
  }
  const options = [
    ...clientes.map(c => `cliente #${(c as any).clientId} ${c.nome}`),
    ...leads.map(l => `lead #${(l as any).leadId} ${l.nome}`)
  ].join("; ");
  throw new AppError(`Mais de um cadastro corresponde a "${nome}": ${options}. Informe o clientId ou leadId.`, 400);
};

const serializeInvoice = (f: any) => ({
  id: f.id,
  descricao: f.descricao,
  valor: num(f.valor),
  valorPago: num(f.valorPago),
  status: f.status,
  dataVencimento: String(f.dataVencimento || "").slice(0, 10),
  dataPagamento: f.dataPagamento ? String(f.dataPagamento).slice(0, 10) : null,
  tipoRecorrencia: f.tipoRecorrencia || "unica",
  formaPagamento: f.formaPagamento || null,
  paymentProvider: f.paymentProvider || null,
  paymentLink: f.paymentLink || null,
  cliente: f.client?.name || f.client?.companyName || f.lead?.name || null,
  clientId: f.clientId || null,
  leadId: f.leadId || null
});

export const listInvoices = async (
  companyId: number,
  params: { status?: unknown; search?: unknown; limit?: unknown } = {}
) => {
  const status = oneOf(FATURA_STATUS, params.status, "" as any) as string;
  const result = await ListFinanceiroFaturasService({
    companyId,
    status: status || undefined,
    searchParam: String(params.search || "").trim() || undefined,
    pageNumber: "1"
  });
  const limit = Math.min(Math.max(parseInt(String(params.limit ?? 20), 10) || 20, 1), 50);
  return {
    total: result.count,
    faturas: result.faturamentos.slice(0, limit).map(serializeInvoice)
  };
};

export const createInvoice = async (
  companyId: number,
  timezone: string,
  params: {
    clientId?: unknown;
    leadId?: unknown;
    clienteNome?: unknown;
    descricao: unknown;
    valor: unknown;
    dataVencimento: unknown;
    tipoRecorrencia?: unknown;
    quantidadeCiclos?: unknown;
    formaPagamento?: unknown;
    paymentProvider?: unknown;
    observacoes?: unknown;
    status?: unknown;
  }
) => {
  const target = await resolveInvoiceTarget(companyId, params);
  const descricao = String(params.descricao || "").trim();
  if (descricao.length < 2) throw new AppError("Informe a descrição da fatura.", 400);
  const valor = parseMoney(params.valor);
  if (!(valor > 0)) throw new AppError("Informe o valor da fatura.", 400);
  const dataVencimento = parseDate(params.dataVencimento, timezone);
  if (!isValidIsoDate(dataVencimento)) throw new AppError("Informe a data de vencimento (DD/MM/AAAA).", 400);

  const tipoRecorrencia = oneOf(FATURA_RECORRENCIAS, params.tipoRecorrencia, "unica");
  const ciclos = parseInt(String(params.quantidadeCiclos ?? ""), 10);
  const formaPagamento = oneOf(FATURA_FORMAS, params.formaPagamento, "" as any) as string;
  const paymentProvider = oneOf(FATURA_GATEWAYS, params.paymentProvider, "" as any) as string;

  const invoice = await CreateFinanceiroFaturaService({
    companyId,
    clientId: target.clientId as number,
    leadId: target.leadId ?? null,
    descricao: descricao.slice(0, 255),
    valor,
    dataVencimento,
    status: oneOf(FATURA_STATUS, params.status, "aberta"),
    tipoRecorrencia,
    quantidadeCiclos: tipoRecorrencia !== "unica" && ciclos > 0 ? ciclos : null,
    autoGerar: !["unica", "ilimitado"].includes(tipoRecorrencia),
    formaPagamento: (formaPagamento || null) as any,
    paymentProvider: (paymentProvider || null) as any,
    observacoes: String(params.observacoes || "").trim() || null,
    ativa: true
  });

  return { ...serializeInvoice(invoice), cliente: target.nome };
};

export const updateInvoiceStatus = async (
  companyId: number,
  timezone: string,
  params: { invoiceId: unknown; status: unknown; dataPagamento?: unknown }
) => {
  const invoiceId = toNumberId(params.invoiceId);
  if (!invoiceId) throw new AppError("Informe o id da fatura.", 400);
  const status = oneOf(FATURA_STATUS, params.status, "" as any) as string;
  if (!status) throw new AppError("Status inválido. Use aberta, paga, vencida ou cancelada.", 400);

  const payload: any = { id: invoiceId, companyId, status };
  if (status === "paga") {
    const dataPagamento = parseDate(params.dataPagamento, timezone, todayInTimezone(timezone));
    payload.dataPagamento = dataPagamento;
  }
  const invoice = await UpdateFinanceiroFaturaService(payload);
  if (status === "paga" && num((invoice as any).valorPago) <= 0) {
    await (invoice as any).update({ valorPago: (invoice as any).valor }).catch(() => undefined);
  }
  return serializeInvoice(invoice);
};

export const chargeInvoice = async (
  companyId: number,
  params: { invoiceId: unknown; whatsappId?: unknown; mensagem?: unknown }
) => {
  const invoiceId = toNumberId(params.invoiceId);
  if (!invoiceId) throw new AppError("Informe o id da fatura.", 400);
  const result = await sendInvoiceCharge({
    companyId,
    invoiceId,
    whatsappId: toNumberId(params.whatsappId),
    template: String(params.mensagem || "").trim() || null
  });
  return {
    enviado: true,
    faturaId: result.invoiceId,
    para: result.contact.name,
    numero: result.contact.number,
    conexao: result.whatsapp.name
  };
};
