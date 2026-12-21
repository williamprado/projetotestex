import { AllowNull, BelongsTo, Column, CreatedAt, DataType, ForeignKey, Model, PrimaryKey, AutoIncrement, Table, UpdatedAt } from "sequelize-typescript";
import Campaign from "./Campaign";
import Company from "./Company";
import Contact from "./Contact";
import ContactListItem from "./ContactListItem";
import SipCallLog from "./SipCallLog";

@Table({ tableName: "VoiceCampaignCalls" })
class VoiceCampaignCall extends Model<VoiceCampaignCall> {
  @PrimaryKey @AutoIncrement @Column id: number;
  @ForeignKey(() => Company) @AllowNull(false) @Column companyId: number;
  @BelongsTo(() => Company) company: Company;
  @ForeignKey(() => Campaign) @AllowNull(false) @Column campaignId: number;
  @BelongsTo(() => Campaign) campaign: Campaign;
  @ForeignKey(() => ContactListItem) @AllowNull(false) @Column contactListItemId: number;
  @BelongsTo(() => ContactListItem) contactListItem: ContactListItem;
  @ForeignKey(() => Contact) @Column contactId: number;
  @BelongsTo(() => Contact) contact: Contact;
  @ForeignKey(() => SipCallLog) @Column sipCallLogId: number;
  @BelongsTo(() => SipCallLog) sipCallLog: SipCallLog;
  @Column(DataType.STRING(32)) status: string;
  @Column attempt: number;
  @AllowNull(false) @Column(DataType.STRING(160)) idempotencyKey: string;
  @Column(DataType.DATE) nextAttemptAt: Date;
  @Column(DataType.STRING(64)) lastErrorCode: string;
  @Column providerCallId: string;
  @Column(DataType.JSONB) result: Record<string, any>;
  @CreatedAt createdAt: Date;
  @UpdatedAt updatedAt: Date;
}
export default VoiceCampaignCall;
