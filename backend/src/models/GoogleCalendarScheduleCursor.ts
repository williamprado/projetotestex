import { AllowNull, AutoIncrement, Column, CreatedAt, DataType, Default, Model, PrimaryKey, Table, UpdatedAt } from "sequelize-typescript";

// A cursor belongs to one schedule and the specific integration/calendar it
// was created for. Relinks must invalidate it before it can be used again.
@Table({ tableName: "GoogleCalendarScheduleCursors" })
class GoogleCalendarScheduleCursor extends Model<GoogleCalendarScheduleCursor> {
  @PrimaryKey @AutoIncrement @Column(DataType.INTEGER) id: number;
  @AllowNull(false) @Column(DataType.INTEGER) companyId: number;
  @AllowNull(false) @Column(DataType.INTEGER) scheduleId: number;
  @AllowNull(false) @Column(DataType.INTEGER) integrationId: number;
  @AllowNull(false) @Column(DataType.TEXT) calendarId: string;
  @Column(DataType.TEXT) syncToken: string | null;
  @Column(DataType.DATE) lastSyncAt: Date | null;
  @Default(0) @AllowNull(false) @Column(DataType.INTEGER) revision: number;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}

export default GoogleCalendarScheduleCursor;
