import AppError from "../../errors/AppError";
import Pipeline from "../../models/Pipeline";
import PipelineStage from "../../models/PipelineStage";

export const BOT_TOOLS = ["menu", "grupos", "status", "membros", "nome", "descricao", "remover", "promover", "rebaixar", "abrir", "fechar", "link", "marcar", "historico", "agendar"];
export const BOT_RULES = ["link", "sticker", "audio", "image", "video", "document", "contact", "location", "poll", "event", "product", "payment"];
export const botOptions = (raw: any = {}) => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new AppError("Opções do bot inválidas.", 400);
  const trigger = raw.capture_trigger || "first_message";
  if (!["first_message", "join", "both"].includes(trigger)) throw new AppError("Evento de captura inválido.", 400);
  const tools = raw.ai_tools === undefined ? BOT_TOOLS : raw.ai_tools;
  const rules = raw.moderation?.rules || [];
  if (!Array.isArray(tools) || tools.length > BOT_TOOLS.length || tools.some(x => !BOT_TOOLS.includes(x)) || !Array.isArray(rules) || rules.length > BOT_RULES.length || rules.some(x => !BOT_RULES.includes(x))) throw new AppError("Ferramenta ou regra inválida.", 400);
  for (const flag of ["ai_enabled", "ai_in_groups", "public_menu"]) if (raw[flag] !== undefined && typeof raw[flag] !== "boolean") throw new AppError("Opção inválida.", 400);
  if (raw.moderation?.enabled !== undefined && typeof raw.moderation.enabled !== "boolean") throw new AppError("Moderação inválida.", 400);
  const id = (value: any) => { if (value === undefined || value === null || value === "") return null; if (!Number.isSafeInteger(Number(value)) || Number(value) <= 0) throw new AppError("Funil/etapa inválido.", 400); return Number(value); };
  const pipeline = id(raw.pipeline_id), stage = id(raw.stage_id);
  if (!!pipeline !== !!stage) throw new AppError("Escolha o funil e a etapa de destino juntos.", 400);
  const denied = raw.denied_reply === undefined ? "Você não tem autorização para acessar o menu administrativo." : String(raw.denied_reply).trim();
  if (!denied || denied.length > 500) throw new AppError("Aviso de acesso: de 1 a 500 caracteres.", 400);
  return { ai_enabled: raw.ai_enabled === true, ai_in_groups: raw.ai_in_groups === true, ai_tools: [...new Set<string>(tools)], capture_trigger: trigger,
    pipeline_id: pipeline, stage_id: stage, public_menu: raw.public_menu !== false, denied_reply: denied,
    moderation: { enabled: raw.moderation?.enabled === true, rules: [...new Set<string>(rules)], threshold: 3 } };
};
export const validateBotCrm = async (companyId: number, options: ReturnType<typeof botOptions>) => {
  if (!options.pipeline_id) return;
  const [pipeline, stage] = await Promise.all([
    Pipeline.findOne({ where: { id: options.pipeline_id, companyId } }),
    PipelineStage.findOne({ where: { id: options.stage_id, pipelineId: options.pipeline_id, companyId } })
  ]);
  if (!pipeline || !stage) throw new AppError("Funil ou etapa não pertence à empresa selecionada.", 400);
};
