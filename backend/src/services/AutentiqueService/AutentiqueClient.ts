import axios, { AxiosError } from "axios";
import FormData from "form-data";
import logger from "../../utils/logger";

// Cliente da API v2 do Autentique (GraphQL). Referência oficial:
// https://docs.autentique.com.br/api  (endpoint, autenticação Bearer, limite
// de 60 req/min), .../mutations/criando-um-documento (createDocument via
// multipart operations/map/file), .../queries/resgatando-documentos,
// .../mutations/removing-a-document, .../mutations/resend-signatures,
// .../integration-basics/sandbox-testes.

export const AUTENTIQUE_ENDPOINT = "https://api.autentique.com.br/v2/graphql";
const REQUEST_TIMEOUT_MS = 60000;

export type AutentiqueSignerAction = "SIGN" | "SIGN_AS_A_WITNESS" | "APPROVE" | "RECOGNIZE";

export interface AutentiqueSignerInput {
  email?: string;
  name?: string;
  phone?: string;
  delivery_method?: "DELIVERY_METHOD_WHATSAPP" | "DELIVERY_METHOD_SMS";
  action: AutentiqueSignerAction;
  configs?: { cpf?: string };
}

export interface AutentiqueDocumentInput {
  name: string;
  message?: string;
  refusable?: boolean;
  sortable?: boolean;
  reminder?: "DAILY" | "WEEKLY";
  deadline_at?: string;
  new_signature_style?: boolean;
  ignore_cpf?: boolean;
  locale?: { country?: string; language?: string; timezone?: string; date_format?: string };
  configs?: { notification_finished?: boolean; notification_signed?: boolean };
}

export interface AutentiqueSignature {
  public_id: string;
  name?: string | null;
  email?: string | null;
  created_at?: string | null;
  action?: { name?: string } | null;
  link?: { short_link?: string | null } | null;
  user?: { id?: string; name?: string | null; email?: string | null; phone?: string | null } | null;
  viewed?: { created_at?: string | null } | null;
  signed?: { created_at?: string | null } | null;
  rejected?: { created_at?: string | null; reason?: string | null } | null;
  email_events?: { sent?: string | null; opened?: string | null; delivered?: string | null; refused?: string | null; reason?: string | null } | null;
}

export interface AutentiqueDocument {
  id: string;
  name?: string;
  refusable?: boolean;
  sortable?: boolean;
  created_at?: string;
  files?: { original?: string | null; signed?: string | null; pades?: string | null } | null;
  signatures?: AutentiqueSignature[];
}

export class AutentiqueError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "AutentiqueError";
    this.status = status;
  }
}

const DOCUMENT_FIELDS = `
  id
  name
  refusable
  sortable
  created_at
  files { original signed pades }
  signatures {
    public_id
    name
    email
    created_at
    action { name }
    link { short_link }
    user { id name email phone }
    email_events { sent opened delivered refused reason }
    viewed { created_at }
    signed { created_at }
    rejected { created_at reason }
  }
`;

const describeAxiosError = (err: unknown): { message: string; status: number } => {
  const axiosErr = err as AxiosError<any>;
  const status = axiosErr?.response?.status;
  const body = axiosErr?.response?.data;
  const graphqlMessage = Array.isArray(body?.errors) ? body.errors.map((e: any) => e?.message).filter(Boolean).join("; ") : "";
  if (status === 401 || status === 403) return { message: "Chave da API do Autentique inválida ou sem permissão.", status: 401 };
  if (status === 429) return { message: "Limite de requisições do Autentique atingido (60 por minuto). Tente em instantes.", status: 429 };
  if (graphqlMessage) return { message: graphqlMessage, status: 502 };
  if (axiosErr?.code === "ECONNABORTED") return { message: "Tempo esgotado ao falar com o Autentique.", status: 504 };
  return { message: axiosErr?.message || "Falha ao comunicar com o Autentique.", status: 502 };
};

const throwGraphqlErrors = (data: any) => {
  if (Array.isArray(data?.errors) && data.errors.length) {
    const message = data.errors.map((e: any) => e?.message).filter(Boolean).join("; ") || "Erro retornado pelo Autentique.";
    const first = data.errors[0] || {};
    const code = String(first?.extensions?.category || first?.message || "").toLowerCase();
    const status = code.includes("auth") || code.includes("unauthenticated") ? 401 : 422;
    throw new AutentiqueError(message, status);
  }
};

export const autentiqueQuery = async <T = any>(apiKey: string, query: string, variables?: Record<string, any>): Promise<T> => {
  if (!apiKey) throw new AutentiqueError("Chave da API do Autentique não configurada.", 400);
  try {
    const { data } = await axios.post(
      AUTENTIQUE_ENDPOINT,
      { query, variables: variables || {} },
      {
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        timeout: REQUEST_TIMEOUT_MS
      }
    );
    throwGraphqlErrors(data);
    return data?.data as T;
  } catch (err) {
    if (err instanceof AutentiqueError) throw err;
    const { message, status } = describeAxiosError(err);
    logger.warn(`[Autentique] query falhou: ${message}`);
    throw new AutentiqueError(message, status);
  }
};

export interface CreateDocumentParams {
  apiKey: string;
  sandbox: boolean;
  document: AutentiqueDocumentInput;
  signers: AutentiqueSignerInput[];
  file: { buffer: Buffer; filename: string; contentType: string };
}

// createDocument exige multipart/form-data (spec graphql-multipart-request):
// operations (query + variables com file: null), map ({"file": ["variables.file"]}) e o arquivo.
export const createDocument = async ({ apiKey, sandbox, document, signers, file }: CreateDocumentParams): Promise<AutentiqueDocument> => {
  if (!apiKey) throw new AutentiqueError("Chave da API do Autentique não configurada.", 400);
  const query = `mutation CreateDocumentMutation($document: DocumentInput!, $signers: [SignerInput!]!, $file: Upload!) {
    createDocument(sandbox: ${sandbox ? "true" : "false"}, document: $document, signers: $signers, file: $file) { ${DOCUMENT_FIELDS} }
  }`;

  const form = new FormData();
  form.append("operations", JSON.stringify({ query, variables: { document, signers, file: null } }));
  form.append("map", JSON.stringify({ file: ["variables.file"] }));
  form.append("file", file.buffer, { filename: file.filename, contentType: file.contentType });

  try {
    const { data } = await axios.post(AUTENTIQUE_ENDPOINT, form, {
      headers: { Authorization: `Bearer ${apiKey}`, ...form.getHeaders() },
      maxBodyLength: 25 * 1024 * 1024,
      timeout: REQUEST_TIMEOUT_MS
    });
    throwGraphqlErrors(data);
    const doc = data?.data?.createDocument as AutentiqueDocument | undefined;
    if (!doc?.id) throw new AutentiqueError("O Autentique não devolveu o documento criado.", 502);
    return doc;
  } catch (err) {
    if (err instanceof AutentiqueError) throw err;
    const { message, status } = describeAxiosError(err);
    logger.warn(`[Autentique] createDocument falhou: ${message}`);
    throw new AutentiqueError(message, status);
  }
};

export const fetchDocument = async (apiKey: string, documentId: string): Promise<AutentiqueDocument | null> => {
  // IDs entram como literal (JSON.stringify escapa a string) para não
  // depender do nome do tipo escalar do schema (UUID/ID/String).
  const data = await autentiqueQuery<{ document: AutentiqueDocument | null }>(
    apiKey,
    `query { document(id: ${JSON.stringify(String(documentId))}) { ${DOCUMENT_FIELDS} } }`
  );
  return data?.document || null;
};

export const deleteDocument = async (apiKey: string, documentId: string): Promise<boolean> => {
  const data = await autentiqueQuery<{ deleteDocument: boolean }>(
    apiKey,
    `mutation { deleteDocument(id: ${JSON.stringify(String(documentId))}) }`
  );
  return Boolean(data?.deleteDocument);
};

export const resendSignatures = async (apiKey: string, publicIds: string[]): Promise<boolean> => {
  if (!publicIds.length) return false;
  const data = await autentiqueQuery<{ resendSignatures: boolean }>(
    apiKey,
    `mutation { resendSignatures(public_ids: [${publicIds.map(id => JSON.stringify(String(id))).join(", ")}]) }`
  );
  return Boolean(data?.resendSignatures);
};

export interface AutentiqueMe {
  id: string;
  name?: string | null;
  email?: string | null;
  organization?: { id?: number; name?: string | null; cnpj?: string | null } | null;
  subscription?: { has_premium_features?: boolean; documents?: number; credits?: number } | null;
}

export const fetchMe = async (apiKey: string): Promise<AutentiqueMe> => {
  const data = await autentiqueQuery<{ me: AutentiqueMe }>(
    apiKey,
    `query { me { id name email organization { id name cnpj } subscription { has_premium_features documents credits } } }`
  );
  if (!data?.me?.id) throw new AutentiqueError("Não foi possível identificar a conta do Autentique.", 401);
  return data.me;
};
