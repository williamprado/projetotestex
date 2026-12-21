import React, { useEffect, useState, useContext } from "react";

import Grid from "@material-ui/core/Grid";
import MenuItem from "@material-ui/core/MenuItem";
import FormControl from "@material-ui/core/FormControl";
import InputLabel from "@material-ui/core/InputLabel";
import Select from "@material-ui/core/Select";
import FormHelperText from "@material-ui/core/FormHelperText";
import InputAdornment from "@material-ui/core/InputAdornment";
import Box from "@material-ui/core/Box";
import Button from "@material-ui/core/Button";
import CircularProgress from "@material-ui/core/CircularProgress";

import useSettings from "../../hooks/useSettings";
import { ToastContainer, toast } from 'react-toastify';
import { makeStyles } from "@material-ui/core/styles";
import { grey, blue } from "@material-ui/core/colors";

import Divider from "@mui/material/Divider";
import Switch from "@material-ui/core/Switch";
import {
  Tab,
  Tabs,
  TextField,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Typography
} from "@material-ui/core";
import ExpandMoreIcon from "@material-ui/icons/ExpandMore";
import { i18n } from "../../translate/i18n";
import useCompanySettings from "../../hooks/useSettings/companySettings";
import api from "../../services/api";

// Ícones nativos do Material-UI
import ChatIcon from "@material-ui/icons/Chat";
import ScheduleIcon from "@material-ui/icons/Schedule";
import PersonAddIcon from "@material-ui/icons/PersonAdd";
import StarIcon from "@material-ui/icons/Star";
import SendIcon from "@material-ui/icons/Send";
import PeopleIcon from "@material-ui/icons/People";
import TransferWithinAStationIcon from "@material-ui/icons/TransferWithinAStation";
import CallIcon from "@material-ui/icons/Call";
import SignatureIcon from "@material-ui/icons/Edit"; // Substituído por um ícone genérico
import QueueIcon from "@material-ui/icons/Queue";
import ExitToAppIcon from "@material-ui/icons/ExitToApp";
import MicIcon from "@material-ui/icons/Mic";
import SecurityIcon from "@material-ui/icons/Security";
import TagIcon from "@material-ui/icons/Label"; // Substituído por um ícone genérico
import CloseIcon from "@material-ui/icons/Close";
import NotificationsIcon from "@material-ui/icons/Notifications";
import LinkIcon from "@material-ui/icons/Link";
import DeleteIcon from "@material-ui/icons/Delete";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import PhoneIcon from "@material-ui/icons/Phone";
import PaymentIcon from "@material-ui/icons/Payment";
import VpnKeyIcon from "@material-ui/icons/VpnKey";
import LockIcon from "@material-ui/icons/Lock";
import DownloadIcon from "@material-ui/icons/GetApp";
import CompanyEcosystemModal from "../CompanyEcosystemModal";
import TimezoneSettings from "./TimezoneSettings";
import NfseSettings from "./NfseSettings";
import AutentiqueSettings from "./AutentiqueSettings";
import CompanyProfileForm from "../CompanyProfileForm";

const useStyles = makeStyles((theme) => ({
  container: {
    paddingTop: theme.spacing(4),
    paddingBottom: theme.spacing(4),
  },
  switchContainer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  switchLabel: {
    marginTop: theme.spacing(1),
    fontSize: "0.875rem",
    color: theme.palette.text.secondary,
  },
  fixedHeightPaper: {
    padding: theme.spacing(2),
    display: "flex",
    overflow: "auto",
    flexDirection: "column",
    height: 240,
  },
  cardAvatar: {
    fontSize: "55px",
    color: grey[500],
    backgroundColor: "#ffffff",
    width: theme.spacing(7),
    height: theme.spacing(7),
  },
  cardTitle: {
    fontSize: "18px",
    color: blue[700],
  },
  cardSubtitle: {
    color: grey[600],
    fontSize: "14px",
  },
  alignRight: {
    textAlign: "right",
  },
  fullWidth: {
    width: "100%",
  },
  selectContainer: {
    width: "100%",
    textAlign: "left",
  },
  tab: {
    backgroundColor: theme.mode === 'light' ? "#f2f2f2" : "#7f7f7f",
    borderRadius: 0,
    width: "100%",
    "& .MuiTabs-flexContainer": {
      justifyContent: "center"
    }
  },
}));

// Seção em acordeão expansível: organiza as ferramentas da aba Opções em
// camadas (clique na seta expande/recolhe).
function SectionAccordion({ title, defaultExpanded = false, children }) {
  return (
    <Accordion
      defaultExpanded={defaultExpanded}
      style={{ marginBottom: 12, borderRadius: 8, width: "100%" }}
    >
      <AccordionSummary expandIcon={<ExpandMoreIcon />} style={{ backgroundColor: "#f8fafc" }}>
        <Typography style={{ fontWeight: 700 }}>{title}</Typography>
      </AccordionSummary>
      <AccordionDetails style={{ display: "block" }}>{children}</AccordionDetails>
    </Accordion>
  );
}

export default function Options(props) {
  const { oldSettings, settings, scheduleTypeChanged, user } = props;

  const classes = useStyles();
  const [ecosystemOpen, setEcosystemOpen] = useState(false);
  const [userRating, setUserRating] = useState("disabled");
  const [scheduleType, setScheduleType] = useState("disabled");
  const [chatBotType, setChatBotType] = useState("text");

  const [loadingUserRating, setLoadingUserRating] = useState(false);
  const [loadingScheduleType, setLoadingScheduleType] = useState(false);

  const [userCreation, setUserCreation] = useState("disabled");
  const [loadingUserCreation, setLoadingUserCreation] = useState(false);

  const [SendGreetingAccepted, setSendGreetingAccepted] = useState("enabled");
  const [loadingSendGreetingAccepted, setLoadingSendGreetingAccepted] = useState(false);

  const [UserRandom, setUserRandom] = useState("enabled");
  const [loadingUserRandom, setLoadingUserRandom] = useState(false);

  const [SettingsTransfTicket, setSettingsTransfTicket] = useState("enabled");
  const [loadingSettingsTransfTicket, setLoadingSettingsTransfTicket] = useState(false);

  const [AcceptCallWhatsapp, setAcceptCallWhatsapp] = useState("enabled");
  const [loadingAcceptCallWhatsapp, setLoadingAcceptCallWhatsapp] = useState(false);

  const [sendSignMessage, setSendSignMessage] = useState("enabled");
  const [loadingSendSignMessage, setLoadingSendSignMessage] = useState(false);

  const [sendGreetingMessageOneQueues, setSendGreetingMessageOneQueues] = useState("enabled");
  const [loadingSendGreetingMessageOneQueues, setLoadingSendGreetingMessageOneQueues] = useState(false);

  const [sendQueuePosition, setSendQueuePosition] = useState("enabled");
  const [loadingSendQueuePosition, setLoadingSendQueuePosition] = useState(false);

  const [sendFarewellWaitingTicket, setSendFarewellWaitingTicket] = useState("enabled");
  const [loadingSendFarewellWaitingTicket, setLoadingSendFarewellWaitingTicket] = useState(false);

  const [acceptAudioMessageContact, setAcceptAudioMessageContact] = useState("enabled");
  const [loadingAcceptAudioMessageContact, setLoadingAcceptAudioMessageContact] = useState(false);

  // PAYMENT METHODS
  const [eficlientidType, setEfiClientidType] = useState('');
  const [loadingEfiClientidType, setLoadingEfiClientidType] = useState(false);

  const [eficlientsecretType, setEfiClientsecretType] = useState('');
  const [loadingEfiClientsecretType, setLoadingEfiClientsecretType] = useState(false);

  const [efichavepixType, setEfiChavepixType] = useState('');
  const [loadingEfiChavepixType, setLoadingEfiChavepixType] = useState(false);

  const [mpaccesstokenType, setmpaccesstokenType] = useState('');
  const [loadingmpaccesstokenType, setLoadingmpaccesstokenType] = useState(false);

  const [stripeprivatekeyType, setstripeprivatekeyType] = useState('');
  const [loadingstripeprivatekeyType, setLoadingstripeprivatekeyType] = useState(false);

  const [asaastokenType, setasaastokenType] = useState('');
  const [loadingasaastokenType, setLoadingasaastokenType] = useState(false);

  // InfinitePay (identificada pelo HANDLE/InfiniteTag — não usa token)
  const [infinitepayHandle, setInfinitepayHandle] = useState('');
  const [loadingInfinitepayHandle, setLoadingInfinitepayHandle] = useState(false);
  const [infinitepayEnabled, setInfinitepayEnabled] = useState("disabled");
  const [loadingInfinitepayEnabled, setLoadingInfinitepayEnabled] = useState(false);
  const [infinitepayRedirectUrl, setInfinitepayRedirectUrl] = useState('');
  const [loadingInfinitepayRedirectUrl, setLoadingInfinitepayRedirectUrl] = useState(false);

  // OPENAI API KEY TRANSCRIÇÃO DE ÁUDIO
  const [openaitokenType, setopenaitokenType] = useState('');
  const [loadingopenaitokenType, setLoadingopenaitokenType] = useState(false);

  // LGPD
  const [enableLGPD, setEnableLGPD] = useState("disabled");
  const [loadingEnableLGPD, setLoadingEnableLGPD] = useState(false);

  const [lgpdMessage, setLGPDMessage] = useState("");
  const [loadinglgpdMessage, setLoadingLGPDMessage] = useState(false);

  const [lgpdLink, setLGPDLink] = useState("");
  const [loadingLGPDLink, setLoadingLGPDLink] = useState(false);

  const [lgpdDeleteMessage, setLGPDDeleteMessage] = useState("disabled");
  const [loadingLGPDDeleteMessage, setLoadingLGPDDeleteMessage] = useState(false);

  // LIMITAR DOWNLOAD
  const [downloadLimit, setdownloadLimit] = useState("64");
  const [loadingDownloadLimit, setLoadingdownloadLimit] = useState(false);

  const [lgpdConsent, setLGPDConsent] = useState("disabled");
  const [loadingLGPDConsent, setLoadingLGPDConsent] = useState(false);

  const [lgpdHideNumber, setLGPDHideNumber] = useState("disabled");
  const [loadingLGPDHideNumber, setLoadingLGPDHideNumber] = useState(false);

  // Tag obrigatória
  const [requiredTag, setRequiredTag] = useState("enabled");
  const [loadingRequiredTag, setLoadingRequiredTag] = useState(false);

  // Fechar ticket ao transferir para outro setor
  const [closeTicketOnTransfer, setCloseTicketOnTransfer] = useState(false);
  const [loadingCloseTicketOnTransfer, setLoadingCloseTicketOnTransfer] = useState(false);

  // Usar carteira de clientes
  const [directTicketsToWallets, setDirectTicketsToWallets] = useState(false);
  const [loadingDirectTicketsToWallets, setLoadingDirectTicketsToWallets] = useState(false);

  // MENSAGENS CUSTOMIZADAS
  const [transferMessage, setTransferMessage] = useState("");
  const [loadingTransferMessage, setLoadingTransferMessage] = useState(false);

  const [greetingAcceptedMessage, setGreetingAcceptedMessage] = useState("");
  const [loadingGreetingAcceptedMessage, setLoadingGreetingAcceptedMessage] = useState(false);

  const [AcceptCallWhatsappMessage, setAcceptCallWhatsappMessage] = useState("");
  const [loadingAcceptCallWhatsappMessage, setLoadingAcceptCallWhatsappMessage] = useState(false);

  const [sendQueuePositionMessage, setSendQueuePositionMessage] = useState("");
  const [loadingSendQueuePositionMessage, setLoadingSendQueuePositionMessage] = useState(false);

  const [showNotificationPending, setShowNotificationPending] = useState(false);
  const [loadingShowNotificationPending, setLoadingShowNotificationPending] = useState(false);

  const [notificameHubToken, setNotificameHubToken] = useState("");
  const [loadingNotificameHubToken, setLoadingNotificameHubToken] = useState(false);
  const [firecrawlGlobalApiKey, setFirecrawlGlobalApiKey] = useState("");
  const [firecrawlGlobalMaskedKey, setFirecrawlGlobalMaskedKey] = useState("");
  const [hasFirecrawlGlobalApiKey, setHasFirecrawlGlobalApiKey] = useState(false);
  const [loadingFirecrawlGlobalApiKey, setLoadingFirecrawlGlobalApiKey] = useState(false);

  const { update: updateUserCreation, getAll } = useSettings();
  const { update: updatedownloadLimit } = useSettings();
  const { update: updateeficlientid } = useSettings();
  const { update: updateeficlientsecret } = useSettings();
  const { update: updateefichavepix } = useSettings();
  const { update: updatempaccesstoken } = useSettings();
  const { update: updatestripeprivatekey } = useSettings();
  const { update: updateasaastoken } = useSettings();
  const { update: updateinfinitepay } = useSettings();
  const { update: updateopenaitoken } = useSettings();
  const { update } = useCompanySettings();

  const isSuper = () => {
    return user.super;
  };

  useEffect(() => {
    if (Array.isArray(oldSettings) && oldSettings.length) {
      const userPar = oldSettings.find((s) => s.key === "userCreation");
      if (userPar) setUserCreation(userPar.value);

      const downloadLimit = oldSettings.find((s) => s.key === "downloadLimit");
      if (downloadLimit) setdownloadLimit(downloadLimit.value);

      const eficlientidType = oldSettings.find((s) => s.key === 'eficlientid');
      if (eficlientidType) setEfiClientidType(eficlientidType.value);

      const eficlientsecretType = oldSettings.find((s) => s.key === 'eficlientsecret');
      if (eficlientsecretType) setEfiClientsecretType(eficlientsecretType.value);

      const efichavepixType = oldSettings.find((s) => s.key === 'efichavepix');
      if (efichavepixType) setEfiChavepixType(efichavepixType.value);

      const mpaccesstokenType = oldSettings.find((s) => s.key === 'mpaccesstoken');
      if (mpaccesstokenType) setmpaccesstokenType(mpaccesstokenType.value);

      const asaastokenType = oldSettings.find((s) => s.key === 'asaastoken');
      if (asaastokenType) setasaastokenType(asaastokenType.value);

      const infinitepayHandleSetting = oldSettings.find((s) => s.key === 'infinitepayHandle');
      if (infinitepayHandleSetting) setInfinitepayHandle(infinitepayHandleSetting.value);

      const infinitepayEnabledSetting = oldSettings.find((s) => s.key === 'infinitepayEnabled');
      if (infinitepayEnabledSetting) setInfinitepayEnabled(infinitepayEnabledSetting.value);

      const infinitepayRedirectSetting = oldSettings.find((s) => s.key === 'infinitepayRedirectUrl');
      if (infinitepayRedirectSetting) setInfinitepayRedirectUrl(infinitepayRedirectSetting.value);

      const openaitokenType = oldSettings.find((s) => s.key === 'openaikeyaudio');
      if (openaitokenType) setopenaitokenType(openaitokenType.value);
    }
  }, [oldSettings]);

  useEffect(() => {
    for (const [key, value] of Object.entries(settings)) {
      if (key === "userRating") setUserRating(value);
      if (key === "scheduleType") setScheduleType(value);
      if (key === "acceptCallWhatsapp") setAcceptCallWhatsapp(value);
      if (key === "userRandom") setUserRandom(value);
      if (key === "sendGreetingMessageOneQueues") setSendGreetingMessageOneQueues(value);
      if (key === "sendSignMessage") setSendSignMessage(value);
      if (key === "sendFarewellWaitingTicket") setSendFarewellWaitingTicket(value);
      if (key === "sendGreetingAccepted") setSendGreetingAccepted(value);
      if (key === "sendQueuePosition") setSendQueuePosition(value);
      if (key === "acceptAudioMessageContact") setAcceptAudioMessageContact(value);
      if (key === "enableLGPD") setEnableLGPD(value);
      if (key === "requiredTag") setRequiredTag(value);
      if (key === "lgpdDeleteMessage") setLGPDDeleteMessage(value);
      if (key === "lgpdHideNumber") setLGPDHideNumber(value);
      if (key === "lgpdConsent") setLGPDConsent(value);
      if (key === "lgpdMessage") setLGPDMessage(value);
      if (key === "sendMsgTransfTicket") setSettingsTransfTicket(value);
      if (key === "lgpdLink") setLGPDLink(value);
      if (key === "DirectTicketsToWallets") setDirectTicketsToWallets(value);
      if (key === "closeTicketOnTransfer") setCloseTicketOnTransfer(value);
      if (key === "transferMessage") setTransferMessage(value);
      if (key === "greetingAcceptedMessage") setGreetingAcceptedMessage(value);
      if (key === "AcceptCallWhatsappMessage") setAcceptCallWhatsappMessage(value);
      if (key === "sendQueuePositionMessage") setSendQueuePositionMessage(value);
      if (key === "showNotificationPending") setShowNotificationPending(value);
      if (key === "notificameHub") setNotificameHubToken(value);
    }
  }, [settings]);

  useEffect(() => {
    // Força sempre o tipo de bot como texto no backend/front
    handleChatBotType("text");
  }, []);

  useEffect(() => {
    if (!isSuper() || user.companyId !== 1) return;

    const loadFirecrawlGlobalConfig = async () => {
      try {
        const { data } = await api.get("/firecrawl/config/global");
        setHasFirecrawlGlobalApiKey(Boolean(data?.hasGlobalApiKey));
        setFirecrawlGlobalMaskedKey(data?.globalApiKeyMasked || "");
      } catch (error) {
        console.error("Erro ao carregar configuraÃ§Ã£o global da Firecrawl:", error);
      }
    };

    loadFirecrawlGlobalConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.companyId]);

  async function handleChangeUserCreation(value) {
    setUserCreation(value);
    setLoadingUserCreation(true);
    await updateUserCreation({ key: "userCreation", value });
    setLoadingUserCreation(false);
  }

  async function handleDownloadLimit(value) {
    setdownloadLimit(value);
    setLoadingdownloadLimit(true);
    await updatedownloadLimit({ key: "downloadLimit", value });
    setLoadingdownloadLimit(false);
  }

  async function handleChangeEfiClientid(value) {
    setEfiClientidType(value);
    setLoadingEfiClientidType(true);
    await updateeficlientid({ key: 'eficlientid', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingEfiClientidType(false);
  }

  async function handleChangeEfiClientsecret(value) {
    setEfiClientsecretType(value);
    setLoadingEfiClientsecretType(true);
    await updateeficlientsecret({ key: 'eficlientsecret', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingEfiClientsecretType(false);
  }

  async function handleChangeEfiChavepix(value) {
    setEfiChavepixType(value);
    setLoadingEfiChavepixType(true);
    await updateefichavepix({ key: 'efichavepix', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingEfiChavepixType(false);
  }

  async function handleChangempaccesstoken(value) {
    setmpaccesstokenType(value);
    setLoadingmpaccesstokenType(true);
    await updatempaccesstoken({ key: 'mpaccesstoken', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingmpaccesstokenType(false);
  }

  async function handleChangestripeprivatekey(value) {
    setstripeprivatekeyType(value);
    setLoadingstripeprivatekeyType(true);
    await updatestripeprivatekey({ key: 'stripeprivatekey', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingstripeprivatekeyType(false);
  }

  async function handleChangeasaastoken(value) {
    setasaastokenType(value);
    setLoadingasaastokenType(true);
    await updateasaastoken({ key: 'asaastoken', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingasaastokenType(false);
  }

  async function handleChangeInfinitepayHandle(value) {
    setInfinitepayHandle(value);
    setLoadingInfinitepayHandle(true);
    await updateinfinitepay({ key: 'infinitepayHandle', value: value.trim().replace(/^\$/, '') });
    toast.success('Operação atualizada com sucesso.');
    setLoadingInfinitepayHandle(false);
  }

  async function handleChangeInfinitepayEnabled(value) {
    setInfinitepayEnabled(value);
    setLoadingInfinitepayEnabled(true);
    await updateinfinitepay({ key: 'infinitepayEnabled', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingInfinitepayEnabled(false);
  }

  async function handleChangeInfinitepayRedirectUrl(value) {
    setInfinitepayRedirectUrl(value);
    setLoadingInfinitepayRedirectUrl(true);
    await updateinfinitepay({ key: 'infinitepayRedirectUrl', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingInfinitepayRedirectUrl(false);
  }

  async function handleChangeopenaitoken(value) {
    setopenaitokenType(value);
    setLoadingopenaitokenType(true);
    await updateopenaitoken({ key: 'openaikeyaudio', value });
    toast.success('Operação atualizada com sucesso.');
    setLoadingopenaitokenType(false);
  }

  async function handleChangeUserRating(value) {
    setUserRating(value);
    setLoadingUserRating(true);
    await update({ column: "userRating", data: value });
    setLoadingUserRating(false);
  }

  async function handleScheduleType(value) {
    setScheduleType(value);
    setLoadingScheduleType(true);
    await update({ column: "scheduleType", data: value });
    setLoadingScheduleType(false);
    if (typeof scheduleTypeChanged === "function") {
      scheduleTypeChanged(value);
    }
  }

  async function handleChatBotType(value) {
    setChatBotType(value);
    await update({ column: "chatBotType", data: value });
    if (typeof scheduleTypeChanged === "function") {
      setChatBotType(value);
    }
  }

  async function handleLGPDMessage(value) {
    setLGPDMessage(value);
    setLoadingLGPDMessage(true);
    await update({ column: "lgpdMessage", data: value });
    setLoadingLGPDMessage(false);
  }

  async function handletransferMessage(value) {
    setTransferMessage(value);
    setLoadingTransferMessage(true);
    await update({ column: "transferMessage", data: value });
    setLoadingTransferMessage(false);
  }

  async function handleGreetingAcceptedMessage(value) {
    setGreetingAcceptedMessage(value);
    setLoadingGreetingAcceptedMessage(true);
    await update({ column: "greetingAcceptedMessage", data: value });
    setLoadingGreetingAcceptedMessage(false);
  }

  async function handleAcceptCallWhatsappMessage(value) {
    setAcceptCallWhatsappMessage(value);
    setLoadingAcceptCallWhatsappMessage(true);
    await update({ column: "AcceptCallWhatsappMessage", data: value });
    setLoadingAcceptCallWhatsappMessage(false);
  }

  async function handlesendQueuePositionMessage(value) {
    setSendQueuePositionMessage(value);
    setLoadingSendQueuePositionMessage(true);
    await update({ column: "sendQueuePositionMessage", data: value });
    setLoadingSendQueuePositionMessage(false);
  }

  async function handleShowNotificationPending(value) {
    setShowNotificationPending(value);
    setLoadingShowNotificationPending(true);
    await update({ column: "showNotificationPending", data: value });
    setLoadingShowNotificationPending(false);
  }

  async function handleLGPDLink(value) {
    setLGPDLink(value);
    setLoadingLGPDLink(true);
    await update({ column: "lgpdLink", data: value });
    setLoadingLGPDLink(false);
  }

  async function handleLGPDDeleteMessage(value) {
    setLGPDDeleteMessage(value);
    setLoadingLGPDDeleteMessage(true);
    await update({ column: "lgpdDeleteMessage", data: value });
    setLoadingLGPDDeleteMessage(false);
  }

  async function handleLGPDConsent(value) {
    setLGPDConsent(value);
    setLoadingLGPDConsent(true);
    await update({ column: "lgpdConsent", data: value });
    setLoadingLGPDConsent(false);
  }

  async function handleLGPDHideNumber(value) {
    setLGPDHideNumber(value);
    setLoadingLGPDHideNumber(true);
    await update({ column: "lgpdHideNumber", data: value });
    setLoadingLGPDHideNumber(false);
  }

  async function handleSendGreetingAccepted(value) {
    setSendGreetingAccepted(value);
    setLoadingSendGreetingAccepted(true);
    await update({ column: "sendGreetingAccepted", data: value });
    setLoadingSendGreetingAccepted(false);
  }

  async function handleUserRandom(value) {
    setUserRandom(value);
    setLoadingUserRandom(true);
    await update({ column: "userRandom", data: value });
    setLoadingUserRandom(false);
  }

  async function handleSettingsTransfTicket(value) {
    setSettingsTransfTicket(value);
    setLoadingSettingsTransfTicket(true);
    await update({ column: "sendMsgTransfTicket", data: value });
    setLoadingSettingsTransfTicket(false);
  }

  async function handleAcceptCallWhatsapp(value) {
    setAcceptCallWhatsapp(value);
    setLoadingAcceptCallWhatsapp(true);
    await update({ column: "acceptCallWhatsapp", data: value });
    setLoadingAcceptCallWhatsapp(false);
  }

  async function handleSendSignMessage(value) {
    setSendSignMessage(value);
    setLoadingSendSignMessage(true);
    await update({ column: "sendSignMessage", data: value });
    localStorage.setItem("sendSignMessage", value === "enabled" ? true : false);
    setLoadingSendSignMessage(false);
  }

  async function handleSendGreetingMessageOneQueues(value) {
    setSendGreetingMessageOneQueues(value);
    setLoadingSendGreetingMessageOneQueues(true);
    await update({ column: "sendGreetingMessageOneQueues", data: value });
    setLoadingSendGreetingMessageOneQueues(false);
  }

  async function handleSendQueuePosition(value) {
    setSendQueuePosition(value);
    setLoadingSendQueuePosition(true);
    await update({ column: "sendQueuePosition", data: value });
    setLoadingSendQueuePosition(false);
  }

  async function handleSendFarewellWaitingTicket(value) {
    setSendFarewellWaitingTicket(value);
    setLoadingSendFarewellWaitingTicket(true);
    await update({ column: "sendFarewellWaitingTicket", data: value });
    setLoadingSendFarewellWaitingTicket(false);
  }

  async function handleAcceptAudioMessageContact(value) {
    setAcceptAudioMessageContact(value);
    setLoadingAcceptAudioMessageContact(true);
    await update({ column: "acceptAudioMessageContact", data: value });
    setLoadingAcceptAudioMessageContact(false);
  }

  async function handleEnableLGPD(value) {
    setEnableLGPD(value);
    setLoadingEnableLGPD(true);
    await update({ column: "enableLGPD", data: value });
    setLoadingEnableLGPD(false);
  }

  async function handleRequiredTag(value) {
    setRequiredTag(value);
    setLoadingRequiredTag(true);
    await update({ column: "requiredTag", data: value });
    setLoadingRequiredTag(false);
  }

  async function handleCloseTicketOnTransfer(value) {
    setCloseTicketOnTransfer(value);
    setLoadingCloseTicketOnTransfer(true);
    await update({ column: "closeTicketOnTransfer", data: value });
    setLoadingCloseTicketOnTransfer(false);
  }

  async function handleDirectTicketsToWallets(value) {
    setDirectTicketsToWallets(value);
    setLoadingDirectTicketsToWallets(true);
    await update({ column: "DirectTicketsToWallets", data: value });
    setLoadingDirectTicketsToWallets(false);
  }

  async function handleChangeNotificameHub(value) {
    setNotificameHubToken(value);
    setLoadingNotificameHubToken(true);
    await update({
      column: "notificameHub",
      data: value,
    });
    setLoadingNotificameHubToken(false);
  }

  async function handleSaveFirecrawlGlobalApiKey() {
    setLoadingFirecrawlGlobalApiKey(true);

    try {
      const { data } = await api.put("/firecrawl/config/global", {
        apiKey: firecrawlGlobalApiKey
      });

      setHasFirecrawlGlobalApiKey(Boolean(data?.hasGlobalApiKey));
      setFirecrawlGlobalMaskedKey(data?.globalApiKeyMasked || "");
      setFirecrawlGlobalApiKey("");
      toast.success(
        data?.hasGlobalApiKey
          ? "Chave global da Firecrawl salva com sucesso."
          : "Chave global da Firecrawl removida com sucesso."
      );
    } catch (error) {
      toast.error(
        error?.response?.data?.error ||
          error?.response?.data?.message ||
          "NÃ£o foi possÃ­vel salvar a chave global da Firecrawl."
      );
    }

    setLoadingFirecrawlGlobalApiKey(false);
  }

  return (
    <>
      <CompanyEcosystemModal
        open={ecosystemOpen}
        onClose={() => setEcosystemOpen(false)}
      />

      {/* Perfil da empresa: quem ela e, o que vende e para quem. Fica no topo
          das Configuracoes porque e o registro que todo o resto le: o agente
          que atende, o Copiloto e a retomada de conversa. */}
      <SectionAccordion title="🏢 Perfil da empresa" defaultExpanded>
        <CompanyProfileForm
          onOpenWizard={() => setEcosystemOpen(true)}
          reloadToken={ecosystemOpen}
        />
      </SectionAccordion>

      {/* Fuso horario e regiao: configuracao geral que todo o sistema le
          (Gestor Financeiro, faturas, IAs, agendamentos). */}
      <SectionAccordion title="🌍 Fuso horário e região" defaultExpanded>
        <TimezoneSettings oldSettings={oldSettings} />
      </SectionAccordion>

      {/* Emissao de NFS-e: link do emissor (gov.br por padrao). Configuracao
          geral lida pelo modulo Notas Fiscais do Gestor Financeiro IA. */}
      <SectionAccordion title="🧾 Emissão de nota fiscal (NFS-e)">
        <NfseSettings oldSettings={oldSettings} />
      </SectionAccordion>

      {/* Assinatura eletronica: chave da API do Autentique e modo sandbox,
          usados pelo modulo Contratos do Gestor Financeiro IA. */}
      <SectionAccordion title="✍️ Assinatura eletrônica (Autentique)">
        <AutentiqueSettings oldSettings={oldSettings} />
      </SectionAccordion>

      <SectionAccordion title="⚙️ Preferências gerais" defaultExpanded>
      <Grid spacing={3} container>
        {isSuper() && user.companyId === 1 ? (
          <Grid item xs={12}>
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <Box p={2}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <LockIcon style={{ color: grey[600] }} />
                  <strong>Firecrawl global</strong>
                </div>
                <div style={{ color: "#64748b", fontSize: 13, marginBottom: 12, lineHeight: 1.5 }}>
                  Configure aqui a chave global da Firecrawl para servir como fallback em toda a plataforma.
                  Se o usuÃ¡rio nÃ£o tiver chave pessoal, o sistema tenta usar esta chave global.
                </div>
                <Box display="flex" flexWrap="wrap" style={{ gap: 12 }}>
                  <TextField
                    variant="outlined"
                    type="password"
                    size="small"
                    fullWidth
                    label="API Key global da Firecrawl"
                    value={firecrawlGlobalApiKey}
                    onChange={(e) => setFirecrawlGlobalApiKey(e.target.value)}
                    placeholder={
                      hasFirecrawlGlobalApiKey
                        ? `Chave atual: ${firecrawlGlobalMaskedKey}`
                        : "Cole aqui a chave global da Firecrawl"
                    }
                    helperText={
                      hasFirecrawlGlobalApiKey
                        ? "Para remover a chave global, salve este campo em branco."
                        : "Sem chave global configurada."
                    }
                  />
                  <Button
                    variant="contained"
                    color="primary"
                    onClick={handleSaveFirecrawlGlobalApiKey}
                    disabled={loadingFirecrawlGlobalApiKey}
                    style={{ textTransform: "none", fontWeight: 700, minWidth: 180 }}
                  >
                    {loadingFirecrawlGlobalApiKey ? (
                      <CircularProgress size={18} color="inherit" />
                    ) : (
                      "Salvar Firecrawl"
                    )}
                  </Button>
                </Box>
              </Box>
              <Divider />
            </FormControl>
          </Grid>
        ) : null}

        {/* Campo de tipo de bot ocultado: o sistema permanece sempre em modo texto */}

        {/* LIMITAR DOWNLOAD */}
        {isSuper() ? (
          <Grid item xs={12}>
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <InputLabel id="downloadLimit-label">Limite de Download de Arquivos (MB)</InputLabel>
              <Select
                labelId="downloadLimit-label"
                value={downloadLimit}
                size="small"
                onChange={(e) => handleDownloadLimit(e.target.value)}
                style={{ backgroundColor: "white" }}
                startAdornment={
                  <InputAdornment position="start">
                    <DownloadIcon style={{ color: grey[500] }} />
                  </InputAdornment>
                }
              >
                <MenuItem value={"32"}>32</MenuItem>
                <MenuItem value={"64"}>64</MenuItem>
                <MenuItem value={"128"}>128</MenuItem>
                <MenuItem value={"256"}>256</MenuItem>
                <MenuItem value={"512"}>512</MenuItem>
                <MenuItem value={"1024"}>1024</MenuItem>
                <MenuItem value={"2048"}>2048</MenuItem>
              </Select>
              <FormHelperText>{loadingDownloadLimit && "Atualizando..."}</FormHelperText>
            </FormControl>
          </Grid>
        ) : null}

        {/* AGENDAMENTO DE EXPEDIENTE */}
        <Grid item xs={12}>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <InputLabel id="schedule-type-label">{i18n.t("settings.settings.options.officeScheduling")}</InputLabel>
            <Select
              labelId="schedule-type-label"
              value={scheduleType}
              onChange={(e) => handleScheduleType(e.target.value)}
              style={{ backgroundColor: "white" }}
              startAdornment={
                <InputAdornment position="start">
                  <ScheduleIcon style={{ color: grey[500] }} />
                </InputAdornment>
              }
            >
              <MenuItem value={"disabled"}>{i18n.t("settings.settings.options.disabled")}</MenuItem>
              <MenuItem value={"queue"}>{i18n.t("settings.settings.options.queueManagement")}</MenuItem>
              <MenuItem value={"company"}>{i18n.t("settings.settings.options.companyManagement")}</MenuItem>
              <MenuItem value={"connection"}>{i18n.t("settings.settings.options.connectionManagement")}</MenuItem>
            </Select>
            <FormHelperText>{loadingScheduleType && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
        </Grid>

        {/* CRIAÇÃO DE COMPANY/USERS */}
        {isSuper() ? (
          <Grid xs={12} sm={6} md={4} item>
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <div className={classes.switchContainer}>
                <Switch
                  checked={userCreation === "enabled"}
                  onChange={(e) => handleChangeUserCreation(e.target.checked ? "enabled" : "disabled")}
                  color="primary"
                />
                <span className={classes.switchLabel}>{i18n.t("settings.settings.options.creationCompanyUser")}</span>
              </div>
              <FormHelperText>{loadingUserCreation && i18n.t("settings.settings.options.updating")}</FormHelperText>
            </FormControl>
            <Divider />
          </Grid>
        ) : null}

        {/* AVALIAÇÕES */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="userRating-switch"
                checked={userRating === "enabled"}
                onChange={(e) => handleChangeUserRating(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.evaluations")}</span>
            </div>
            <FormHelperText>{loadingUserRating && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* ENVIAR SAUDAÇÃO AO ACEITAR O TICKET */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <Grid container direction="column" alignItems="center">
              <Switch
                id="sendGreetingAccepted-switch"
                checked={SendGreetingAccepted === "enabled"}
                onChange={(e) => handleSendGreetingAccepted(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <label htmlFor="sendGreetingAccepted-switch" style={{ marginTop: 8, color: "#757575" }}>
                {i18n.t("settings.settings.options.sendGreetingAccepted")}
              </label>
            </Grid>
            <FormHelperText style={{ textAlign: "center" }}>
              {loadingSendGreetingAccepted && i18n.t("settings.settings.options.updating")}
            </FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* ESCOLHER OPERADOR ALEATORIO */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="userRandom-switch"
                checked={UserRandom === "enabled"}
                onChange={(e) => handleUserRandom(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.userRandom")}</span>
            </div>
            <FormHelperText>{loadingUserRandom && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* ENVIAR MENSAGEM DE TRANSFERENCIA DE SETOR/ATENDENTE */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                checked={SettingsTransfTicket === "enabled"}
                onChange={(e) => handleSettingsTransfTicket(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.sendMsgTransfTicket")}</span>
            </div>
            <FormHelperText>{loadingSettingsTransfTicket && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* AVISO SOBRE LIGAÇÃO DO WHATSAPP */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="acceptCallWhatsapp-switch"
                checked={AcceptCallWhatsapp === "enabled"}
                onChange={(e) => handleAcceptCallWhatsapp(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.acceptCallWhatsapp")}</span>
            </div>
            <FormHelperText>{loadingAcceptCallWhatsapp && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* HABILITAR PARA O ATENDENTE RETIRAR O ASSINATURA */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                checked={sendSignMessage === "enabled"}
                onChange={(e) => handleSendSignMessage(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.sendSignMessage")}</span>
            </div>
            <FormHelperText>{loadingSendSignMessage && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* ENVIAR SAUDAÇÃO QUANDO HOUVER SOMENTE 1 FILA */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="sendGreetingMessageOneQueues-switch"
                checked={sendGreetingMessageOneQueues === "enabled"}
                onChange={(e) => handleSendGreetingMessageOneQueues(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.sendGreetingMessageOneQueues")}</span>
            </div>
            <FormHelperText>{loadingSendGreetingMessageOneQueues && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* ENVIAR MENSAGEM COM A POSIÇÃO DA FILA */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="sendQueuePosition-switch"
                checked={sendQueuePosition === "enabled"}
                onChange={(e) => handleSendQueuePosition(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.sendQueuePosition")}</span>
            </div>
            <FormHelperText>{loadingSendQueuePosition && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        {/* ENVIAR MENSAGEM DE DESPEDIDA NO AGUARDANDO */}
        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                checked={sendFarewellWaitingTicket === "enabled"}
                onChange={(e) => handleSendFarewellWaitingTicket(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.sendFarewellWaitingTicket")}</span>
            </div>
            <FormHelperText>{loadingSendFarewellWaitingTicket && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider /> 
        </Grid>

        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="acceptAudioMessageContact-switch"
                checked={acceptAudioMessageContact === "enabled"}
                onChange={(e) => handleAcceptAudioMessageContact(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.acceptAudioMessageContact")}</span>
            </div>
            <FormHelperText>{loadingAcceptAudioMessageContact && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="enableLGPD-switch"
                checked={enableLGPD === "enabled"}
                onChange={(e) => handleEnableLGPD(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.enableLGPD")}</span>
            </div>
            <FormHelperText>{loadingEnableLGPD && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="requiredTag-switch"
                checked={requiredTag === "enabled"}
                onChange={(e) => handleRequiredTag(e.target.checked ? "enabled" : "disabled")}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.requiredTag")}</span>
            </div>
            <FormHelperText>{loadingRequiredTag && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="closeTicketOnTransfer-switch"
                checked={closeTicketOnTransfer}
                onChange={(e) => handleCloseTicketOnTransfer(e.target.checked)}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.closeTicketOnTransfer")}</span>
            </div>
            <FormHelperText>{loadingCloseTicketOnTransfer && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>

        <Grid xs={12} sm={6} md={4} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <div className={classes.switchContainer}>
              <Switch
                id="showNotificationPending-switch"
                checked={showNotificationPending}
                onChange={(e) => handleShowNotificationPending(e.target.checked)}
                color="primary"
              />
              <span className={classes.switchLabel}>{i18n.t("settings.settings.options.showNotificationPending")}</span>
            </div>
            <FormHelperText>{loadingShowNotificationPending && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
          <Divider />
        </Grid>
      </Grid>
      </SectionAccordion>

      {/*-----------------LGPD-----------------*/}
      {enableLGPD === "enabled" && (
        <SectionAccordion title={`🔒 ${i18n.t("settings.settings.LGPD.title")}`}>
          <Grid spacing={1} container>
            <Grid xs={12} sm={6} md={12} item>
              <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
                <TextField
                  id="lgpdMessage"
                  name="lgpdMessage"
                  margin="dense"
                  multiline
                  rows={3}
                  label={i18n.t("settings.settings.LGPD.welcome")}
                  variant="outlined"
                  value={lgpdMessage}
                  onChange={(e) => handleLGPDMessage(e.target.value)}
                  style={{ backgroundColor: "white" }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <ChatIcon style={{ color: grey[500] }} />
                      </InputAdornment>
                    ),
                  }}
                />
                <FormHelperText>{loadinglgpdMessage && i18n.t("settings.settings.options.updating")}</FormHelperText>
              </FormControl>
            </Grid>
            <Grid xs={12} sm={6} md={12} item>
              <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
                <TextField
                  id="lgpdLink"
                  name="lgpdLink"
                  margin="dense"
                  label={i18n.t("settings.settings.LGPD.linkLGPD")}
                  variant="outlined"
                  value={lgpdLink}
                  onChange={(e) => handleLGPDLink(e.target.value)}
                  style={{ backgroundColor: "white" }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <LinkIcon style={{ color: grey[500] }} />
                      </InputAdornment>
                    ),
                  }}
                />
                <FormHelperText>{loadingLGPDLink && i18n.t("settings.settings.options.updating")}</FormHelperText>
              </FormControl>
            </Grid>
            {/* LGPD Manter ou não mensagem deletada pelo contato */}
            <Grid xs={12} sm={6} md={4} item>
              <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
                <InputLabel id="lgpdDeleteMessage-label">{i18n.t("settings.settings.LGPD.obfuscateMessageDelete")}</InputLabel>
                <Select
                  labelId="lgpdDeleteMessage-label"
                  value={lgpdDeleteMessage}
                  onChange={(e) => handleLGPDDeleteMessage(e.target.value)}
                  style={{ backgroundColor: "white" }}
                  startAdornment={
                    <InputAdornment position="start">
                      <DeleteIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  }
                >
                  <MenuItem value={"disabled"}>{i18n.t("settings.settings.LGPD.disabled")}</MenuItem>
                  <MenuItem value={"enabled"}>{i18n.t("settings.settings.LGPD.enabled")}</MenuItem>
                </Select>
                <FormHelperText>{loadingLGPDDeleteMessage && i18n.t("settings.settings.options.updating")}</FormHelperText>
              </FormControl>
            </Grid>
            {/* LGPD Sempre solicitar confirmação / consentimento dos dados */}
            <Grid xs={12} sm={6} md={4} item>
              <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
                <InputLabel id="lgpdConsent-label">{i18n.t("settings.settings.LGPD.alwaysConsent")}</InputLabel>
                <Select
                  labelId="lgpdConsent-label"
                  value={lgpdConsent}
                  onChange={(e) => handleLGPDConsent(e.target.value)}
                  style={{ backgroundColor: "white" }}
                  startAdornment={
                    <InputAdornment position="start">
                      <CheckCircleIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  }
                >
                  <MenuItem value={"disabled"}>{i18n.t("settings.settings.LGPD.disabled")}</MenuItem>
                  <MenuItem value={"enabled"}>{i18n.t("settings.settings.LGPD.enabled")}</MenuItem>
                </Select>
                <FormHelperText>{loadingLGPDConsent && i18n.t("settings.settings.options.updating")}</FormHelperText>
              </FormControl>
            </Grid>
            {/* LGPD Ofuscar número telefone para usuários */}
            <Grid xs={12} sm={6} md={4} item>
              <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
                <InputLabel id="lgpdHideNumber-label">{i18n.t("settings.settings.LGPD.obfuscatePhoneUser")}</InputLabel>
                <Select
                  labelId="lgpdHideNumber-label"
                  value={lgpdHideNumber}
                  onChange={(e) => handleLGPDHideNumber(e.target.value)}
                  style={{ backgroundColor: "white" }}
                  startAdornment={
                    <InputAdornment position="start">
                      <PhoneIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  }
                >
                  <MenuItem value={"disabled"}>{i18n.t("settings.settings.LGPD.disabled")}</MenuItem>
                  <MenuItem value={"enabled"}>{i18n.t("settings.settings.LGPD.enabled")}</MenuItem>
                </Select>
                <FormHelperText>{loadingLGPDHideNumber && i18n.t("settings.settings.options.updating")}</FormHelperText>
              </FormControl>
            </Grid>
          </Grid>
        </SectionAccordion>
      )}

      {isSuper() ? (
      <SectionAccordion title="💳 Gateways de Pagamento (global)">
      <Grid spacing={3} container>
        {isSuper() ? (
          <Tabs
            indicatorColor='primary'
            scrollButtons='on'
            variant='scrollable'
            className={classes.tab}
            style={{ marginBottom: 20, marginTop: 20, backgroundColor: "#444394", color: "white" }}
          >
            <Tab label='Configuração Pix Efí (GerenciaNet)' />
          </Tabs>
        ) : null}
      </Grid>

      <Grid spacing={3} container style={{ marginBottom: 10 }}>
        <Grid xs={12} sm={6} md={6} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='eficlientid'
                name='eficlientid'
                margin='dense'
                label='Client ID'
                variant='outlined'
                value={eficlientidType}
                onChange={(e) => handleChangeEfiClientid(e.target.value)}
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <VpnKeyIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingEfiClientidType && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
        <Grid xs={12} sm={6} md={6} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='eficlientsecret'
                name='eficlientsecret'
                margin='dense'
                label='Client Secret'
                variant='outlined'
                value={eficlientsecretType}
                onChange={(e) => handleChangeEfiClientsecret(e.target.value)}
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <LockIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingEfiClientsecretType && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
        <Grid xs={12} sm={12} md={12} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='efichavepix'
                name='efichavepix'
                margin='dense'
                label='Chave PIX'
                variant='outlined'
                value={efichavepixType}
                onChange={(e) => handleChangeEfiChavepix(e.target.value)}
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PaymentIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingEfiChavepixType && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
      </Grid>

      <Grid spacing={3} container>
        {isSuper() ? (
          <Tabs
            indicatorColor='primary'
            scrollButtons='on'
            variant='scrollable'
            className={classes.tab}
            style={{ marginBottom: 20, marginTop: 20, backgroundColor: "#444394", color: "white" }}
          >
            <Tab label='Mercado Pago' />
          </Tabs>
        ) : null}
      </Grid>

      <Grid spacing={3} container style={{ marginBottom: 10 }}>
        <Grid xs={12} sm={12} md={12} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='mpaccesstoken'
                name='mpaccesstoken'
                margin='dense'
                label='Access Token'
                variant='outlined'
                value={mpaccesstokenType}
                onChange={(e) => handleChangempaccesstoken(e.target.value)}
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <VpnKeyIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingmpaccesstokenType && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
      </Grid>

      <Grid spacing={3} container>
        {isSuper() ? (
          <Tabs
            indicatorColor='primary'
            scrollButtons='on'
            variant='scrollable'
            className={classes.tab}
            style={{ marginBottom: 20, marginTop: 20, backgroundColor: "#444394", color: "white" }}
          >
            <Tab label='Stripe' />
          </Tabs>
        ) : null}
      </Grid>

      <Grid spacing={3} container style={{ marginBottom: 10 }}>
        <Grid xs={12} sm={12} md={12} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='stripeprivatekey'
                name='stripeprivatekey'
                margin='dense'
                label='Stripe Private Key'
                variant='outlined'
                value={stripeprivatekeyType}
                onChange={(e) => handleChangestripeprivatekey(e.target.value)}
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <LockIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingstripeprivatekeyType && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
      </Grid>

      <Grid spacing={3} container>
        {isSuper() ? (
          <Tabs
            indicatorColor='primary'
            scrollButtons='on'
            variant='scrollable'
            className={classes.tab}
            style={{ marginBottom: 20, marginTop: 20, backgroundColor: "#444394", color: "white" }}
          >
            <Tab label='ASAAS' />
          </Tabs>
        ) : null}
      </Grid>

      <Grid spacing={3} container style={{ marginBottom: 10 }}>
        <Grid xs={12} sm={12} md={12} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='asaastoken'
                name='asaastoken'
                margin='dense'
                label='Token Asaas'
                variant='outlined'
                value={asaastokenType}
                onChange={(e) => handleChangeasaastoken(e.target.value)}
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <VpnKeyIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingasaastokenType && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
      </Grid>

      {/* InfinitePay: identificada apenas pelo HANDLE (InfiniteTag, sem $) —
          NÃO usa API token/secret. Checkout: Pix grátis ou cartão até 12x. */}
      <Grid spacing={3} container>
        {isSuper() ? (
          <Tabs
            indicatorColor='primary'
            scrollButtons='on'
            variant='scrollable'
            className={classes.tab}
            style={{ marginBottom: 20, marginTop: 20, backgroundColor: "#444394", color: "white" }}
          >
            <Tab label='InfinitePay (Checkout)' />
          </Tabs>
        ) : null}
      </Grid>

      <Grid spacing={3} container style={{ marginBottom: 10 }}>
        <Grid xs={12} sm={6} md={5} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='infinitepayhandle'
                name='infinitepayhandle'
                margin='dense'
                label='Handle (InfiniteTag)'
                variant='outlined'
                value={infinitepayHandle}
                onChange={(e) => handleChangeInfinitepayHandle(e.target.value)}
                placeholder='seu-handle (sem o $)'
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <PaymentIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>
                {loadingInfinitepayHandle
                  ? 'Atualizando...'
                  : 'A InfinitePay não usa token — só o seu handle do app, sem o $.'}
              </FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
        <Grid xs={12} sm={6} md={5} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='infinitepayredirect'
                name='infinitepayredirect'
                margin='dense'
                label='Redirect URL padrão (opcional)'
                variant='outlined'
                value={infinitepayRedirectUrl}
                onChange={(e) => handleChangeInfinitepayRedirectUrl(e.target.value)}
                placeholder='https://seu-site.com/obrigado'
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <LinkIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingInfinitepayRedirectUrl && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
        <Grid xs={12} sm={6} md={2} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <div className={classes.switchContainer}>
                <Switch
                  checked={infinitepayEnabled === "enabled"}
                  onChange={(e) => handleChangeInfinitepayEnabled(e.target.checked ? "enabled" : "disabled")}
                  color="primary"
                />
                <span className={classes.switchLabel}>InfinitePay ativa</span>
              </div>
              <FormHelperText>{loadingInfinitepayEnabled && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
      </Grid>
      </SectionAccordion>
      ) : null}

      {isSuper() ? (
      <SectionAccordion title="🔑 Integrações e chaves">
      <Grid spacing={3} container>
        {isSuper() ? (
          <Tabs
            indicatorColor='primary'
            scrollButtons='on'
            variant='scrollable'
            className={classes.tab}
            style={{ marginBottom: 20, marginTop: 20, backgroundColor: "#444394", color: "white" }}
          >
            <Tab label='OpenAI API KEY Transcrição de áudio (Para todas empresas)' />
          </Tabs>
        ) : null}
      </Grid>

      <Grid spacing={3} container style={{ marginBottom: 10 }}>
        <Grid xs={12} sm={12} md={12} item>
          {isSuper() ? (
            <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
              <TextField
                id='openaikeyaudio'
                name='openaikeyaudio'
                margin='dense'
                label='OpenAI API Key'
                variant='outlined'
                value={openaitokenType}
                onChange={(e) => handleChangeopenaitoken(e.target.value)}
                style={{ backgroundColor: "white" }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <VpnKeyIcon style={{ color: grey[500] }} />
                    </InputAdornment>
                  ),
                }}
              />
              <FormHelperText>{loadingopenaitokenType && 'Atualizando...'}</FormHelperText>
            </FormControl>
          ) : null}
        </Grid>
      </Grid>
      </SectionAccordion>
      ) : null}

      <SectionAccordion title="💬 Mensagens personalizadas">
      <Grid spacing={1} container>
        <Grid xs={12} sm={6} md={6} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <TextField
              id="transferMessage"
              name="transferMessage"
              margin="dense"
              multiline
              rows={3}
              label={i18n.t("settings.settings.customMessages.transferMessage")}
              variant="outlined"
              value={transferMessage}
              required={SettingsTransfTicket === "enabled"}
              onChange={(e) => handletransferMessage(e.target.value)}
              style={{ backgroundColor: "white" }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <TransferWithinAStationIcon style={{ color: grey[500] }} />
                  </InputAdornment>
                ),
              }}
            />
            <FormHelperText>{loadingTransferMessage && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
        </Grid>

        <Grid xs={12} sm={6} md={6} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <TextField
              id="greetingAcceptedMessage"
              name="greetingAcceptedMessage"
              margin="dense"
              multiline
              rows={3}
              label={i18n.t("settings.settings.customMessages.greetingAcceptedMessage")}
              variant="outlined"
              value={greetingAcceptedMessage}
              required={SendGreetingAccepted === "enabled"}
              onChange={(e) => handleGreetingAcceptedMessage(e.target.value)}
              style={{ backgroundColor: "white" }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SendIcon style={{ color: grey[500] }} />
                  </InputAdornment>
                ),
              }}
            />
            <FormHelperText>{loadingGreetingAcceptedMessage && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
        </Grid>

        <Grid xs={12} sm={6} md={6} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <TextField
              id="AcceptCallWhatsappMessage"
              name="AcceptCallWhatsappMessage"
              margin="dense"
              multiline
              rows={3}
              label={i18n.t("settings.settings.customMessages.AcceptCallWhatsappMessage")}
              variant="outlined"
              required={AcceptCallWhatsapp === "disabled"}
              value={AcceptCallWhatsappMessage}
              onChange={(e) => handleAcceptCallWhatsappMessage(e.target.value)}
              style={{ backgroundColor: "white" }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <CallIcon style={{ color: grey[500] }} />
                  </InputAdornment>
                ),
              }}
            />
            <FormHelperText>{loadingAcceptCallWhatsappMessage && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
        </Grid>

        <Grid xs={12} sm={6} md={6} item>
          <FormControl className={classes.selectContainer} style={{ backgroundColor: "white" }}>
            <TextField
              id="sendQueuePositionMessage"
              name="sendQueuePositionMessage"
              margin="dense"
              multiline
              required={sendQueuePosition === "enabled"}
              rows={3}
              label={i18n.t("settings.settings.customMessages.sendQueuePositionMessage")}
              variant="outlined"
              value={sendQueuePositionMessage}
              onChange={(e) => handlesendQueuePositionMessage(e.target.value)}
              style={{ backgroundColor: "white" }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <QueueIcon style={{ color: grey[500] }} />
                  </InputAdornment>
                ),
              }}
            />
            <FormHelperText>{loadingSendQueuePositionMessage && i18n.t("settings.settings.options.updating")}</FormHelperText>
          </FormControl>
        </Grid>
        <Grid spacing={3} container>
          <Grid xs={12} sm={12} md={12} item>
            <FormControl className={`${classes.selectFocus} ${classes.labelFocus} ${classes.selectContainer}`}>
              <TextField
                id="HUB"
                name="HUB"
                margin="dense"
                multiline
                rows={3}
                label="Token NotificameHub"
                variant="outlined"
                value={notificameHubToken}
                onChange={async (e) => {
                  handleChangeNotificameHub(e.target.value);
                }}
              >
              </TextField>
              <FormHelperText>
                {loadingNotificameHubToken && i18n.t("settings.settings.options.updating")}
              </FormHelperText>
            </FormControl>
          </Grid>
        </Grid>

      </Grid>
      </SectionAccordion>
    </>
  );
}
