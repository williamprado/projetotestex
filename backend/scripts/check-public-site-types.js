/* Focused type check. Real external types; unrelated legacy modules are isolated, not compiled. */
const fs = require("fs"),
  nativePath = require("path"),
  ts = require("../node_modules/typescript");
const root = nativePath.resolve(__dirname, "..").replace(/\\/g, "/");
const path = {
  ...nativePath,
  resolve: (...args) => nativePath.resolve(...args).replace(/\\/g, "/")
};
const serviceFiles = fs
  .readdirSync(root + "/src/services/PublicSiteServices")
  .filter(f => f.endsWith(".ts"))
  .map(f => "services/PublicSiteServices/" + f);
const block = process.argv[2] || "services";
const groups = {
  saasAdmin: ["controllers/CompanyController.ts", "controllers/InvoicesController.ts", "controllers/SaasBillingController.ts", "controllers/SaasPlanAdminController.ts", "routes/saasAdminRoutes.ts", "routes/invoicesRoutes.ts", "middleware/isAuth.ts", "services/UserServices/AuthUserService.ts", "services/CompanyService/CompanyUpdatePolicy.ts", "services/CompanyService/UpdateCompanyService.ts", "services/CompanyService/ShowPlanCompanyService.ts", "services/SaasBillingService/CompanyBillingState.ts", "services/SaasBillingService/SaasAdminPolicy.ts", "services/SaasBillingService/EnsureInvoiceLadderService.ts", "services/SaasBillingService/InvoiceChargeClaim.ts", "services/PaymentGatewayService/confirmSaasInvoicePaid.ts"],
  saasIntro: ["models/Plan.ts", "models/Company.ts", "services/PlanService/IntroductoryPrice.ts", "services/PlanService/CreatePlanService.ts", "services/PlanService/UpdatePlanService.ts", "services/PlanService/ListPublicPlansSimpleService.ts", "services/CompanyService/CreateCompanyService.ts", "services/CompanyService/UpdateCompanyService.ts", "services/SaasBillingService/EnsureInvoiceLadderService.ts", "services/SaasBillingService/InvoiceChargeClaim.ts", "services/SaasBillingService/CreateInvoiceChargeService.ts", "database/migrations/20261027190000-saas-first-month-offer.ts", "controllers/PlanController.ts"],
  publicPlanSignup: [...serviceFiles, "controllers/UserController.ts"],
  contactAvatar: ["helpers/contactPictureUrl.ts", "models/Contact.ts", "services/ContactServices/RefreshContactProfilePicService.ts", "services/ChannelHubService/ProcessZernioWebhookEvent.ts"],
  supportWidget: ["controllers/WhatsAppController.ts", "services/SupportChannelServices/SupportChannelService.ts", "services/SupportChannelServices/SupportChannelLifecycle.ts", "services/WhatsappService/ListWhatsAppsService.ts", "services/WhatsappService/ListAllWhatsAppService.ts", "services/WhatsappService/ListFilterWhatsAppsService.ts", "routes/supportChannelRoutes.ts", "database/migrations/20261020000001-support-widget.ts", "database/migrations/20261020190000-publish-system-support-widget.ts", "database/migrations/20261020210000-central-support-widget-config.ts", "services/TicketServices/FindOrCreateTicketService.ts", "controllers/MessageController.ts"],
  groupAvatar: ["services/GroupManagementServices/GroupAvatarService.ts", "controllers/GroupAvatarController.ts", "routes/groupManagementRoutes.ts", "services/whatsapp/providers/BaseProvider.ts", "services/whatsapp/providers/WaCallsProvider.ts", "services/whatsapp/providers/WhatsMeowProvider.ts", "services/whatsapp/providers/GroupProviderType.ts"],
  groupIngress: ["helpers/groupProtocolMessage.ts", "services/CallProviderServices/WaCallsGroupMessageService.ts", "services/WhatsmeowServices/HandleWhatsmeowEventService.ts"],
  groupBot: ["services/GroupManagementServices/GroupControlBotService.ts", "services/GroupManagementServices/GroupBotOptions.ts", "services/GroupManagementServices/GroupBotAiService.ts", "services/GroupManagementServices/GroupBotToolsService.ts", "services/GroupManagementServices/GroupBotModerationService.ts", "services/GroupManagementServices/GroupBotParticipantService.ts", "services/whatsapp/providers/GroupProviderType.ts", "controllers/GroupControlBotController.ts", "database/migrations/20261020160000-group-bot-options.ts"],
  groupLifecycle: ["services/GroupManagementServices/GroupLifecycleService.ts", "controllers/GroupLifecycleController.ts", "routes/groupManagementRoutes.ts", "services/whatsapp/providers/BaseProvider.ts", "services/whatsapp/providers/WaCallsProvider.ts", "services/whatsapp/providers/WhatsMeowProvider.ts", "services/whatsapp/providers/ProviderFactory.ts", "services/whatsapp/providers/GroupProviderType.ts"],
  voiceContext: ["services/VoiceAgentService/VoiceContextService.ts", "services/VoiceAgentService/InternalVoiceAgentService.ts", "services/AiExternalAgentServices/SystemPromptAiService.ts", "controllers/VoiceAgentManagementController.ts"],
  aiPolicy: ["services/PromptToolSettingService/ToolPolicy.ts", "services/IntegrationsServices/AiToolCatalog.ts", "services/PromptToolSettingService/ListPromptToolSettingsService.ts", "services/PromptToolSettingService/SavePromptToolSettingsService.ts", "services/PromptToolSettingService/ToolPolicyImpactService.ts", "services/PromptServices/CreatePromptService.ts", "services/PromptServices/UpdatePromptService.ts", "services/PromptServices/DuplicatePromptService.ts", "models/Prompt.ts", "models/PromptToolSetting.ts"],
  aiAgentApi: ["controllers/PromptController.ts", "controllers/VoiceAgentManagementController.ts", "middleware/requireAgentManager.ts", "routes/promptRouter.ts", "routes/voiceAgentManagementRoutes.ts", "routes/aiExternalAgentRoutes.ts", "routes/aiExternalRagRoutes.ts", "services/PromptChannelBindingServices/SavePromptChannelBindingService.ts", "services/PromptChannelBindingServices/SavePromptChannelBindingsService.ts", "models/PromptChannelBinding.ts"],
  voiceAgentRouting: ["services/VoiceAgentService/FindVoiceAgentService.ts", "services/VoiceAgentService/CreateInboundVoiceCallService.ts", "services/VoiceAgentService/OriginateVoiceCallService.ts", "services/VoiceAgentService/ResolveVoiceMediaSessionService.ts", "services/AppointmentServices/VoiceAppointmentService.ts", "services/SyncSipSettingDidsService.ts", "controllers/SipDidRouteController.ts", "controllers/VoiceCampaignController.ts", "models/Prompt.ts"],
  aiSecurity: ["helpers/publicKnowledgeRequest.ts", "helpers/companyKnowledgePath.ts", "middleware/requireAgentManager.ts", "middleware/isAuth.ts", "services/TicketServices/CanJoinTicketRoomService.ts", "services/AiCreditService/LockedCreditService.ts", "services/AiCreditService/AiCreditService.ts"],
  aiKnowledge: ["helpers/publicKnowledgeRequest.ts", "helpers/companyKnowledgePath.ts", "services/KnowledgeBaseService/KnowledgeBaseProcessor.ts", "services/AiExternalRagServices/AiExternalRagServices.ts", "services/PromptServices/TestPromptService.ts"],
  groupRetention: ["models/Contact.ts", "models/CrmLead.ts", "models/GroupCampaign.ts", "services/GroupManagementServices/GroupRetentionService.ts", "controllers/GroupRetentionController.ts", "controllers/GroupManagementController.ts", "routes/groupManagementRoutes.ts", "database/migrations/20261017160000-group-data-retention.ts"],
  groupControl: ["models/Contact.ts", "models/CrmLead.ts", "services/GroupManagementServices/GroupLibraryService.ts", "services/GroupManagementServices/GroupControlBotService.ts", "controllers/GroupControlBotController.ts", "controllers/GroupManagementController.ts", "routes/groupManagementRoutes.ts", "database/migrations/20261017120000-group-control-bot.ts"],
  mcp: ["services/CompanyMcpService/Schema.ts", "services/CompanyMcpService/CopilotBridge.ts", "services/CompanyMcpService/Reports.ts", "services/CompanyMcpService/Store.ts", "services/CompanyMcpService/Tools.ts", "services/CompanyMcpService/Protocol.ts", "services/CompanyMcpService/OAuth.ts", "routes/companyMcpRoutes.ts", "context.ts"],
  mcpCopilot: ["models/AiCopilotAction.ts","services/AiCopilotService/AiCopilotTools.ts", "services/AiCopilotService/AiCopilotActionService.ts", "services/CompanyMcpService/CopilotBridge.ts", "services/CompanyMcpService/Schema.ts"],
  mcpMenu: ["models/UserSidebarMenuOrder.ts", "models/CompanyWorkspaceMenuPreference.ts","constants/workspaceMenuOptions.ts", "services/WorkspaceMenuPreferenceService.ts"],
  mcpMigration: ["database/migrations/20261011120000-company-mcp-server.ts"],
  mcpApp: ["app.ts", "services/CompanyMcpService/Store.ts"],
  mcpContracts: ["services/CompanyMcpService/Tools.ts", "services/CrmLeadService/CreateCrmLeadService.ts", "services/CrmLeadService/UpdateCrmLeadService.ts", "services/OpportunityServices/MoveOpportunityService.ts", "controllers/TaskController.ts"],
  services: serviceFiles,
  api: [...serviceFiles, "controllers/PublicSiteController.ts", "controllers/SettingController.ts", "routes/publicSiteRoutes.ts"],
  migration: ["database/migrations/20261010120000-create-public-sites.ts"],
  routing: ["routes/index.ts", "routes/publicSiteRoutes.ts"],
  quickReplies: ["services/QuickReplyService/Organization.ts", "controllers/QuickReplyController.ts", "controllers/QuickReplyGroupController.ts", "routes/quickReplyRoutes.ts", "routes/quickReplyGroupRoutes.ts", "models/QuickReply.ts", "services/CompanyService/DeleteCompanyService.ts", "database/migrations/20261010143000-quick-reply-funnel-stages.ts"]
};
groups.saasAdmin.push("services/SaasBillingService/CancelAsaasInvoicePayment.ts", "services/SettingServices/UpdateOneSettingService.ts", "services/SettingServices/UpdateSettingService.ts", "middleware/isAuthCompany.ts", "services/SaasBillingService/ReadSubscriptionState.ts", "services/SaasBillingService/SubscriptionStateEvents.ts", "services/SaasBillingService/SuspendOverdueCompanyService.ts", "constants/workspaceMenuOptions.ts");
groups.setupGuide = ["models/TutorialVideo.ts", "models/TutorialCategory.ts", "models/TutorialProgress.ts", "controllers/TutorialVideoController.ts", "routes/tutorialVideoRoutes.ts", "services/TutorialVideoServices/GuidePolicy.ts", "services/TutorialVideoServices/CreateTutorialVideoService.ts", "services/TutorialVideoServices/UpdateTutorialVideoService.ts", "services/TutorialVideoServices/ListTutorialVideosService.ts", "services/TutorialVideoServices/ShowTutorialVideoService.ts", "services/TutorialVideoServices/DeleteTutorialVideoService.ts", "middleware/requireCompanyProfileManager.ts", "routes/companyProfileRoutes.ts", "database/migrations/20261031100000-setup-guide-tutorials.ts"];
groups.agentReliability = ["helpers/extractPdfText.ts", "helpers/companyKnowledgePath.ts", "services/AIProviderService/AiSpeechService.ts", "services/AIProviderService/speech/normalizeSpeechMp3.ts", "services/AIProviderService/speech/types.ts", "services/AiExternalRagServices/AiExternalRagServices.ts", "services/KnowledgeBaseService/KnowledgeBaseProcessor.ts", "services/IntegrationsServices/AiPromptTooling.ts", "services/IntegrationsServices/AiToolCatalog.ts", "services/IntegrationsServices/OpenAiService.ts"];
  groups.agentSharedActions = ["services/AgentActionService/BuildAgentActionInstructions.ts", "services/AgentActionService/ExecuteAgentActionService.ts", "services/AgentActionService/ExecuteAgentCrmActionService.ts", "services/AgentActionService/ListAgentProfessionalsService.ts", "services/IntegrationsServices/OpenAiTools.ts", "services/ChannelHubService/HubPromptAgentService.ts", "services/AppointmentServices/CreateAppointmentService.ts", "services/AppointmentServices/VoiceAppointmentService.ts", "services/VoiceAgentService/ExecuteVoiceActionsService.ts", "services/VoiceAgentService/VoiceActionIdempotency.ts", "services/VoiceAgentService/VoiceContextService.ts"];
groups.agentTestMedia = ["controllers/PromptController.ts", "routes/promptRouter.ts", "services/PromptServices/TestPromptService.ts", "services/PromptServices/AgentTestToolSimulation.ts", "services/PromptServices/PrepareAgentTestAttachment.ts", "services/AIProviderService/AiMediaService.ts"];
if (!groups[block]) throw new Error("Choose services, api, migration, routing or quickReplies");
if (block === "groupBot") groups[block].push("helpers/groupProtocolMessage.ts");
const selected = groups[block].map(f => path.resolve(root, "src", f));
selected.push(
  path.resolve(root, "src/errors/AppError.ts"),
  path.resolve(root, "src/helpers/normalizeSafeUrl.ts"),
  path.resolve(root, "src/helpers/isSafeWebhookUrl.ts"),
  path.resolve(root, "src/@types/express.d.ts")
);
const options = {
  target: ts.ScriptTarget.ES2020,
  module: ts.ModuleKind.CommonJS,
  strict: false,
  esModuleInterop: true,
  skipLibCheck: true,
  noEmit: true,
  experimentalDecorators: true,
  types: ["node", "express", "multer"],
  typeRoots: [root + "/node_modules/@types"]
};
const host = ts.createCompilerHost(options),
  stubs = new Map();
function stub(target) {
  if (stubs.has(target)) return;
  const actual = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  const names = [
    ...actual.matchAll(
      /export\s+(?:async\s+)?(?:const|function|class|interface|type|enum)\s+(\w+)/g
    )
  ].map(m => m[1]);
  const source = target.includes("/models/")
    ? "import {Model} from 'sequelize-typescript'; declare class Default extends Model<Default> {[key:string]:any; static findOne:any; static findAll:any; static findByPk:any; static findOrCreate:any; static findAndCountAll:any;} export default Default;"
    : target.endsWith("/database/index.ts")
      ? "import {Sequelize} from 'sequelize-typescript'; declare const value:Sequelize; export default value;"
      : "declare const value:any; export default value;";
  stubs.set(
    target,
    source + names.map(n => `export type ${n}=any; export declare const ${n}:any;`).join("\n")
  );
}
const originalGet = host.getSourceFile;
host.getSourceFile = (f, language, ...rest) =>
  stubs.has(f)
    ? ts.createSourceFile(f, stubs.get(f), language, true)
    : originalGet(f, language, ...rest);
host.resolveModuleNames = (names, containing) =>
  names.map(name => {
    const resolved = ts.resolveModuleName(name, containing, options, host).resolvedModule;
    if (
      resolved &&
      name.startsWith(".") &&
      resolved.resolvedFileName.replace(/\\/g, "/").startsWith(root + "/src/") &&
      !selected.includes(resolved.resolvedFileName.replace(/\\/g, "/"))
    ) {
      resolved.resolvedFileName = resolved.resolvedFileName.replace(/\\/g, "/");
      stub(resolved.resolvedFileName);
    }
    return resolved;
  });
const program = ts.createProgram(selected, options, host),
  errors = ts
    .getPreEmitDiagnostics(program)
    .filter(d => d.category === ts.DiagnosticCategory.Error);
for (const e of errors) {
  const pos = e.file && e.file.getLineAndCharacterOfPosition(e.start || 0);
  console.error(
    `${e.file?.fileName || "config"}:${pos ? pos.line + 1 : ""} ${ts.flattenDiagnosticMessageText(
      e.messageText,
      " "
    )}`
  );
}
console.log(`Focused public-site types ${block}: ${errors.length} errors`);
if (errors.length) process.exitCode = 1;
