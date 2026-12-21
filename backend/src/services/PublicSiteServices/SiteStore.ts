import { QueryTypes, Transaction } from "sequelize";
import sequelize from "../../database";
import AppError from "../../errors/AppError";
import Setting from "../../models/Setting";
import User from "../../models/User";
import Company from "../../models/Company";
import { identity, object, text, fail } from "./SiteValidation";

export const sql = async <T extends object = any>(
  query: string,
  replacements: any = {},
  transaction?: Transaction
): Promise<T[]> =>
  sequelize.query<T>(query, { replacements, transaction, type: QueryTypes.SELECT });
export const uuid = (id: any): string => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id)))
    fail("Identificador inválido.");
  return String(id);
};
export const scope = async (req: any): Promise<number> => {
  if (!["admin", "super"].includes(req.user.profile) && !req.user.super)
    throw new AppError("ERR_NO_PERMISSION", 403);
  const companyId = Number(req.query.companyId || req.user.companyId);
  if (!Number.isSafeInteger(companyId) || companyId <= 0) fail("Empresa inválida.");
  if (companyId !== Number(req.user.companyId) && !req.user.super)
    throw new AppError("ERR_NO_PERMISSION", 403);
  if (!(await Company.findByPk(companyId))) throw new AppError("Empresa não encontrada.", 404);
  return companyId;
};
export const getSite = async (companyId: number): Promise<any> => {
  const [site] = await sql("SELECT * FROM public_sites WHERE company_id=:companyId", { companyId });
  if (site) return site;
  const settings = await Setting.findAll({ where: { companyId }, attributes: ["key", "value"] });
  const map = Object.fromEntries(settings.map(s => [s.key, s.value]));
  let legacy: any = {};
  try {
    legacy = JSON.parse(map.landingPageContent || "{}");
  } catch {
    /* Preserve invalid legacy setting; never overwrite it. */
  }
  const company = await Company.findByPk(companyId, { attributes: ["name"] });
  const brand = identity({
    ...legacy.brand,
    name: legacy.brand?.name || map.appName || company?.name || "",
    logoUrl: legacy.brand?.logoUrl || ""
  });
  const [created] = await sql(
    "INSERT INTO public_sites(company_id,identity) VALUES(:companyId,CAST(:brand AS jsonb)) ON CONFLICT(company_id) DO UPDATE SET company_id=EXCLUDED.company_id RETURNING *",
    { companyId, brand: JSON.stringify(brand) }
  );
  return created;
};
export const findDocument = async (
  companyId: number,
  id: string,
  transaction?: Transaction
): Promise<any> => {
  const [doc] = await sql(
    `SELECT * FROM public_documents WHERE company_id=:companyId AND id=:id ${
      transaction ? "FOR UPDATE" : ""
    }`,
    { companyId, id: uuid(id) },
    transaction
  );
  if (!doc) throw new AppError("Página não encontrada.", 404);
  return doc;
};
export const frontendHost = (req: any): string => {
  try {
    return new URL(
      String(req.headers.origin || req.headers.referer || `${req.protocol}://${req.get("host")}`)
    ).hostname.toLowerCase();
  } catch {
    throw new AppError("Origem inválida.", 400);
  }
};
export const siteForRequest = async (req: any): Promise<any> => {
  const host = frontendHost(req);
  const [site] = await sql("SELECT * FROM public_sites WHERE domain=:host", { host });
  if (site) return site;
  // Only the configured product origin may use company 1. Unknown domains never inherit its brand.
  let canonical = "";
  try {
    canonical = new URL(process.env.FRONTEND_URL || "").hostname.toLowerCase();
  } catch {
    /* no fallback */
  }
  if (host === canonical) return getSite(1);
  throw new AppError("Nenhuma marca publicada para este domínio.", 404);
};
export const assertReferences = async (companyId: number, data: any): Promise<void> => {
  const pricingIds = [...new Set<number>([data.pricing, data.legacy?.pricing]
    .filter(pricing => pricing?.enabled === true)
    .flatMap(pricing => pricing.planIds || []).map(Number))];
  if (pricingIds.length) {
    const { default: Plan } = await import("../../models/Plan");
    for (const id of pricingIds) {
      if (!(await Plan.findOne({ where: { id, isPublic: true }, attributes: ["id"] })))
        fail("Um dos planos selecionados não está mais disponível no catálogo público.");
    }
  }
  for (const section of data.sections || []) {
    if (section.type !== "plan" || !section.planId) continue;
    const { default: Plan } = await import("../../models/Plan");
    const plan = await Plan.findOne({
      where: { id: section.planId, isPublic: true },
      attributes: ["id", "name", "amount", "users", "connections", "queues"]
    });
    if (!plan) fail("Plano do catálogo indisponível.");
    section.plan = {
      id: plan.id,
      name: plan.name,
      amount: plan.amount,
      users: plan.users,
      connections: plan.connections,
      queues: plan.queues
    };
  }
  const dest = data.form?.destination;
  if (data.form?.enabled) {
    const { default: LeadIntakeWebhook } = await import("../../models/LeadIntakeWebhook");
    const hook = await LeadIntakeWebhook.findOne({
      where: { id: dest.webhookId, companyId, active: true }
    });
    if (!hook)
      fail("Selecione um webhook de cadastro ativo desta empresa para definir o funil e a etapa.");
    const { default: PipelineStage } = await import("../../models/PipelineStage");
    if (!(await PipelineStage.findOne({ where: { id: hook.stageId, companyId } })))
      fail("Etapa do destino indisponível.");
    dest.stageId = hook.stageId;
    dest.pipelineId = hook.pipelineId;
    dest.tagId = hook.tagId || null;
    if (dest.ownerUserId && !(await User.findOne({ where: { id: dest.ownerUserId, companyId } })))
      fail("Responsável fora desta empresa.");
  }
  if (data.categoryId) {
    const [category] = await sql(
      "SELECT id FROM public_documents WHERE id=:id AND company_id=:companyId AND kind='category'",
      { id: uuid(data.categoryId), companyId }
    );
    if (!category) fail("Categoria fora desta empresa.");
  }
  for (const field of data.form?.fields || []) {
    if (!field.mapping?.startsWith("custom:")) continue;
    const { default: CustomField } = await import("../../models/CompanyLeadFieldSetting");
    if (
      !(await CustomField.findOne({
        where: { id: Number(field.mapping.slice(7)), companyId, isCustom: true, active: true }
      }))
    )
      fail("Campo customizado fora desta empresa ou inativo.");
  }
  if (data.tutorialId) {
    const { default: TutorialVideo } = await import("../../models/TutorialVideo");
    if (
      !(await TutorialVideo.findOne({ where: { id: data.tutorialId, companyId, isActive: true } }))
    )
      fail("Tutorial removido, privado ou pertencente a outra empresa.");
  }
};
export const publicContent = (doc: any): any => {
  const v = JSON.parse(JSON.stringify(doc.published_content || {}));
  if (v.form) delete v.form.destination;
  delete v.outbound;
  // Legacy content is retained only as display content; the editor never stores tokens here.
  return {
    id: doc.id,
    kind: doc.kind,
    slug: doc.slug,
    title: v.title || doc.title,
    content: v,
    updatedAt: doc.published_at
  };
};
export const safeDomain = (raw: unknown): string | null => {
  if (!raw) return null;
  const s = text(raw, 253).toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(s))
    fail("Informe apenas o domínio, sem protocolo ou caminho.");
  return s;
};
export const helpConfig = (v: any): any => ({
  enabled: v?.enabled === true,
  title: text(v?.title || "Como podemos ajudar?", 150),
  subtitle: text(v?.subtitle, 500),
  contactUrl: v?.contactUrl || "",
  tracking: object(v?.tracking)
});
