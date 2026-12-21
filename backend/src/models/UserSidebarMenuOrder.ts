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
  DataType
} from "sequelize-typescript";

import Company from "./Company";
import User from "./User";

// Ordem pessoal do menu lateral (lista de menuKeys arrastáveis, por usuário).
@Table({
  tableName: "user_sidebar_menu_orders"
})
class UserSidebarMenuOrder extends Model<UserSidebarMenuOrder> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @ForeignKey(() => Company)
  @Column({ field: "company_id" })
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @ForeignKey(() => User)
  @Column({ field: "user_id" })
  userId: number;

  @BelongsTo(() => User)
  user: User;

  @Column({ field: "menu_order", type: DataType.JSONB, defaultValue: [] })
  menuOrder: string[] | { version: 2; groups: Array<{ id: string; title: string; items: string[] }> };

  @CreatedAt
  @Column({ field: "created_at" })
  createdAt: Date;

  @UpdatedAt
  @Column({ field: "updated_at" })
  updatedAt: Date;
}

export default UserSidebarMenuOrder;
