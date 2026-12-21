import InternalSupport from "../components/InternalSupport";
import { SupportWidgetProvider } from "../context/SupportWidgetContext";
import React, { Suspense, useEffect, useState } from "react";
import { BrowserRouter, Switch, Redirect } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import Cadastro from "../pages/Cadastro";
import BemVindo from "../pages/BemVindo";
import Login from "../pages/Login";
import MobileLogin from "../pages/MobileLogin";
import LandingGate from "../pages/SalesLanding/LandingGate";
import ConversionPage from "../pages/ConversionPage";
import PublicHelp from "../pages/PublicHelp";
import McpAuthorize from "../pages/McpAuthorize";
import SupportWidget from "../pages/SupportWidget";
import HubCallback from "../pages/HubCallback";
import PublicApiDocs from "../pages/PublicApiDocs";
import { AuthProvider } from "../context/Auth/AuthContext";
import { PlanPermissionsProvider } from "../context/PlanPermissionsContext";
import { SocketProvider } from "../context/SocketContext";
import { TicketsContextProvider } from "../context/Tickets/TicketsContext";
import { WhatsAppsProvider } from "../context/WhatsApp/WhatsAppsContext";
import { WebphoneProvider } from "../context/WebphoneContext";
import { WorkspacePreferencesProvider } from "../context/WorkspacePreferencesContext";
import Route from "./Route";
import ForgetPassword from "../pages/ForgetPassWord/";
import PropostaPublica from "../pages/PropostaPublica";
import FeatureDetailPage from "../pages/landingpage/FeatureDetailPage";
import TermsOfService from "../pages/landingpage/TermsOfService";
import UsagePolicy from "../pages/landingpage/UsagePolicy";
import PrivacyPolicy from "../pages/landingpage/PrivacyPolicy";
import PublicCheckout from "../pages/PublicCheckout";
import { QueueSelectedProvider } from "../context/QueuesSelected/QueuesSelectedContext";
import NotificationToast from "../components/NotificationToast";
import { embeddedLinks } from "../config/embedded_links";
import RoutePrefetcher from "../components/RoutePrefetcher";
import RouteLoadingFallback from "../components/RouteLoadingFallback";
import { registerRouteLoader } from "./preloadRegistry";

// React.lazy + registro no preloadRegistry: a mesma funcao de import usada
// para renderizar a rota tambem serve para baixar o chunk em segundo plano.
const lazyRoute = (loader, options) => {
  registerRouteLoader(loader, options);
  return React.lazy(loader);
};

const LoggedInLayout = lazyRoute(() => import("../layout"), { priority: true });
const Dashboard = lazyRoute(() => import("../pages/Painel"));
const TicketResponsiveContainer = lazyRoute(() => import("../pages/TicketResponsiveContainer"));

const Canais = lazyRoute(() => import("../pages/Canais"));
const SettingsCustom = lazyRoute(() => import("../pages/SettingsCustom"));
const Financeiro = lazyRoute(() => import("../pages/Financeiro"));
const AiCreditStore = lazyRoute(() => import("../pages/AiCreditStore"));
const AiCreditStoreAdmin = lazyRoute(() => import("../pages/AiCreditStoreAdmin"));
const SaasAdmin = lazyRoute(() => import("../pages/SaasAdmin"));

const SalesLandingAdmin = lazyRoute(() => import("../pages/SalesLandingAdmin"));
const SiteAdmin = lazyRoute(() => import("../pages/SiteAdmin"));
const SupportAdmin = lazyRoute(() => import("../pages/SiteAdmin").then(module => ({ default: module.SupportAdmin })));

const CompanyMcp = lazyRoute(() => import("../pages/CompanyMcp"));
const SupportChannels = lazyRoute(() => import("../pages/SupportChannels"));

const GlobalWebhook = lazyRoute(() => import("../pages/GlobalWebhook"));
const ApiChannelHub = lazyRoute(() => import("../pages/ApiChannelHub"));

const Users = lazyRoute(() => import("../pages/Users"));
const Contatos = lazyRoute(() => import("../pages/Contatos"));
const ContactImportPage = lazyRoute(() => import("../pages/Contatos/import"));
const ChatMoments = lazyRoute(() => import("../pages/Moments"));
const Departamentos = lazyRoute(() => import("../pages/Departamentos"));
const Etiquetas = lazyRoute(() => import("../pages/Etiquetas"));
const DocumentacaoPage = lazyRoute(() => import("../pages/Documentacao"));
const ApiClientesPage = lazyRoute(() => import("../pages/api-clientes"));
const ApiMensagensPage = lazyRoute(() => import("../pages/api-mensagens"));
const ApiContatosPage = lazyRoute(() => import("../pages/api-contatos"));
const ApiTagsPage = lazyRoute(() => import("../pages/api-tags"));
const ApiProdutosPage = lazyRoute(() => import("../pages/api-produtos"));
const ApiServicosPage = lazyRoute(() => import("../pages/api-servicos"));
const ApiUsuariosPage = lazyRoute(() => import("../pages/api-usuarios"));
const ApiFilasPage = lazyRoute(() => import("../pages/api-filas"));
const ApiNegociosPage = lazyRoute(() => import("../pages/api-negocios"));
const ApiTagsKanbanPage = lazyRoute(() => import("../pages/api-tags-kanban"));
const ApiProjetosPage = lazyRoute(() => import("../pages/api-projetos"));
const ApiTarefasPage = lazyRoute(() => import("../pages/api-tarefas"));
const ApiTicketsPage = lazyRoute(() => import("../pages/api-tickets"));
const ApiConexoesPage = lazyRoute(() => import("../pages/api-conexoes"));
const ApiFaturasPage = lazyRoute(() => import("../pages/api-faturas"));
const ApiCrmLeadsPage = lazyRoute(() => import("../pages/api-crm-leads"));
const ApiPipelinePage = lazyRoute(() => import("../pages/api-pipeline"));
const ApiPresencePage = lazyRoute(() => import("../pages/api-presence"));
const ApiAgendaPage = lazyRoute(() => import("../pages/api-agenda"));
const ApiGrupoPage = lazyRoute(() => import("../pages/api-grupo"));

const SetupGuide = lazyRoute(() => import("../pages/SetupGuide"));
const ContactLists = lazyRoute(() => import("../pages/ContactLists"));
const ContactListItems = lazyRoute(() => import("../pages/ContactListItems"));
const Companies = lazyRoute(() => import("../pages/Companies"));
const QuickMessages = lazyRoute(() => import("../pages/QuickMessages"));

const Schedules = lazyRoute(() => import("../pages/Lembretes"));
const Campanhas = lazyRoute(() => import("../pages/Campanhas"));
const CampaignsConfig = lazyRoute(() => import("../pages/CampaignsConfig"));
const CampaignReport = lazyRoute(() => import("../pages/CampaignReport"));
const Annoucements = lazyRoute(() => import("../pages/Annoucements"));
const Faturas = lazyRoute(() => import("../pages/Faturas"));
const GestorFinancasIA = lazyRoute(() => import("../pages/GestorFinancasIA"));
const Chat = lazyRoute(() => import("../pages/Chat"));
const Agentes = lazyRoute(() => import("../pages/Agentes"));

const AllConnections = lazyRoute(() => import("../pages/AllConnections"));
const Reports = lazyRoute(() => import("../pages/Relatorios"));
const FlowBuilderConfig = lazyRoute(() => import("../pages/FlowBuilderConfig").then(module => ({ default: module.FlowBuilderConfig })));
const FlowBuilder = lazyRoute(() => import("../pages/FlowBuilder"));
const FlowDefault = lazyRoute(() => import("../pages/FlowDefault"));
const CampaignsPhrase = lazyRoute(() => import("../pages/CampaignsPhrase"));
const Subscription = lazyRoute(() => import("../pages/Subscription"));
const QueueIntegration = lazyRoute(() => import("../pages/Integracao"));
const Files = lazyRoute(() => import("../pages/Files"));
const Produtos = lazyRoute(() => import("../pages/Produtos"));
const Kanban = lazyRoute(() => import("../pages/Kanban"));
const PipelineConfig = lazyRoute(() => import("../pages/PipelineConfig"));
const CRMWebhooks = lazyRoute(() => import("../pages/CRMWebhooks"));
const TagsKanban = lazyRoute(() => import("../pages/TagsKanban"));
const empresa = lazyRoute(() => import("../pages/Empresa"));
const IaWorkflows = lazyRoute(() => import("../pages/IaWorkflows"));
const IaWorkflowEditor = lazyRoute(() => import("../pages/IaWorkflowEditor"));
const TutorialVideos = lazyRoute(() => import("../pages/TutorialVideos"));
const SliderBannersPage = lazyRoute(() => import("../pages/SliderBanners"));
const ServicosPage = lazyRoute(() => import("../pages/Servicos"));
const ProfissionaisPage = lazyRoute(() => import("../pages/Profissionais"));
const Automations = lazyRoute(() => import("../pages/Automations"));
const Sistema = lazyRoute(() => import("../pages/Sistema"));
const PaymentSettings = lazyRoute(() => import("../pages/PaymentSettings"));
const IntegrationSettings = lazyRoute(() => import("../pages/IntegrationSettings"));
const FerramentasPage = lazyRoute(() => import("../pages/Ferramentas"));
const ContactSettings = lazyRoute(() => import("../pages/ContactSettings"));
const ContactAnalytics = lazyRoute(() => import("../pages/ContactAnalytics"));
const Leads = lazyRoute(() => import("../pages/Leads"));
const Clients = lazyRoute(() => import("../pages/Clientes"));
const ClientDetails = lazyRoute(() => import("../pages/ClientDetails"));
const Projects = lazyRoute(() => import("../pages/Projects"));
const ProjectDetails = lazyRoute(() => import("../pages/ProjectDetails"));
const UserSchedules = lazyRoute(() => import("../pages/UserSchedules"));
const Agenda = lazyRoute(() => import("../pages/Agenda"));
const CallHistory = lazyRoute(() => import("../pages/CallHistory"));
const VoiceCalls = lazyRoute(() => import("../pages/VoiceCalls"));
const VoiceCampaigns = lazyRoute(() => import("../pages/VoiceCampaigns"));
const VoiceDashboard = lazyRoute(() => import("../pages/VoiceDashboard"));
const VoiceAgents = lazyRoute(() => import("../pages/VoiceAgents"));
const VoiceKnowledge = lazyRoute(() => import("../pages/VoiceKnowledge"));
const VoiceTools = lazyRoute(() => import("../pages/VoiceTools"));
const VoiceCalendars = lazyRoute(() => import("../pages/VoiceCalendars"));
const VoiceCallSettings = lazyRoute(() => import("../pages/VoiceCallSettings"));
const AiCopilot = lazyRoute(() => import("../pages/AiCopilot"));
const Postagens = lazyRoute(() => import("../pages/Postagens"));
const PipelineBoard = lazyRoute(() => import("../pages/PipelineBoard"));
const ExecutiveDashboard = lazyRoute(() => import("../pages/ExecutiveDashboard"));
const Smtp = lazyRoute(() => import("../pages/Smtp"));
const Sip = lazyRoute(() => import("../pages/Sip"));
const GroupManagement = lazyRoute(() => import("../pages/GroupManagement"));
const FollowUps = lazyRoute(() => import("../pages/FollowUps"));
const AquecimentoWhatsApp = lazyRoute(() => import("../pages/AquecimentoWhatsApp"));
const DisparoBotoes = lazyRoute(() => import("../pages/DisparoBotoes"));
const Chips = lazyRoute(() => import("../pages/Chips"));
const Meetings = lazyRoute(() => import("../pages/Meetings"));
const PropostasPage = lazyRoute(() => import("../pages/Propostas"));
const PropostaEditorPage = lazyRoute(() => import("../pages/PropostaEditor"));

const MetaAdsPage = lazyRoute(() => import("../pages/MetaAds"));
const GoogleAdsPage = lazyRoute(() => import("../pages/GoogleAds"));
const MetaLeadAdsPage = lazyRoute(() => import("../pages/MetaLeadAds"));

// [DEPRECATED] Funil Legado - migrado para Board Inteligente
// import Funil from "../pages/Funil";

const Atendimentos = lazyRoute(() => import("../pages/Atendimentos"));
const AtendimentosMobile = lazyRoute(() => import("../pages/atendimentomobile"));
const Tasks = lazyRoute(() => import("../pages/Tasks"));
const RedesSociais = lazyRoute(() => import("../pages/RedesSociais"));
const MeusSites = lazyRoute(() => import("../pages/MeusSites"));
const MediaLibrary = lazyRoute(() => import("../pages/MediaLibrary"));

const EmbeddedLink = lazyRoute(() => import("../pages/EmbeddedLink"));
const ExternalAppConfig = lazyRoute(() => import("../pages/ExternalAppConfig"));
const FrontendErrors = lazyRoute(() => import("../pages/FrontendErrors"));
const BackendErrors = lazyRoute(() => import("../pages/BackendErrors"));
const SystemMetrics = lazyRoute(() => import("../pages/SystemMetrics"));
const Performance = lazyRoute(() => import("../pages/Performance"));
const GlobalAISettings = lazyRoute(() => import("../pages/GlobalAISettings"));
const GlobalAPISettings = lazyRoute(() => import("../pages/GlobalAPISettings"));
const WorkspaceMenuSettings = lazyRoute(() => import("../pages/WorkspaceMenuSettings"));
const LeadFieldSettings = lazyRoute(() => import("../pages/LeadFieldSettings"));

const Routes = () => {
  const [showCampaigns, setShowCampaigns] = useState(false);

  useEffect(() => {
    const cshow = localStorage.getItem("cshow");
    if (cshow !== undefined) {
      setShowCampaigns(true);
    }
  }, []);

  return (
    <BrowserRouter>
      <AuthProvider>
        <RoutePrefetcher />
        <SocketProvider>
          <PlanPermissionsProvider>
          <WorkspacePreferencesProvider>
          <WebphoneProvider>
            <TicketsContextProvider>
              <SupportWidgetProvider>
              <Switch>
                <Route exact path="/support-widget/:publicId" component={SupportWidget} isPublic />
                <Route exact path="/mcp/authorize" component={McpAuthorize} isPublic />
                <Route exact path="/" component={LandingGate} isPublic />
                <Route exact path="/vendas/:slug" component={ConversionPage} isPublic />
                <Route exact path="/vsl/:slug" component={ConversionPage} isPublic />
                <Route exact path="/cadastro/:slug" component={ConversionPage} isPublic />
                <Route exact path="/suporte/pt-br" component={PublicHelp} isPublic />
                <Route exact path="/suporte/pt-br/artigos/:slug" component={PublicHelp} isPublic />
                <Route exact path="/hub-conectado" component={HubCallback} isPublic />
                <Route exact path="/login" component={Login} isPublic />
                <Route exact path="/solucoes/:slug" component={FeatureDetailPage} isPublic />
                <Route exact path="/docs/public/api" component={PublicApiDocs} isPublic />
                <Route exact path="/termos-de-servico" component={TermsOfService} isPublic />
                <Route exact path="/politica-de-uso" component={UsagePolicy} isPublic />
                <Route exact path="/politica-de-privacidade" component={PrivacyPolicy} isPublic />
                <Route exact path="/mobile-login" component={MobileLogin} isPublic />
                <Route exact path="/cadastro" component={Cadastro} isPublic />
                <Route exact path="/bem-vindo" component={BemVindo} isPublic />
                <Route exact path="/forgetpsw" component={ForgetPassword} isPublic />
                <Route exact path="/checkout/:token" component={PublicCheckout} isPublic />
                <Route exact path="/public/checkout/:token" component={PublicCheckout} isPublic />
                <Route exact path="/propostas/public/:slug" component={PropostaPublica} isPublic />

                <Suspense fallback={<RouteLoadingFallback />}>
                <WhatsAppsProvider>
                  <QueueSelectedProvider>
                    <LoggedInLayout>
                      <NotificationToast />
                      <Suspense fallback={<RouteLoadingFallback />}>
                      <Switch>
                        <Route exact path="/financeiro" component={Financeiro} isPrivate />
                        <Route exact path="/meu-plano" component={Financeiro} isPrivate />
                        <Route exact path="/comprar-creditos" component={AiCreditStore} isPrivate />
                        <Route exact path="/admin/loja-creditos" component={AiCreditStoreAdmin} isPrivate />
                        <Route exact path="/admin/gestao-saas" component={SaasAdmin} isPrivate />
                        <Route exact path="/admin/pagina-vendas" component={SiteAdmin} isPrivate adminOnly />
                        <Route exact path="/admin/pagina-suporte" component={SupportAdmin} isPrivate adminOnly />
                        <Route exact path="/admin/pagina-vendas-legado" component={SalesLandingAdmin} isPrivate adminOnly />
                        <Route exact path="/admin/webhook" component={GlobalWebhook} isPrivate />
                        <Route exact path="/admin/api-canais" component={ApiChannelHub} isPrivate />

                        <Route exact path="/companies" component={Companies} isPrivate />
                        <Route exact path="/dashboard" component={Dashboard} isPrivate />
                        <Route exact path="/painel" component={Dashboard} isPrivate />
                        <Route exact path="/tickets/:ticketId?" component={TicketResponsiveContainer} isPrivate />
                        <Route exact path="/conversas/:ticketId?" component={TicketResponsiveContainer} isPrivate />
                        <Route exact path="/atendimentos/:ticketId?" component={Atendimentos} isPrivate />
                        <Route exact path="/atendimentomobile/:ticketId?" component={AtendimentosMobile} isPrivate />
                        <Route exact path="/connections" component={Canais} isPrivate />
                        <Route exact path="/support-channels" component={SupportChannels} isPrivate supportManagerOnly />
                        <Route exact path="/canais" component={Canais} isPrivate />
                        <Route exact path="/quick-messages" component={QuickMessages} isPrivate />
                        <Route exact path="/todolist" component={Produtos} isPrivate />
                        <Route exact path="/produtos" component={Produtos} isPrivate />
                        <Route exact path="/schedules" component={Schedules} isPrivate />
                        <Route exact path="/lembretes" component={Schedules} isPrivate />
                        <Route exact path="/tags" component={Etiquetas} isPrivate />
                        <Route exact path="/etiquetas" component={Etiquetas} isPrivate />
                        <Route exact path="/contacts" component={Contatos} isPrivate />
                        <Route exact path="/contatos" component={Contatos} isPrivate />
                        <Route exact path="/contacts/import" component={ContactImportPage} isPrivate />
                        <Route exact path="/contatos/import" component={ContactImportPage} isPrivate />
                        <Route exact path="/guia-configuracao" component={SetupGuide} isPrivate />
                        <Route exact path="/helps" component={SetupGuide} isPrivate />
                        <Route exact path="/users" component={Users} isPrivate />
                        <Route exact path="/messages-api" component={DocumentacaoPage} isPrivate />
                        <Route exact path="/messages-api/documentacao" component={ApiClientesPage} isPrivate />
                        <Route exact path="/api-mensagens" component={ApiMensagensPage} isPrivate />
                        <Route exact path="/api-contatos" component={ApiContatosPage} isPrivate />
                        <Route exact path="/api-tags" component={ApiTagsPage} isPrivate />
                        <Route exact path="/api-produtos" component={ApiProdutosPage} isPrivate />
                        <Route exact path="/api-servicos" component={ApiServicosPage} isPrivate />
                        <Route exact path="/api-usuarios" component={ApiUsuariosPage} isPrivate />
                        <Route exact path="/api-filas" component={ApiFilasPage} isPrivate />
                        <Route exact path="/api-negocios" component={ApiNegociosPage} isPrivate />
                        <Route exact path="/api-tags-kanban" component={ApiTagsKanbanPage} isPrivate />
                        <Route exact path="/api-projetos" component={ApiProjetosPage} isPrivate />
                        <Route exact path="/api-tarefas" component={ApiTarefasPage} isPrivate />
                        <Route exact path="/api-tickets" component={ApiTicketsPage} isPrivate />
                        <Route exact path="/api-conexoes" component={ApiConexoesPage} isPrivate />
                        <Route exact path="/api-faturas" component={ApiFaturasPage} isPrivate />
                        <Route exact path="/api-crm-leads" component={ApiCrmLeadsPage} isPrivate />
                        <Route exact path="/api-pipeline" component={ApiPipelinePage} isPrivate />
                        <Route exact path="/api-presence" component={ApiPresencePage} isPrivate />
                        <Route exact path="/api-agenda" component={ApiAgendaPage} isPrivate />
                        <Route exact path="/api-grupo" component={ApiGrupoPage} isPrivate />
                        <Route exact path="/settings" component={SettingsCustom} isPrivate />
                        <Route exact path="/mcp" component={CompanyMcp} isPrivate adminOnly />
                        <Route exact path="/queues" component={Departamentos} isPrivate />
                        <Route exact path="/departamentos" component={Departamentos} isPrivate />
                        <Route exact path="/relatorios" component={Reports} isPrivate />
                        <Route exact path="/sistema" component={Sistema} isPrivate />
                        <Route exact path="/workspace/menu-settings" component={WorkspaceMenuSettings} isPrivate />
                        <Route exact path="/crm/lead-field-settings" component={LeadFieldSettings} isPrivate />
                        <Route exact path="/smtp" component={Smtp} isPrivate />
                        <Route exact path="/sip-settings" component={Sip} isPrivate adminOnly featureKey="webphone" />
                        <Route exact path="/ferramentas" component={FerramentasPage} isPrivate />
                        <Route exact path="/queue-integration" component={QueueIntegration} isPrivate />
                        <Route exact path="/integracao" component={QueueIntegration} isPrivate />
                        <Route exact path="/announcements" component={Annoucements} isPrivate />
                        <Route exact path="/faturas" component={Faturas} isPrivate />
                        <Route exact path="/gestor-financas/gestor-financeiro-ia" component={GestorFinancasIA} isPrivate featureKey="gestor_financeiro_ia" />
                        {/* [DEPRECATED] Funil Legado - rotas desativadas, migradas para Board Inteligente */}
                        {/* <Route exact path="/documentacao" component={Funil} isPrivate /> */}
                        {/* <Route exact path="/funil" component={Funil} isPrivate /> */}
                        <Route exact path="/empresa" component={empresa} isPrivate />
                        <Route exact path="/payment-settings" component={PaymentSettings} isPrivate />
                        <Route
                          exact
                          path="/integration-settings"
                          component={IntegrationSettings}
                          isPrivate
                        />

                        <Route
                          exact
                          path="/phrase-lists"
                          component={CampaignsPhrase}
                          isPrivate
                        />
                        <Route
                          exact
                          path="/flowbuilders"
                          component={FlowBuilder}
                          isPrivate
                        />
                        <Route
                          exact
                          path="/flowbuilder/:id?"
                          component={FlowBuilderConfig}
                          isPrivate
                        />
                        <Route exact path="/chats/:id?" component={Chat} isPrivate />
                        <Route exact path="/files" component={Files} isPrivate />
                        <Route exact path="/moments" component={ChatMoments} isPrivate />
                        <Route exact path="/intelligent-board" component={PipelineBoard} isPrivate />
                        <Route exact path="/executive-dashboard" component={ExecutiveDashboard} isPrivate />
                        <Route exact path="/pipeline-config" component={PipelineConfig} isPrivate />
                        <Route exact path="/crm-webhooks" component={CRMWebhooks} isPrivate />
                        <Route exact path="/kanban" component={PipelineBoard} isPrivate />
                        <Route exact path="/crm/tasks" component={Tasks} isPrivate />
                        <Route exact path="/social-media" component={RedesSociais} isPrivate />
                        <Route exact path="/my-sites" component={MeusSites} isPrivate />
                        <Route exact path="/media-drive" component={MediaLibrary} isPrivate />
                        {/* [DEPRECATED] TagsKanban - migrado para Board Inteligente */}
                        {/* <Route exact path="/TagsKanban" component={TagsKanban} isPrivate /> */}
                        <Route exact path="/prompts" component={Agentes} isPrivate />
                        <Route exact path="/agentes" component={Agentes} isPrivate />
                        <Route exact path="/ia-workflows" component={IaWorkflows} isPrivate />
                        <Route exact path="/ia-workflows/:id" component={IaWorkflowEditor} isPrivate />
                        <Route exact path="/tutorial-videos" component={TutorialVideos} isPrivate />
                        <Route exact path="/slider-banners" component={SliderBannersPage} isPrivate />
                        <Route exact path="/servicos" component={ServicosPage} isPrivate />
                        <Route exact path="/profissionais" component={ProfissionaisPage} isPrivate />
                        <Route exact path="/leads" component={Leads} isPrivate />
                        <Route exact path="/clientes" component={Clients} isPrivate />
                        <Route exact path="/clientes/:clientId" component={ClientDetails} isPrivate />
                        <Route exact path="/projects" component={Projects} isPrivate />
                        <Route exact path="/projetos" component={Projects} isPrivate />
                        <Route exact path="/projects/:projectId" component={ProjectDetails} isPrivate />
                        <Route exact path="/user-schedules" component={UserSchedules} isPrivate />
                        <Route exact path="/agendas" component={UserSchedules} isPrivate />
                        <Route exact path="/appointments" component={Agenda} isPrivate />
                        <Route exact path="/compromissos" component={Agenda} isPrivate />
                        <Route exact path="/group-management" component={GroupManagement} isPrivate />
                        <Route exact path="/follow-ups" component={FollowUps} isPrivate />
                        <Route exact path="/chips" component={Chips} isPrivate />
                        <Route exact path="/aquecimento-whatsapp" component={AquecimentoWhatsApp} isPrivate />
                        <Route exact path="/disparo-botoes" component={DisparoBotoes} isPrivate />
                        <Route exact path="/automations" component={Automations} isPrivate />
                        <Route exact path="/allConnections" component={AllConnections} isPrivate />
                        <Route
                          exact
                          path="/subscription"
                          component={Subscription}
                          isPrivate
                        />
                        <Route exact path="/contact-settings" component={ContactSettings} isPrivate />
                        <Route exact path="/contact-analytics" component={ContactAnalytics} isPrivate />
                        <Route exact path="/call-history" component={CallHistory} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas" component={() => <VoiceCalls title="Chamadas"><CallHistory /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas/dashboard" component={() => <VoiceCalls><VoiceDashboard /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas/agentes" component={() => <VoiceCalls><VoiceAgents /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas/base-conhecimento" component={() => <VoiceCalls><VoiceKnowledge /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas/ferramentas" component={() => <VoiceCalls><VoiceTools /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas/configuracoes" component={() => <VoiceCalls><VoiceCallSettings /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas/campanhas" component={() => <VoiceCalls><VoiceCampaigns /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/chamadas/calendarios" component={() => <VoiceCalls><VoiceCalendars /></VoiceCalls>} isPrivate featureKey="webphone" />
                        <Route exact path="/copiloto" component={AiCopilot} isPrivate featureKey="copiloto" />
                        <Route exact path="/postagens" component={Postagens} isPrivate />
                        <Route exact path="/meetings" component={Meetings} isPrivate />
                        <Route exact path="/reunioes" component={Meetings} isPrivate />
                        <Route exact path="/propostas" component={PropostasPage} isPrivate />
                        <Route exact path="/propostas/:proposalId/editar" component={PropostaEditorPage} isPrivate />
                        <Route exact path="/admin/frontend-errors" component={FrontendErrors} isPrivate />
                        <Route exact path="/admin/backend-errors" component={BackendErrors} isPrivate />
                        <Route exact path="/admin/system-metrics" component={SystemMetrics} isPrivate />
                        <Route exact path="/admin/performance" component={Performance} isPrivate />
                        <Route exact path="/admin/ai-settings" component={GlobalAISettings} isPrivate adminOnly />
                        <Route exact path="/admin/api-settings" component={GlobalAPISettings} isPrivate adminOnly />
                        {showCampaigns && <Route exact path="/contact-lists" component={ContactLists} isPrivate />}
                        {showCampaigns && <Route exact path="/contact-lists/:contactListId/contacts" component={ContactListItems} isPrivate />}
                        {showCampaigns && <Route exact path="/campaigns" component={Campanhas} isPrivate />}
                        {showCampaigns && <Route exact path="/campanhas" component={Campanhas} isPrivate />}
                        {showCampaigns && <Route exact path="/campaign/:campaignId/report" component={CampaignReport} isPrivate />}
                        {showCampaigns && <Route exact path="/campaigns-config" component={CampaignsConfig} isPrivate />}
                        {/* Ad Tracking - Meta Ads e Google Ads */}
                        <Route exact path="/ad-tracking/meta" component={MetaAdsPage} isPrivate />
                        <Route exact path="/ad-tracking/google" component={GoogleAdsPage} isPrivate />
                        {/* Meta Lead Ads - captação de leads via formulários */}
                        <Route exact path="/meta-lead-ads" component={MetaLeadAdsPage} isPrivate />
                        {/* Rotas para Links Embedded */}
                        <Route exact path="/apps-config" component={ExternalAppConfig} isPrivate />
                        <Route exact path="/apps/:appId" component={EmbeddedLink} isPrivate />
                        {/* Fallback para rotas privadas não encontradas dentro do layout */}
                        <Route path="*" component={() => <Redirect to="/atendimentos" />} isPrivate />
                      </Switch>
                      </Suspense>
                    </LoggedInLayout>
                  </QueueSelectedProvider>
                </WhatsAppsProvider>
                </Suspense>
                {/* Fallback global para rotas não encontradas */}
                <Route path="*" component={() => <Redirect to="/login" />} />
              </Switch>
              <InternalSupport />
              </SupportWidgetProvider>
              <ToastContainer position="top-center" autoClose={3000} />
            </TicketsContextProvider>
          </WebphoneProvider>
          </WorkspacePreferencesProvider>
          </PlanPermissionsProvider>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default Routes;
