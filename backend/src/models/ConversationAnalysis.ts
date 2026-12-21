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
  Index
} from "sequelize-typescript";
import Ticket from "./Ticket";
import Contact from "./Contact";
import Company from "./Company";

@Table({
  tableName: "ConversationAnalyses"
})
class ConversationAnalysis extends Model<ConversationAnalysis> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Ticket)
  @Index
  @Column
  ticketId: number;

  @BelongsTo(() => Ticket)
  ticket: Ticket;

  @ForeignKey(() => Contact)
  @Index
  @Column
  contactId: number;

  @BelongsTo(() => Contact)
  contact: Contact;

  @ForeignKey(() => Company)
  @Index
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column
  lastMessageId: string;

  @Column(DataType.INTEGER)
  score: number; // 0-100

  @Column(DataType.STRING)
  classification: string; // "hot" | "warm" | "cold"

  @Column(DataType.STRING)
  sentiment: string; // "positive" | "neutral" | "negative" | "mixed"

  @Column(DataType.TEXT)
  summary: string;

  @Column(DataType.TEXT)
  primaryIntent: string;

  @Column(DataType.TEXT)
  nextAction: string;

  @Column(DataType.JSONB)
  interests: string[];

  @Column(DataType.JSONB)
  objections: string[];

  @Column(DataType.JSONB)
  suggestedTags: string[];

  @Column(DataType.STRING)
  providerUsed: string;

  @Column(DataType.STRING)
  modelUsed: string;

  @Column(DataType.INTEGER)
  tokensUsed: number;

  @Column(DataType.INTEGER)
  creditsConsumed: number;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default ConversationAnalysis;
