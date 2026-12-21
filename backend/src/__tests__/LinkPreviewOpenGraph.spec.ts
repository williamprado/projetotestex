import { parseOpenGraphHtml } from "../services/LinkPreviewService/OpenGraphParser";

// Leitura das meta tags da página. É esta função que decide se aparece cartão
// ou não, e ela erra calada: quando não acha nada, o link simplesmente segue
// como texto e não há nada na tela dizendo por quê.

const BASE = "https://exemplo.com.br/pagina";

describe("leitura de Open Graph para o cartão de link", () => {
  it("lê as tags Open Graph", () => {
    const html = `<html><head>
      <meta property="og:title" content="Título da página" />
      <meta property="og:description" content="Descrição curta" />
      <meta property="og:site_name" content="Exemplo" />
      <meta property="og:image" content="https://cdn.exemplo.com.br/capa.jpg" />
    </head><body></body></html>`;

    expect(parseOpenGraphHtml(html, BASE)).toEqual({
      title: "Título da página",
      description: "Descrição curta",
      siteName: "Exemplo",
      image: "https://cdn.exemplo.com.br/capa.jpg"
    });
  });

  it("cai no title e na description comuns quando não há Open Graph", () => {
    // O caso mais frequente fora de portal de notícia: site simples, sem
    // nenhuma tag og.
    const html = `<html><head>
      <title>Painel de atendimento</title>
      <meta name="description" content="Acesse sua conta" />
    </head></html>`;

    const result = parseOpenGraphHtml(html, BASE);
    expect(result?.title).toBe("Painel de atendimento");
    expect(result?.description).toBe("Acesse sua conta");
    expect(result?.image).toBeNull();
  });

  it("aceita as tags do Twitter como terceira opção", () => {
    const html = `<html><head>
      <meta name="twitter:title" content="Pelo Twitter" />
      <meta name="twitter:image" content="https://cdn.exemplo.com.br/t.png" />
    </head></html>`;

    const result = parseOpenGraphHtml(html, BASE);
    expect(result?.title).toBe("Pelo Twitter");
    expect(result?.image).toBe("https://cdn.exemplo.com.br/t.png");
  });

  it("transforma imagem relativa em endereço completo", () => {
    // Caminho relativo não abre fora do site de origem: a imagem apareceria
    // quebrada dentro do chat.
    const html = `<html><head>
      <meta property="og:title" content="X" />
      <meta property="og:image" content="/static/capa.png" />
    </head></html>`;

    expect(parseOpenGraphHtml(html, BASE)?.image).toBe(
      "https://exemplo.com.br/static/capa.png"
    );
  });

  it("prefere Open Graph ao title quando os dois existem", () => {
    const html = `<html><head>
      <title>Title comum</title>
      <meta property="og:title" content="Title do Open Graph" />
    </head></html>`;

    expect(parseOpenGraphHtml(html, BASE)?.title).toBe("Title do Open Graph");
  });

  it("devolve nulo quando a página não tem nada aproveitável", () => {
    expect(parseOpenGraphHtml("<html><head></head><body>oi</body></html>", BASE))
      .toBeNull();
  });

  it("devolve nulo para resposta que não é página", () => {
    // Endereço que responde JSON ou texto puro não vira cartão.
    expect(parseOpenGraphHtml('{"ok":true}', BASE)).toBeNull();
    expect(parseOpenGraphHtml("", BASE)).toBeNull();
  });
});
