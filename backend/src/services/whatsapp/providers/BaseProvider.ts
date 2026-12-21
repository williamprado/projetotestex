export abstract class BaseProvider {
  protected connection: any;
  protected tenantId: number | string;

  constructor(connection: any, tenantId?: number | string) {
    this.connection = connection;
    this.tenantId = tenantId;
  }

  abstract sendMessage(to: string, content: any): Promise<any>;
  abstract sendMedia(to: string, mediaPath: string, caption?: string): Promise<any>;
  abstract getGroups(): Promise<any>;
  abstract getGroupMembers(groupId: string): Promise<any>;
  abstract getGroupMetadata(groupId: string): Promise<any>;
  abstract sendGroupMessage(groupId: string, content: any): Promise<any>;
  abstract sendGroupMedia(groupId: string, mediaPath: string, caption?: string): Promise<any>;
  abstract promoteMember(groupId: string, memberId: string): Promise<any>;
  abstract demoteMember(groupId: string, memberId: string): Promise<any>;
  abstract removeMember(groupId: string, memberId: string): Promise<any>;
  abstract addMember(groupId: string, memberId: string): Promise<any>;
  abstract generateInviteLink(groupId: string): Promise<string>;
  abstract revokeInviteLink(groupId: string): Promise<string>;
  abstract createGroup(subject: string, participants: string[]): Promise<any>;
  abstract updateGroupSubject(groupId: string, subject: string): Promise<any>;
  async leaveGroup(groupId: string): Promise<any> {
    if (typeof this.connection?.groupLeave !== "function") throw new Error("Saída de grupo indisponível nesta conexão.");
    return this.connection.groupLeave(groupId);
  }
  async joinGroup(code: string): Promise<any> {
    if (typeof this.connection?.groupAcceptInvite !== "function") throw new Error("Entrada por convite indisponível nesta conexão.");
    const jid = await this.connection.groupAcceptInvite(code);
    return { jid };
  }
  getSelfJids(): string[] {
    return [this.connection?.user?.id, this.connection?.user?.lid].filter(Boolean);
  }
  async getGroupPictureUrl(groupId: string): Promise<string | null> {
    if (typeof this.connection?.profilePictureUrl !== "function") return null;
    return this.connection.profilePictureUrl(groupId, "preview", 5000);
  }
  async setGroupAnnouncement(groupId: string, enabled: boolean): Promise<any> {
    if (typeof this.connection?.groupSettingUpdate !== "function") throw new Error("Controle de envio indisponível nesta conexão.");
    return this.connection.groupSettingUpdate(groupId, enabled ? "announcement" : "not_announcement");
  }
  abstract updateGroupDescription(groupId: string, description: string): Promise<any>;
  abstract updateGroupPicture?(groupId: string, filePath: string): Promise<any>;
  abstract mentionAll(groupId: string, message: string): Promise<any>;
}
