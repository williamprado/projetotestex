import path from "path";
import fs from "fs";
import Whatsapp from "../../models/Whatsapp";
import { ProviderFactory } from "./providers/ProviderFactory";

// Adaptador que imita a interface do socket Baileys (wbot) usada pelos motores
// de disparo (campanha), roteando para os providers HTTP. Objetivo: permitir
// que código Baileys-cêntrico (que faz wbot.sendMessage/sendPresenceUpdate)
// funcione com whatsmeow trocando APENAS a fonte do wbot — sem reescrever a
// lógica do disparo.
//
// Cobre os shapes de conteúdo que os motores passam a wbot.sendMessage:
//  - { text }
//  - { nativeButtons, text, footer }          (SendInteractiveMessage)
//  - { nativeList: { buttonText, sections }, text, footer }
//  - { nativeCarousel: { cards } }
//  - { poll: { name, values, selectableCount } }
//  - opções de mídia do getMessageOptions: { image|video|document: { url }, caption }
//    e { audio: Buffer, mimetype, ptt }
//
// Para mídia, o retorno carrega `whatsmeowMediaUrl`/`whatsmeowMediaType` para o
// verifyMediaMessage persistir sem tentar baixar (não há proto Baileys aqui).

const mapNativeButtons = (nativeButtons: any[]): any[] =>
  (nativeButtons || []).map((b: any) => ({
    type: b?.type === "reply" || b?.type === "quick_reply" ? "reply" : b?.type,
    displayText: b?.text || b?.displayText || "",
    value: b?.id || b?.url || b?.phoneNumber || b?.copyText || b?.value || ""
  }));

export class ProviderWbotAdapter {
  private provider: any;
  private companyId: number;
  public user: { id: string };
  public readonly isWhatsmeowAdapter = true;
  // Presença não suportada: simulateTyping usa isto para pular o delay
  // artificial ("digitando" invisível) e acelerar o atendimento.
  public readonly supportsPresence = false;

  constructor(whatsapp: Whatsapp, companyId: number) {
    this.provider = ProviderFactory.createProvider(whatsapp, null, companyId);
    this.companyId = companyId;
    const num = String((whatsapp as any).number || "").replace(/\D/g, "");
    this.user = { id: `${num || "0"}@s.whatsapp.net` };
  }

  // Presença/digitando não existe no canal Go — no-op seguro.
  async sendPresenceUpdate(_type?: string, _jid?: string): Promise<void> {
    return;
  }

  // typebotListener/OpenAiService assinam presença antes de "digitando" — no-op.
  async presenceSubscribe(_jid?: string): Promise<void> {
    return;
  }

  private extFromMime(mimetype: string, fallback: string): string {
    const m = String(mimetype || "").toLowerCase();
    if (m.includes("pdf")) return "pdf";
    if (m.includes("jpeg") || m.includes("jpg")) return "jpg";
    if (m.includes("png")) return "png";
    if (m.includes("webp")) return "webp";
    if (m.includes("mp4")) return "mp4";
    if (m.includes("ogg")) return "ogg";
    if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
    return fallback;
  }

  async groupMetadata(jid: string): Promise<any> {
    return this.provider.getGroupMetadata(jid);
  }

  private persistMediaToPublic(buffer: Buffer, ext: string): string {
    const fileName = `wm_${Date.now()}.${ext}`;
    const folder = path.resolve(
      __dirname,
      "..",
      "..",
      "..",
      "public",
      `company${this.companyId}`
    );
    if (!fs.existsSync(folder)) {
      fs.mkdirSync(folder, { recursive: true });
      fs.chmodSync(folder, 0o777);
    }
    fs.writeFileSync(path.join(folder, fileName), buffer);
    return fileName;
  }

  async sendMessage(jid: string, content: any): Promise<any> {
    // Texto puro
    if (content?.text !== undefined && !content.nativeButtons && !content.nativeList && !content.nativeCarousel) {
      return this.provider.sendMessage(jid, { text: String(content.text || "") });
    }

    // Botões interativos
    if (content?.nativeButtons) {
      return this.provider.sendButtons(
        jid,
        String(content.text || ""),
        String(content.footer || ""),
        mapNativeButtons(content.nativeButtons)
      );
    }

    // Lista
    if (content?.nativeList) {
      return this.provider.sendList(
        jid,
        String(content.text || ""),
        content.nativeList.buttonText || "Ver opções",
        content.nativeList.sections || [],
        content.footer || ""
      );
    }

    // Carrossel (imagem em buffer vira base64)
    if (content?.nativeCarousel) {
      const cards = (content.nativeCarousel.cards || []).map((c: any) => ({
        headerTitle: c?.title || "",
        body: c?.body || "",
        footer: c?.footer || "",
        imageData: Buffer.isBuffer(c?.image) ? c.image.toString("base64") : "",
        buttons: mapNativeButtons(c?.buttons || [])
      }));
      return this.provider.sendCarousel(jid, cards);
    }

    // Enquete
    if (content?.poll) {
      return this.provider.sendPoll(jid, {
        name: content.poll.name,
        values: content.poll.values,
        selectableCount: content.poll.selectableCount || 1
      });
    }

    // Áudio por URL (typebot: { audio: { url }, ptt }) — o Go baixa a URL.
    if (content?.audio && content.audio.url) {
      const sent = await this.provider.sendMedia(jid, content.audio.url, "");
      return {
        ...sent,
        whatsmeowMediaUrl: path.basename(String(content.audio.url)),
        whatsmeowMediaType: "audio",
        whatsmeowCaption: ""
      };
    }

    // Mídia em BUFFER (asaas: PDF/QR PIX; OpenAiService: mídia gerada).
    // Persiste em public/companyId e envia via base64; retorna whatsmeowMediaUrl
    // para o verifyMediaMessage gravar sem tentar baixar proto Baileys.
    const bufferMedia =
      (Buffer.isBuffer(content?.document) && { buf: content.document, kind: "document" }) ||
      (Buffer.isBuffer(content?.image) && { buf: content.image, kind: "image" }) ||
      (Buffer.isBuffer(content?.video) && { buf: content.video, kind: "video" });
    if (bufferMedia) {
      const defMime =
        bufferMedia.kind === "document"
          ? content.mimetype || "application/pdf"
          : bufferMedia.kind === "image"
          ? content.mimetype || "image/jpeg"
          : content.mimetype || "video/mp4";
      const ext = this.extFromMime(
        defMime,
        bufferMedia.kind === "image" ? "jpg" : bufferMedia.kind === "video" ? "mp4" : "bin"
      );
      const base64 = bufferMedia.buf.toString("base64");
      const caption = content.caption || "";
      const sent = await this.provider.sendMediaBase64(jid, base64, defMime, caption, false);
      const savedName = this.persistMediaToPublic(bufferMedia.buf, ext);
      return {
        ...sent,
        whatsmeowMediaUrl: savedName,
        whatsmeowMediaType: bufferMedia.kind,
        whatsmeowCaption: caption
      };
    }

    // Mídia por URL local (image/video/document)
    const mediaByUrl =
      (content?.image && content.image.url) ||
      (content?.video && content.video.url) ||
      (content?.document && content.document.url);
    if (mediaByUrl) {
      const caption = content.caption || "";
      const sent = await this.provider.sendMedia(jid, mediaByUrl, caption);
      const mediaType = content.image ? "image" : content.video ? "video" : "document";
      return {
        ...sent,
        whatsmeowMediaUrl: path.basename(mediaByUrl),
        whatsmeowMediaType: mediaType,
        whatsmeowCaption: caption
      };
    }

    // Áudio em buffer (já convertido para ogg/opus pelo getMessageOptions)
    if (content?.audio && Buffer.isBuffer(content.audio)) {
      const base64 = content.audio.toString("base64");
      const mimetype = content.mimetype || "audio/ogg; codecs=opus";
      const sent = await this.provider.sendMediaBase64(jid, base64, mimetype, "", Boolean(content.ptt));
      const savedName = this.persistMediaToPublic(content.audio, "ogg");
      return {
        ...sent,
        whatsmeowMediaUrl: savedName,
        whatsmeowMediaType: "audio",
        whatsmeowCaption: ""
      };
    }

    // Fallback: nada reconhecido -> tenta como texto vazio (no-op)
    return this.provider.sendMessage(jid, { text: String(content?.text || "") });
  }
}

// Retorna o wbot real (Baileys) ou o adaptador (whatsmeow), conforme a engine
// da conexão. Ponto único de troca para motores Baileys-cêntricos.
export const getDispatchWbot = async (
  whatsapp: Whatsapp,
  companyId: number
): Promise<any> => {
  const isWhatsMeow =
    whatsapp?.provider === "whatsmeow" ||
    (whatsapp as any)?.channel === "whatsapp_whatsmeow";
  const isWacalls =
    whatsapp?.provider === "wacalls" ||
    (whatsapp as any)?.channel === "whatsapp_wacalls";
  if (isWhatsMeow || isWacalls) {
    return new ProviderWbotAdapter(whatsapp, companyId);
  }
  const { getWbot } = await import("../../libs/wbot");
  return getWbot(whatsapp.id);
};
