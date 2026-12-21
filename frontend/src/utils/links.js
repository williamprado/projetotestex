// Extração de endereço a partir do texto da mensagem.
//
// Endereço no meio de frase costuma vir grudado em pontuação ("veja
// https://site.com/a."). Sem aparar o final, o cartão buscaria um endereço que
// não existe e nunca apareceria.
const URL_REGEX = /https?:\/\/[^\s<>"')\]]+/gi;
const TRAILING = /[.,;:!?)\]}'"]+$/;

export const firstUrlInText = (text) => {
  if (!text || typeof text !== "string") return null;
  // Conteúdo estruturado (botões, listas, carrossel, PIX) guarda JSON no corpo:
  // um endereço lá dentro não é um link que o usuário mandou.
  if (text.startsWith("[BOTOES]") || text.startsWith("[LIST]")
    || text.startsWith("[CAROUSEL]") || text.startsWith("[PIX]")) {
    return null;
  }

  const found = text.match(URL_REGEX);
  if (!found) return null;

  const clean = found[0].replace(TRAILING, "");
  return clean || null;
};

export default firstUrlInText;
