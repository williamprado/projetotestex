import { Table, Column, Model, PrimaryKey, AutoIncrement, ForeignKey, BelongsTo, AllowNull, DataType, CreatedAt, UpdatedAt } from "sequelize-typescript";
import Company from "./Company";
import User from "./User";
import TutorialVideo from "./TutorialVideo";

@Table({ tableName: "tutorial_progress", underscored: true, timestamps: true })
class TutorialProgress extends Model<TutorialProgress> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @ForeignKey(() => Company) @AllowNull(false) @Column companyId: number;
  @BelongsTo(() => Company) company: Company;
  @ForeignKey(() => User) @AllowNull(false) @Column userId: number;
  @BelongsTo(() => User) user: User;
  @ForeignKey(() => TutorialVideo) @AllowNull(false) @Column tutorialVideoId: number;
  @BelongsTo(() => TutorialVideo) tutorialVideo: TutorialVideo;
  @AllowNull(false) @Column(DataType.DATE) completedAt: Date;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
export default TutorialProgress;
