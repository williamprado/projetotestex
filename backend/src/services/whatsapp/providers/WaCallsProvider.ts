import fs from "fs";
import path from "path";
import mime from "mime-types";
import AppError from "../../../errors/AppError";
import Whatsapp from "../../../models/Whatsapp";
import { stripCompanionDeviceSuffix } from "../../../helpers/normalizeContactNumber";
import { BaseProvider } from "./BaseProvider";
import {
  waSendMessage,
  waGroupRequest,
  waGroupPicture,
  waGetSession,
  isWaCallsSessionConnected
} from "../../CallProviderServices/WaCallsClient";

/** Provider que expõe a sessão Wacalls à interface comum de mensagens. */
export class WaCallsProvider extends BaseProvider {
  private wacallsConnection: Whatsapp;

  constructor(connection: Whatsapp, tenantId?: number | string) {
    super(connection, tenantId);
    this.wacallsConnection = connection;
  }

  private sessionId(): string {
    const sid = this.wacallsConnection?.wacallsSessionId;
    if (!sid) throw new AppError("Canal Wacalls sem sessão conectada.", 409);
    return sid;
  }

  private async assertReady(): Promise<void> {
    const session = await waGetSession(this.sessionId());
    if (!isWaCallsSessionConnected(session))
      throw new AppError("Canal Wacalls ainda não está conectado.", 409);
  }

  private async send(
    kind: string,
    payload: Record<string, unknown>,
    to: string,
    text = ""
  ): Promise<any> {
    await this.assertReady();
    const recipient = stripCompanionDeviceSuffix(to);
    const data: any = await waSendMessage(this.sessionId(), kind, {
      ...payload,
      to: recipient
    });
    const messageId =
      data?.message?.id || data?.messageId || data?.id || data?.key?.id;
    if (data?.error || data?.success === false || !messageId) {
      throw new AppError(
        "AstraCalls não confirmou o envio da mensagem. Consulte o histórico antes de reenviar.",
        502
      );
    }
    return {
      key: {
        id: `wacalls:${this.wacallsConnection.id}:${String(messageId)}`,
        remoteJid: recipient.includes("@")
          ? recipient
          : `${recipient}@s.whatsapp.net`,
        fromMe: true
      },
      message: { conversation: text },
      messageTimestamp: Math.floor(Date.now() / 1000),
      status: 2,
      waCalls: data
    };
  }

  async sendMessage(to: string, content: any): Promise<any> {
    // JIDs @lid são o chatId canônico deste engine (whatsmeow): remover o
    // sufixo faz o LID ser tratado como telefone (ex.: +258...) e a mensagem
    // se perde silenciosamente (contacts/check => exists:false). Aqui e nos
    // demais targets só removemos @s.whatsapp.net/@g.us.
    const text =
      typeof content === "string"
        ? content
        : String(content?.text || content?.caption || "");
    const target = to.replace(/@(s\.whatsapp\.net|g\.us)$/i, "");
    if (content?.poll) {
      return this.send(
        "poll",
        {
          to,
          name: content.poll.name,
          options: content.poll.values,
          multipleAnswers: Number(content.poll.selectableCount || 1) > 1
        },
        to,
        content.poll.name
      );
    }
    if (content?.contacts?.contacts?.[0]?.vcard) {
      return this.send(
        "contact",
        {
          to,
          name: content.contacts.displayName,
          vcard: content.contacts.contacts[0].vcard
        },
        to,
        `Contato: ${content.contacts.displayName || ""}`
      );
    }
    if (content?.image?.url)
      return this.send(
        "image",
        { to, url: content.image.url, caption: content.caption || text },
        to,
        text
      );
    if (content?.video?.url)
      return this.send(
        "video",
        { to, url: content.video.url, caption: content.caption || text },
        to,
        text
      );
    if (content?.document?.url)
      return this.send(
        "document",
        {
          to,
          url: content.document.url,
          caption: content.caption || text,
          filename: content.fileName
        },
        to,
        text
      );
    if (content?.audio?.url)
      return this.send(
        "audio",
        { to, url: content.audio.url, ptt: Boolean(content.ptt) },
        to,
        text
      );
    return this.send(
      "text",
      {
        to: target,
        text,
        ...(content?.mentions ? { mentions: content.mentions } : {})
      },
      to,
      text
    );
  }

  async sendMedia(to: string, mediaPath: string, caption = ""): Promise<any> {
    const target = to.replace(/@(s\.whatsapp\.net|g\.us)$/i, "");
    const isUrl = /^https?:\/\//i.test(mediaPath);
    const filename = path.basename(mediaPath);
    const mimetype = String(
      mime.lookup(filename) || "application/octet-stream"
    );
    const base = isUrl
      ? { url: mediaPath, mimetype, filename }
      : {
          base64: fs.readFileSync(mediaPath).toString("base64"),
          mimetype,
          filename
        };
    let kind = "document";
    if (mimetype.startsWith("image/")) kind = "image";
    else if (mimetype.startsWith("audio/")) kind = "audio";
    else if (mimetype.startsWith("video/")) kind = "video";
    return this.send(
      kind,
      { to: target, ...base, caption, ptt: false },
      to,
      caption
    );
  }

  async sendMediaBase64(
    to: string,
    base64: string,
    mimetype: string,
    caption = "",
    ptt = false,
    filename = ""
  ): Promise<any> {
    let kind = "document";
    if (mimetype.startsWith("image/")) kind = "image";
    else if (mimetype.startsWith("audio/")) kind = "audio";
    else if (mimetype.startsWith("video/")) kind = "video";
    const target = to.replace(/@(s\.whatsapp\.net|g\.us)$/i, "");
    return this.send(
      kind,
      {
        to: target,
        base64,
        mimetype,
        ...(filename ? { filename } : {}),
        caption,
        ptt
      },
      to,
      caption
    );
  }

  async sendButtons(
    to: string,
    text: string,
    footer: string,
    buttons: any[],
    mentions?: string[]
  ): Promise<any> {
    const isReplyOnly = (buttons || []).every(button =>
      ["reply", "quick_reply"].includes(String(button?.type || "reply"))
    );
    if (isReplyOnly) {
      return this.send(
        "buttons",
        {
          to,
          text,
          ...(mentions ? { mentions } : {}),
          footer: footer || "",
          buttons: (buttons || []).map(button => ({
            id:
              button?.value ||
              button?.id ||
              button?.displayText ||
              button?.text,
            text: button?.displayText || button?.text || ""
          }))
        },
        to,
        text
      );
    }
    return this.send(
      "interactive",
      {
        to,
        body: text,
        ...(mentions ? { mentions } : {}),
        footer: footer || "",
        buttons: (buttons || []).map(button => {
          const type = String(button?.type || "reply");
          const value = String(
            button?.value || button?.url || button?.phoneNumber || ""
          );
          let apiType = "quick_reply";
          if (type === "url") apiType = "cta_url";
          else if (type === "call") apiType = "cta_call";
          else if (type === "copy") apiType = "cta_copy";
          return {
            type: apiType,
            displayText: String(button?.displayText || button?.text || ""),
            ...(type === "url" ? { url: value } : {}),
            ...(type === "call" ? { phoneNumber: value } : {}),
            ...(type === "copy" ? { copyCode: value } : {}),
            ...(["reply", "quick_reply"].includes(type) ? { id: value } : {})
          };
        })
      },
      to,
      text
    );
  }

  async sendList(
    to: string,
    text: string,
    buttonText: string,
    listItems: any[],
    footer = "",
    mentions: string[] = []
  ): Promise<any> {
    const sectioned = (listItems || []).some(item => Array.isArray(item?.rows));
    const sections = sectioned
      ? listItems.map(section => ({
          title: section?.title || "",
          rows: (section?.rows || []).map(row => ({
            id: row?.rowId || row?.id || row?.value || row?.title,
            title: row?.title || row?.displayText || "",
            description: row?.description || ""
          }))
        }))
      : [
          {
            title: "",
            rows: (listItems || []).map((row, index) => ({
              id: String(
                row?.rowId || row?.id || row?.value || `item_${index + 1}`
              ),
              title: String(
                row?.title || row?.displayText || row?.text || row || ""
              ),
              description: row?.description || ""
            }))
          }
        ];
    return this.send(
      "list",
      {
        to,
        body: text,
        footer,
        buttonText,
        sections,
        ...(mentions ? { mentions } : {})
      },
      to,
      text
    );
  }

  async sendCarousel(
    to: string,
    cards: any[],
    mentions?: string[]
  ): Promise<any> {
    return this.send(
      "carousel",
      {
        to,
        ...(mentions ? { mentions } : {}),
        cards: (cards || []).map(card => ({
          imageUrl: card?.imageUrl || "",
          base64: card?.imageData || card?.base64 || "",
          title: card?.title || card?.headerTitle || "",
          body: card?.body || card?.text || "",
          buttons: (card?.buttons || []).map(button => {
            const type = String(button?.type || "reply");
            const value = String(
              button?.value || button?.url || button?.phoneNumber || ""
            );
            let apiType = "quick_reply";
            if (type === "url") apiType = "cta_url";
            else if (type === "call") apiType = "cta_call";
            else if (type === "copy") apiType = "cta_copy";
            return {
              type: apiType,
              displayText: String(button?.displayText || button?.text || ""),
              ...(type === "url" ? { url: value } : {}),
              ...(type === "call" ? { phoneNumber: value } : {}),
              ...(type === "copy" ? { copyCode: value } : {}),
              ...(type === "reply" ? { id: value } : {})
            };
          })
        }))
      },
      to,
      ""
    );
  }

  async sendPoll(
    to: string,
    poll: { name: string; values: string[]; selectableCount?: number }
  ): Promise<any> {
    return this.send(
      "poll",
      {
        to,
        name: poll.name,
        options: poll.values,
        multipleAnswers: Number(poll.selectableCount || 1) > 1
      },
      to,
      poll.name
    );
  }

  private static groupJid = (groupId: string): string => {
    const id = String(groupId || "").trim();
    if (!/^\d+(?:-\d+)?(?:@g\.us)?$/.test(id))
      throw new AppError("Identificador de grupo inválido.", 400);
    return id.endsWith("@g.us") ? id : `${id}@g.us`;
  };

  private async groupRequest(
    method: "get" | "post" | "put",
    groupId?: string,
    action?: string,
    payload?: Record<string, unknown>
  ): Promise<any> {
    await this.assertReady();
    const suffix = groupId
      ? `/${encodeURIComponent(WaCallsProvider.groupJid(groupId))}${
          action || ""
        }`
      : action || "";
    return waGroupRequest(this.sessionId(), method, suffix, payload);
  }

  private static normalizeParticipant = (member: any): any => {
    const jid = stripCompanionDeviceSuffix(
      String(member?.jid || member?.id || "")
    );
    const superAdmin =
      member?.isSuperAdmin === true || member?.role === "superadmin";
    const admin =
      superAdmin || member?.isAdmin === true || member?.role === "admin";
    let role: string | null = null;
    if (superAdmin) role = "superadmin";
    else if (admin) role = "admin";
    return {
      ...member,
      id: jid,
      jid,
      admin: role,
      is_admin: admin,
      is_super_admin: superAdmin
    };
  };

  private static normalizeGroup(group: any): any {
    const participants = Array.isArray(group?.participants)
      ? group.participants.map(member =>
          WaCallsProvider.normalizeParticipant(member)
        )
      : [];
    const id = WaCallsProvider.groupJid(group?.jid || group?.id);
    return {
      ...group,
      id,
      jid: id,
      subject: group.name || group.subject || "",
      name: group.name || group.subject || "",
      desc: group.topic || group.description || "",
      description: group.topic || group.description || "",
      participants,
      memberCount: participants.length
    };
  }

  async getGroups(): Promise<any> {
    const data = await this.groupRequest("get");
    const groups = Array.isArray(data) ? data : data?.groups;
    if (!Array.isArray(groups))
      throw new AppError("Resposta de grupos inválida da AstraCalls.", 502);
    return groups.map(group => WaCallsProvider.normalizeGroup(group));
  }
  async getGroupPictureUrl(groupId: string): Promise<string | null> {
    return waGroupPicture(this.sessionId(), WaCallsProvider.groupJid(groupId));
  }

  async getGroupMembers(groupId: string): Promise<any> {
    const data = await this.groupRequest("get", groupId, "/participants");
    const members = Array.isArray(data) ? data : data?.participants;
    if (!Array.isArray(members))
      throw new AppError(
        "Resposta de participantes inválida da AstraCalls.",
        502
      );
    return members.map(member => WaCallsProvider.normalizeParticipant(member));
  }

  async getGroupMetadata(groupId: string): Promise<any> {
    return WaCallsProvider.normalizeGroup(
      await this.groupRequest("get", groupId)
    );
  }

  async sendGroupMessage(groupId: string, content: any): Promise<any> {
    return this.sendMessage(WaCallsProvider.groupJid(groupId), content);
  }

  async sendGroupMedia(
    groupId: string,
    mediaPath: string,
    caption?: string
  ): Promise<any> {
    return this.sendMedia(
      WaCallsProvider.groupJid(groupId),
      mediaPath,
      caption
    );
  }

  async sendGroupButtons(
    groupId: string,
    text: string,
    footer: string,
    buttons: any[],
    mentions?: string[]
  ): Promise<any> {
    return this.sendButtons(
      WaCallsProvider.groupJid(groupId),
      text,
      footer,
      buttons,
      mentions
    );
  }

  async sendGroupList(
    groupId: string,
    text: string,
    buttonText: string,
    items: any[],
    footer = "",
    mentions: string[] = []
  ): Promise<any> {
    return this.sendList(
      WaCallsProvider.groupJid(groupId),
      text,
      buttonText,
      items,
      footer,
      mentions
    );
  }

  async sendGroupCarousel(
    groupId: string,
    cards: any[],
    mentions?: string[]
  ): Promise<any> {
    return this.sendCarousel(
      WaCallsProvider.groupJid(groupId),
      cards,
      mentions
    );
  }

  async sendGroupPoll(
    groupId: string,
    poll: { name: string; values: string[]; selectableCount?: number }
  ): Promise<any> {
    return this.sendPoll(WaCallsProvider.groupJid(groupId), poll);
  }

  private async participantAction(
    groupId: string,
    memberId: string,
    action: string
  ): Promise<any> {
    const result = await this.groupRequest(
      "post",
      groupId,
      `/participants/${action}`,
      { participants: [stripCompanionDeviceSuffix(memberId)] }
    );
    if (
      Array.isArray(result?.participants) &&
      result.participants.some(member => Number(member.error) > 0)
    )
      throw new AppError(
        "AstraCalls recusou a alteração do participante.",
        502
      );
    return result;
  }

  async promoteMember(groupId: string, memberId: string): Promise<any> {
    return this.participantAction(groupId, memberId, "promote");
  }

  async demoteMember(groupId: string, memberId: string): Promise<any> {
    return this.participantAction(groupId, memberId, "demote");
  }

  async removeMember(groupId: string, memberId: string): Promise<any> {
    return this.participantAction(groupId, memberId, "remove");
  }

  async addMember(groupId: string, memberId: string): Promise<any> {
    return this.participantAction(groupId, memberId, "add");
  }

  private async invite(groupId: string, revoke: boolean): Promise<string> {
    const data = await this.groupRequest(
      revoke ? "post" : "get",
      groupId,
      revoke ? "/invite/revoke" : "/invite"
    );
    if (!data?.link)
      throw new AppError("AstraCalls não retornou o convite.", 502);
    return String(data.link);
  }

  async generateInviteLink(groupId: string): Promise<string> {
    return this.invite(groupId, false);
  }

  async revokeInviteLink(groupId: string): Promise<string> {
    return this.invite(groupId, true);
  }

  async createGroup(subject: string, participants: string[]): Promise<any> {
    return WaCallsProvider.normalizeGroup(
      await this.groupRequest("post", undefined, "", {
        name: subject,
        participants: participants.map(stripCompanionDeviceSuffix)
      })
    );
  }

  async updateGroupSubject(groupId: string, subject: string): Promise<any> {
    return this.groupRequest("put", groupId, "/subject", { subject });
  }

  async leaveGroup(groupId: string): Promise<any> {
    return this.groupRequest("post", groupId, "/leave");
  }

  async joinGroup(code: string): Promise<any> {
    return this.groupRequest("post", undefined, "/join", { code });
  }
  async setGroupAnnouncement(groupId: string, enabled: boolean): Promise<any> {
    return this.groupRequest("put", groupId, "/settings/announce", { enabled });
  }

  async updateGroupDescription(
    groupId: string,
    description: string
  ): Promise<any> {
    return this.groupRequest("put", groupId, "/description", { description });
  }

  async updateGroupPicture(groupId: string, filePath: string): Promise<any> {
    return this.groupRequest("put", groupId, "/picture", {
      base64: fs.readFileSync(filePath).toString("base64")
    });
  }

  async mentionAll(groupId: string, message: string): Promise<any> {
    const members = await this.getGroupMembers(groupId);
    return this.sendGroupMessage(groupId, {
      text: message,
      mentions: members.map(member => member.id)
    });
  }
}
