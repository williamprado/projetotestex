// Leitura das meta tags de uma página HTML.
//
// Mora em módulo próprio, sem nada de rede, por um motivo prático: importar o
// serviço completo puxa a link-preview-js e, com ela, a undici, que o ambiente
// de teste não consegue carregar. Assim a parte que decide se aparece cartão
// fica coberta por teste de verdade.
//
// Importe SEMPRE o pacote pelo nome. Apontar para um arquivo interno
// ("cheerio/dist/...") funciona no resolvedor do Jest, que é permissivo, e
// quebra o processo no Node, que respeita o campo "exports" do package.json e
// recusa subcaminho não declarado. Foi assim que o backend deixou de subir em
// produção na v1.9.858.
const cheerio = require("cheerio");

export interface OpenGraphData {
  title: string | null;
  description: string | null;
  siteName: string | null;
  image: string | null;
}

// A leitura das tags fica separada da busca de propósito: é a parte que decide
// se aparece cartão ou não, e é a única que dá para conferir sem rede.
export const parseOpenGraphHtml = (
  html: string,
  baseUrl: string
): OpenGraphData | null => {
  const source = String(html || "");
  if (!source.includes("<")) return null;

  const $ = cheerio.load(source);
  const meta = (selector: string): string | null => {
    const value = $(selector).attr("content");
    return value ? String(value).trim() : null;
  };

  const title =
    meta('meta[property="og:title"]') ||
    meta('meta[name="twitter:title"]') ||
    ($("title").first().text() || "").trim() ||
    null;
  const description =
    meta('meta[property="og:description"]') ||
    meta('meta[name="twitter:description"]') ||
    meta('meta[name="description"]');
  const siteName = meta('meta[property="og:site_name"]');
  const image =
    meta('meta[property="og:image"]') ||
    meta('meta[property="og:image:url"]') ||
    meta('meta[name="twitter:image"]');

  if (!title && !description && !image) return null;

  // Imagem declarada como caminho relativo não abre sozinha.
  let absoluteImage = image;
  if (image && !/^https?:\/\//i.test(image)) {
    try {
      absoluteImage = new URL(image, baseUrl).toString();
    } catch {
      absoluteImage = null;
    }
  }

  return { title, description, siteName, image: absoluteImage };
};

