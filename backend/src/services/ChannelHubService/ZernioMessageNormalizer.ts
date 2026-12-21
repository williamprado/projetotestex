export type ZernioAttachment = {
  url?: unknown;
  type?: unknown;
  originalType?: unknown;
  title?: unknown;
  payload?: any;
};

export type NormalizedAttachment = {
  index: number;
  type: string;
  originalType: string;
  url: string;
  previewUrl?: string;
  link?: string;
};

export type NormalizedZernioMessage = {
  body: string;
  mediaType?: string;
  mediaUrl?: string;
  attachments: NormalizedAttachment[];
};

const primitiveText = (value: unknown): string => {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  return "";
};

interface NormalizedInteractiveButton {
  tipo: string;
  texto: string;
  conteudo: string;
}

interface NormalizedTemplateResult {
  titulo: string;
  descricao?: string;
  imagem?: string;
  botoes: NormalizedInteractiveButton[];
}

const mapButton = (button: any): NormalizedInteractiveButton | null => {
  if (!button) return null;
  const texto = primitiveText(
    button.title || button.text || button.displayText || button.name
  );
  if (!texto) return null;

  const rawType = primitiveText(button.type || button.content_type).toLowerCase();
  const url = primitiveText(button.url);
  const phone = primitiveText(button.phone_number || button.phoneNumber);
  const payload = primitiveText(button.payload);

  let tipo = "quick_reply";
  let conteudo = payload || texto;

  if (rawType === "web_url" || url) {
    tipo = "cta_url";
    conteudo = url;
  } else if (rawType === "phone_number" || phone) {
    tipo = "cta_call";
    conteudo = phone;
  }

  return { tipo, texto, conteudo };
};

const extractTemplateData = (
  attachment: ZernioAttachment | undefined,
  fallbackText: string = ""
): NormalizedTemplateResult | null => {
  if (!attachment) return null;

  const rawType = primitiveText(attachment?.type || attachment?.originalType).toLowerCase();
  const payload = attachment?.payload || {};

  const isTemplate =
    rawType === "template" ||
    payload.template_type === "generic" ||
    payload.template_type === "button" ||
    Array.isArray(payload?.generic?.elements) ||
    Array.isArray(payload?.elements) ||
    Array.isArray(payload?.buttons);

  if (!isTemplate) return null;

  const elements =
    (Array.isArray(payload?.generic?.elements) && payload.generic.elements) ||
    (Array.isArray(payload?.elements) && payload.elements) ||
    [];

  if (elements.length > 0) {
    const firstElement = elements[0] || {};
    const title =
      primitiveText(firstElement?.title) ||
      primitiveText(attachment?.title) ||
      primitiveText(payload?.title) ||
      fallbackText;

    const subtitle = primitiveText(firstElement?.subtitle || payload?.subtitle);
    const image = primitiveText(
      firstElement?.image_url || firstElement?.imageUrl || attachment?.url
    );

    const rawButtons = Array.isArray(firstElement?.buttons)
      ? firstElement.buttons
      : Array.isArray(payload?.buttons)
      ? payload.buttons
      : [];

    const mappedButtons = rawButtons
      .map(mapButton)
      .filter((b): b is NormalizedInteractiveButton => b !== null);

    if (mappedButtons.length > 0) {
      return {
        titulo: title || "Escolha uma opção:",
        descricao: subtitle || undefined,
        imagem: image || undefined,
        botoes: mappedButtons
      };
    }
  }

  if (Array.isArray(payload?.buttons) && payload.buttons.length > 0) {
    const title =
      primitiveText(payload?.text) ||
      primitiveText(attachment?.title) ||
      fallbackText;

    const mappedButtons = payload.buttons
      .map(mapButton)
      .filter((b): b is NormalizedInteractiveButton => b !== null);

    if (mappedButtons.length > 0) {
      return {
        titulo: title || "Escolha uma opção:",
        botoes: mappedButtons
      };
    }
  }

  return null;
};

const buttonTitles = (value: any): string[] => {
  const elements = value?.generic?.elements;
  if (!Array.isArray(elements)) return [];

  return elements.flatMap((element: any) => {
    const title = primitiveText(element?.title);
    const buttons = Array.isArray(element?.buttons)
      ? element.buttons
          .map((button: any) => primitiveText(button?.title))
          .filter(Boolean)
      : [];
    return [title, ...buttons].filter(Boolean);
  });
};

// O "type" que o Zernio normaliza é ambíguo de propósito: reel e post viram
// "video" e "share". Quem diz o que é de verdade é o originalType, e sem ele um
// post compartilhado aparecia como "Anexo: share" e uma menção em story como
// arquivo generico — justamente os dois casos que costumam ser lead.
const ORIGINAL_TYPE_LABELS: Record<string, string> = {
  ig_reel: "Reels do Instagram",
  reel: "Reels",
  ig_post: "Publicação do Instagram",
  post: "Publicação",
  ig_story: "Story do Instagram",
  story_mention: "Menção em story do Instagram",
  share: "Conteúdo compartilhado"
};

const ORIGINAL_TYPE_MEDIA: Record<string, string> = {
  ig_reel: "video",
  reel: "video",
  ig_post: "image",
  post: "image",
  ig_story: "image",
  story_mention: "image"
};

const attachmentLabel = (attachment: ZernioAttachment): string => {
  const original = primitiveText(attachment?.originalType).toLowerCase();
  if (ORIGINAL_TYPE_LABELS[original]) return ORIGINAL_TYPE_LABELS[original];

  const rawType = primitiveText(attachment?.type).toLowerCase();
  if (ORIGINAL_TYPE_LABELS[rawType]) return ORIGINAL_TYPE_LABELS[rawType];

  const byType: Record<string, string> = {
    image: "Imagem",
    video: "Vídeo",
    audio: "Áudio",
    file: "Arquivo",
    sticker: "Figurinha"
  };
  return byType[rawType] || (rawType ? `Anexo: ${rawType}` : "Anexo");
};

const attachmentDescription = (attachment: ZernioAttachment): string => {
  const payload = attachment?.payload;
  const title =
    primitiveText(attachment?.title) || primitiveText(payload?.title);
  const templateText = buttonTitles(payload);
  const description = title || attachmentLabel(attachment);

  if (!templateText.length) return description;
  return [description, `Botões: ${templateText.join(" | ")}`].join("\n");
};

const attachmentType = (attachment: ZernioAttachment): string => {
  const rawType = primitiveText(attachment?.type).toLowerCase();
  if (rawType === "template") return "conversation";
  if (["image", "video", "audio", "file"].includes(rawType)) return rawType;

  const original = primitiveText(attachment?.originalType).toLowerCase();
  if (ORIGINAL_TYPE_MEDIA[original]) return ORIGINAL_TYPE_MEDIA[original];
  if (rawType === "sticker") return "image";
  if (rawType === "share") return "image";

  return rawType || "file";
};

// Link público do conteúdo, quando a Meta mandar algum. O payload do anexo é
// campo livre no contrato do Zernio, então varremos os nomes conhecidos em vez
// de apostar num só, e só aceitamos endereço de rede social — o link da CDN
// expira e não serve para abrir o app.
const PUBLIC_LINK_KEYS = [
  "permalink",
  "permalink_url",
  "permalinkUrl",
  "post_url",
  "postUrl",
  "media_url",
  "share_url",
  "shareUrl",
  "link",
  "url"
];

const isPublicSocialLink = (value: string): boolean =>
  /^https?:\/\/(www\.)?(instagram\.com|instagr\.am|facebook\.com|fb\.watch|fb\.com|ig\.me|m\.me)\//i.test(
    value
  );

const attachmentPublicLink = (attachment: ZernioAttachment): string => {
  const sources = [attachment?.payload, attachment as any].filter(Boolean);

  for (const source of sources) {
    for (const key of PUBLIC_LINK_KEYS) {
      const value = primitiveText(source?.[key]);
      if (value && isPublicSocialLink(value)) return value;
    }
  }
  return "";
};

export const normalizeZernioMessage = ({
  message,
  data
}: {
  message: any;
  data: any;
}): NormalizedZernioMessage => {
  const text =
    [message?.text, message?.body, message?.content, data?.text, data?.body]
      .map(primitiveText)
      .find(Boolean) || "";

  let attachments: ZernioAttachment[] = [];
  if (Array.isArray(message?.attachments)) {
    attachments = message.attachments;
  } else if (Array.isArray(data?.attachments)) {
    attachments = data.attachments;
  }
  const firstAttachment = attachments[0] as ZernioAttachment | undefined;

  // 1. Tenta extrair template com botões interativos do primeiro anexo
  const templateData = extractTemplateData(firstAttachment, text);

  if (templateData && templateData.botoes.length > 0) {
    const payloadJson = JSON.stringify({
      titulo: templateData.titulo,
      descricao: templateData.descricao || "",
      rodape: "",
      imagem: templateData.imagem || null,
      botoes: templateData.botoes
    });

    return {
      body: `[BOTOES]${payloadJson}`,
      mediaType: "conversation",
      mediaUrl: templateData.imagem || undefined,
      attachments: []
    };
  }

  // 2. Tenta extrair quick_replies da mensagem
  const quickReplies = Array.isArray(message?.quick_replies)
    ? message.quick_replies
    : Array.isArray(data?.quick_replies)
    ? data.quick_replies
    : [];

  if (quickReplies.length > 0) {
    const mappedButtons = quickReplies
      .map(mapButton)
      .filter((b): b is NormalizedInteractiveButton => b !== null);

    if (mappedButtons.length > 0) {
      const payloadJson = JSON.stringify({
        titulo: text || "Escolha uma opção:",
        rodape: "",
        botoes: mappedButtons
      });

      return {
        body: `[BOTOES]${payloadJson}`,
        mediaType: "conversation",
        attachments: []
      };
    }
  }

  // Todos os anexos, e nao so o primeiro: carrossel e mensagem com varios
  // arquivos perdiam o resto em silencio.
  const normalizedAttachments: NormalizedAttachment[] = attachments
    .map((attachment, index) => ({
      index,
      type: attachmentType(attachment),
      originalType: primitiveText(attachment?.originalType).toLowerCase(),
      url: primitiveText(attachment?.url),
      previewUrl: primitiveText((attachment as any)?.previewUrl) || undefined,
      link: attachmentPublicLink(attachment) || undefined
    }))
    .filter(item => item.url || item.link);

  const attachmentText = firstAttachment
    ? attachmentDescription(firstAttachment)
    : "";

  // Link publico vira linha clicavel no corpo da mensagem. O atendente abre a
  // publicacao no proprio Instagram, que e a unica forma de ver um story ou um
  // reel compartilhado depois que o arquivo da Meta expira.
  const linkLines = normalizedAttachments
    .filter(item => item.link)
    .map(item => `[Abrir no Instagram](${item.link})`);

  const extraAttachments =
    normalizedAttachments.length > 1
      ? `(+${normalizedAttachments.length - 1} anexo(s) nesta mensagem)`
      : "";

  const body =
    [text, attachmentText, extraAttachments, ...linkLines]
      .filter(Boolean)
      .join("\n\n") || "[Mensagem recebida]";

  return {
    body,
    mediaType: firstAttachment ? attachmentType(firstAttachment) : undefined,
    mediaUrl: firstAttachment
      ? primitiveText(firstAttachment.url) || undefined
      : undefined,
    attachments: normalizedAttachments
  };
};

export const resolveZernioSender = ({
  sender,
  conversation
}: {
  sender: any;
  conversation: any;
}) => {
  const source = sender || {};
  return {
    ...source,
    id:
      source.id ||
      source.userId ||
      conversation?.participantId ||
      source.username ||
      source.contactId,
    contactId: source.contactId || conversation?.contactId || "",
    name: source.name || conversation?.participantName || "",
    username: source.username || conversation?.participantUsername || ""
  };
};

/** Eventos enviados usam a conta do painel como sender; o ticket usa o participante. */
export const resolveZernioContactSender = ({
  event,
  sender,
  conversation
}: {
  event: string;
  sender: any;
  conversation: any;
}) => {
  if (event !== "message.sent") {
    return resolveZernioSender({ sender, conversation });
  }

  return resolveZernioSender({
    sender: {
      id:
        conversation?.participantId ||
        conversation?.platformConversationId ||
        conversation?.contactId,
      contactId: conversation?.contactId,
      name: conversation?.participantName,
      username: conversation?.participantUsername,
      picture: conversation?.participantPicture
    },
    conversation
  });
};
