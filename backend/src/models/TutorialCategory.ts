import { Table, Column, Model, PrimaryKey, AutoIncrement, ForeignKey, BelongsTo, AllowNull, Default, DataType, CreatedAt, UpdatedAt } from "sequelize-typescript";
import Company from "./Company";

@Table({ tableName: "tutorial_categories", underscored: true, timestamps: true })
class TutorialCategory extends Model<TutorialCategory> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @ForeignKey(() => Company) @AllowNull(false) @Column companyId: number;
  @BelongsTo(() => Company) company: Company;
  @AllowNull(false) @Column(DataType.STRING(120)) name: string;
  @AllowNull(true) @Column(DataType.STRING(500)) description: string;
  @Default(0) @AllowNull(false) @Column(DataType.INTEGER) sortOrder: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
export default TutorialCategory;
