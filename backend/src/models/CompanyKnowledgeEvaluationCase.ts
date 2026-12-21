import {
  Table, Column, Model, DataType, PrimaryKey, AutoIncrement,
  ForeignKey, BelongsTo, CreatedAt, UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";

@Table({ tableName: "CompanyKnowledgeEvaluationCases" })
class CompanyKnowledgeEvaluationCase extends Model<CompanyKnowledgeEvaluationCase> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @ForeignKey(() => Company)
  @Column({ type: DataType.INTEGER, allowNull: false })
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @Column({ type: DataType.STRING(255), allowNull: false })
  title: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  question: string;

  @Column({ type: DataType.JSONB, allowNull: false, defaultValue: [] })
  expectedSourceIds: number[];

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default CompanyKnowledgeEvaluationCase;
