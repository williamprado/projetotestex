import { Request, Response } from "express";
import { Op, fn, col, literal } from "sequelize";
import moment from "moment";
import AIUsageLog from "../models/AIUsageLog";
import AiCreditAdjustment from "../models/AiCreditAdjustment";
import Plan from "../models/Plan";
import Invoices from "../models/Invoices";
import { getIO } from "../libs/socket";
import AppError from "../errors/AppError";
import User from "../models/User";
import Company from "../models/Company";
import AiCreditPackage from "../models/AiCreditPackage";
import AiCreditPurchase from "../models/AiCreditPurchase";
import { getCreditInfo } from "../services/AiCreditService/AiCreditService";
import {
  createPurchase,
  getGatewayAvailability,
  isValidProviderChoice,
  resolvePackageProvider,
  AI_CREDIT_PROVIDER_LABELS,
  AI_CREDIT_PROVIDER_METHODS
} from "../services/AiCreditStoreService/AiCreditStoreService";

// Créditos: inteiro. Aceita "1500", "1.500" (milhar pt-BR) e "1,500".
const parseCredits = (value: any): number | null => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.round(value) : null;
  }
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return null;
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : null;
};

// Preço: decimal. Aceita "130", "49.90", "49,90" e "1.299,90".
const parsePrice = (value: any): number | null => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  }
  let text = String(value ?? "").trim().replace(/[^\d.,-]/g, "");
  if (!text) return null;
  if (text.includes(",")) {
    text = text.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, "");
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : null;
};

const ensureSuper = async (req: Request): Promise<void> => {
  const requestUser = await User.findByPk(req.user.id);
  if (!requestUser?.super) {
    throw new AppError("Acesso restrito ao superadmin.", 403);
  }
};

// ---- Pacotes ----

// Cliente: só pacotes ativos, ordenados, com o gateway efetivo resolvido
// (para a loja mostrar como o cliente vai pagar).
export const listPackages = async (req: Request, res: Response): Promise<Response> => {
  const packages = await AiCreditPackage.findAll({
    where: { active: true },
    order: [
      ["sortOrder", "ASC"],
      ["price", "ASC"]
    ]
  });
  const { gateways } = await getGatewayAvailability();
  const payload = packages.map(pkg => {
    const provider = resolvePackageProvider(pkg, gateways);
    const configured = provider
      ? Boolean(gateways.find(g => g.key === provider)?.configured)
      : false;
    return {
      ...pkg.toJSON(),
      resolvedProvider: provider,
      resolvedProviderLabel: provider ? AI_CREDIT_PROVIDER_LABELS[provider] : null,
      resolvedProviderMethods: provider ? AI_CREDIT_PROVIDER_METHODS[provider] : null,
      gatewayReady: configured
    };
  });
  return res.json(payload);
};

// Superadmin: gateways do sistema e status de configuração de cada um
export const listGateways = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const availability = await getGatewayAvailability();
  return res.json(availability);
};

// Superadmin: todos os pacotes (inclusive inativos)
export const listAllPackages = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const packages = await AiCreditPackage.findAll({
    order: [
      ["sortOrder", "ASC"],
      ["price", "ASC"]
    ]
  });
  return res.json(packages);
};

export const storePackage = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const { name, description, credits, price, active, highlight, sortOrder, paymentProvider } = req.body;

  const creditsValue = parseCredits(credits);
  const priceValue = parsePrice(price);
  if (!name || !creditsValue || creditsValue <= 0) {
    throw new AppError("Informe a quantidade de créditos como número inteiro (ex.: 1500).", 400);
  }
  if (!priceValue || priceValue <= 0) {
    throw new AppError("Informe um preço válido (ex.: 49,90).", 400);
  }

  const provider = paymentProvider || "auto";
  if (!isValidProviderChoice(provider)) {
    throw new AppError("Gateway de pagamento inválido.", 400);
  }

  const pkg = await AiCreditPackage.create({
    name: String(name).trim(),
    description: description || "",
    credits: creditsValue,
    price: priceValue,
    active: active !== false,
    highlight: Boolean(highlight),
    sortOrder: Number(sortOrder) || 0,
    paymentProvider: provider
  } as any);

  return res.status(201).json(pkg);
};

export const updatePackage = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const pkg = await AiCreditPackage.findByPk(Number(req.params.id));
  if (!pkg) {
    throw new AppError("Pacote não encontrado.", 404);
  }

  const { name, description, credits, price, active, highlight, sortOrder, paymentProvider } = req.body;
  if (paymentProvider !== undefined && !isValidProviderChoice(paymentProvider)) {
    throw new AppError("Gateway de pagamento inválido.", 400);
  }
  const creditsValue = credits !== undefined ? parseCredits(credits) : undefined;
  if (credits !== undefined && (!creditsValue || creditsValue <= 0)) {
    throw new AppError("Informe a quantidade de créditos como número inteiro (ex.: 1500).", 400);
  }
  const priceValue = price !== undefined ? parsePrice(price) : undefined;
  if (price !== undefined && (!priceValue || priceValue <= 0)) {
    throw new AppError("Informe um preço válido (ex.: 49,90).", 400);
  }

  await pkg.update({
    ...(paymentProvider !== undefined ? { paymentProvider } : {}),
    ...(name !== undefined ? { name: String(name).trim() } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(creditsValue !== undefined ? { credits: creditsValue } : {}),
    ...(priceValue !== undefined ? { price: priceValue } : {}),
    ...(active !== undefined ? { active: Boolean(active) } : {}),
    ...(highlight !== undefined ? { highlight: Boolean(highlight) } : {}),
    ...(sortOrder !== undefined ? { sortOrder: Number(sortOrder) || 0 } : {})
  });

  return res.json(pkg);
};

export const removePackage = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const pkg = await AiCreditPackage.findByPk(Number(req.params.id));
  if (!pkg) {
    throw new AppError("Pacote não encontrado.", 404);
  }
  await pkg.destroy();
  return res.json({ ok: true });
};

// ---- Compras ----

export const balance = async (req: Request, res: Response): Promise<Response> => {
  const info = await getCreditInfo(Number(req.user.companyId));
  return res.json(info);
};

export const listPurchases = async (req: Request, res: Response): Promise<Response> => {
  const { all } = req.query as { all?: string };
  const requestUser = await User.findByPk(req.user.id);

  const isSuperAll = all === "1" && requestUser?.super;
  // Op.ne null no companyId impede o hook de tenantIsolation de restringir
  // a listagem global do superadmin à própria empresa.
  const where = isSuperAll
    ? { companyId: { [Op.ne]: null } }
    : { companyId: Number(req.user.companyId) };

  const purchases = await AiCreditPurchase.findAll({
    where,
    include: [
      { model: AiCreditPackage, as: "package", attributes: ["id", "name", "credits"] },
      ...(isSuperAll
        ? [{ model: Company, as: "company", attributes: ["id", "name"] }]
        : [])
    ],
    order: [["createdAt", "DESC"]],
    limit: 100
  });
  return res.json(purchases);
};

export const storePurchase = async (req: Request, res: Response): Promise<Response> => {
  const { packageId } = req.body;
  if (!packageId) {
    throw new AppError("Informe o pacote de créditos.", 400);
  }

  const purchase = await createPurchase({
    companyId: Number(req.user.companyId),
    userId: Number(req.user.id),
    packageId: Number(packageId)
  });

  return res.status(201).json({
    id: purchase.id,
    status: purchase.status,
    provider: purchase.provider,
    providerLabel: purchase.provider
      ? AI_CREDIT_PROVIDER_LABELS[purchase.provider as keyof typeof AI_CREDIT_PROVIDER_LABELS] || purchase.provider
      : null,
    paymentLink: purchase.paymentLink,
    // Pix (QR + copia e cola) e boleto (linha digitável) para pagar no modal.
    pix: purchase.metadata?.pix || null,
    boleto: purchase.metadata?.boleto || null,
    credits: purchase.credits,
    value: purchase.value
  });
};


// ---- Superadmin: controle por empresa (métricas, histórico e ajustes) ----

const todayKey = () => moment().format("YYYY-MM-DD");

const usedToday = (company: any): number =>
  company.aiCreditsLastReset === todayKey() ? Number(company.aiCreditsUsed || 0) : 0;

const groupSum = async (
  model: any,
  where: any,
  sumColumn: string,
  extra: Record<string, any> = {}
): Promise<Map<number, any>> => {
  const rows = await model.findAll({
    where,
    attributes: [
      "companyId",
      [fn("SUM", col(sumColumn)), "total"],
      [fn("COUNT", col("id")), "count"],
      [fn("MAX", col("createdAt")), "lastAt"],
      ...Object.entries(extra).map(([alias, expr]) => [literal(expr as string), alias])
    ],
    group: ["companyId"],
    raw: true
  });
  const map = new Map<number, any>();
  rows.forEach((row: any) => map.set(Number(row.companyId), row));
  return map;
};

export const adminCompanies = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const { search = "" } = req.query as Record<string, string>;
  const term = String(search || "").trim().toLowerCase();

  const where: any = { id: { [Op.ne]: 1 } };
  if (term) {
    where[Op.or] = [
      { name: { [Op.iLike]: `%${term}%` } },
      { email: { [Op.iLike]: `%${term}%` } }
    ];
  }

  const companies = await Company.findAll({
    where,
    attributes: [
      "id", "name", "email", "status", "dueDate", "planId",
      "aiCreditsUsed", "aiCreditsLastReset", "aiCreditsPurchased", "aiUsageMode", "createdAt"
    ],
    include: [{ model: Plan, as: "plan", attributes: ["id", "name", "aiDailyCredits", "aiCredits", "amount"] }],
    order: [["name", "ASC"]]
  });

  const since30 = moment().subtract(30, "days").toDate();
  const [usageAll, usage30, purchases, adjustments] = await Promise.all([
    groupSum(AIUsageLog, { status: "success" }, "creditsConsumed"),
    groupSum(AIUsageLog, { status: "success", createdAt: { [Op.gte]: since30 } }, "creditsConsumed"),
    groupSum(AiCreditPurchase, { status: "paid" }, "credits", { totalValue: 'SUM("value")' }),
    groupSum(AiCreditAdjustment, {}, "delta")
  ]);

  const payload = companies.map((company: any) => {
    const plan = company.plan;
    const allowed = plan ? Number(plan.aiDailyCredits ?? plan.aiCredits ?? 0) : 0;
    const used = usedToday(company);
    const purchased = Number(company.aiCreditsPurchased || 0);
    const u = usageAll.get(company.id) || {};
    const u30 = usage30.get(company.id) || {};
    const p = purchases.get(company.id) || {};
    const a = adjustments.get(company.id) || {};
    return {
      id: company.id,
      name: company.name,
      email: company.email,
      status: company.status,
      dueDate: company.dueDate,
      createdAt: company.createdAt,
      aiUsageMode: company.aiUsageMode,
      plan: plan ? { id: plan.id, name: plan.name, amount: plan.amount } : null,
      dailyQuota: allowed,
      unlimited: allowed === 0,
      usedToday: used,
      dailyRemaining: allowed === 0 ? null : Math.max(0, allowed - used),
      purchasedBalance: purchased,
      purchasedTotal: Number(p.total || 0),
      purchasedValue: Number(p.totalValue || 0),
      purchasesCount: Number(p.count || 0),
      lastPurchaseAt: p.lastAt || null,
      adjustmentsTotal: Number(a.total || 0),
      adjustmentsCount: Number(a.count || 0),
      usedTotal: Number(u.total || 0),
      used30d: Number(u30.total || 0),
      actions30d: Number(u30.count || 0),
      lastUsageAt: u.lastAt || null
    };
  });

  return res.json(payload);
};

export const adminCompanyDetail = async (req: Request, res: Response): Promise<Response> => {
  await ensureSuper(req);
  const companyId = Number(req.params.id);
  const company: any = await Company.findByPk(companyId, {
    include: [{ model: Plan, as: "plan", attributes: ["id", "name", "aiDailyCredits", "aiCredits", "amount", "recurrence"] }]
  });
  if (!company) {
    throw new AppError("Empresa não encontrada.", 404);
  }

  const since30 = moment().subtract(30, "days").toDate();
  const [creditInfo, purchases, adjustments, byType, byDay, invoices] = await Promise.all([
    getCreditInfo(companyId),
    AiCreditPurchase.findAll({
      where: { companyId },
      include: [{ model: AiCreditPackage, as: "package", attributes: ["id", "name", "credits"] }],
      order: [["createdAt", "DESC"]],
      limit: 100
    }),
    AiCreditAdjustment.findAll({
      where: { companyId },
      include: [{ model: User, as: "user", attributes: ["id", "name"] }],
      order: [["createdAt", "DESC"]],
      limit: 100
    }),
    AIUsageLog.findAll({
      where: { companyId, status: "success", createdAt: { [Op.gte]: since30 } },
      attributes: ["requestType", [fn("SUM", col("creditsConsumed")), "credits"], [fn("COUNT", col("id")), "count"]],
      group: ["requestType"],
      order: [[literal("credits"), "DESC"]],
      raw: true
    }),
    AIUsageLog.findAll({
      where: { companyId, status: "success", createdAt: { [Op.gte]: since30 } },
      attributes: [
        [fn("DATE", col("createdAt")), "day"],
        [fn("SUM", col("creditsConsumed")), "credits"],
        [fn("COUNT", col("id")), "count"]
      ],
      group: [fn("DATE", col("createdAt"))],
      order: [[fn("DATE", col("createdAt")), "ASC"]],
      raw: true
    }),
    Invoices.findAll({
      where: { companyId },
      attributes: ["id", "dueDate", "value", "status", "detail", "paidAt", "paymentProvider"],
      order: [["dueDate", "DESC"]],
      limit: 24
    })
  ]);

  const plan = company.plan;
  const allowed = plan ? Number(plan.aiDailyCredits ?? plan.aiCredits ?? 0) : 0;

  return res.json({
    company: {
      id: company.id,
      name: company.name,
      email: company.email,
      status: company.status,
      dueDate: company.dueDate,
      createdAt: company.createdAt,
      aiUsageMode: company.aiUsageMode
    },
    plan: plan ? { id: plan.id, name: plan.name, amount: plan.amount, recurrence: plan.recurrence, aiDailyCredits: allowed } : null,
    creditInfo,
    usedToday: usedToday(company),
    purchases,
    adjustments,
    usageByType: byType.map((row: any) => ({
      requestType: row.requestType,
      credits: Number(row.credits || 0),
      count: Number(row.count || 0)
    })),
    usageByDay: byDay.map((row: any) => ({
      day: row.day,
      credits: Number(row.credits || 0),
      count: Number(row.count || 0)
    })),
    invoices
  });
};

// Ajuste manual: add | remove | set. Sempre sobre o saldo COMPRADO
// (aiCreditsPurchased): bônus não expira e é consumido após a cota diária.
export const adminAdjustCredits = async (req: Request, res: Response): Promise<Response> => {
  const requestUser = await User.findByPk(req.user.id);
  if (!requestUser?.super) {
    throw new AppError("Acesso restrito ao superadmin.", 403);
  }
  const companyId = Number(req.params.id);
  const { type, credits, reason } = req.body || {};
  const qty = Math.floor(Number(String(credits ?? "").replace(/\D/g, "")));

  if (!["add", "remove", "set"].includes(type)) {
    throw new AppError("Tipo de ajuste inválido (add, remove ou set).", 400);
  }
  if (!Number.isFinite(qty) || qty < 0 || (type !== "set" && qty === 0)) {
    throw new AppError("Informe a quantidade de créditos.", 400);
  }
  if (!String(reason || "").trim()) {
    throw new AppError("Informe o motivo do ajuste (fica no histórico).", 400);
  }

  const company = await Company.findByPk(companyId);
  if (!company || companyId === 1) {
    throw new AppError("Empresa não encontrada.", 404);
  }

  const before = Number(company.get("aiCreditsPurchased") || 0);
  let after = before;
  if (type === "add") after = before + qty;
  if (type === "remove") after = before - qty;
  if (type === "set") after = qty;
  if (after < 0) {
    throw new AppError(`Saldo insuficiente: a empresa tem ${before} crédito(s) comprado(s).`, 400);
  }
  const delta = after - before;

  // Atômico: só aplica se o saldo ainda for o lido (evita corrida com consumo).
  const [affected] = await Company.update(
    { aiCreditsPurchased: after },
    { where: { id: companyId, aiCreditsPurchased: before } }
  );
  if (!affected) {
    throw new AppError("O saldo mudou durante o ajuste. Recarregue e tente novamente.", 409);
  }

  const adjustment = await AiCreditAdjustment.create({
    companyId,
    userId: requestUser.id,
    type,
    delta,
    balanceBefore: before,
    balanceAfter: after,
    reason: String(reason).trim()
  } as any);

  try {
    getIO().emit(`company-${companyId}-ai-credits`, {
      action: "adjusted",
      delta,
      balance: after
    });
  } catch (_err) {
    // socket opcional
  }

  const creditInfo = await getCreditInfo(companyId);
  return res.status(201).json({ adjustment, creditInfo });
};
