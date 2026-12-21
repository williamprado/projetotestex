import {
    DataType,
    Table,
    Column,
    CreatedAt,
    UpdatedAt,
    Model,
    PrimaryKey,
    AutoIncrement,
    ForeignKey,
    BelongsTo,
    AllowNull,
    HasMany,
    Unique
} from "sequelize-typescript";
import Company from "./Company";

@Table({ tableName: "Invoices" })
class Invoices extends Model<Invoices> {
    @PrimaryKey
    @AutoIncrement
    @Column
    id: number;

    @ForeignKey(() => Company)
    @Column
    companyId: number;

    @BelongsTo(() => Company)
    company: Company;

    @Column
    dueDate: string;

    @Column
    detail: string;

    @Column
    status: string;

    @Column
    value: number;

    @Column
    users: number;
  
    @Column
    connections: number;
  
    @Column
    queues: number;
  
    @Column
    useWhatsapp: boolean;   
  
    @Column
    useFacebook: boolean;   
  
    @Column
    useInstagram: boolean;   
    
    @Column
    useCampaigns: boolean;   
  
    @Column
    useSchedules: boolean;   
  
    @Column
    useInternalChat: boolean;   
    
    @Column
    useExternalApi: boolean;   

    @CreatedAt
    createdAt: Date;

    @UpdatedAt
    updatedAt: Date;

    @Column
    linkInvoice: string;

    // Cobrança gerada no gateway (Meu Plano): provedor, link, id externo,
    // Pix (QR + copia e cola) e histórico de gerações/pagamento.
    @Column
    paymentProvider: string;

    @Column(DataType.TEXT)
    paymentLink: string;

    @Column(DataType.TEXT)
    paymentExternalId: string;

    @Column(DataType.JSONB)
    paymentMeta: any;

    @Column
    paidAt: Date;

    @Column
    txid: string;

    @Column
    stripe_id: string;
}

export default Invoices;
