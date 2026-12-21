import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  DataType,
  PrimaryKey,
  Default,
  BelongsTo,
  ForeignKey,
  AutoIncrement
} from "sequelize-typescript";
import Contact from "./Contact";
import Ticket from "./Ticket";
import Company from "./Company";
import Queue from "./Queue";
import TicketTraking from "./TicketTraking";
import User from "./User";

@Table
class Message extends Model<Message> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING)
  remoteJid: string;

  @Column(DataType.STRING)
  participant: string;

  @Column(DataType.STRING)
  dataJson: string;

  @Default(0)
  @Column
  ack: number;

  @Default(false)
  @Column
  read: boolean;

  @Default(false)
  @Column
  fromMe: boolean;

  @Column(DataType.TEXT)
  body: string;

  @Column(DataType.STRING)
  get mediaUrl(): string | null {
    const stored = this.getDataValue("mediaUrl");
    if (!stored) return null;

    // Endereco completo passa intacto. O campo guarda o nome do arquivo local
    // na maioria dos canais, mas os canais do hub (Instagram, Facebook) podem
    // guardar um endereco proprio: prefixar a pasta publica na frente dele
    // gerava ".../public/companyX/https://..." e a midia nunca carregava.
    if (/^https?:\/\//i.test(String(stored))) return String(stored);

    return `${process.env.BACKEND_URL}${
      process.env.PROXY_PORT ? `:${process.env.PROXY_PORT}` : ""
    }/public/company${this.companyId}/${stored}`;
  }

  @Column
  mediaType: string;

  @Default(false)
  @Column
  isDeleted: boolean;

  @Column(DataType.DATE(6))
  createdAt: Date;

  @UpdatedAt
  @Column(DataType.DATE(6))
  updatedAt: Date;

  @ForeignKey(() => Message)
  @Column
  quotedMsgId: string;

  @BelongsTo(() => Message, "quotedMsgId")
  quotedMsg: Message;

  @ForeignKey(() => Ticket)
  @Column
  ticketId: number;

  @BelongsTo(() => Ticket)
  ticket: Ticket;

  @ForeignKey(() => TicketTraking)
  @Column
  ticketTrakingId: number;

  @BelongsTo(() => TicketTraking, "ticketTrakingId")
  ticketTraking: TicketTraking;

  @ForeignKey(() => Contact)
  @Column
  contactId: number;

  @BelongsTo(() => Contact, "contactId")
  contact: Contact;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => Queue)
  @Column
  queueId: number;

  @BelongsTo(() => Queue)
  queue: Queue;

  @Column(DataType.TEXT)
  wid: string;

  @Column(DataType.TEXT)
  externalMessageId: string;

  @Column(DataType.STRING)
  inReplyTo: string;

  @Column(DataType.STRING)
  threadId: string;

  @Column(DataType.STRING)
  emailFrom: string;

  @Column(DataType.TEXT)
  emailTo: string;

  @Column(DataType.TEXT)
  emailCc: string;

  @Column(DataType.TEXT)
  emailBcc: string;

  @Column(DataType.STRING)
  emailSubject: string;

  @Column(DataType.STRING)
  emailStatus: string;

  @Column(DataType.JSONB)
  emailMeta: any;

  @Default(false)
  @Column
  isPrivate: boolean;

  @Default(false)
  @Column
  isEdited: boolean;

  @Default(false)
  @Column
  isForwarded: boolean;

  @Default(false)
  @Column
  fromAgent: boolean;

  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User, "userId")
  user: User;
}

export default Message;
