import {
  Table, Column, Model, DataType, PrimaryKey, AutoIncrement,
  ForeignKey, BelongsTo, Default, CreatedAt, UpdatedAt, Index
} from "sequelize-typescript";
import Company from "./Company";

@Table({ tableName: "CompanyKnowledgeSources" })
class CompanyKnowledgeSource extends Model<CompanyKnowledgeSource> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @Index("company_knowledge_sources_company_idx")
  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false })
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column({ type: DataType.STRING(12), allowNull: false, defaultValue: "text" })
  type: "text" | "link" | "pdf" | "faq" | "table";

  @Column({ type: DataType.STRING(255), allowNull: false })
  title: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  content: string | null;

  @Column({ type: DataType.STRING(2048), allowNull: true })
  url: string | null;

  @Column({ type: DataType.JSONB, allowNull: true })
  metadata: Record<string, unknown> | null;

  @Default(true)
  @Column({ type: DataType.BOOLEAN, allowNull: false })
  active: boolean;

  @Default("not_indexed")
  @Column({ type: DataType.STRING(20), allowNull: false })
  knowledgeIndexStatus: "not_indexed" | "pending" | "processing" | "ready" | "failed";

  @Column({ type: DataType.TEXT, allowNull: true })
  knowledgeIndexError: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  knowledgeIndexedAt: Date | null;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default CompanyKnowledgeSource;
