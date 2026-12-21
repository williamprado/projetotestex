import CompanyProfile from "../../models/CompanyProfile";
import Company from "../../models/Company";
import logger from "../../utils/logger";

// Perfil da empresa como fonte única para todo o ecossistema de IA.
//
// O valor está em ter UM lugar. Antes, cada agente carregava a descrição do
// negócio dentro do próprio prompt: mudar o posicionamento exigia caçar e
// reescrever todos, e sempre sobrava um falando do negócio antigo com o
// cliente. Aqui a empresa se descreve uma vez e todo mundo lê o mesmo.

export const getCompanyProfile = async (
  companyId: number
): Promise<CompanyProfile> => {
  const existing = await CompanyProfile.findOne({ where: { companyId } });
  if (existing) return existing;

  // Nasce com a razão social já preenchida como nome falado. É o único campo
  // que o sistema tem como saber sozinho, e deixar tudo em branco faz a tela
  // parecer quebrada na primeira abertura.
  const company = await Company.findByPk(companyId).catch(() => null);

  return CompanyProfile.create({
    companyId,
    displayName: company?.name || null,
    niche: null,
    segments: [],
    socialLinks: {},
    onboardingStatus: "pending",
    generated: {}
  } as any);
};

const linha = (rotulo: string, valor?: string | null): string =>
  String(valor || "").trim() ? `- ${rotulo}: ${String(valor).trim()}` : "";

// Bloco que entra no prompt do agente e do Copiloto.
//
// Volta VAZIO quando o perfil não foi preenchido, de propósito: um bloco com
// "não informado" em cada linha ensina o modelo que não saber é normal, e ele
// passa a responder "não tenho essa informação" para coisas que estão escritas
// logo abaixo, nas instruções personalizadas.
export const buildCompanyProfileBlock = async (
  companyId: number
): Promise<string> => {
  try {
    const profile = await CompanyProfile.findOne({ where: { companyId } });
    if (!profile) return "";

    const redes = Object.entries(profile.socialLinks || {})
      .filter(([, url]) => String(url || "").trim())
      .map(([rede, url]) => `${rede}: ${url}`)
      .join(" | ");

    const linhas = [
      linha("Nome", profile.displayName),
      linha("Ramo", profile.niche),
      profile.segments?.length
        ? `- Setores: ${profile.segments.join(", ")}`
        : "",
      linha("Sobre o negócio", profile.description),
      linha("Público atendido", profile.targetAudience),
      linha("Produtos e serviços", profile.products),
      linha("Diferenciais", profile.differentials),
      linha("Horário de atendimento", profile.businessHours),
      linha("Site", profile.website),
      redes ? `- Redes: ${redes}` : "",
      linha("Tom de voz da marca", profile.toneOfVoice)
    ].filter(Boolean);

    if (!linhas.length) return "";

    return [
      "🏢 A EMPRESA QUE VOCÊ REPRESENTA",
      "",
      ...linhas,
      "",
      "Use estes dados como verdade sobre a empresa. Se algo que o cliente",
      "perguntar não estiver aqui nem nas instruções abaixo, diga que vai",
      "confirmar com o time em vez de deduzir."
    ].join("\n");
  } catch (err: any) {
    // Perfil indisponível nunca pode derrubar um atendimento em andamento: o
    // agente segue com o que já tinha antes desta funcionalidade existir.
    logger.warn(
      `[Perfil] falha ao montar o bloco da empresa ${companyId}: ${err?.message}`
    );
    return "";
  }
};

export interface CompanyProfileInput {
  displayName?: string | null;
  niche?: string | null;
  segments?: string[];
  description?: string | null;
  targetAudience?: string | null;
  products?: string | null;
  differentials?: string | null;
  businessHours?: string | null;
  website?: string | null;
  socialLinks?: Record<string, string>;
  toneOfVoice?: string | null;
}

const texto = (valor: any, limite: number): string | null => {
  const limpo = String(valor ?? "").trim();
  if (!limpo) return null;
  return limpo.slice(0, limite);
};

export const saveCompanyProfile = async (
  companyId: number,
  input: CompanyProfileInput
): Promise<CompanyProfile> => {
  const profile = await getCompanyProfile(companyId);

  const segments = Array.isArray(input.segments)
    ? input.segments
        .map(item => String(item || "").trim())
        .filter(Boolean)
        .slice(0, 12)
    : profile.segments;

  // Só chaves conhecidas entram em socialLinks. Guardar o objeto cru deixaria
  // o prompt à mercê do que vier do formulário.
  const REDES = ["instagram", "facebook", "linkedin", "youtube", "tiktok", "outro"];
  const socialLinks = input.socialLinks
    ? REDES.reduce((acc, rede) => {
        const valor = texto((input.socialLinks as any)[rede], 255);
        if (valor) acc[rede] = valor;
        return acc;
      }, {} as Record<string, string>)
    : profile.socialLinks;

  await profile.update({
    displayName: texto(input.displayName, 160) ?? profile.displayName,
    niche: texto(input.niche, 120) ?? profile.niche,
    segments,
    description: texto(input.description, 4000) ?? profile.description,
    targetAudience: texto(input.targetAudience, 2000) ?? profile.targetAudience,
    products: texto(input.products, 4000) ?? profile.products,
    differentials: texto(input.differentials, 2000) ?? profile.differentials,
    businessHours: texto(input.businessHours, 1000) ?? profile.businessHours,
    website: texto(input.website, 255) ?? profile.website,
    socialLinks,
    toneOfVoice: texto(input.toneOfVoice, 200) ?? profile.toneOfVoice
  } as any);

  await profile.reload();
  return profile;
};

// Item de base de conhecimento com os dados da empresa.
//
// O perfil já entra no prompt do agente pelo bloco acima, mas o prompt é a
// persona: quem edita o prompt reescreve e apaga os dados sem perceber. A base
// de conhecimento é o lugar de FATOS, e é ela que o agente consulta quando o
// cliente pergunta preço, horário ou endereço. Ter o mesmo perfil nos dois
// lugares é de propósito: um sobrevive à edição do outro.
//
// O id é fixo para que salvar duas vezes atualize o item em vez de empilhar
// cópias do mesmo conteúdo na base.
export const COMPANY_PROFILE_KNOWLEDGE_ID = "company-profile";

export const buildCompanyKnowledgeItem = (
  profile: CompanyProfile | null
): {
  id: string;
  type: string;
  title: string;
  content: string;
  updatedAt: string;
} | null => {
  if (!profile) return null;

  const redes = Object.entries(profile.socialLinks || {})
    .filter(([, url]) => String(url || "").trim())
    .map(([rede, url]) => `${rede}: ${url}`)
    .join(" | ");

  const linhas = [
    linha("Nome", profile.displayName),
    linha("Ramo", profile.niche),
    profile.segments?.length ? `- Setores: ${profile.segments.join(", ")}` : "",
    linha("Sobre o negócio", profile.description),
    linha("Público atendido", profile.targetAudience),
    linha("Produtos e serviços", profile.products),
    linha("Diferenciais", profile.differentials),
    linha("Horário de atendimento", profile.businessHours),
    linha("Site", profile.website),
    redes ? `- Redes: ${redes}` : "",
    linha("Tom de voz da marca", profile.toneOfVoice)
  ].filter(Boolean);

  // Perfil vazio não vira item: uma entrada de conhecimento só com o título
  // gasta contexto do modelo e não ensina nada.
  if (!linhas.length) return null;

  return {
    id: COMPANY_PROFILE_KNOWLEDGE_ID,
    type: "text",
    title: `Dados da empresa${profile.displayName ? ` - ${profile.displayName}` : ""}`,
    content: linhas.join("\n"),
    updatedAt: new Date(profile.updatedAt || Date.now()).toISOString()
  };
};

// Resumo em texto para a IA que monta o ecossistema. Separado do bloco de
// prompt porque aqui o objetivo é outro: ali o modelo REPRESENTA a empresa,
// aqui ele ANALISA a empresa para propor etiquetas, funil e agente.
export const describeProfileForPlanning = (profile: CompanyProfile): string =>
  [
    `Nome: ${profile.displayName || "não informado"}`,
    `Ramo: ${profile.niche || "não informado"}`,
    profile.segments?.length
      ? `Setores: ${profile.segments.join(", ")}`
      : "Setores: não informados",
    `Sobre: ${profile.description || "não informado"}`,
    `Público: ${profile.targetAudience || "não informado"}`,
    `Produtos e serviços: ${profile.products || "não informados"}`,
    `Diferenciais: ${profile.differentials || "não informados"}`,
    `Horário: ${profile.businessHours || "não informado"}`,
    `Site: ${profile.website || "não informado"}`,
    `Tom de voz: ${profile.toneOfVoice || "não informado"}`
  ].join("\n");

export default getCompanyProfile;
