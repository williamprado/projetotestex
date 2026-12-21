// @ts-nocheck
import { Sequelize } from "sequelize-typescript";
import User from "../models/User";
import Setting from "../models/Setting";
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import Whatsapp from "../models/Whatsapp";
import ContactCustomField from "../models/ContactCustomField";
import Message from "../models/Message";
import Queue from "../models/Queue";
import WhatsappQueue from "../models/WhatsappQueue";
import UserQueue from "../models/UserQueue";
import Company from "../models/Company";
import Plan from "../models/Plan";
import TicketNote from "../models/TicketNote";
import QuickMessage from "../models/QuickMessage";
import QuickReply from "../models/QuickReply";
import QuickReplyGroup from "../models/QuickReplyGroup";
import Help from "../models/Help";
import TicketTraking from "../models/TicketTraking";
import UserRating from "../models/UserRating";
import Schedule from "../models/Schedule";
import Tag from "../models/Tag";
import Negocio from "../models/Negocio";
import Produto from "../models/Produto";
import Ferramenta from "../models/Ferramenta";
import TicketTag from "../models/TicketTag";
import ContactList from "../models/ContactList";
import ContactListItem from "../models/ContactListItem";
import Campaign from "../models/Campaign";
import CampaignSetting from "../models/CampaignSetting";
import Baileys from "../models/Baileys";
import CampaignShipping from "../models/CampaignShipping";
import Announcement from "../models/Announcement";
import Chat from "../models/Chat";
import ChatUser from "../models/ChatUser";
import ChatMessage from "../models/ChatMessage";
import Chatbot from "../models/Chatbot";
import DialogChatBots from "../models/DialogChatBots";
import QueueIntegrations from "../models/QueueIntegrations";
import Invoices from "../models/Invoices";
import Fatura from "../models/Fatura";
import Subscriptions from "../models/Subscriptions";
import ApiUsages from "../models/ApiUsages";
import Files from "../models/Files";
import FilesOptions from "../models/FilesOptions";
import ContactTag from "../models/ContactTag";
import CompaniesSettings from "../models/CompaniesSettings";
import LogTicket from "../models/LogTicket";
import Prompt from "../models/Prompt";
import PromptToolSetting from "../models/PromptToolSetting";
import Partner from "../models/Partner";
import ContactWallet from "../models/ContactWallet";
import ScheduledMessages from "../models/ScheduledMessages";
import ScheduledMessagesEnvio from "../models/ScheduledMessagesEnvio";
import Versions from "../models/Versions";
import GoogleCalendarIntegration from "../models/GoogleCalendarIntegration";
import { FlowDefaultModel } from "../models/FlowDefault";
import { FlowBuilderModel } from "../models/FlowBuilder";
import { FlowAudioModel } from "../models/FlowAudio";
import { FlowCampaignModel } from "../models/FlowCampaign";
import FlowExecution from "../models/FlowExecution";
import { FlowImgModel } from "../models/FlowImg";
import { WebhookModel } from "../models/Webhook";
import MobileWebhook from "../models/MobileWebhook";
import TutorialVideo from "../models/TutorialVideo";
import TutorialCategory from "../models/TutorialCategory";
import TutorialProgress from "../models/TutorialProgress";
import SliderHome from "../models/SliderHome";
import Profissional from "../models/Profissional";
import Servico from "../models/Servico";
import MediaFolder from "../models/MediaFolder";
import MediaFile from "../models/MediaFile";
import Automation from "../models/Automation";
import AutomationAction from "../models/AutomationAction";
import AutomationLog from "../models/AutomationLog";
import AutomationExecution from "../models/AutomationExecution";
import StageAutomationExecutionLog from "../models/StageAutomationExecutionLog";
import CrmLead from "../models/CrmLead";
import LeadTag from "../models/LeadTag";
import CrmClient from "../models/CrmClient";
import CrmClientTag from "../models/CrmClientTag";
import FinanceiroFatura from "../models/FinanceiroFatura";
import FinanceiroNotaFiscal from "../models/FinanceiroNotaFiscal";
import FinanceiroContrato from "../models/FinanceiroContrato";
import FinanceiroPagamento from "../models/FinanceiroPagamento";
import CompanyPaymentSetting from "../models/CompanyPaymentSetting";
import AiCreditPackage from "../models/AiCreditPackage";
import AiCreditPurchase from "../models/AiCreditPurchase";
import AiCreditAdjustment from "../models/AiCreditAdjustment";
import AiProviderKey from "../models/AiProviderKey";
import AiFollowUpPolicy from "../models/AiFollowUpPolicy";
import AiFollowUpRun from "../models/AiFollowUpRun";
import AiFollowUpTask from "../models/AiFollowUpTask";
import AiSkill from "../models/AiSkill";
import AiSubagent from "../models/AiSubagent";
import SaasChargeDispatch from "../models/SaasChargeDispatch";
import CompanyChannelHubSetting from "../models/CompanyChannelHubSetting";
import ZernioWebhookEvent from "../models/ZernioWebhookEvent";
import LinkPreview from "../models/LinkPreview";
import AiCopilotSetting from "../models/AiCopilotSetting";
import AiRecoveryAttempt from "../models/AiRecoveryAttempt";
import CompanyProfile from "../models/CompanyProfile";
import CompanyKnowledgeSource from "../models/CompanyKnowledgeSource";
import CompanyKnowledgeEvaluationCase from "../models/CompanyKnowledgeEvaluationCase";
import SocialPost from "../models/SocialPost";
import SocialIdea from "../models/SocialIdea";
import CompanyIntegrationSetting from "../models/CompanyIntegrationSetting";
import CompanyIntegrationFieldMap from "../models/CompanyIntegrationFieldMap";
import CompanyApiKey from "../models/CompanyApiKey";
import CrmClientContact from "../models/CrmClientContact";
import ScheduledDispatcher from "../models/ScheduledDispatcher";
import ScheduledDispatchLog from "../models/ScheduledDispatchLog";
import Project from "../models/Project";
import ProjectService from "../models/ProjectService";
import ProjectProduct from "../models/ProjectProduct";
import ProjectUser from "../models/ProjectUser";
import ProjectTask from "../models/ProjectTask";
import ProjectTaskUser from "../models/ProjectTaskUser";
import UserSchedule from "../models/UserSchedule";
import UserScheduleUser from "../models/UserScheduleUser";
import Appointment from "../models/Appointment";
import UserService from "../models/UserService";
import UserGoogleCalendarIntegration from "../models/UserGoogleCalendarIntegration";
import GoogleCalendarScheduleCursor from "../models/GoogleCalendarScheduleCursor";
import FollowUp from "../models/FollowUp";
import CallRecord from "../models/CallRecord";
import CallRecording from "../models/CallRecording";
import CallProviderSetting from "../models/CallProviderSetting";
import GoogleSheetsToken from "../models/GoogleSheetsToken";
import UserDevice from "../models/UserDevice";
import ExternalApp from "../models/ExternalApp";
import IaWorkflow from "../models/IaWorkflow";
import FrontendError from "../models/FrontendError";
import BackendError from "../models/BackendError";
import SystemMetric from "../models/SystemMetric";
import BackendMetric from "../models/BackendMetric";
import SlowQuery from "../models/SlowQuery";
import SystemProcessMetric from "../models/SystemProcessMetric";
import Pipeline from "../models/Pipeline";
import PipelineStage from "../models/PipelineStage";
import Opportunity from "../models/Opportunity";
import OpportunityMovement from "../models/OpportunityMovement";
import OpportunityEvent from "../models/OpportunityEvent";
import SystemWebhook from "../models/SystemWebhook";
import WebhookDeliveryLog from "../models/WebhookDeliveryLog";
import OpportunityPrediction from "../models/OpportunityPrediction";
import AISuggestionFeedback from "../models/AISuggestionFeedback";
import PipelineTemplate from "../models/PipelineTemplate";
import LeadMessage from "../models/LeadMessage";
import LeadAttachment from "../models/LeadAttachment";
import TimerTask from "../models/TimerTask";
import TimerSession from "../models/TimerSession";
import SmtpSetting from "../models/SmtpSetting";
import SipSetting from "../models/SipSetting";
import SipDid from "../models/SipDid";
import SipExtension from "../models/SipExtension";
import SipDidRoute from "../models/SipDidRoute";
import SipChannelBinding from "../models/SipChannelBinding";
import SipCallLog from "../models/SipCallLog";
import VoiceCampaignCall from "../models/VoiceCampaignCall";
import VoiceCallMetric from "../models/VoiceCallMetric";
import VoiceToolExecution from "../models/VoiceToolExecution";
import WhatsappWarmup from "../models/WhatsappWarmup";
import WhatsappWarmupLog from "../models/WhatsappWarmupLog";
import WhatsappWarmupSession from "../models/WhatsappWarmupSession";
import WhatsappWarmupSessionLog from "../models/WhatsappWarmupSessionLog";
import FollowUpCampaign from "../models/FollowUpCampaign";
import FollowUpStage from "../models/FollowUpStage";
import FollowUpLog from "../models/FollowUpLog";
import FollowUpBoard from "../models/FollowUpBoard";
import TaskBoard from "../models/TaskBoard";
import TaskList from "../models/TaskList";
import Task from "../models/Task";
import TaskChecklist from "../models/TaskChecklist";
import TaskComment from "../models/TaskComment";
import GroupDirectory from "../models/GroupDirectory";
import GroupMember from "../models/GroupMember";
import GroupTemplate from "../models/GroupTemplate";
import GroupCampaign from "../models/GroupCampaign";
import GroupCampaignTarget from "../models/GroupCampaignTarget";
import GroupCampaignLog from "../models/GroupCampaignLog";
import GroupWebhookSetting from "../models/GroupWebhookSetting";
import ButtonCampaign from "../models/ButtonCampaign";
import ButtonCampaignShipping from "../models/ButtonCampaignShipping";
import OfficialTemplate from "../models/OfficialTemplate";
import OfficialCampaign from "../models/OfficialCampaign";
import OfficialCampaignShipping from "../models/OfficialCampaignShipping";
import SocialBoard from "../models/SocialBoard";
import SocialStage from "../models/SocialStage";
import SocialContent from "../models/SocialContent";
import MySiteBoardColumn from "../models/MySiteBoardColumn";
import MySiteBoardCard from "../models/MySiteBoardCard";
import MySiteBoardChecklistItem from "../models/MySiteBoardChecklistItem";
import MySiteBoardComment from "../models/MySiteBoardComment";
import MySiteBoardAttachment from "../models/MySiteBoardAttachment";
import GfProfile from "../models/GfProfile";
import GfCategoria from "../models/GfCategoria";
import GfReceita from "../models/GfReceita";
import GfDespesa from "../models/GfDespesa";
import GfTransacao from "../models/GfTransacao";
import GfDivida from "../models/GfDivida";
import GfCategoriaMeta from "../models/GfCategoriaMeta";
import GfMeta from "../models/GfMeta";
import GfCategoriaMercado from "../models/GfCategoriaMercado";
import GfItemMercado from "../models/GfItemMercado";
import GfOrcamentoMercado from "../models/GfOrcamentoMercado";
import GfVeiculo from "../models/GfVeiculo";
import GfTipoManutencao from "../models/GfTipoManutencao";
import GfManutencao from "../models/GfManutencao";
import GfIaConfiguracao from "../models/GfIaConfiguracao";
import GfIaUpload from "../models/GfIaUpload";
import GfIaAnalysisResult from "../models/GfIaAnalysisResult";
import Chip from "../models/Chip";
import ChipActivityLog from "../models/ChipActivityLog";
import AIUsageLog from "../models/AIUsageLog";
import AiCopilotConversation from "../models/AiCopilotConversation";
import AiCopilotFolder from "../models/AiCopilotFolder";
import AiCopilotMessage from "../models/AiCopilotMessage";
import AiCopilotRoutine from "../models/AiCopilotRoutine";
import AiCopilotChannel from "../models/AiCopilotChannel";
import AiCopilotAction from "../models/AiCopilotAction";
import AiCopilotMcpServer from "../models/AiCopilotMcpServer";
import AiCopilotWebhook from "../models/AiCopilotWebhook";
import AiCopilotWebhookDelivery from "../models/AiCopilotWebhookDelivery";
import AiComputerSession from "../models/AiComputerSession";
import LeadIntakeWebhook from "../models/LeadIntakeWebhook";
import LeadIntakeDelivery from "../models/LeadIntakeDelivery";
import PromptChannelBinding from "../models/PromptChannelBinding";
import AiExternalAgentConfig from "../models/AiExternalAgentConfig";
import AiExternalFollowUpConfig from "../models/AiExternalFollowUpConfig";
import AiExternalFollowUpLog from "../models/AiExternalFollowUpLog";
import AiExternalPromptVersion from "../models/AiExternalPromptVersion";
import AiExternalAgentEvent from "../models/AiExternalAgentEvent";
import AiExternalWebhook from "../models/AiExternalWebhook";
import AiExternalAppointment from "../models/AiExternalAppointment";
import AiExternalReminder from "../models/AiExternalReminder";
import Notification from "../models/Notification";
import CallSequence from "../models/CallSequence";
import CallSequenceTarget from "../models/CallSequenceTarget";
import Meeting from "../models/Meeting";
import Proposal from "../models/Proposal";
import UserWorkspacePreference from "../models/UserWorkspacePreference";
import CompanyWorkspaceMenuPreference from "../models/CompanyWorkspaceMenuPreference";
import UserSidebarMenuOrder from "../models/UserSidebarMenuOrder";
import CompanyLeadFieldSetting from "../models/CompanyLeadFieldSetting";
import CrmLeadCustomFieldValue from "../models/CrmLeadCustomFieldValue";
import InternalSyncPeer from "../models/InternalSyncPeer";
import InternalMessageSyncEvent from "../models/InternalMessageSyncEvent";
import InternalSyncRoute from "../models/InternalSyncRoute";
import InternalAgentMemory from "../models/InternalAgentMemory";
import InternalAgentConversationState from "../models/InternalAgentConversationState";
import PromptVersion from "../models/PromptVersion";
import AdTrackingIntegration from "../models/AdTrackingIntegration";
import AdTrackingMapping from "../models/AdTrackingMapping";
import AdTrackingEvent from "../models/AdTrackingEvent";
import MetaLeadIntegration from "../models/MetaLeadIntegration";
import MetaLead from "../models/MetaLead";
import { applyTenantIsolation } from "./tenantIsolation";
// eslint-disable-next-line
const dbConfig = require("../config/database");

const sequelize = new Sequelize({
  ...dbConfig,
  benchmark: true,
  logging: (sql: string, duration?: number | any) => {
    // Se a duração for maior que 500ms, registra como SlowQuery
    if (typeof duration === "number" && duration > 500) {
      const context =
        require("../libs/logContext").logContextStorage.getStore();

      let severity = "LOW";
      if (duration > 2000) severity = "CRITICAL";
      else if (duration > 1000) severity = "HIGH";

      // Fire and forget persistence
      SlowQuery.create({
        query: sql,
        duration: duration,
        severity,
        companyId: context?.companyId,
        route: context?.path // Nota: precisamos garantir que o path esteja no context
      }).catch(e => {
        // Evitar loop infinito se o erro for no próprio SlowQuery
        if (!sql.includes("SlowQueries")) {
          console.error("Erro ao registrar SlowQuery:", e);
        }
      });
    }
  }
});

const models = [
  Company,
  User,
  Contact,
  ContactTag,
  Ticket,
  Message,
  Whatsapp,
  ContactCustomField,
  Setting,
  Queue,
  WhatsappQueue,
  UserQueue,
  Plan,
  TicketNote,
  QuickMessage,
  QuickReply,
  QuickReplyGroup,
  Help,
  TicketTraking,
  UserRating,
  Schedule,
  Tag,
  Negocio,
  Produto,
  Ferramenta,
  TicketTag,
  ContactList,
  ContactListItem,
  Campaign,
  CampaignSetting,
  Baileys,
  CampaignShipping,
  Announcement,
  Chat,
  ChatUser,
  ChatMessage,
  Chatbot,
  DialogChatBots,
  QueueIntegrations,
  Invoices,
  Fatura,
  Subscriptions,
  ApiUsages,
  Files,
  FilesOptions,
  CompaniesSettings,
  LogTicket,
  Prompt,
  PromptToolSetting,
  AIUsageLog,
  AiCopilotConversation,
  AiCopilotFolder,
  AiCopilotMessage,
  AiCopilotRoutine,
  AiCopilotChannel,
  AiCopilotAction,
  AiCopilotMcpServer,
  AiCopilotWebhook,
  AiCopilotWebhookDelivery,
  AiComputerSession,
  LeadIntakeWebhook,
  LeadIntakeDelivery,
  PromptChannelBinding,
  AiExternalAgentConfig,
  AiExternalFollowUpConfig,
  AiExternalFollowUpLog,
  AiExternalPromptVersion,
  AiExternalAgentEvent,
  AiExternalWebhook,
  AiExternalAppointment,
  AiExternalReminder,
  Partner,
  ContactWallet,
  ScheduledMessages,
  ScheduledMessagesEnvio,
  Versions,
  FlowDefaultModel,
  FlowBuilderModel,
  FlowAudioModel,
  FlowCampaignModel,
  FlowImgModel,
  FlowExecution,
  WebhookModel,
  MobileWebhook,
  GoogleCalendarIntegration,
  TutorialVideo,
  TutorialCategory,
  TutorialProgress,
  SliderHome,
  Profissional,
  Servico,
  MediaFolder,
  MediaFile,
  Automation,
  AutomationAction,
  AutomationLog,
  AutomationExecution,
  StageAutomationExecutionLog,
  CrmLead,
  LeadTag,
  CrmClient,
  CrmClientTag,
  FinanceiroFatura,
  FinanceiroNotaFiscal,
  FinanceiroContrato,
  FinanceiroPagamento,
  CrmClientContact,
  CompanyPaymentSetting,
  AiCreditPackage,
  AiCreditPurchase,
  AiCreditAdjustment,
  AiProviderKey,
  AiFollowUpPolicy,
  AiFollowUpRun,
  AiFollowUpTask,
  AiSkill,
  AiSubagent,
  SaasChargeDispatch,
  CompanyChannelHubSetting,
  ZernioWebhookEvent,
  LinkPreview,
  AiCopilotSetting,
  AiRecoveryAttempt,
  CompanyProfile,
  CompanyKnowledgeSource,
  CompanyKnowledgeEvaluationCase,
  SocialPost,
  SocialIdea,
  CompanyIntegrationSetting,
  CompanyIntegrationFieldMap,
  CompanyApiKey,
  ScheduledDispatcher,
  ScheduledDispatchLog,
  Project,
  ProjectService,
  ProjectProduct,
  ProjectUser,
  ProjectTask,
  ProjectTaskUser,
  UserSchedule,
  UserScheduleUser,
  Appointment,
  UserService,
  UserGoogleCalendarIntegration,
  GoogleCalendarScheduleCursor,
  FollowUp,
  GoogleSheetsToken,
  UserDevice,
  CallRecord,
  CallRecording,
  CallProviderSetting,
  ExternalApp,
  IaWorkflow,
  FrontendError,
  BackendError,
  SystemMetric,
  BackendMetric,
  SlowQuery,
  SystemProcessMetric,
  PipelineTemplate,
  Pipeline,
  PipelineStage,
  Opportunity,
  OpportunityMovement,
  OpportunityEvent,
  SystemWebhook,
  WebhookDeliveryLog,
  OpportunityPrediction,
  AISuggestionFeedback,
  LeadMessage,
  LeadAttachment,
  SmtpSetting,
  SipSetting,
  SipDid,
  SipExtension,
  SipDidRoute,
  SipChannelBinding,
  SipCallLog,
  VoiceCampaignCall,
  VoiceCallMetric,
  VoiceToolExecution,
  TimerTask,
  TimerSession,
  WhatsappWarmup,
  WhatsappWarmupLog,
  WhatsappWarmupSession,
  WhatsappWarmupSessionLog,
  FollowUpCampaign,
  FollowUpStage,
  FollowUpLog,
  FollowUpBoard,
  TaskBoard,
  TaskList,
  Task,
  TaskChecklist,
  TaskComment,
  GroupDirectory,
  GroupMember,
  GroupTemplate,
  GroupCampaign,
  GroupCampaignTarget,
  GroupCampaignLog,
  GroupWebhookSetting,
  SocialBoard,
  SocialStage,
  SocialContent,
  MySiteBoardColumn,
  MySiteBoardCard,
  MySiteBoardChecklistItem,
  MySiteBoardComment,
  MySiteBoardAttachment,
  ButtonCampaign,
  ButtonCampaignShipping,
  OfficialTemplate,
  OfficialCampaign,
  OfficialCampaignShipping,
  CallSequence,
  CallSequenceTarget,
  GfProfile,
  GfCategoria,
  GfReceita,
  GfDespesa,
  GfTransacao,
  GfDivida,
  GfCategoriaMeta,
  GfMeta,
  GfCategoriaMercado,
  GfItemMercado,
  GfOrcamentoMercado,
  GfVeiculo,
  GfTipoManutencao,
  GfManutencao,
  GfIaConfiguracao,
  GfIaUpload,
  GfIaAnalysisResult,
  Chip,
  ChipActivityLog,
  Notification,
  Meeting,
  Proposal,
  UserWorkspacePreference,
  CompanyWorkspaceMenuPreference,
  UserSidebarMenuOrder,
  CompanyLeadFieldSetting,
  CrmLeadCustomFieldValue,
  InternalSyncPeer,
  InternalMessageSyncEvent,
  InternalSyncRoute,
  InternalAgentMemory,
  InternalAgentConversationState,
  PromptVersion,
  AdTrackingIntegration,
  AdTrackingMapping,
  AdTrackingEvent,
  MetaLeadIntegration,
  MetaLead
];

sequelize.addModels(models);
applyTenantIsolation(sequelize);

// Hack p/ corrigir problema crônico de migration não rodada em prod:
sequelize
  .query('ALTER TABLE "Opportunities" ALTER COLUMN "contactId" DROP NOT NULL;')
  .catch(e =>
    console.log("Hack contactId executado (ou ignorado se já estava ok).")
  );

export default sequelize;
