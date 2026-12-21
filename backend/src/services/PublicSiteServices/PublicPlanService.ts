import Plan from "../../models/Plan";
import AppError from "../../errors/AppError";
import ListPublicPlansSimpleService from "../PlanService/ListPublicPlansSimpleService";

export const publicPlans = ListPublicPlansSimpleService;

// Never trust a browser's plan name, price, visibility or billing cadence.
export const resolveSignupPlan = async (rawId: unknown): Promise<Plan> => {
  const explicit = rawId !== undefined && rawId !== null && rawId !== "";
  const candidate = explicit ? Number(rawId) : Number(process.env.DEFAULT_PLAN_ID || 1);
  if (!Number.isSafeInteger(candidate) || candidate <= 0 || (explicit && !["string", "number"].includes(typeof rawId)))
    throw new AppError("Selecione um plano público válido.", 400);
  let plan = await Plan.findOne({ where: { id: candidate, isPublic: true } });
  if (!plan && !explicit)
    plan = await Plan.findOne({ where: { isPublic: true }, order: [["id", "ASC"]] });
  if (!plan) throw new AppError("Este plano não está disponível para cadastro público.", 400);
  return plan;
};

// Published pages keep IDs, but catalog facts always come from the current Plan record.
export const hydratePublicPlanSections = async (page: any): Promise<any> => {
  if (!page?.content?.sections?.some((section: any) => section.type === "plan")) return page;
  const plans = await publicPlans();
  const byId = new Map<number, any>(plans.map(plan => [Number(plan.id), plan]));
  page.content.sections = page.content.sections.filter((section: any) => {
    if (section.type !== "plan") return true;
    const plan = byId.get(Number(section.planId));
    if (!plan) return false;
    section.plan = plan;
    // Old display snapshots cannot override live catalog prices or names.
    section.title = plan.name;
    section.price = String(plan.amount);
    section.period = plan.recurrence === "MENSAL" ? "Mensal" : plan.recurrence === "ANUAL" ? "Anual" : String(plan.recurrence || "");
    return true;
  });
  return page;
};
