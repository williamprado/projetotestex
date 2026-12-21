import crypto from "crypto";
import { Op } from "sequelize";
import logger from "../../utils/logger";
import LeadIntakeWebhook from "../../models/LeadIntakeWebhook";
import LeadIntakeDelivery from "../../models/LeadIntakeDelivery";
import Contact from "../../models/Contact";
import PipelineStage from "../../models/PipelineStage";
import Opportunity from "../../models/Opportunity";
import Tag from "../../models/Tag";
import CreateCrmLeadService from "../CrmLeadService/CreateCrmLeadService";
import CreateOrUpdateContactService from "../ContactServices/CreateOrUpdateContactService";
import { resolvePublicApiUrl } from "../AiCopilotService/AiCopilotWebhookService";

// Webhook de cadastro de lead SEM IA. O gestor mapeia os campos do sistema
// de origem (nome, telefone, e-mail...) e cada requisição vira um lead na
// etapa escolhida do funil, de forma determinística: nada de modelo de
// linguagem, nada de crédito, nada de interpretação.
//
// Quando o gestor não mapeia um campo, o sistema tenta reconhecer pelo nome
// da chave (sinônimos comuns: "nome", "name", "telefone", "phone",
// "whatsapp", "email"...). O mapeamento explícito sempre vence.

export const MAX_PAYLOAD_BYTES = 64 * 1024;
const MAX_DELIVERIES_KEPT = 300;
const DUPLICATE_WINDOW_MS = 5 * 60 * 1000;

export interface LeadFieldDefinition {
  key: string;
  label: string;
  hint: string;
  synonyms: string[];
}

// Ordem importa: é a ordem exibida na tela e a prioridade quando duas chaves
// do payload batem com o mesmo campo.
export const LEAD_FIELDS: LeadFieldDefinition[] = [
  {
    key: "name",
    label: "Nome",
    hint: "nome, name, full_name, nome_completo, cliente, contato, lead",
    synonyms: [
      "nome", "name", "fullname", "nomecompleto", "nomedolead", "nomecliente",
      "cliente", "contato", "contact", "lead", "leadname", "razaosocial",
      "primeironome", "firstname"
    ]
  },
  {
    key: "phone",
    label: "Telefone / WhatsApp",
    hint: "telefone, phone, celular, whatsapp, fone, tel, mobile, numero",
    synonyms: [
      "telefone", "phone", "celular", "whatsapp", "fone", "tel", "mobile",
      "numero", "number", "phonenumber", "telefonecelular", "telefone1",
      "telefonewhatsapp", "whats", "zap", "contactphone", "mobilephone"
    ]
  },
  {
    key: "email",
    label: "E-mail",
    hint: "email, e-mail, mail, emailaddress",
    synonyms: ["email", "mail", "emailaddress", "correio", "emaildolead"]
  },
  {
    key: "document",
    label: "CPF / CNPJ",
    hint: "cpf, cnpj, documento, document, cpf_cnpj",
    synonyms: ["cpf", "cnpj", "documento", "document", "cpfcnpj", "taxid"]
  },
  {
    key: "companyName",
    label: "Empresa",
    hint: "empresa, company, company_name, organizacao, negocio",
    synonyms: ["empresa", "company", "companyname", "organizacao", "organization", "negocio", "business", "nomeempresa", "nomedaempresa"]
  },
  {
    key: "position",
    label: "Cargo",
    hint: "cargo, position, job_title, funcao",
    synonyms: ["cargo", "position", "jobtitle", "funcao", "role", "title"]
  },
  {
    key: "value",
    label: "Valor (R$)",
    hint: "valor, value, amount, orcamento, budget, ticket",
    synonyms: ["valor", "value", "amount", "orcamento", "budget", "preco", "price", "valorestimado", "ticket"]
  },
  {
    key: "product",
    label: "Produto / interesse",
    hint: "produto, product, interesse, servico, plano",
    synonyms: ["produto", "product", "interesse", "interest", "servico", "service", "plano", "plan"]
  },
  {
    key: "notes",
    label: "Observações / mensagem",
    hint: "mensagem, message, observacao, notes, comentario, descricao",
    synonyms: ["mensagem", "message", "observacao", "observacoes", "obs", "notes", "note", "comentario", "comentarios", "comment", "descricao", "description", "duvida", "texto"]
  },
  {
    key: "source",
    label: "Origem",
    hint: "origem, source, utm_source, fonte, canal",
    synonyms: ["origem", "source", "utmsource", "fonte", "canal", "channel", "leadsource"]
  },
  {
    key: "campaign",
    label: "Campanha",
    hint: "campanha, campaign, utm_campaign",
    synonyms: ["campanha", "campaign", "utmcampaign", "campaignname", "nomecampanha"]
  },
  {
    key: "medium",
    label: "Mídia (utm_medium)",
    hint: "utm_medium, midia, medium",
    synonyms: ["utmmedium", "midia", "medium", "mídia"]
  },
  {
    key: "website",
    label: "Site",
    hint: "site, website, url, pagina",
    synonyms: ["site", "website", "url", "pagina", "homepage", "landingpage"]
  },
  {
    key: "instagram",
    label: "Instagram",
    hint: "instagram, insta, @",
    synonyms: ["instagram", "insta", "perfilinstagram", "arroba"]
  },
  {
    key: "address",
    label: "Endereço",
    hint: "endereco, address, cidade, city",
    synonyms: ["endereco", "address", "cidade", "city", "localizacao", "location"]
  }
];

export const normalizeKey = (key: string): string =>
  String(key || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const isScalar = (value: any): boolean =>
  value === null ||
  value === undefined ||
  typeof value === "string" ||
  typeof value === "number" ||
  typeof value === "boolean";

// Achata o payload em caminhos pontilhados ("lead.telefone", "utm.source").
// Arrays no formato de formulário ({name, value} ou {name, values: []}, como
// Meta Lead Ads e Elementor mandam) viram chave = name.
export const flattenPayload = (
  input: any,
  prefix = "",
  out: Record<string, any> = {},
  depth = 0
): Record<string, any> => {
  if (depth > 6 || input === null || input === undefined) return out;

  if (Array.isArray(input)) {
    input.forEach((item, index) => {
      if (
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        typeof item.name === "string" &&
        ("value" in item || "values" in item)
      ) {
        const raw = "values" in item ? item.values : item.value;
        const value = Array.isArray(raw) ? raw.filter(v => isScalar(v)).join(", ") : raw;
        const key = prefix ? `${prefix}.${item.name}` : item.name;
        if (isScalar(value)) out[key] = value;
        return;
      }
      flattenPayload(item, prefix ? `${prefix}.${index}` : String(index), out, depth + 1);
    });
    return out;
  }

  if (typeof input === "object") {
    Object.keys(input).forEach(key => {
      const path = prefix ? `${prefix}.${key}` : key;
      const value = input[key];
      if (isScalar(value)) {
        out[path] = value;
      } else {
        flattenPayload(value, path, out, depth + 1);
      }
    });
    return out;
  }

  if (prefix) out[prefix] = input;
  return out;
};

const hasValue = (value: any): boolean =>
  value !== null && value !== undefined && String(value).trim() !== "";

const lastSegment = (path: string): string => {
  const parts = String(path).split(".");
  return parts[parts.length - 1];
};

// Procura o caminho mapeado pelo gestor: exato primeiro, depois ignorando
// acentos, caixa e separadores, depois só pelo último segmento.
const lookupMapped = (
  flat: Record<string, any>,
  mappedPath: string
): { path: string; value: any } | null => {
  const wanted = String(mappedPath || "").trim();
  if (!wanted) return null;
  if (wanted in flat && hasValue(flat[wanted])) return { path: wanted, value: flat[wanted] };

  const wantedNorm = normalizeKey(wanted);
  const keys = Object.keys(flat);
  const byFull = keys.find(k => normalizeKey(k) === wantedNorm && hasValue(flat[k]));
  if (byFull) return { path: byFull, value: flat[byFull] };

  const byLast = keys.find(
    k => normalizeKey(lastSegment(k)) === wantedNorm && hasValue(flat[k])
  );
  if (byLast) return { path: byLast, value: flat[byLast] };
  return null;
};

const findBySynonyms = (
  flat: Record<string, any>,
  synonyms: string[],
  used: Set<string>
): { path: string; value: any } | null => {
  const keys = Object.keys(flat).filter(k => !used.has(k) && hasValue(flat[k]));
  for (const synonym of synonyms) {
    const target = normalizeKey(synonym);
    // Chave inteira igual ao sinônimo ("telefone", "lead.telefone").
    const exact = keys.find(k => normalizeKey(lastSegment(k)) === target);
    if (exact) return { path: exact, value: flat[exact] };
  }
  for (const synonym of synonyms) {
    const target = normalizeKey(synonym);
    if (target.length < 4) continue;
    // Chave que contém o sinônimo ("telefone_contato", "email_principal").
    const partial = keys.find(k => normalizeKey(lastSegment(k)).includes(target));
    if (partial) return { path: partial, value: flat[partial] };
  }
  return null;
};

export const normalizePhone = (raw: any): string | null => {
  const text = String(raw ?? "").trim();
  // Com "+" na frente o número já traz o DDI: não adivinha país.
  const international = text.startsWith("+") || text.startsWith("00");
  let digits = text.replace(/\D/g, "");
  if (!digits) return null;
  if (international) digits = digits.replace(/^00/, "");
  // "0" de operadora/tronco no início (ex.: 077988719888).
  if (!international && digits.length >= 11 && digits.startsWith("0")) {
    digits = digits.replace(/^0+/, "");
  }
  if (digits.length < 8 || digits.length > 15) return null;
  // Número brasileiro sem DDI: DDD + 8 ou 9 dígitos.
  if (!international && (digits.length === 10 || digits.length === 11) && !digits.startsWith("55")) {
    digits = `55${digits}`;
  }
  return digits;
};

const normalizeEmail = (raw: any): string | null => {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
  return value;
};

const normalizeMoney = (raw: any): number | undefined => {
  if (raw === null || raw === undefined || raw === "") return undefined;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
  let text = String(raw).replace(/[^\d.,-]/g, "");
  if (!text) return undefined;
  // "1.500,00" -> "1500.00"; "1500.50" fica.
  if (text.includes(",") && text.lastIndexOf(",") > text.lastIndexOf(".")) {
    text = text.replace(/\./g, "").replace(",", ".");
  } else {
    text = text.replace(/,/g, "");
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
};

export interface ExtractedLead {
  fields: Record<string, any>;
  matched: Record<string, string>;
  unmatched: string[];
}

// Extrai os campos do lead a partir do payload: mapeamento explícito primeiro,
// sinônimos depois. Devolve também de onde cada campo veio (para a tela
// mostrar o que foi reconhecido) e o que sobrou sem uso.
export const extractLeadFields = (
  payload: Record<string, any>,
  fieldMap: Record<string, string> = {}
): ExtractedLead => {
  const flat = flattenPayload(payload);
  const fields: Record<string, any> = {};
  const matched: Record<string, string> = {};
  const used = new Set<string>();

  const map = fieldMap && typeof fieldMap === "object" ? fieldMap : {};

  LEAD_FIELDS.forEach(def => {
    const mappedPath = map[def.key];
    if (mappedPath) {
      const found = lookupMapped(flat, mappedPath);
      if (found) {
        fields[def.key] = found.value;
        matched[def.key] = found.path;
        used.add(found.path);
      }
    }
  });

  LEAD_FIELDS.forEach(def => {
    if (hasValue(fields[def.key])) return;
    if (map[def.key]) return; // mapeado mas ausente no payload: não adivinha
    const found = findBySynonyms(flat, def.synonyms, used);
    if (found) {
      fields[def.key] = found.value;
      matched[def.key] = found.path;
      used.add(found.path);
    }
  });

  // Nome composto (first_name + last_name) quando não veio nome inteiro.
  if (!hasValue(fields.name)) {
    const first = findBySynonyms(flat, ["firstname", "primeironome", "nome1"], used);
    const last = findBySynonyms(flat, ["lastname", "sobrenome", "surname", "ultimonome"], used);
    if (first) {
      fields.name = [first.value, last?.value].filter(hasValue).join(" ");
      matched.name = [first.path, last?.path].filter(Boolean).join(" + ");
      used.add(first.path);
      if (last) used.add(last.path);
    }
  } else {
    // Nome + sobrenome separados, com o nome já reconhecido pelo sinônimo "nome".
    const last = findBySynonyms(flat, ["sobrenome", "lastname", "surname"], used);
    if (last && !String(fields.name).includes(String(last.value))) {
      fields.name = `${String(fields.name).trim()} ${String(last.value).trim()}`;
      matched.name = `${matched.name} + ${last.path}`;
      used.add(last.path);
    }
  }

  const unmatched = Object.keys(flat).filter(k => !used.has(k) && hasValue(flat[k]));
  return { fields, matched, unmatched };
};

export interface DetectResult {
  keys: { path: string; sample: string }[];
  suggested: Record<string, string>;
  preview: Record<string, any>;
}

// Usado pela tela: o gestor cola um JSON de exemplo e vê quais chaves existem
// e o que o sistema reconhece sozinho, para só ajustar o que faltar.
export const detectFields = (
  payload: Record<string, any>,
  fieldMap: Record<string, string> = {}
): DetectResult => {
  const flat = flattenPayload(payload);
  const { fields, matched } = extractLeadFields(payload, fieldMap);
  return {
    keys: Object.keys(flat).map(path => ({
      path,
      sample: String(flat[path] ?? "").slice(0, 80)
    })),
    suggested: matched,
    preview: fields
  };
};

export const generateLeadIntakeToken = (): string =>
  `li_${crypto.randomBytes(24).toString("base64url")}`;

export const generateLeadIntakeSecret = (): string =>
  crypto.randomBytes(18).toString("base64url");

export const buildLeadIntakeUrl = async (token: string): Promise<string> => {
  const base = await resolvePublicApiUrl();
  return `${base}/public/lead-intake/${token}`;
};

export const sanitizeFieldMap = (input: any): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!input || typeof input !== "object") return out;
  LEAD_FIELDS.forEach(def => {
    const value = String(input[def.key] ?? "").trim();
    if (value) out[def.key] = value.slice(0, 120);
  });
  return out;
};

const findOrCreateContact = async (
  companyId: number,
  name: string,
  phone: string | null,
  email: string | null
): Promise<Contact | null> => {
  if (!phone) return null;

  const existing = await Contact.findOne({ where: { number: phone, companyId } });
  if (existing) return existing;

  try {
    return await CreateOrUpdateContactService({
      name: name || phone,
      number: phone,
      email: email || "",
      isGroup: false,
      companyId
    });
  } catch (err: any) {
    logger.warn(`[LeadIntake] Não foi possível criar contato ${phone}: ${err?.message}`);
    return null;
  }
};

const payloadHash = (payload: Record<string, any>): string =>
  crypto.createHash("sha1").update(JSON.stringify(payload)).digest("hex");

export const findRecentDuplicate = async (
  webhook: LeadIntakeWebhook,
  payload: Record<string, any>
): Promise<LeadIntakeDelivery | null> => {
  const since = new Date(Date.now() - DUPLICATE_WINDOW_MS);
  const hash = payloadHash(payload);
  const recent = await LeadIntakeDelivery.findAll({
    where: {
      webhookId: webhook.id,
      status: "success",
      createdAt: { [Op.gte]: since }
    },
    order: [["id", "DESC"]],
    limit: 50
  });
  return recent.find(item => payloadHash(item.payload || {}) === hash) || null;
};

const pruneDeliveries = async (webhook: LeadIntakeWebhook): Promise<void> => {
  try {
    const total = await LeadIntakeDelivery.count({ where: { webhookId: webhook.id } });
    if (total <= MAX_DELIVERIES_KEPT) return;
    const oldest = await LeadIntakeDelivery.findAll({
      where: { webhookId: webhook.id },
      order: [["id", "ASC"]],
      limit: total - MAX_DELIVERIES_KEPT,
      attributes: ["id"]
    });
    if (oldest.length) {
      await LeadIntakeDelivery.destroy({ where: { id: oldest.map(item => item.id) } });
    }
  } catch (err: any) {
    logger.warn(`[LeadIntake] falha ao limpar histórico: ${err?.message}`);
  }
};

// Uma requisição por vez por webhook: dois leads iguais chegando juntos
// (formulário clicado duas vezes) criariam dois contatos.
const locks = new Map<number, Promise<unknown>>();
const withLock = async <T>(webhookId: number, fn: () => Promise<T>): Promise<T> => {
  const previous = locks.get(webhookId) || Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  locks.set(webhookId, run);
  try {
    return await run;
  } finally {
    if (locks.get(webhookId) === run) locks.delete(webhookId);
  }
};

export interface IntakeResult {
  delivery: LeadIntakeDelivery;
  leadId: number | null;
  opportunityId: number | null;
  warning: string | null;
}

export const processLeadIntake = async (
  webhook: LeadIntakeWebhook,
  payload: Record<string, any>,
  source: string
): Promise<IntakeResult> =>
  withLock(webhook.id, () => processLeadIntakeNow(webhook, payload, source));

const processLeadIntakeNow = async (
  webhook: LeadIntakeWebhook,
  payload: Record<string, any>,
  source: string
): Promise<IntakeResult> => {
  const { companyId } = webhook;
  const delivery = await LeadIntakeDelivery.create({
    companyId,
    webhookId: webhook.id,
    payload,
    status: "processing",
    source
  } as any);

  const finish = async (
    status: "success" | "error",
    data: Partial<{ leadId: number | null; opportunityId: number | null; error: string | null; mapped: any }>
  ) => {
    await delivery.update({ status, ...data } as any);
    await webhook.update({
      receivedCount: Number(webhook.receivedCount || 0) + 1,
      lastReceivedAt: new Date(),
      lastStatus: status
    } as any);
    pruneDeliveries(webhook).catch(() => undefined);
  };

  try {
    const { fields, matched, unmatched } = extractLeadFields(payload, webhook.fieldMap || {});

    const phone = normalizePhone(fields.phone);
    const email = normalizeEmail(fields.email);
    const name = hasValue(fields.name) ? String(fields.name).trim().slice(0, 200) : "";

    if (!name && !phone && !email) {
      const msg =
        "Nenhum campo de nome, telefone ou e-mail foi identificado no payload. Mapeie os campos na configuração do webhook.";
      await finish("error", { error: msg, mapped: { fields, matched, unmatched } });
      logger.warn(`[LeadIntake] webhookId=${webhook.id} sem campos reconhecidos: ${Object.keys(payload).join(",")}`);
      return { delivery, leadId: null, opportunityId: null, warning: null };
    }

    const stage = webhook.stageId
      ? await PipelineStage.findOne({
          where: { id: webhook.stageId, companyId },
          attributes: ["id", "name", "pipelineId"]
        })
      : null;
    const pipelineId = stage ? stage.pipelineId : null;

    const contact = await findOrCreateContact(companyId, name || email || "", phone, email);

    // Card no funil exige telefone ou contato (regra do CreateCrmLeadService).
    const canCreateCard = Boolean(stage && (phone || contact));
    let warning: string | null = null;
    if (webhook.stageId && !stage) {
      warning = "A etapa configurada no webhook não existe mais. Lead cadastrado sem card no funil.";
    } else if (stage && !canCreateCard) {
      warning = "Lead sem telefone válido: cadastrado no CRM, mas sem card no funil.";
    }

    let tags: { id: number }[] = [];
    if (webhook.tagId) {
      const tag = await Tag.findOne({ where: { id: webhook.tagId, companyId }, attributes: ["id"] });
      if (tag) tags = [{ id: tag.id }];
    }

    const lead = await CreateCrmLeadService({
      companyId,
      name: name || email || phone || "Lead webhook",
      email: email || undefined,
      phone: phone || undefined,
      document: hasValue(fields.document) ? String(fields.document) : undefined,
      companyName: hasValue(fields.companyName) ? String(fields.companyName).slice(0, 200) : undefined,
      position: hasValue(fields.position) ? String(fields.position).slice(0, 120) : undefined,
      purchaseValue: normalizeMoney(fields.value),
      product: hasValue(fields.product) ? String(fields.product).slice(0, 200) : undefined,
      notes: hasValue(fields.notes) ? String(fields.notes).slice(0, 4000) : undefined,
      source: hasValue(fields.source)
        ? String(fields.source).slice(0, 80)
        : webhook.defaultSource || "Webhook",
      campaign: hasValue(fields.campaign) ? String(fields.campaign).slice(0, 120) : undefined,
      medium: hasValue(fields.medium) ? String(fields.medium).slice(0, 120) : undefined,
      website: hasValue(fields.website) ? String(fields.website).slice(0, 200) : undefined,
      instagram: hasValue(fields.instagram) ? String(fields.instagram).slice(0, 120) : undefined,
      address: hasValue(fields.address) ? String(fields.address).slice(0, 300) : undefined,
      contactId: contact?.id,
      pipelineId: canCreateCard ? pipelineId || undefined : undefined,
      stageId: canCreateCard ? stage!.id : undefined,
      status: "novo",
      lastActivityAt: new Date(),
      tags
    });

    let opportunityId: number | null = null;
    if (canCreateCard) {
      const opportunity = await Opportunity.findOne({
        where: { leadId: lead.id, companyId, status: "OPEN" },
        attributes: ["id"],
        order: [["id", "DESC"]]
      });
      opportunityId = opportunity ? opportunity.id : null;
      if (!opportunityId) {
        warning = warning || "Lead cadastrado, mas o card do funil não foi criado.";
      }
    }

    await finish("success", {
      leadId: lead.id,
      opportunityId,
      error: warning,
      mapped: { fields: { ...fields, phone: phone || fields.phone, email: email || fields.email }, matched, unmatched }
    });

    logger.info(
      `[LeadIntake] webhookId=${webhook.id} company=${companyId} lead=${lead.id} card=${opportunityId || "-"} origem=${source}`
    );
    return { delivery, leadId: lead.id, opportunityId, warning };
  } catch (err: any) {
    const msg = String(err?.message || err || "Erro desconhecido").slice(0, 1000);
    logger.error(`[LeadIntake] webhookId=${webhook.id} erro: ${msg}`);
    await finish("error", { error: msg });
    return { delivery, leadId: null, opportunityId: null, warning: null };
  }
};

export default {
  LEAD_FIELDS,
  extractLeadFields,
  detectFields,
  processLeadIntake,
  buildLeadIntakeUrl
};
