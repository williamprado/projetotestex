import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  DataType,
  Default,
  PrimaryKey,
  AutoIncrement,
  ForeignKey,
  BelongsTo,
  HasMany,
  AllowNull
} from "sequelize-typescript";
import CampaignShipping from "./CampaignShipping";
import Company from "./Company";
import ContactList from "./ContactList";
import Whatsapp from "./Whatsapp";
import User from "./User";
import Queue from "./Queue";

@Table({ tableName: "Campaigns" })
class Campaign extends Model<Campaign> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  name: string;

  @Column({ defaultValue: "" })
  message1: string;

  @Column({ defaultValue: "" })
  message2: string;

  @Column({ defaultValue: "" })
  message3: string;

  @Column({ defaultValue: "" })
  message4: string;

  @Column({ defaultValue: "" })
  message5: string;

  @Column({ defaultValue: "" })
  confirmationMessage1: string;

  @Column({ defaultValue: "" })
  confirmationMessage2: string;

  @Column({ defaultValue: "" })
  confirmationMessage3: string;

  @Column({ defaultValue: "" })
  confirmationMessage4: string;

  @Column({ defaultValue: "" })
  confirmationMessage5: string;

  @Column({ defaultValue: "INATIVA" })
  status: string; // INATIVA, PROGRAMADA, EM_ANDAMENTO, CANCELADA, FINALIZADA

  @Column
  confirmation: boolean;

  @Column
  mediaPath: string;

  @Column
  mediaName: string;

  @Column
  scheduledAt: Date;

  @Column
  completedAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @ForeignKey(() => Company)
  @AllowNull(false)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => ContactList)
  @Column
  contactListId: number;

  @BelongsTo(() => ContactList)
  contactList: ContactList;

  @ForeignKey(() => Whatsapp)
  @Column
  whatsappId: number;

  @BelongsTo(() => Whatsapp)
  whatsapp: Whatsapp;

  @HasMany(() => CampaignShipping)
  shipping: CampaignShipping[];

  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User)
  user: User;

  @ForeignKey(() => Queue)
  @Column
  queueId: number;

  @BelongsTo(() => Queue)
  queue: Queue;

  @Column({ defaultValue: "closed" })
  statusTicket: string;

  @Column({ defaultValue: "disabled" })
  openTicket: string;

  @Default("text")
  @Column(DataType.STRING(20))
  messageType: string; // text | buttons | list | carousel | poll

  @Column(DataType.JSON)
  buttons: object[];

  @Column(DataType.JSON)
  carouselCards: object[];

  @Column(DataType.JSON)
  listSections: object[];

  @Column(DataType.STRING)
  listButtonText: string;

  @Column(DataType.TEXT)
  listFooter: string;

  @Default("whatsapp")
  @Column(DataType.STRING(20))
  campaignType: string; // whatsapp | email | voice

  @Column(DataType.INTEGER)
  voiceAgentId: number;

  @Default(1) @Column(DataType.INTEGER)
  voiceConcurrency: number;

  @Default(2) @Column(DataType.INTEGER)
  voiceMaxAttempts: number;

  @Default("America/Sao_Paulo") @Column(DataType.STRING(64))
  voiceTimezone: string;

  @Default("09:00") @Column(DataType.STRING(5))
  voiceWindowStart: string;

  @Default("18:00") @Column(DataType.STRING(5))
  voiceWindowEnd: string;

  @Default(false)
  @Column(DataType.BOOLEAN)
  randomizedDispatch: boolean;

  @Column(DataType.INTEGER)
  dispatchMinDelaySeconds: number;

  @Column(DataType.INTEGER)
  dispatchMaxDelaySeconds: number;

  @Column(DataType.STRING(255))
  emailSubject: string;

  @Column(DataType.TEXT)
  emailBody: string;

  @Column(DataType.INTEGER)
  dailyLimit: number;

  @Default(0)
  @Column(DataType.INTEGER)
  dailySentCount: number;

  @Column(DataType.DATEONLY)
  currentBatchDate: string;

  @Column(DataType.DATE)
  nextResumeAt: Date;

  @Column(DataType.INTEGER)
  estimatedDays: number;

  @Default(false)
  @Column(DataType.BOOLEAN)
  enableTypingIndicator: boolean;

  @Default(0)
  @Column(DataType.INTEGER)
  typingDurationSeconds: number;

  @Default(false)
  @Column(DataType.BOOLEAN)
  enableAiMessageVariation: boolean;
}

export default Campaign;
