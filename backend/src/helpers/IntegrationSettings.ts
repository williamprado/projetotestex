import Setting from "../models/Setting";
import { normalizeSafeUrl } from "./normalizeSafeUrl";

// Chaves de configuração geral (Sistema > Configurações) lidas pelo Gestor
// Financeiro IA. Ficam na tabela Settings, escopadas por empresa.

// Emissão de NFS-e: por enquanto o sistema não integra com nenhuma API
// fiscal. A empresa só configura a URL do emissor (padrão: Emissor Nacional
// da NFS-e do gov.br); o usuário abre o site, emite a nota e anexa o PDF/XML
// na fatura dentro do módulo Notas Fiscais.
export const NFSE_URL_SETTING_KEY = "nfseEmissorUrl";
export const DEFAULT_NFSE_EMISSOR_URL =
  "https://www.nfse.gov.br/EmissorNacional/Login?ReturnUrl=%2fEmissorNacional";

// Assinatura eletrônica (Autentique): chave da API gerada em
// painel.autentique.com.br/perfil/api e modo sandbox (documentos de teste,
// sem consumo de créditos).
export const AUTENTIQUE_API_KEY_SETTING = "autentiqueApiKey";
export const AUTENTIQUE_SANDBOX_SETTING = "autentiqueSandbox";

// Chaves tratadas como segredo: mascaradas na leitura e nunca sobrescritas
// por um valor mascarado vindo da tela.
export const SECRET_SETTING_KEYS = [
  "openaiApiKey",
  "geminiApiKey",
  "qwenApiKey",
  AUTENTIQUE_API_KEY_SETTING,
  "smtpPass"
];

const readSetting = async (companyId: number, key: string): Promise<string> => {
  const setting = await Setting.findOne({ where: { companyId, key } });
  return String(setting?.value || "").trim();
};

export const getCompanyNfseUrl = async (companyId: number): Promise<string> => {
  const raw = await readSetting(companyId, NFSE_URL_SETTING_KEY);
  return normalizeSafeUrl(raw) || DEFAULT_NFSE_EMISSOR_URL;
};

export interface AutentiqueConfig {
  apiKey: string;
  sandbox: boolean;
  configured: boolean;
}

export const getAutentiqueConfig = async (companyId: number): Promise<AutentiqueConfig> => {
  const [apiKey, sandbox] = await Promise.all([
    readSetting(companyId, AUTENTIQUE_API_KEY_SETTING),
    readSetting(companyId, AUTENTIQUE_SANDBOX_SETTING)
  ]);
  return {
    apiKey,
    sandbox: sandbox === "enabled" || sandbox === "true",
    configured: apiKey.length > 0
  };
};
