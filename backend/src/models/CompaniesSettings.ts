/** 
 * @TercioSantos-0 |
 * model/CompaniesSettings |
 * @descrição:modelo para tratar as configurações das empresas 
 */
import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  ForeignKey,
  BelongsTo,
  Default
} from "sequelize-typescript";
import Company from "./Company";


@Table({ tableName: "CompaniesSettings" })
class CompaniesSettings extends Model<CompaniesSettings> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column
  hoursCloseTicketsAuto: string;

  @Column
  chatBotType: string;

  @Column
  acceptCallWhatsapp: string;

  //inicio de opções: enabled ou disabled
  @Column
  userRandom: string;

  @Column
  sendGreetingMessageOneQueues: string;

  @Column
  sendSignMessage: string;

  @Column
  sendFarewellWaitingTicket: string;

  @Column
  userRating: string;

  @Column
  sendGreetingAccepted: string;

  @Column
  CheckMsgIsGroup: string;

  @Column
  sendQueuePosition: string;

  @Column
  scheduleType: string;

  @Column
  acceptAudioMessageContact: string;

  @Column
  sendMsgTransfTicket: string;

  @Column
  enableLGPD: string;

  @Column
  requiredTag: string;

  @Column
  lgpdDeleteMessage: string;

  @Column
  lgpdHideNumber: string;

  @Column
  lgpdConsent: string;

  @Column
  lgpdLink: string

  //fim de opções: enabled ou disabled 
  @Column
  lgpdMessage: string

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @Default(false)
  @Column
  DirectTicketsToWallets: boolean;

  @Default(false)
  @Column
  closeTicketOnTransfer: boolean;

  @Column
  transferMessage: string

  @Column
  greetingAcceptedMessage: string

  @Column
  AcceptCallWhatsappMessage: string

  @Column
  sendQueuePositionMessage: string

  @Column
  showNotificationPending: boolean;

  @Column
  notificameHub: string;

  // Configurações de Contatos - Deduplicação e Salvamento
  @Default("disabled")
  @Column
  autoSaveContacts: string;

  @Default(7)
  @Column
  autoSaveContactsScore: number;

  @Default("high_potential")
  @Column
  autoSaveContactsReason: string;

  @Default(false)
  @Column
  aiAutoMoveEnabled: boolean;

  @Default(0.85)
  @Column(DataType.FLOAT)
  aiConfidenceThreshold: number;

  @Default(false)
  @Column
  kanbanAutomationCompilerEnabled: boolean;

  @Default(true)
  @Column
  kanbanAutomationShadowMode: boolean;

  @Default(false)
  @Column
  kanbanAutomationActiveMode: boolean;

  @Default(true)
  @Column
  kanbanAutomationLegacyFallbackEnabled: boolean;

  // Aceite automático de tickets aguardando
  @Default("false")
  @Column
  autoAcceptTicketsEnabled: string;

  @Default("0")
  @Column
  autoAcceptTicketsMinutes: string;

  @Default("keep")
  @Column
  autoAcceptTicketsAssignMode: string;
}

export default CompaniesSettings;
