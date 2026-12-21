import {
  extractFirstUrl,
  extractUrls
} from "../services/LinkPreviewService/ResolveLinkPreviewService";

// A extração do endereço é onde o erro passa despercebido: um caractere a mais
// no fim não quebra nada, só faz o cartão nunca aparecer, e ninguém descobre o
// motivo olhando a tela.

describe("extração de endereço para pré-visualização", () => {
  it("lê o endereço solto", () => {
    expect(extractFirstUrl("https://www.instagram.com/joaooliveiraeu/")).toBe(
      "https://www.instagram.com/joaooliveiraeu/"
    );
  });

  it("apara a pontuação colada no fim da frase", () => {
    // "site.com/a." buscaria um endereço que não existe.
    expect(extractFirstUrl("olha isso https://site.com/a.")).toBe(
      "https://site.com/a"
    );
    expect(extractFirstUrl("(https://site.com/b)")).toBe("https://site.com/b");
    expect(extractFirstUrl("veja https://site.com/c, por favor")).toBe(
      "https://site.com/c"
    );
  });

  it("preserva caminho e parâmetros legítimos", () => {
    expect(
      extractFirstUrl("https://loja.com/produto?id=10&cor=azul#detalhes")
    ).toBe("https://loja.com/produto?id=10&cor=azul#detalhes");
  });

  it("pega o primeiro endereço quando há vários", () => {
    const urls = extractUrls("https://a.com e depois https://b.com");
    expect(urls).toEqual(["https://a.com", "https://b.com"]);
    expect(extractFirstUrl("https://a.com e depois https://b.com")).toBe(
      "https://a.com"
    );
  });

  it("não repete o mesmo endereço", () => {
    expect(extractUrls("https://a.com e de novo https://a.com")).toEqual([
      "https://a.com"
    ]);
  });

  it("ignora texto sem endereço e endereço sem protocolo", () => {
    expect(extractFirstUrl("bom dia, tudo bem?")).toBeNull();
    // Sem protocolo não dá para buscar com segurança: "www.site.com" tanto pode
    // ser um endereço quanto parte de um texto qualquer.
    expect(extractFirstUrl("acesse www.site.com")).toBeNull();
    expect(extractFirstUrl("")).toBeNull();
    expect(extractFirstUrl(null)).toBeNull();
  });
});
