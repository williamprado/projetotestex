import {
  AllowNull,
  AutoIncrement,
  BelongsTo,
  Column,
  DataType,
  Default,
  CreatedAt,
  ForeignKey,
  HasMany,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt
} from "sequelize-typescript";
import Queue from "./Queue";
import Company from "./Company";
import PromptToolSetting from "./PromptToolSetting";
import PromptChannelBinding from "./PromptChannelBinding";

@Table
class Prompt extends Model<Prompt> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @AllowNull(false)
  @Column
  name: string;

  @AllowNull(false)
  @Column
  prompt: string;

  @AllowNull(false)
  @Column({ defaultValue: "" })
  apiKey: string;

  @Column({ defaultValue: 10 })
  maxMessages: number;

  @Column({ defaultValue: 100 })
  maxTokens: number;

  @Column({ type: DataType.FLOAT, defaultValue: 1 })
  temperature: number;

  @Column({ defaultValue: 0 })
  promptTokens: number;

  @Column({ defaultValue: 0 })
  completionTokens: number;

  @Column({ defaultValue: 0 })
  totalTokens: number;

  @AllowNull(false)
  @Column
  voice: string;

  @AllowNull(true)
  @Column
  voiceKey:string;

  @AllowNull(true)
  @Column
  voiceRegion:string;

  @AllowNull(true)
  @Column({ defaultValue: "openai" })
  provider: string;

  @AllowNull(true)
  @Column
  model: string;

  @AllowNull(false)
  @Column({ defaultValue: "company_default" })
  aiUsageMode: string;

  @AllowNull(true)
  @Column
  templateKey: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  description: string;

  @AllowNull
  @ForeignKey(() => Queue)
  @Column
  queueId: number;

  @BelongsTo(() => Queue)
  queue: Queue;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @HasMany(() => PromptToolSetting)
  toolSettings: PromptToolSetting[];

  @HasMany(() => PromptChannelBinding)
  channelBindings: PromptChannelBinding[];

  @AllowNull(true)
  @Column({ type: DataType.JSONB, defaultValue: [] })
  knowledgeBase: any;

  @Default("private")
  @Column({ type: DataType.STRING(12), field: "knowledgeSourceMode", allowNull: false })
  knowledgeSourceMode: "private" | "company";

  @AllowNull(true)
  @Column({ type: DataType.JSONB, defaultValue: {} })
  config: any;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default Prompt;
