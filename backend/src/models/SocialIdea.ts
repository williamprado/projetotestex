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
  AllowNull
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";
import SocialPost from "./SocialPost";

export const SOCIAL_IDEA_STATUSES = ["elaboracao", "execucao", "postada"] as const;
export type SocialIdeaStatus = (typeof SOCIAL_IDEA_STATUSES)[number];

export interface SocialIdeaLink {
  url: string;
  label: string;
}

// Ideia de conteúdo do módulo Postagens (ver migration 20260922160000).
@Table({ tableName: "social_ideas" })
class SocialIdea extends Model<SocialIdea> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @AllowNull(false)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column
  userId: number | null;

  @BelongsTo(() => User)
  user: User;

  @AllowNull(false)
  @Column(DataType.STRING(200))
  title: string;

  @Default("")
  @Column(DataType.TEXT)
  summary: string;

  @Default("")
  @Column(DataType.TEXT)
  content: string;

  @Default([])
  @Column(DataType.JSONB)
  platforms: string[];

  @Default("post")
  @Column(DataType.STRING(20))
  contentFormat: string;

  @Default("elaboracao")
  @Column(DataType.STRING(20))
  status: SocialIdeaStatus;

  @Default([])
  @Column(DataType.JSONB)
  links: SocialIdeaLink[];

  @Default([])
  @Column(DataType.JSONB)
  tags: string[];

  @Default(0)
  @Column(DataType.INTEGER)
  order: number;

  @Default(false)
  @Column(DataType.BOOLEAN)
  aiGenerated: boolean;

  @ForeignKey(() => SocialPost)
  @AllowNull(true)
  @Column
  socialPostId: number | null;

  @BelongsTo(() => SocialPost)
  socialPost: SocialPost;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default SocialIdea;
