import { Request, Response } from "express";
import * as Yup from "yup";
import AppError from "../errors/AppError";
import logger from "../utils/logger";
import {
  getCopilotSetting,
  greetingFor,
  SUPPORTED_LANGUAGES,
  TONES,
  DEFAULT_LANGUAGE,
  DEFAULT_TIMEZONE
} from "../services/AiCopilotService/AiCopilotIdentityService";
import { generateCopilotPersona } from "../services/AiCopilotService/GenerateCopilotPersonaService";

// Configuração da identidade do Copiloto (nome, empresa, tratamento, tom,
// idioma). Uma configuração por empresa, criada na primeira abertura.

const schema = Yup.object().shape({
  assistantName: Yup.string().trim().min(2).max(60),
  companyDisplayName: Yup.string().trim().max(120).nullable(),
  ownerTitle: Yup.string().trim().max(60),
  tone: Yup.string().trim().max(30),
  personaNotes: Yup.string().trim().max(1200).nullable(),
  language: Yup.string().trim().max(10),
  timezone: Yup.string().trim().max(60),
  greetingEnabled: Yup.boolean(),
  onboardingDone: Yup.boolean(),
  skillIds: Yup.array().of(Yup.number().integer().positive()).max(50),
  subagentIds: Yup.array().of(Yup.number().integer().positive()).max(50),
  languageGuard: Yup.boolean(),
  factCheck: Yup.boolean()
});

const present = (setting: any) => ({
  assistantName: setting.assistantName,
  companyDisplayName: setting.companyDisplayName,
  ownerTitle: setting.ownerTitle,
  tone: setting.tone,
  personaNotes: setting.personaNotes,
  language: setting.language,
  timezone: setting.timezone,
  greetingEnabled: setting.greetingEnabled,
  onboardingDone: setting.onboardingDone,
  skillIds: Array.isArray(setting.skillIds) ? setting.skillIds : [],
  subagentIds: Array.isArray(setting.subagentIds) ? setting.subagentIds : [],
  languageGuard: Boolean(setting.languageGuard),
  factCheck: Boolean(setting.factCheck)
});

export const show = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  // As listas de idioma e tom são constantes da interface e saem sempre, mesmo
  // quando a leitura do banco falha. Amarrá-las ao mesmo try do registro fazia
  // a tela abrir com os dois seletores vazios e sem nada explicando por quê:
  // era impossível configurar qualquer coisa.
  const listas = { languages: SUPPORTED_LANGUAGES, tones: TONES };

  try {
    const setting = await getCopilotSetting(companyId);
    const greeting = greetingFor(
      setting.language || DEFAULT_LANGUAGE,
      setting.timezone || DEFAULT_TIMEZONE
    );

    return res.json({ setting: present(setting), greeting, ...listas });
  } catch (err: any) {
    // Causa mais comum: a migration AiCopilotSettings não rodou no deploy.
    // Dizer isso é melhor do que a tela mostrar os padrões como se estivessem
    // salvos — o gestor configuraria achando que ficou gravado.
    logger.error(
      `[CopilotSettings] falha ao ler a identidade companyId=${companyId}: ${err?.message}`
    );
    return res.status(200).json({
      setting: null,
      greeting: "",
      unavailable: true,
      reason:
        "Não foi possível ler a configuração salva. Se o sistema acabou de ser atualizado, as migrações do banco podem não ter rodado.",
      ...listas
    });
  }
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  const payload = await schema.validate(req.body, {
    abortEarly: false,
    stripUnknown: true
  });

  const codes = SUPPORTED_LANGUAGES.map(item => item.code);
  if (payload.language && !codes.includes(payload.language)) {
    throw new AppError("Idioma não suportado.", 400);
  }

  const setting = await getCopilotSetting(companyId);
  await setting.update(payload as any);

  const greeting = greetingFor(
    setting.language || DEFAULT_LANGUAGE,
    setting.timezone || DEFAULT_TIMEZONE
  );

  return res.json({ setting: present(setting), greeting });
};

// Assistente de configuração: a IA escreve a persona a partir das respostas do
// passo a passo. Consome 1 crédito, como os demais recursos de IA.
export const persona = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { assistantName, companyDisplayName, ownerTitle, tone, language, extra } =
    req.body || {};

  if (!String(assistantName || "").trim()) {
    throw new AppError("Informe o nome do assistente.", 400);
  }

  const result = await generateCopilotPersona({
    companyId,
    assistantName: String(assistantName).trim(),
    companyDisplayName: companyDisplayName ? String(companyDisplayName) : null,
    ownerTitle: ownerTitle ? String(ownerTitle) : null,
    tone: tone ? String(tone) : null,
    language: language ? String(language) : null,
    extra: extra ? String(extra).slice(0, 500) : null
  });

  return res.json(result);
};
