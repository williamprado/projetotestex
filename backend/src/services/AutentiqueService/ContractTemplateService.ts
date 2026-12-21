// Gera o HTML do contrato a partir dos campos preenchidos no módulo
// Contratos. O Autentique aceita o arquivo HTML no createDocument (a própria
// documentação recomenda montar um template HTML com as variáveis
// substituídas e enviá-lo como arquivo). Todo texto vindo do usuário é
// escapado: nada de HTML cru dentro do documento.

export interface ContractParty {
  nome?: string;
  documento?: string;
  email?: string;
  telefone?: string;
  endereco?: string;
  representante?: string;
}

export interface ContractClause {
  titulo?: string;
  texto?: string;
}

export interface ContractTemplateData {
  titulo: string;
  tipo?: string;
  objeto?: string;
  valor?: number | string | null;
  formaPagamento?: string;
  vigenciaInicio?: string | null;
  vigenciaFim?: string | null;
  prazoDescricao?: string;
  clausulas?: ContractClause[];
  foro?: string;
  cidade?: string;
  dataDocumento?: string | null;
  observacoes?: string;
  contratante: ContractParty;
  contratada: ContractParty;
  signatarios?: { nome?: string; email?: string; papel?: string }[];
}

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const paragraphs = (value: unknown): string => {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return text
    .split(/\n{2,}/)
    .map(block => `<p>${escapeHtml(block).replace(/\n/g, "<br />")}</p>`)
    .join("");
};

export const formatBRL = (value: number | string | null | undefined): string =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const formatDateBR = (value?: string | null): string => {
  if (!value) return "";
  const raw = String(value).substring(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return raw;
  return `${match[3]}/${match[2]}/${match[1]}`;
};

const MONTHS_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export const formatLongDateBR = (value?: string | null): string => {
  if (!value) return "";
  const match = String(value).substring(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return formatDateBR(value);
  const month = MONTHS_PT[Number(match[2]) - 1] || match[2];
  return `${Number(match[3])} de ${month} de ${match[1]}`;
};

// Extenso simples para valores em reais (até bilhões), usado na cláusula de preço.
const UNITS = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const TENS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const HUNDREDS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

const chunkToWords = (n: number): string => {
  if (n === 0) return "";
  if (n === 100) return "cem";
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(HUNDREDS[h]);
  if (rest < 20) {
    if (rest) parts.push(UNITS[rest]);
  } else {
    const t = Math.floor(rest / 10);
    const u = rest % 10;
    parts.push(u ? `${TENS[t]} e ${UNITS[u]}` : TENS[t]);
  }
  return parts.join(" e ");
};

export const numberToWordsBRL = (value: number | string | null | undefined): string => {
  const amount = Math.round(Number(value || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return "";
  const reais = Math.floor(amount);
  const centavos = Math.round((amount - reais) * 100);
  const scales: [number, string, string][] = [
    [1000000000, "bilhão", "bilhões"],
    [1000000, "milhão", "milhões"],
    [1000, "mil", "mil"]
  ];
  let remaining = reais;
  const parts: string[] = [];
  scales.forEach(([scale, singular, plural]) => {
    const count = Math.floor(remaining / scale);
    if (count) {
      if (scale === 1000) parts.push(count === 1 ? "mil" : `${chunkToWords(count)} mil`);
      else parts.push(`${chunkToWords(count)} ${count === 1 ? singular : plural}`);
      remaining -= count * scale;
    }
  });
  if (remaining) parts.push(chunkToWords(remaining));
  let text = parts.join(" e ");
  if (reais) text += reais === 1 ? " real" : " reais";
  if (centavos) {
    text += `${reais ? " e " : ""}${chunkToWords(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`;
  }
  return text;
};

const partyBlock = (label: string, party: ContractParty): string => {
  const lines: string[] = [];
  if (party.documento) lines.push(`CPF/CNPJ: ${escapeHtml(party.documento)}`);
  if (party.endereco) lines.push(`Endereço: ${escapeHtml(party.endereco)}`);
  if (party.email) lines.push(`E-mail: ${escapeHtml(party.email)}`);
  if (party.telefone) lines.push(`Telefone: ${escapeHtml(party.telefone)}`);
  if (party.representante) lines.push(`Representante legal: ${escapeHtml(party.representante)}`);
  return `
    <div class="party">
      <div class="party-label">${escapeHtml(label)}</div>
      <div class="party-name">${escapeHtml(party.nome || "")}</div>
      ${lines.length ? `<div class="party-lines">${lines.join("<br />")}</div>` : ""}
    </div>`;
};

export const buildContractHtml = (data: ContractTemplateData): string => {
  const clauses = (data.clausulas || []).filter(c => String(c?.texto || "").trim() || String(c?.titulo || "").trim());
  const valorNumber = Number(data.valor || 0);
  const valorExtenso = numberToWordsBRL(valorNumber);
  const vigencia = [data.vigenciaInicio ? `início em ${formatDateBR(data.vigenciaInicio)}` : "", data.vigenciaFim ? `término em ${formatDateBR(data.vigenciaFim)}` : ""]
    .filter(Boolean)
    .join(" e ");

  const clausesHtml = clauses
    .map((clause, index) => {
      const number = index + 1;
      const title = clause.titulo ? escapeHtml(clause.titulo) : `Cláusula ${number}`;
      return `<section class="clause"><h3>CLÁUSULA ${number}ª – ${title.toUpperCase()}</h3>${paragraphs(clause.texto)}</section>`;
    })
    .join("");

  const signers = (data.signatarios || []).filter(s => String(s?.nome || "").trim());
  const signaturesHtml = signers
    .map(
      s => `<div class="signature">
        <div class="line"></div>
        <div class="signer-name">${escapeHtml(s.nome)}</div>
        <div class="signer-role">${escapeHtml(s.papel || "")}${s.email ? ` · ${escapeHtml(s.email)}` : ""}</div>
      </div>`
    )
    .join("");

  const placeDate = [data.cidade ? escapeHtml(data.cidade) : "", data.dataDocumento ? formatLongDateBR(data.dataDocumento) : ""].filter(Boolean).join(", ");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(data.titulo)}</title>
<style>
  @page { size: A4; margin: 24mm 20mm; }
  body { font-family: "Times New Roman", Georgia, serif; font-size: 12pt; line-height: 1.55; color: #111; margin: 0; padding: 24px 32px; }
  h1 { font-size: 16pt; text-align: center; text-transform: uppercase; letter-spacing: 0.5px; margin: 0 0 6px; }
  .subtitle { text-align: center; font-size: 10.5pt; color: #444; margin-bottom: 22px; }
  .parties { display: flex; gap: 18px; margin-bottom: 18px; }
  .party { flex: 1; border: 1px solid #cfcfcf; border-radius: 6px; padding: 10px 12px; }
  .party-label { font-size: 9.5pt; letter-spacing: 1px; text-transform: uppercase; color: #555; margin-bottom: 4px; }
  .party-name { font-weight: bold; font-size: 12.5pt; }
  .party-lines { font-size: 10.5pt; color: #333; margin-top: 4px; }
  .preamble p { text-align: justify; }
  h2 { font-size: 12.5pt; text-transform: uppercase; margin: 22px 0 6px; }
  h3 { font-size: 12pt; margin: 18px 0 4px; }
  section.clause p, .objeto p { text-align: justify; margin: 0 0 8px; }
  .summary { width: 100%; border-collapse: collapse; margin: 10px 0 6px; font-size: 11pt; }
  .summary td { border: 1px solid #d5d5d5; padding: 6px 8px; vertical-align: top; }
  .summary td:first-child { width: 32%; background: #f5f5f5; font-weight: bold; }
  .place-date { margin: 28px 0 34px; }
  .signatures { display: flex; flex-wrap: wrap; gap: 28px 40px; margin-top: 10px; }
  .signature { width: 260px; text-align: center; }
  .signature .line { border-top: 1px solid #111; margin-bottom: 6px; }
  .signer-name { font-weight: bold; }
  .signer-role { font-size: 10pt; color: #444; }
  .footer-note { margin-top: 36px; font-size: 9.5pt; color: #666; text-align: center; }
</style>
</head>
<body>
  <h1>${escapeHtml(data.titulo)}</h1>
  ${data.tipo ? `<div class="subtitle">${escapeHtml(data.tipo)}</div>` : ""}

  <div class="parties">
    ${partyBlock("Contratante", data.contratante || {})}
    ${partyBlock("Contratada", data.contratada || {})}
  </div>

  <div class="preamble">
    <p>As partes acima identificadas têm, entre si, justo e acertado o presente instrumento particular, que se regerá pelas cláusulas e condições a seguir descritas, as quais aceitam e se obrigam a cumprir.</p>
  </div>

  ${data.objeto ? `<h2>Objeto</h2><div class="objeto">${paragraphs(data.objeto)}</div>` : ""}

  <h2>Resumo comercial</h2>
  <table class="summary">
    ${valorNumber > 0 ? `<tr><td>Valor</td><td>${formatBRL(valorNumber)}${valorExtenso ? ` (${escapeHtml(valorExtenso)})` : ""}</td></tr>` : ""}
    ${data.formaPagamento ? `<tr><td>Forma de pagamento</td><td>${escapeHtml(data.formaPagamento)}</td></tr>` : ""}
    ${vigencia ? `<tr><td>Vigência</td><td>${escapeHtml(vigencia)}</td></tr>` : ""}
    ${data.prazoDescricao ? `<tr><td>Prazo</td><td>${escapeHtml(data.prazoDescricao)}</td></tr>` : ""}
    ${data.foro ? `<tr><td>Foro</td><td>${escapeHtml(data.foro)}</td></tr>` : ""}
  </table>

  ${clausesHtml}

  ${data.observacoes ? `<h2>Disposições finais</h2>${paragraphs(data.observacoes)}` : ""}

  <p class="preamble">E, por estarem assim justas e contratadas, as partes assinam o presente instrumento eletronicamente, para que produza seus efeitos legais.</p>

  ${placeDate ? `<div class="place-date">${placeDate}.</div>` : ""}

  <div class="signatures">${signaturesHtml}</div>

  <div class="footer-note">Documento gerado pelo Gestor Financeiro IA e assinado eletronicamente por meio da plataforma Autentique.</div>
</body>
</html>`;
};
