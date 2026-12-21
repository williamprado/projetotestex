import { createProviderChatClient } from "../AIProviderService/QwenChatClient";
import { GoogleGenerativeAI } from "@google/generative-ai";
import OpenAI from "openai";
import Ticket from "../../models/Ticket";
import Contact from "../../models/Contact";
import Company from "../../models/Company";
import Message from "../../models/Message";
import Opportunity from "../../models/Opportunity";
import {
  finalizeAIUsage,
  resolveAIProviderConfig
} from "../AIProviderService/AIProviderService";
import logger from "../../utils/logger";

// A mensagem de retomada escrita a partir da conversa que existiu.
//
// O que diferencia isto de um follow-up comum: nada aqui é template. O modelo
// lê as últimas trocas, sabe em que estágio do funil a pessoa parou e qual é a
// tentativa, e escreve uma frase que faz sentido para AQUELA conversa. Uma
// retomada genérica ("Olá! Ainda tem interesse?") anuncia que é robô e queima
// a única chance de trazer a pessoa de volta.

const HISTORY_SIZE = 12;

const sanitize = (value?: string | null): string => String(value || "").trim();

// Frase de segurança: nunca vai ao cliente por acaso. Ela só é usada quando o
// provedor de IA responde vazio, e mesmo assim o chamador decide se envia.
const clean = (text: string): string =>
  sanitize(text)
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .slice(0, 600);

interface Request {
  companyId: number;
  ticket: Ticket;
  contact: Contact;
  opportunity: Opportunity | null;
  stageName: string | null;
  attempt: number;
  minutesSilent: number;
}

const buildPrompt = async ({
  companyId,
  ticket,
  contact,
  opportunity,
  stageName,
  attempt,
  minutesSilent
}: Request): Promise<string> => {
  const history = await Message.findAll({
    where: { companyId, ticketId: ticket.id },
    order: [["createdAt", "DESC"]],
    limit: HISTORY_SIZE
  });

  const company = await Company.findByPk(companyId).catch(() => null);

  const transcript = history
    .slice()
    .reverse()
    .map(message => {
      const who = message.fromMe ? "Empresa" : "Cliente";
      const body = sanitize(message.body) || `[${message.mediaType || "mídia"}]`;
      return `${who}: ${body}`;
    })
    .join("\n");

  const horas = Math.round(minutesSilent / 60);
  const tempo =
    horas >= 24
      ? `${Math.round(horas / 24)} dia(s)`
      : horas >= 1
      ? `${horas} hora(s)`
      : `${minutesSilent} minutos`;

  return [
    "Você recupera conversas de venda que pararam no meio, no WhatsApp.",
    "",
    "Escreva UMA única mensagem, curta (no máximo 3 linhas), como uma pessoa escreveria.",
    "",
    "Regras:",
    "- Continue a conversa de onde ela parou. Cite o que a pessoa disse, com as palavras dela.",
    "- Não se apresente de novo, não cumprimente como se fosse o primeiro contato.",
    "- Não invente preço, prazo, condição, nome de produto ou qualquer coisa que não esteja na conversa acima.",
    "- Não cobre resposta, não use culpa ('você sumiu', 'não me respondeu') e não diga que é uma mensagem automática.",
    "- Termine com uma pergunta fácil de responder, que faça a pessoa voltar a falar.",
    "- Nada de markdown, aspas, listas ou assinatura. Só o texto da mensagem.",
    attempt > 1
      ? "- Esta NÃO é a primeira retomada. Seja mais curto e mais leve ainda, e deixe claro sem drama que você não vai insistir mais."
      : "",
    "",
    `Empresa: ${sanitize(company?.name) || "não informada"}`,
    `Cliente: ${sanitize(contact.name) || "não informado"}`,
    `Etapa no funil: ${sanitize(stageName) || "não informada"}`,
    opportunity
      ? `Negócio em jogo: ${sanitize(opportunity.title) || "sem título"}${
          Number(opportunity.value) > 0
            ? ` (valor tratado: R$ ${Number(opportunity.value).toFixed(2)})`
            : ""
        }`
      : "Negócio em jogo: nenhum registrado",
    `Silêncio: ${tempo} desde a última mensagem da empresa.`,
    `Tentativa número ${attempt}.`,
    "",
    "Conversa até aqui (mais antiga primeiro):",
    transcript || "(sem histórico disponível)"
  ]
    .filter(Boolean)
    .join("\n");
};

const callProvider = async (
  resolvedConfig: any,
  prompt: string
): Promise<string> => {
  if (resolvedConfig.provider === "gemini") {
    const genAI = new GoogleGenerativeAI(resolvedConfig.apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
    const result = await model.generateContent(prompt);
    return result?.response?.text?.() || "";
  }

  const openai = createProviderChatClient(resolvedConfig.provider, { apiKey: resolvedConfig.apiKey });
  const completion = await openai.chat.completions.create({
    model: resolvedConfig.model || "gpt-4o-mini",
    temperature: 0.7,
    messages: [
      {
        role: "system",
        content:
          "Responda apenas com o texto da mensagem de WhatsApp, pronto para enviar. Sem explicações."
      },
      { role: "user", content: prompt }
    ]
  });

  return completion?.choices?.[0]?.message?.content || "";
};

const buildRecoveryMessage = async (params: Request): Promise<string> => {
  let resolvedConfig: any = null;

  try {
    resolvedConfig = await resolveAIProviderConfig({
      companyId: params.companyId,
      requestType: "crm_assistant"
    });

    const prompt = await buildPrompt(params);
    const text = clean(await callProvider(resolvedConfig, prompt));

    await finalizeAIUsage({
      companyId: params.companyId,
      provider: resolvedConfig.provider,
      usageMode: resolvedConfig.usageMode,
      requestType: "ai_recovery_message",
      status: "success",
      metadata: {
        ticketId: params.ticket.id,
        opportunityId: params.opportunity?.id || null,
        attempt: params.attempt
      }
    }).catch(() => undefined);

    return text;
  } catch (err: any) {
    if (resolvedConfig) {
      await finalizeAIUsage({
        companyId: params.companyId,
        provider: resolvedConfig.provider,
        usageMode: resolvedConfig.usageMode,
        requestType: "ai_recovery_message",
        status: "error",
        errorCode: err?.message || "AI_ERROR",
        metadata: { ticketId: params.ticket.id }
      }).catch(() => undefined);
    }

    // Devolve vazio de propósito: sem IA disponível, NÃO existe retomada. Um
    // texto padrão de reserva seria exatamente o "Olá! Ainda tem interesse?"
    // que esta função existe para evitar, e ele iria ao cliente sem ninguém
    // ter decidido isso.
    logger.warn(
      `[AI/Recuperação] não gerou mensagem para o ticket ${params.ticket.id}: ${err?.message}`
    );
    return "";
  }
};

export default buildRecoveryMessage;
