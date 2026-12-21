import {
  Table,
  Column,
  Model,
  DataType,
  PrimaryKey,
  AutoIncrement,
  CreatedAt,
  UpdatedAt,
  Default
} from "sequelize-typescript";

// Chave de API nomeada de um provedor de IA (superadmin, tela APIs).
// Um provedor pode ter várias chaves; `isDefault` marca a usada quando a
// cadeia do módulo IA não aponta para uma chave específica. `models` guarda
// o catálogo (JSON) sincronizado com esta chave.
@Table({ tableName: "AiProviderKeys" })
class AiProviderKey extends Model<AiProviderKey> {
  @PrimaryKey
  @AutoIncrement
  @Column(DataType.INTEGER)
  id: number;

  @Column(DataType.STRING)
  provider: string;

  @Column(DataType.STRING)
  name: string;

  @Column(DataType.TEXT)
  apiKey: string;

  @Column(DataType.TEXT)
  models: string | null;

  @Column(DataType.DATE)
  lastSyncAt: Date | null;

  @Default(false)
  @Column(DataType.BOOLEAN)
  isDefault: boolean;

  @Default(true)
  @Column(DataType.BOOLEAN)
  active: boolean;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}

export default AiProviderKey;
