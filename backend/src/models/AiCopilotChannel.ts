import {
  AutoIncrement,
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt
} from "sequelize-typescript";
import Company from "./Company";
import User from "./User";
import Whatsapp from "./Whatsapp";

// Conexão pela qual o gestor conversa com o Copiloto de fora da plataforma.
@Table({ tableName: "AiCopilotChannels" })
class AiCopilotChannel extends Model<AiCopilotChannel> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => Whatsapp)
  @Column
  whatsappId: number;

  @BelongsTo(() => Whatsapp)
  whatsapp: Whatsapp;

  // De quem é o Copiloto que responde nesse canal: o histórico, a memória e as
  // permissões de dados seguem esse usuário.
  @ForeignKey(() => User)
  @Column
  userId: number;

  @BelongsTo(() => User)
  user: User;

  // Somente estes números falam com o Copiloto. Lista vazia = canal desligado
  // na prática, e é assim de propósito: liberar para todo mundo entregaria os
  // números da operação a qualquer pessoa que mandasse mensagem.
  @Default([])
  @Column(DataType.JSONB)
  allowedNumbers: string[];

  // Palavra opcional no início da mensagem. Com ela configurada, o Copiloto só
  // responde quando a mensagem começa com a palavra — útil quando a mesma
  // conexão também atende clientes.
  @Column(DataType.STRING)
  keyword: string | null;

  @Default(true)
  @Column
  active: boolean;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiCopilotChannel;
