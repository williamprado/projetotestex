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
  AllowNull,
  CreatedAt,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";
import FinanceiroFatura from "./FinanceiroFatura";
import CrmClient from "./CrmClient";
import CrmLead from "./CrmLead";

// Nota fiscal (NFS-e) anexada a uma fatura (ver migration 20260923100000).
@Table({ tableName: "financeiro_notas_fiscais" })
class FinanceiroNotaFiscal extends Model<FinanceiroNotaFiscal> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @AllowNull(false)
  @Column({ field: "company_id", type: DataType.INTEGER })
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => User)
  @AllowNull(true)
  @Column({ field: "user_id", type: DataType.INTEGER })
  userId: number | null;

  @BelongsTo(() => User)
  user: User;

  @ForeignKey(() => FinanceiroFatura)
  @AllowNull(true)
  @Column({ field: "fatura_id", type: DataType.INTEGER })
  faturaId: number | null;

  @BelongsTo(() => FinanceiroFatura)
  fatura: FinanceiroFatura;

  @ForeignKey(() => CrmClient)
  @AllowNull(true)
  @Column({ field: "client_id", type: DataType.INTEGER })
  clientId: number | null;

  @BelongsTo(() => CrmClient)
  client: CrmClient;

  @ForeignKey(() => CrmLead)
  @AllowNull(true)
  @Column({ field: "lead_id", type: DataType.INTEGER })
  leadId: number | null;

  @BelongsTo(() => CrmLead)
  lead: CrmLead;

  @Default("")
  @Column(DataType.STRING(60))
  numero: string;

  @Column({ field: "chave_acesso", type: DataType.STRING(80) })
  chaveAcesso: string | null;

  @Default("")
  @Column(DataType.STRING(255))
  tomador: string;

  @Column({ field: "tomador_documento", type: DataType.STRING(40) })
  tomadorDocumento: string | null;

  @Column(DataType.TEXT)
  descricao: string | null;

  @Default(0)
  @Column(DataType.DECIMAL(14, 2))
  valor: string;

  @Column({ field: "data_emissao", type: DataType.DATEONLY })
  dataEmissao: string | null;

  @Column({ field: "pdf_filename", type: DataType.STRING(255) })
  pdfFilename: string | null;

  @Column({ field: "pdf_original_name", type: DataType.STRING(255) })
  pdfOriginalName: string | null;

  @Column({ field: "xml_filename", type: DataType.STRING(255) })
  xmlFilename: string | null;

  @Column({ field: "xml_original_name", type: DataType.STRING(255) })
  xmlOriginalName: string | null;

  @Column(DataType.TEXT)
  observacoes: string | null;

  @CreatedAt
  @Column({ field: "created_at" })
  createdAt: Date;

  @UpdatedAt
  @Column({ field: "updated_at" })
  updatedAt: Date;
}

export default FinanceiroNotaFiscal;
