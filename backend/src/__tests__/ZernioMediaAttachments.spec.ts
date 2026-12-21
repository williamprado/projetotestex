import { normalizeZernioMessage } from "../services/ChannelHubService/ZernioMessageNormalizer";

// Mídia recebida pelos canais do hub. O que o Zernio entrega em `type` é
// ambíguo de propósito (reel vira "video", post e story viram "share"), então
// quem decide o que mostrar é o `originalType`. Estes testes travam essa
// tradução e a extração do link público, que é o que permite abrir a
// publicação no Instagram depois que o arquivo da Meta expira.

const comAnexos = (attachments: any[], text = "") =>
  normalizeZernioMessage({ message: { text, attachments }, data: {} });

describe("normalizeZernioMessage - anexos do hub", () => {
  it("trata reel compartilhado como vídeo, e não como arquivo genérico", () => {
    const result = comAnexos([
      {
        type: "video",
        originalType: "ig_reel",
        url: "https://lookaside.fbsbx.com/reel.mp4"
      }
    ]);

    expect(result.mediaType).toBe("video");
    expect(result.body).toContain("Reels do Instagram");
    expect(result.attachments).toHaveLength(1);
    expect(result.attachments[0].index).toBe(0);
  });

  it("identifica menção em story, que chega como share e não como story", () => {
    const result = comAnexos([
      {
        type: "share",
        originalType: "story_mention",
        url: "https://lookaside.fbsbx.com/story.jpg"
      }
    ]);

    // Antes disto a menção virava "Anexo: share" e caía no botão de download:
    // o atendente via "arquivo recebido" no lugar do que costuma ser um lead.
    expect(result.body).toContain("Menção em story do Instagram");
    expect(result.mediaType).toBe("image");
  });

  it("publica o link do Instagram no corpo quando a Meta manda o permalink", () => {
    const result = comAnexos([
      {
        type: "share",
        originalType: "ig_post",
        url: "https://lookaside.fbsbx.com/post.jpg",
        payload: { permalink: "https://www.instagram.com/p/Cabc123/" }
      }
    ]);

    expect(result.body).toContain(
      "[Abrir no Instagram](https://www.instagram.com/p/Cabc123/)"
    );
    expect(result.attachments[0].link).toBe(
      "https://www.instagram.com/p/Cabc123/"
    );
  });

  it("não oferece como link o endereço da CDN, que expira e não abre o app", () => {
    const result = comAnexos([
      {
        type: "video",
        originalType: "ig_reel",
        url: "https://lookaside.fbsbx.com/v/t50/reel.mp4",
        payload: { url: "https://scontent.cdninstagram.com/v/t50/reel.mp4" }
      }
    ]);

    expect(result.body).not.toContain("Abrir no Instagram");
    expect(result.attachments[0].link).toBeUndefined();
  });

  it("mantém todos os anexos da mensagem, não apenas o primeiro", () => {
    const result = comAnexos([
      { type: "image", url: "https://lookaside.fbsbx.com/1.jpg" },
      { type: "image", url: "https://lookaside.fbsbx.com/2.jpg" },
      { type: "image", url: "https://lookaside.fbsbx.com/3.jpg" }
    ]);

    // O carrossel perdia dois terços do conteúdo em silêncio.
    expect(result.attachments).toHaveLength(3);
    expect(result.attachments.map(item => item.index)).toEqual([0, 1, 2]);
    expect(result.body).toContain("+2 anexo(s)");
  });

  it("preserva o texto do contato junto com a descrição do anexo", () => {
    const result = comAnexos(
      [
        {
          type: "video",
          originalType: "ig_reel",
          url: "https://lookaside.fbsbx.com/reel.mp4"
        }
      ],
      "olha isso aqui"
    );

    expect(result.body).toContain("olha isso aqui");
    expect(result.body).toContain("Reels do Instagram");
  });

  it("mensagem sem anexo continua sem mídia", () => {
    const result = normalizeZernioMessage({
      message: { text: "bom dia" },
      data: {}
    });

    expect(result.mediaUrl).toBeUndefined();
    expect(result.mediaType).toBeUndefined();
    expect(result.attachments).toEqual([]);
    expect(result.body).toBe("bom dia");
  });
});
