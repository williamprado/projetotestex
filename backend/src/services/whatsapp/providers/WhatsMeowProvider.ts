import { BaseProvider } from "./BaseProvider";
import axios, { AxiosInstance } from "axios";
import fs from "fs";
import path from "path";
import { lookup as mimeLookup } from "mime-types";

export class WhatsMeowProvider extends BaseProvider {
  private baseUrl: string;
  private sessionId: string;
  private http: AxiosInstance;

  constructor(connection: any, tenantId?: number | string) {
    super(connection, tenantId);
    // Sessão pelo ID da conexão (estável): usar o NOME quebrava a sessão no
    // serviço Go (am_session_map) quando a conexão era renomeada no painel.
    this.sessionId = connection?.id
      ? `wa-${connection.id}`
      : connection?.name || "default";
    this.baseUrl = process.env.WHATSMEOW_URL || "http://localhost:3001";

    // O serviço Go exige API_TOKEN em todas as rotas (exceto /health) —
    // sem o header, toda chamada do provider voltava 401.
    this.http = axios.create({
      baseURL: this.baseUrl,
      timeout: 60000,
      headers: process.env.WHATSMEOW_API_TOKEN
        ? { Authorization: `Bearer ${process.env.WHATSMEOW_API_TOKEN}` }
        : undefined
    });
  }

  // Resposta no shape Baileys (key/message/status): os consumidores do chat
  // (verifyMessage, CreateMessageService) leem sentMessage.key.id — o Go
  // devolve só {messageId}.
  private toBaileysLike(data: any, to: string, text: string): any {
    return {
      key: {
        id: data?.messageId || data?.id || `WM${Date.now()}`,
        remoteJid: to.includes("@") ? to : `${to}@s.whatsapp.net`,
        fromMe: true
      },
      message: { conversation: text },
      messageTimestamp: Math.floor(Date.now() / 1000),
      status: 2
    };
  }

  async sendMessage(to: string, content: any): Promise<any> {
    const text = typeof content === "string" ? content : content.text || content.caption || "";
    const res = await this.http.post(`/messages/send`, {
      session: this.sessionId,
      to,
      text
    });
    return this.toBaileysLike(res.data, to, text);
  }

  // ── Ciclo de vida da sessão (Fase 3) ───────────────────────────────────────

  async startSession(): Promise<any> {
    const res = await this.http.post(`/session/start`, { session: this.sessionId });
    return res.data;
  }

  // Retorna o QR atual (string) ou null quando a sessão já pareou/conectou.
  async getQrCode(): Promise<string | null> {
    try {
      const res = await this.http.get(
        `/session/qr?session=${encodeURIComponent(this.sessionId)}`
      );
      return res.data?.qr || null;
    } catch (err: any) {
      if (err?.response?.status === 404) return null; // conectado, sem QR
      throw err;
    }
  }

  async getStatus(): Promise<any> {
    const res = await this.http.get(
      `/session/status?session=${encodeURIComponent(this.sessionId)}`
    );
    return res.data;
  }

  async logoutSession(): Promise<any> {
    const res = await this.http.post(`/session/logout`, { session: this.sessionId });
    return res.data;
  }

  // O serviço Go roda em outro container e não enxerga o filesystem do
  // backend — caminho local vira base64; URL http(s) passa direto.
  private buildMediaPayload(mediaPath: string, caption?: string): Record<string, any> {
    if (/^https?:\/\//i.test(mediaPath)) {
      return { url: mediaPath, caption, filename: path.basename(mediaPath) };
    }
    const data = fs.readFileSync(mediaPath).toString("base64");
    const mimetype = (mimeLookup(mediaPath) || "application/octet-stream") as string;
    return { data, mimetype, caption, filename: path.basename(mediaPath) };
  }

  async sendMedia(to: string, mediaPath: string, caption?: string): Promise<any> {
    const res = await this.http.post(`/messages/media`, {
      session: this.sessionId,
      to,
      ...this.buildMediaPayload(mediaPath, caption)
    });
    return this.toBaileysLike(res.data, to, caption || "");
  }

  // Envio de mídia já em memória (base64) — usado quando o chamador tem o
  // buffer pronto (ex.: áudio convertido para ogg/opus no motor de campanha).
  async sendMediaBase64(
    to: string,
    base64: string,
    mimetype: string,
    caption?: string,
    ptt?: boolean
  ): Promise<any> {
    const res = await this.http.post(`/messages/media`, {
      session: this.sessionId,
      to,
      data: base64,
      mimetype,
      caption,
      ptt: Boolean(ptt)
    });
    return this.toBaileysLike(res.data, to, caption || "");
  }

  // Foto de perfil do contato (F2b): o serviço Go consulta o WhatsApp
  // (GetProfilePictureInfo). Retorna null quando o contato não tem foto ou
  // a privacidade bloqueia — nunca lança para não travar o pipeline.
  async getProfilePicUrl(jid: string): Promise<string | null> {
    try {
      const res = await this.http.get(
        `/contacts/avatar?session=${encodeURIComponent(this.sessionId)}&jid=${encodeURIComponent(jid)}`, { timeout: 5000 }
      );
      return res.data?.url || null;
    } catch (err) {
      return null;
    }
  }
  async getGroupPictureUrl(groupId: string): Promise<string | null> {
    return this.getProfilePicUrl(groupId);
  }

  // Verifica se números estão cadastrados no WhatsApp (equivalente ao
  // wbot.onWhatsApp da Baileys). Recebe candidatos e devolve o mesmo shape
  // [{ jid, exists }] que o CheckNumber espera.
  async checkNumbers(numbers: string[]): Promise<Array<{ jid: string; exists: boolean }>> {
    const res = await this.http.post(`/contacts/check`, {
      session: this.sessionId,
      numbers
    });
    const results = Array.isArray(res.data?.results) ? res.data.results : [];
    return results.map((r: any) => ({
      jid: String(r?.jid || ""),
      exists: Boolean(r?.exists)
    }));
  }

  // Resolve um JID @lid para o número real (PN) via mapeamento LID→PN do
  // whatsmeow. Retorna null quando desconhecido.
  async resolveLidToPhone(lidJid: string): Promise<string | null> {
    try {
      const res = await this.http.get(
        `/contacts/resolve-lid?session=${encodeURIComponent(this.sessionId)}&jid=${encodeURIComponent(lidJid)}`
      );
      return res.data?.pn || null;
    } catch (err) {
      return null;
    }
  }

  // ── Normalização: o serviço Go devolve os structs do whatsmeow
  // (JID/Name/Participants/IsAdmin) e TODO o módulo de grupos fala o shape
  // Baileys (id/subject/participants[].admin). Sem isso, sync/export/menções
  // recebem arrays vazios silenciosamente.

  private normalizeParticipant(p: any): any {
    // Grupos com endereçamento LID: o campo JID vem como `...@lid` e o
    // telefone real vem em PhoneNumber (a engine também resolve LID→PN via
    // store). Prioridade: PhoneNumber → JID não-lid → LID (último recurso),
    // senão o painel mostra LID e o cruzamento contato/lead/export falha.
    const rawJid = String(p?.JID || p?.jid || p?.id || "");
    const phone = String(p?.PhoneNumber || p?.phoneNumber || "");
    const jid = phone && !phone.endsWith("@lid")
      ? phone
      : !rawJid.endsWith("@lid")
        ? rawJid
        : rawJid;
    const isSuperAdmin = Boolean(p?.IsSuperAdmin || p?.is_super_admin || p?.admin === "superadmin");
    const isAdmin = Boolean(p?.IsAdmin || p?.is_admin || p?.admin === "admin") || isSuperAdmin;
    return {
      id: jid,
      jid,
      lid: rawJid.endsWith("@lid") ? rawJid : String(p?.LID || ""),
      admin: isSuperAdmin ? "superadmin" : isAdmin ? "admin" : null,
      is_admin: isAdmin,
      is_super_admin: isSuperAdmin,
      displayName: p?.DisplayName || p?.displayName || ""
    };
  }

  private normalizeGroup(g: any): any {
    const participants = Array.isArray(g?.Participants || g?.participants)
      ? (g.Participants || g.participants).map((p: any) => this.normalizeParticipant(p))
      : [];
    return {
      id: String(g?.JID || g?.jid || g?.id || ""),
      subject: String(g?.Name || g?.name || g?.subject || ""),
      name: String(g?.Name || g?.name || g?.subject || ""),
      desc: String(g?.Topic || g?.topic || g?.desc || g?.description || ""),
      description: String(g?.Topic || g?.topic || g?.desc || g?.description || ""),
      owner: String(g?.OwnerJID || g?.owner || ""),
      creation: g?.GroupCreated || g?.creation || null,
      memberCount: participants.length,
      participants
    };
  }

  async getGroups(): Promise<any> {
    const res = await this.http.get(`/groups?session=${this.sessionId}`);
    const groups = Array.isArray(res.data?.groups) ? res.data.groups : [];
    return groups.map((g: any) => this.normalizeGroup(g));
  }

  async getGroupMembers(groupId: string): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.get(`/groups/${id}/members?session=${this.sessionId}`);
    const members = Array.isArray(res.data?.members) ? res.data.members : [];
    return members.map((m: any) => this.normalizeParticipant(m));
  }

  async getGroupMetadata(groupId: string): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.get(`/groups/${id}?session=${this.sessionId}`);
    return this.normalizeGroup(res.data);
  }

  async sendGroupMessage(groupId: string, content: any): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const text = typeof content === "string" ? content : content.text || content.caption || "";
    const mentions =
      typeof content === "object" && Array.isArray(content?.mentions)
        ? content.mentions.filter(Boolean).map(String)
        : undefined;
    const res = await this.http.post(`/groups/send`, {
      session: this.sessionId,
      to: id,
      text,
      ...(mentions && mentions.length ? { mentions } : {})
    });
    return this.toBaileysLike(res.data, `${id}@g.us`, text);
  }

  // ── Interativos e enquete para grupos: rotas /messages/* aceitam JID
  // completo (com @g.us) como destino.

  async sendGroupButtons(
    groupId: string,
    text: string,
    footer: string,
    buttons: any[],
    mentions?: string[]
  ): Promise<any> {
    const res = await this.http.post(`/messages/buttons`, {
      session: this.sessionId,
      to: groupId,
      text,
      footer: footer || "",
      buttons: (buttons || []).map((b: any) => ({
        type: b?.type === "reply" || b?.type === "quick_reply" ? "reply" : b?.type,
        displayText: b?.displayText || b?.text || "",
        value: b?.value || b?.url || b?.phoneNumber || b?.copyCode || b?.id || ""
      })),
      ...(mentions && mentions.length ? { mentions } : {})
    });
    return res.data;
  }

  async sendGroupList(
    groupId: string,
    text: string,
    buttonText: string,
    listItems: any[],
    footer?: string,
    mentions?: string[]
  ): Promise<any> {
    // listItems pode vir como seções ({title, rows}) ou itens legados
    const isSectioned = (listItems || []).some((item: any) => Array.isArray(item?.rows));
    const sections = isSectioned
      ? (listItems || []).map((section: any, sIdx: number) => ({
          title: section?.title || "",
          rows: (section?.rows || []).map((row: any, rIdx: number) => ({
            title: row?.title || row?.displayText || "",
            rowId: row?.rowId || row?.id || `row_${sIdx + 1}_${rIdx + 1}`,
            description: row?.description || ""
          }))
        }))
      : [
          {
            title: "",
            rows: (listItems || []).map((item: any, idx: number) => ({
              title: item?.title || item?.displayText || String(item || ""),
              rowId: item?.rowId || item?.id || `row_${idx + 1}`,
              description: item?.description || ""
            }))
          }
        ];

    const res = await this.http.post(`/messages/list`, {
      session: this.sessionId,
      to: groupId,
      text,
      title: "",
      footer: footer || "",
      buttonText: buttonText || "Ver opcoes",
      sections,
      ...(mentions && mentions.length ? { mentions } : {})
    });
    return res.data;
  }

  async sendGroupCarousel(groupId: string, cards: any[], mentions?: string[]): Promise<any> {
    const res = await this.http.post(`/messages/carousel`, {
      session: this.sessionId,
      to: groupId,
      cards: (cards || []).map((card: any) => ({
        headerTitle: card?.headerTitle || card?.title || "",
        imageUrl: card?.imageUrl || "",
        imageData: card?.imageData || "",
        body: card?.body || card?.text || "",
        footer: card?.footer || "",
        buttons: (card?.buttons || []).map((b: any) => ({
          type: b?.type === "reply" || b?.type === "quick_reply" ? "reply" : b?.type,
          displayText: b?.displayText || b?.text || "",
          value: b?.value || b?.url || b?.phoneNumber || b?.copyCode || b?.id || ""
        }))
      })),
      ...(mentions && mentions.length ? { mentions } : {})
    });
    return res.data;
  }

  async sendGroupPoll(
    groupId: string,
    poll: { name: string; values: string[]; selectableCount?: number }
  ): Promise<any> {
    const res = await this.http.post(`/messages/poll`, {
      session: this.sessionId,
      to: groupId,
      name: poll.name,
      options: poll.values,
      selectableCount: poll.selectableCount || 1
    });
    return res.data;
  }

  // ── Interativos 1:1 (usuario) — as rotas /messages/* aceitam qualquer JID.
  // Retornam shape Baileys (key.id) p/ verifyMessage persistir no ticket.

  async sendButtons(to: string, text: string, footer: string, buttons: any[]): Promise<any> {
    const data = await this.sendGroupButtons(to, text, footer, buttons);
    return this.toBaileysLike(data, to, text);
  }

  async sendList(
    to: string,
    text: string,
    buttonText: string,
    listItems: any[],
    footer?: string
  ): Promise<any> {
    const data = await this.sendGroupList(to, text, buttonText, listItems, footer);
    return this.toBaileysLike(data, to, text);
  }

  async sendCarousel(to: string, cards: any[]): Promise<any> {
    const data = await this.sendGroupCarousel(to, cards);
    return this.toBaileysLike(data, to, "");
  }

  async sendPoll(
    to: string,
    poll: { name: string; values: string[]; selectableCount?: number }
  ): Promise<any> {
    const data = await this.sendGroupPoll(to, poll);
    return this.toBaileysLike(data, to, poll.name);
  }

  async sendGroupMedia(groupId: string, mediaPath: string, caption?: string): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.post(`/groups/media`, {
      session: this.sessionId,
      group_id: id,
      ...this.buildMediaPayload(mediaPath, caption)
    });
    return this.toBaileysLike(res.data, `${id}@g.us`, caption || "");
  }

  async promoteMember(groupId: string, memberId: string): Promise<any> {
    const group_id = groupId.replace("@g.us", "");
    const member_id = memberId.replace("@s.whatsapp.net", "");
    const res = await this.http.post(`/groups/promote`, {
      session: this.sessionId,
      group_id,
      member_id
    });
    return res.data;
  }

  async demoteMember(groupId: string, memberId: string): Promise<any> {
    const group_id = groupId.replace("@g.us", "");
    const member_id = memberId.replace("@s.whatsapp.net", "");
    const res = await this.http.post(`/groups/demote`, {
      session: this.sessionId,
      group_id,
      member_id
    });
    return res.data;
  }

  async removeMember(groupId: string, memberId: string): Promise<any> {
    const group_id = groupId.replace("@g.us", "");
    const member_id = memberId.replace("@s.whatsapp.net", "");
    const res = await this.http.post(`/groups/remove`, {
      session: this.sessionId,
      group_id,
      member_id
    });
    return res.data;
  }

  async addMember(groupId: string, memberId: string): Promise<any> {
    const group_id = groupId.replace("@g.us", "");
    const member_id = memberId.replace("@s.whatsapp.net", "");
    const res = await this.http.post(`/groups/add`, {
      session: this.sessionId,
      group_id,
      member_id
    });
    return res.data;
  }

  async generateInviteLink(groupId: string): Promise<string> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.get(`/groups/invite?session=${this.sessionId}&group_id=${id}`);
    return res.data.link;
  }

  async revokeInviteLink(groupId: string): Promise<string> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.post(`/groups/revoke-invite`, {
      session: this.sessionId,
      group_id: id
    });
    return res.data.link || `https://chat.whatsapp.com/${res.data.code}`;
  }

  async createGroup(subject: string, participants: string[]): Promise<any> {
    const res = await this.http.post(`/groups/create`, {
      session: this.sessionId,
      subject,
      participants
    });
    return res.data;
  }

  async updateGroupSubject(groupId: string, subject: string): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.post(`/groups/subject`, {
      session: this.sessionId,
      group_id: id,
      subject
    });
    return res.data;
  }

  async leaveGroup(groupId: string): Promise<any> {
    return (await this.http.post("/groups/leave", { session: this.sessionId, group_id: groupId })).data;
  }

  async joinGroup(code: string): Promise<any> {
    return (await this.http.post("/groups/join", { session: this.sessionId, code })).data;
  }
  async setGroupAnnouncement(groupId: string, enabled: boolean): Promise<any> {
    return (await this.http.post("/groups/announcement", { session: this.sessionId, group_id: groupId, enabled })).data;
  }

  async updateGroupDescription(groupId: string, description: string): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.post(`/groups/description`, {
      session: this.sessionId,
      group_id: id,
      description
    });
    return res.data;
  }

  // Foto do grupo: arquivo local vira base64 (JPEG) e o serviço Go faz o
  // SetGroupPhoto.
  async updateGroupPicture(groupId: string, mediaPath: string): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const data = fs.readFileSync(mediaPath).toString("base64");
    const res = await this.http.post(`/groups/photo`, {
      session: this.sessionId,
      group_id: id,
      data
    });
    return res.data;
  }

  // Menção real de todos os participantes (ContextInfo.MentionedJID no Go).
  async mentionAll(groupId: string, message: string): Promise<any> {
    const id = groupId.replace("@g.us", "");
    const res = await this.http.post(`/groups/mention-all`, {
      session: this.sessionId,
      group_id: id,
      text: message,
      appendNames: true
    });
    return res.data;
  }
}
