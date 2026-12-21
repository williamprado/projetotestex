import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  PrimaryKey,
  AutoIncrement,
  ForeignKey,
  BelongsTo,
  DataType,
  Default,
  HasMany
} from "sequelize-typescript";
import Contact from "./Contact";
import Message from "./Message";

import Plan from "./Plan";
import Queue from "./Queue";
import Setting from "./Setting";
import Ticket from "./Ticket";
import TicketTraking from "./TicketTraking";
import User from "./User";
import UserRating from "./UserRating";
import Whatsapp from "./Whatsapp";
import CompaniesSettings from "./CompaniesSettings";
import Invoices from "./Invoices";
import CompanyPaymentSetting from "./CompanyPaymentSetting";
import PromptChannelBinding from "./PromptChannelBinding";
import CompanyWorkspaceMenuPreference from "./CompanyWorkspaceMenuPreference";

@Table
class Company extends Model<Company> {
  @Column(DataType.JSONB)
  saasIntroOffer: any;
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column
  name: string;

  @Column
  phone: string;

  @Column
  email: string;

  @Column({ defaultValue: "" })
  document: string;

  @Default("pf")
  @Column(DataType.STRING)
  type: "pf" | "pj";

  @Default("outros")
  @Column(DataType.STRING)
  segment: string;

  @Column({ defaultValue: "" })
  paymentMethod: string;

  @Column
  lastLogin: Date;

  @Column
  status: boolean;

  @Default(false)
  @Column
  superAdminEnabled: boolean;

  @Column
  dueDate: string;

  @Column
  recurrence: string;

  @Column({
    type: DataType.JSONB
  })
  schedules: [];

  @ForeignKey(() => Plan)
  @Column
  planId: number;

  @BelongsTo(() => Plan)
  plan: Plan;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @Column
  folderSize: string;

  @Column
  numberFileFolder: string;

  @Column
  updatedAtFolder: string;

  @Column
  loadingImage: string;

  @Default(0)
  @Column
  aiCreditsUsed: number;

  @Column(DataType.DATEONLY)
  aiCreditsLastReset: string;

  // Saldo de créditos COMPRADOS na loja (acumulável, consumido após a cota diária)
  @Default(0)
  @Column
  aiCreditsPurchased: number;

  @Default("system")
  @Column(DataType.STRING)
  aiUsageMode: string;

  @Default("openai")
  @Column(DataType.STRING)
  aiPreferredProvider: string;

  @Column(DataType.DATE)
  expiration_date: Date;

  @Default("monthly")
  @Column(DataType.STRING)
  billing_cycle: string;

  @HasMany(() => User, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  users: User[];

  @HasMany(() => UserRating, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  userRatings: UserRating[];

  @HasMany(() => Queue, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  queues: Queue[];

  @HasMany(() => Whatsapp, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  whatsapps: Whatsapp[];

  @HasMany(() => PromptChannelBinding, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  promptChannelBindings: PromptChannelBinding[];

  @HasMany(() => Message, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  messages: Message[];

  @HasMany(() => Contact, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  contacts: Contact[];

  @HasMany(() => Setting, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  settings: Setting[];

  @HasMany (() => CompaniesSettings, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  companieSettings: CompaniesSettings;

  @HasMany(() => Ticket, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  tickets: Ticket[];

  @HasMany(() => TicketTraking, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  ticketTrankins: TicketTraking[];

  @HasMany(() => Invoices, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  invoices: Invoices[];

  @HasMany(() => CompanyPaymentSetting, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  paymentSettings: CompanyPaymentSetting[];

  @HasMany(() => CompanyWorkspaceMenuPreference, {
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
    hooks: true
  })
  workspaceMenuPreferences: CompanyWorkspaceMenuPreference[];
}

export default Company;
