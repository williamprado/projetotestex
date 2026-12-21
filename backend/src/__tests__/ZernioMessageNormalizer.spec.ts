import {
  normalizeZernioMessage,
  resolveZernioContactSender,
  resolveZernioSender
} from "../services/ChannelHubService/ZernioMessageNormalizer";

describe("ZernioMessageNormalizer", () => {
  it("normaliza texto sem transformar objetos em [object Object]", () => {
    const result = normalizeZernioMessage({
      message: { message: { ignored: true }, attachments: [] },
      data: { message: { ignored: true } }
    });

    expect(result.body).toBe("[Mensagem recebida]");
    expect(result.body).not.toContain("[object Object]");
  });

  it("normaliza template com título, botão e anexo para formato interativo [BOTOES]", () => {
    const result = normalizeZernioMessage({
      message: {
        attachments: [
          {
            type: "template",
            payload: {
              generic: {
                elements: [
                  {
                    title: "Fala! 👏 Tudo certo? Clique abaixo para receber o material que você pediu.",
                    buttons: [{ title: "Quero receber", type: "postback" }]
                  }
                ]
              }
            }
          }
        ]
      },
      data: {}
    });

    expect(result.body.startsWith("[BOTOES]")).toBe(true);
    expect(result.body).toContain("Fala! 👏 Tudo certo?");
    expect(result.body).toContain("Quero receber");

    const parsed = JSON.parse(result.body.substring("[BOTOES]".length));
    expect(parsed.titulo).toBe("Fala! 👏 Tudo certo? Clique abaixo para receber o material que você pediu.");
    expect(parsed.botoes).toHaveLength(1);
    expect(parsed.botoes[0]).toEqual({
      tipo: "quick_reply",
      texto: "Quero receber",
      conteudo: "Quero receber"
    });
    expect(result.mediaType).toBe("conversation");
  });

  it("normaliza template com botão de link (web_url) para cta_url", () => {
    const result = normalizeZernioMessage({
      message: {
        attachments: [
          {
            type: "template",
            payload: {
              template_type: "button",
              text: "Acesse nosso site",
              buttons: [
                {
                  type: "web_url",
                  title: "Ver Site",
                  url: "https://wapainel.com.br"
                }
              ]
            }
          }
        ]
      },
      data: {}
    });

    expect(result.body.startsWith("[BOTOES]")).toBe(true);
    const parsed = JSON.parse(result.body.substring("[BOTOES]".length));
    expect(parsed.titulo).toBe("Acesse nosso site");
    expect(parsed.botoes[0]).toEqual({
      tipo: "cta_url",
      texto: "Ver Site",
      conteudo: "https://wapainel.com.br"
    });
  });

  it("normaliza quick_replies para formato [BOTOES]", () => {
    const result = normalizeZernioMessage({
      message: {
        text: "Como podemos ajudar?",
        quick_replies: [
          { content_type: "text", title: "Suporte", payload: "SUPORTE" },
          { content_type: "text", title: "Vendas", payload: "VENDAS" }
        ]
      },
      data: {}
    });

    expect(result.body.startsWith("[BOTOES]")).toBe(true);
    const parsed = JSON.parse(result.body.substring("[BOTOES]".length));
    expect(parsed.titulo).toBe("Como podemos ajudar?");
    expect(parsed.botoes).toHaveLength(2);
    expect(parsed.botoes[0].texto).toBe("Suporte");
    expect(parsed.botoes[1].texto).toBe("Vendas");
  });

  it("mapeia Reel para vídeo e preserva o título", () => {
    const result = normalizeZernioMessage({
      message: {
        attachments: [
          {
            url: "https://www.instagram.com/reel/example/",
            originalType: "ig_reel",
            payload: { title: "Vídeo do Instagram" }
          }
        ]
      },
      data: {}
    });

    expect(result.mediaType).toBe("video");
    expect(result.mediaUrl).toContain("instagram.com/reel");
    expect(result.body).toContain("Vídeo do Instagram");
  });

  it("usa o participante da conversa quando o sender não tem nome", () => {
    const sender = resolveZernioSender({
      sender: { contactId: "contact-1" },
      conversation: {
        participantId: "instagram-1",
        participantName: "Nome do Instagram",
        participantUsername: "usuario"
      }
    });

    expect(sender.id).toBe("instagram-1");
    expect(sender.name).toBe("Nome do Instagram");
    expect(sender.username).toBe("usuario");
  });
  it("uses the conversation participant as contact for message.sent", () => {
    const sender = resolveZernioContactSender({
      event: "message.sent",
      sender: { id: "own-account-id", name: "Panel account" },
      conversation: {
        participantId: "instagram-contact-id",
        participantName: "David Gabriel Prado",
        participantUsername: "david.gabrielprado",
        participantPicture: "https://example.com/david.jpg"
      }
    });

    expect(sender.id).toBe("instagram-contact-id");
    expect(sender.name).toBe("David Gabriel Prado");
    expect(sender.username).toBe("david.gabrielprado");
    expect(sender.picture).toBe("https://example.com/david.jpg");
  });
});
