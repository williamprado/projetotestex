import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  Default,
  CreatedAt,
  UpdatedAt
} from "sequelize-typescript";

// Pré-visualização de link, guardada por URL e compartilhada por toda a
// instalação. Os dados são as meta tags públicas da página, iguais para
// qualquer empresa, então separar por empresa só multiplicaria requisições de
// saída para o mesmo endereço.
@Table({ tableName: "LinkPreviews" })
class LinkPreview extends Model<LinkPreview> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  // sha256 da URL. O endereço em si não cabe num índice único: link de rede
  // social passa fácil do limite de índice de texto do Postgres.
  @Column({ type: DataType.STRING(64), unique: true })
  urlHash: string;

  @Column(DataType.TEXT)
  url: string;

  // "ok" quando a página respondeu com alguma coisa aproveitável, "failed"
  // quando não. A falha é guardada de propósito: sem isso, endereço morto seria
  // tentado de novo a cada abertura da conversa.
  @Default("ok")
  @Column(DataType.STRING(20))
  status: string;

  @Column(DataType.TEXT)
  title: string | null;

  @Column(DataType.TEXT)
  description: string | null;

  @Column(DataType.STRING(255))
  siteName: string | null;

  @Column(DataType.STRING(255))
  imageFile: string | null;

  @Default(DataType.NOW)
  @Column(DataType.DATE)
  fetchedAt: Date;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default LinkPreview;
