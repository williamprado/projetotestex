import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  ForeignKey,
  BelongsTo,
  Default,
  CreatedAt,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";

// Alvo de publicação: uma conta conectada do profile Zernio da empresa.
export interface SocialPostTarget {
  platform: string;
  accountId: string;
  username?: string;
  status?: string;
  externalId?: string | null;
  error?: string | null;
}

export interface SocialPostMediaItem {
  url: string;
  type?: string;
  name?: string;
  size?: number;
  thumbnailUrl?: string;
}

export type SocialPostStatus =
  | "draft"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed";

// Formato da publicação. O Zernio deriva Reels (vídeo único) e carrossel
// (várias imagens) da mídia enviada; o Story precisa de contentType explícito.
export type SocialPostFormat = "post" | "story" | "reel" | "carousel";

// Publicação em redes sociais despachada pela API de posts do Zernio.
@Table({ tableName: "social_posts" })
class SocialPost extends Model<SocialPost> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column(DataType.INTEGER)
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => User)
  @Column(DataType.INTEGER)
  userId: number | null;

  @BelongsTo(() => User)
  user: User;

  @Default("")
  @Column(DataType.TEXT)
  content: string;

  @Default([])
  @Column(DataType.JSONB)
  mediaItems: SocialPostMediaItem[];

  @Default([])
  @Column(DataType.JSONB)
  targets: SocialPostTarget[];

  @Default("draft")
  @Column(DataType.STRING)
  status: SocialPostStatus;

  @Default("post")
  @Column(DataType.STRING)
  contentFormat: SocialPostFormat;

  @Column(DataType.DATE)
  scheduledFor: Date | null;

  @Column(DataType.STRING)
  timezone: string | null;

  @Column(DataType.STRING)
  zernioPostId: string | null;

  @Column(DataType.TEXT)
  errorMessage: string | null;

  @Default(false)
  @Column(DataType.BOOLEAN)
  aiGenerated: boolean;

  @Column(DataType.JSONB)
  metadata: any;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default SocialPost;
