import { Request, Response } from "express";
import AppError from "../errors/AppError";
import CompanyProfile from "../models/CompanyProfile";
import {
  getCompanyProfile,
  saveCompanyProfile,
  buildCompanyKnowledgeItem
} from "../services/CompanyProfileService/CompanyProfileService";
import {
  generateEcosystemBlueprint,
  applyEcosystemBlueprint,
  EcosystemBlueprint
} from "../services/CompanyProfileService/EcosystemBlueprintService";
import { getCreditInfo } from "../services/AiCreditService/AiCreditService";
import Whatsapp from "../models/Whatsapp";
import CompanyChannelHubSetting from "../models/CompanyChannelHubSetting";
import logger from "../utils/logger";

// Erros do provedor não chegam crus na tela: "NO_CREDITS" e
// "global_ai_provider_not_configured" são nomes internos, e quem os vê não sabe
// o que fazer em seguida.
const traduzirErro = (err: any): AppError => {
  const message = String(err?.message || "");

  if (message === "NO_CREDITS") {
    return new AppError(
      "Os créditos de IA da sua empresa acabaram. Recarregue para montar a configuração.",
      402
    );
  }
  if (message === "global_ai_provider_not_configured") {
    return new AppError(
      "Nenhuma chave de IA está configurada para esta empresa. Cadastre a chave do provedor antes de usar a configuração assistida.",
      400
    );
  }
  if (message === "invalid_ai_response") {
    return new AppError(
      "A IA não devolveu uma proposta utilizável. Tente de novo; se repetir, descreva a empresa com mais detalhe no perfil.",
      502
    );
  }

  return new AppError(
    "Não consegui falar com a IA agora. Tente de novo em instantes.",
    502
  );
};

export const show = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  const profile = await getCompanyProfile(companyId);

  // O estado dos canais vem junto porque a última tela da configuração pede
  // para conectar. Buscar isso numa segunda chamada faria a tela piscar entre
  // "nenhum canal" e a lista real.
  const [conexoes, hub] = await Promise.all([
    Whatsapp.count({ where: { companyId } }).catch(() => 0),
    CompanyChannelHubSetting.findOne({ where: { companyId, active: true } }).catch(() => null)
  ]);

  return res.json({
    profile,
    // O mesmo perfil já formatado como item de base de conhecimento. Vai junto
    // para a tela do agente não ter que reimplementar esse formato e sair
    // divergindo do que o backend grava.
    knowledgeItem: buildCompanyKnowledgeItem(profile),
    channels: {
      whatsapp: conexoes,
      hubActive: Boolean(hub?.active)
    }
  });
};

export const update = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const profile = await saveCompanyProfile(companyId, req.body || {});
  return res.json(profile);
};

// Propor, sem criar nada. A separação entre propor e aplicar é o que dá ao
// gestor a chance de dizer "esse funil não é assim" antes de o painel dele
// ganhar etiquetas e etapas que ele não escolheu.
export const blueprint = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  // O perfil é salvo ANTES de gerar. Sem isso, quem fechasse a tela depois de
  // ver a proposta perderia tudo o que digitou.
  const profile = await saveCompanyProfile(companyId, req.body?.profile || {});

  if (!String(profile.description || "").trim() && !String(profile.niche || "").trim()) {
    throw new AppError(
      "Descreva o ramo ou o que a empresa faz antes de gerar. Sem isso a proposta sai genérica.",
      400
    );
  }

  try {
    const generated = await generateEcosystemBlueprint(companyId, profile);
    const credits = await getCreditInfo(companyId).catch(() => null);
    return res.json({ blueprint: generated, profile, credits });
  } catch (err: any) {
    logger.warn(
      `[Ecossistema] falha ao gerar a proposta da empresa ${companyId}: ${err?.message}`
    );
    throw traduzirErro(err);
  }
};

export const apply = async (req: Request, res: Response): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const userId = Number(req.user.id);
  const aprovado = req.body?.blueprint as EcosystemBlueprint;

  if (!aprovado?.tags || !aprovado?.pipeline?.stages) {
    throw new AppError("Nada para aplicar: gere a proposta primeiro.", 400);
  }

  const result = await applyEcosystemBlueprint(companyId, aprovado, userId, {
    knowledgeBase: req.body?.knowledgeBase,
    channelBinding: req.body?.channelBinding,
    identity: req.body?.identity
  });

  const profile = await getCompanyProfile(companyId);
  await profile.update({
    onboardingStatus: "done",
    onboardingCompletedAt: new Date(),
    // Fica registrado o que veio da IA. É o que permite ao gestor descobrir
    // meses depois de onde saiu aquele funil que ele não lembra de ter criado.
    generated: {
      ...(profile.generated || {}),
      appliedAt: new Date().toISOString(),
      tags: result.tags,
      pipeline: result.pipeline,
      agent: result.agent,
      channel: result.channel,
      skipped: result.skipped
    }
  } as any);

  return res.json({ result, profile });
};

// Fechar o convite é uma resposta legítima. Insistir depois de um "agora não"
// é a forma mais rápida de o aviso virar ruído que o usuário aprende a ignorar.
export const dismiss = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);
  const profile = await getCompanyProfile(companyId);

  if (profile.onboardingStatus === "pending") {
    await profile.update({ onboardingStatus: "skipped" } as any);
  }

  return res.json(profile);
};

// Estado enxuto para o convite de primeiro acesso. É chamado no carregamento do
// painel, então não pode fazer nada caro: só a leitura de uma linha.
export const status = async (
  req: Request,
  res: Response
): Promise<Response> => {
  const companyId = Number(req.user.companyId);

  const profile = await CompanyProfile.findOne({
    where: { companyId },
    attributes: ["onboardingStatus", "niche", "description"]
  }).catch(() => null);

  return res.json({
    // Sem perfil ainda é o caso do primeiro acesso: o convite aparece.
    shouldInvite: !profile || profile.onboardingStatus === "pending",
    onboardingStatus: profile?.onboardingStatus || "pending"
  });
};
