import {
  Table,
  Column,
  CreatedAt,
  UpdatedAt,
  Model,
  PrimaryKey,
  AutoIncrement,
  DataType,
  BelongsTo,
  ForeignKey,
  Default
} from "sequelize-typescript";
import Company from "./Company";
import UserSchedule from "./UserSchedule";
import Servico from "./Servico";
import CrmClient from "./CrmClient";
import Contact from "./Contact";
import User from "./User";

@Table({ tableName: "appointments" })
class Appointment extends Model<Appointment> {
  @PrimaryKey
  @AutoIncrement
  @Column
  id: number;

  @Column(DataType.STRING(200))
  title: string;

  @Column(DataType.TEXT)
  description: string;

  @Column({ field: "start_datetime", type: DataType.DATE })
  startDatetime: Date;

  @Default(60)
  @Column({ field: "duration_minutes" })
  durationMinutes: number;

  @Default("scheduled")
  @Column(DataType.STRING(20))
  status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";

  @Column({ field: "google_event_id", allowNull: true })
  googleEventId: string;

  @Column({ field: "google_meet_link", type: DataType.TEXT, allowNull: true })
  googleMeetLink: string;

  @Column({ field: "organizer_email", allowNull: true })
  organizerEmail: string;

  @Column({ field: "organizer_name", allowNull: true })
  organizerName: string;

  @Column({ field: "participants", type: DataType.JSONB, allowNull: true })
  participants: string[];

  @Column({ field: "source", allowNull: true })
  source: string;

  @Column({ field: "voice_agent_id", allowNull: true })
  voiceAgentId: number;

  @Column({ field: "voice_call_id", allowNull: true })
  voiceCallId: number;

  @Column({ field: "idempotency_key", allowNull: true })
  idempotencyKey: string;

  @ForeignKey(() => UserSchedule)
  @Column({ field: "schedule_id" })
  scheduleId: number;

  @BelongsTo(() => UserSchedule)
  schedule: UserSchedule;

  @ForeignKey(() => Servico)
  @Column({ field: "service_id" })
  serviceId: number;

  @BelongsTo(() => Servico)
  service: Servico;

  @ForeignKey(() => CrmClient)
  @Column({ field: "client_id" })
  clientId: number;

  @BelongsTo(() => CrmClient)
  client: CrmClient;

  @ForeignKey(() => Contact)
  @Column({ field: "contact_id" })
  contactId: number;

  @BelongsTo(() => Contact)
  contact: Contact;

  @Column({ field: "lead_name", type: DataType.STRING(200), allowNull: true })
  leadName: string;

  @Column({ field: "lead_phone", type: DataType.STRING(50), allowNull: true })
  leadPhone: string;

  @Column({ field: "participant_emails", type: DataType.JSONB, allowNull: true })
  participantEmails: string[];

  @Column({ field: "meeting_link", type: DataType.TEXT, allowNull: true })
  meetingLink: string;

  @Column({ field: "operational_note", type: DataType.TEXT, allowNull: true })
  operationalNote: string;

  @ForeignKey(() => User)
  @Column({ field: "created_by_user_id", allowNull: true })
  createdByUserId: number;

  @BelongsTo(() => User, { foreignKey: "created_by_user_id", as: "createdByUser" })
  createdByUser: User;

  @ForeignKey(() => Company)
  @Column({ field: "company_id" })
  companyId: number;

  @BelongsTo(() => Company)
  company: Company;

  @CreatedAt
  @Column({ field: "created_at" })
  createdAt: Date;

  @UpdatedAt
  @Column({ field: "updated_at" })
  updatedAt: Date;
}

export default Appointment;
