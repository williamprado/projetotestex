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
import CrmClient from "./CrmClient";
import CrmLead from "./CrmLead";
import FinanceiroFatura from "./FinanceiroFatura";

export const CONTRATO_STATUSES = [
  "rascunho",
  "enviado",
  "parcialmente_assinado",
  "assinado",
  "recusado",
  "cancelado",
  "erro"
] as const;
export type ContratoStatus = (typeof CONTRATO_STATUSES)[number];

export interface ContratoParte {
  nome?: string;
  documento?: string;
  email?: string;
  telefone?: string;
  endereco?: string;
  representante?: string;
}

export interface ContratoClausula {
  titulo?: string;
  texto?: string;
}

export interface ContratoSignatario {
  nome: string;
  email?: string;
  telefone?: string;
  envio: "email" | "whatsapp" | "sms" | "link";
  acao: "SIGN" | "SIGN_AS_A_WITNESS" | "APPROVE";
  papel?: string;
  publicId?: string | null;
  link?: string | null;
  viewedAt?: string | null;
  signedAt?: string | null;
  rejectedAt?: string | null;
  rejectReason?: string | null;
  emailStatus?: string | null;
}

// Contrato do Gestor Financeiro IA (ver migration 20260923110000).
@Table({ tableName: "financeiro_contratos" })
class FinanceiroContrato extends Model<FinanceiroContrato> {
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

  @ForeignKey(() => FinanceiroFatura)
  @AllowNull(true)
  @Column({ field: "fatura_id", type: DataType.INTEGER })
  faturaId: number | null;

  @BelongsTo(() => FinanceiroFatura)
  fatura: FinanceiroFatura;

  @AllowNull(false)
  @Column(DataType.STRING(200))
  titulo: string;

  @Column(DataType.STRING(120))
  tipo: string | null;

  @Default("rascunho")
  @Column(DataType.STRING(30))
  status: ContratoStatus;

  @Column(DataType.TEXT)
  objeto: string | null;

  @Default(0)
  @Column(DataType.DECIMAL(14, 2))
  valor: string;

  @Column({ field: "forma_pagamento", type: DataType.STRING(255) })
  formaPagamento: string | null;

  @Column({ field: "vigencia_inicio", type: DataType.DATEONLY })
  vigenciaInicio: string | null;

  @Column({ field: "vigencia_fim", type: DataType.DATEONLY })
  vigenciaFim: string | null;

  @Column({ field: "prazo_descricao", type: DataType.STRING(255) })
  prazoDescricao: string | null;

  @Column(DataType.STRING(160))
  foro: string | null;

  @Column(DataType.STRING(160))
  cidade: string | null;

  @Column({ field: "data_documento", type: DataType.DATEONLY })
  dataDocumento: string | null;

  @Column(DataType.TEXT)
  observacoes: string | null;

  @Default({})
  @Column(DataType.JSONB)
  contratante: ContratoParte;

  @Default({})
  @Column(DataType.JSONB)
  contratada: ContratoParte;

  @Default([])
  @Column(DataType.JSONB)
  clausulas: ContratoClausula[];

  @Default([])
  @Column(DataType.JSONB)
  signatarios: ContratoSignatario[];

  @Column({ field: "html_content", type: DataType.TEXT })
  htmlContent: string | null;

  @Column({ field: "mensagem_assinatura", type: DataType.TEXT })
  mensagemAssinatura: string | null;

  @Column({ field: "autentique_document_id", type: DataType.STRING(120) })
  autentiqueDocumentId: string | null;

  @Default(false)
  @Column({ field: "autentique_sandbox", type: DataType.BOOLEAN })
  autentiqueSandbox: boolean;

  @Column({ field: "autentique_files", type: DataType.JSONB })
  autentiqueFiles: { original?: string | null; signed?: string | null; pades?: string | null } | null;

  @Column({ field: "sent_at", type: DataType.DATE })
  sentAt: Date | null;

  @Column({ field: "signed_at", type: DataType.DATE })
  signedAt: Date | null;

  @Column({ field: "last_sync_at", type: DataType.DATE })
  lastSyncAt: Date | null;

  @Column({ field: "last_error", type: DataType.TEXT })
  lastError: string | null;

  @CreatedAt
  @Column({ field: "created_at" })
  createdAt: Date;

  @UpdatedAt
  @Column({ field: "updated_at" })
  updatedAt: Date;
}

export default FinanceiroContrato;
