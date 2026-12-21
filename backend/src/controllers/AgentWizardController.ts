import { Request, Response } from "express";
import AppError from "../errors/AppError";
import {
  listWizardSteps,
  suggestWizardAnswer,
  buildAgentPrompt
} from "../services/PromptWizardService/AgentWizardService";
import { getCreditInfo } from "../services/AiCreditService/AiCreditService";
import logger from "../utils/logger";

// Assistente de configuração do agente, tela a tela.
//
// Os erros do provedor de IA não podem chegar crus na tela: "NO_CREDITS" e
// "global_ai_provider_not_configured" são nomes internos, e o gestor que os vê
// não sabe o que fazer em seguida. Cada um vira uma frase que diz o próximo
// passo.
const traduzirErro = (err: any): AppError => {
  const message = String(err?.message || "");

  if (message === "NO_CREDITS") {
    return new AppError(
      "Os créditos de IA da sua empresa acabaram. Recarregue para continuar usando o assistente.",
      402
    );
  }

  if (message === "global_ai_provider_not_configured") {
    return new AppError(
      "Nenhuma chave de IA está configurada para esta empresa. Cadastre a chave do provedor antes de usar o assistente.",
      400
    );
  }

  if (message === "empty_prompt") {
    return new AppError(
      "A IA não devolveu nada. Tente de novo; se repetir, revise suas respostas e siga em frente escrevendo o prompt à mão.",
      502
    );
  }

  if (message === "step_not_found") {
    return new AppError("Passo não encontrado no assistente.", 404);
  }

  return new AppError(
    "Não consegui falar com a IA agora. Tente de novo em instantes.",
    502
  );
};

export const steps = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  const [wizard, credits] = await Promise.all([
    listWizardSteps(companyId),
    getCreditInfo(companyId).catch(() => null)
  ]);

  return res.json({ ...wizard, credits });
};

export const suggest = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { stepId, answers } = req.body as {
    stepId: string;
    answers?: Record<string, string>;
  };

  if (!stepId) {
    throw new AppError("Informe o passo a sugerir.", 400);
  }

  try {
    const result = await suggestWizardAnswer({
      companyId,
      stepId,
      answers: answers || {}
    });
    return res.json(result);
  } catch (err: any) {
    logger.warn(
      `[AgentWizard] falha ao sugerir o passo ${stepId} na empresa ${companyId}: ${err?.message}`
    );
    throw traduzirErro(err);
  }
};

export const build = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const { answers, toolsEnabled } = req.body as {
    answers?: Record<string, string>;
    toolsEnabled?: string[];
  };

  const preenchidas = Object.values(answers || {}).filter(value =>
    String(value || "").trim()
  );

  // Duas respostas é o mínimo para existir um prompt com conteúdo. Abaixo
  // disso a IA preencheria o resto sozinha, e o gestor levaria para produção um
  // agente que fala de um negócio que ninguém descreveu.
  if (preenchidas.length < 2) {
    throw new AppError(
      "Responda pelo menos o negócio e o objetivo antes de gerar o prompt.",
      400
    );
  }

  try {
    const result = await buildAgentPrompt({
      companyId,
      answers: answers || {},
      toolsEnabled: Array.isArray(toolsEnabled) ? toolsEnabled : []
    });
    return res.json(result);
  } catch (err: any) {
    logger.warn(
      `[AgentWizard] falha ao gerar o prompt na empresa ${companyId}: ${err?.message}`
    );
    throw traduzirErro(err);
  }
};
