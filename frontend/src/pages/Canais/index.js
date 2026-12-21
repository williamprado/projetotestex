import React, { useState, useCallback, useContext, useEffect } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import { add, format, parseISO } from "date-fns";
import moment from "moment";

import Menu from "@material-ui/core/Menu";
import MenuItem from "@material-ui/core/MenuItem";
import PopupState, { bindTrigger, bindMenu } from "material-ui-popup-state";
import { makeStyles } from "@material-ui/core/styles";
import { green } from "@material-ui/core/colors";
import {
  Button,
  Tooltip,
  Typography,
  CircularProgress,
  Box,
  IconButton,
  TextField,
  InputAdornment,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
} from "@material-ui/core";
import {
  Edit,
  SignalCellularConnectedNoInternet2Bar,
  SignalCellularConnectedNoInternet0Bar,
  SignalCellular4Bar,
  CropFree,
  DeleteOutline,
  Facebook,
  Instagram,
  MusicNote,
  WhatsApp,
  Search as SearchIcon,
  Link as LinkIcon,
  Message as MessengerIcon,
  Email as EmailIcon,
  Language as LanguageIcon,
  Add as AddIcon,
  Replay as RepeatIcon,
  PowerSettingsNew as PowerIcon,
  ExitToApp as LogoutIcon,
  CropFree as QrCodeIcon,
} from "@material-ui/icons";
import RestartAltIcon from "@mui/icons-material/RestartAlt";

import api from "../../services/api";
import { i18n } from "../../translate/i18n";
import toastError from "../../errors/toastError";
import useSafeApi from "../../hooks/useSafeApi";
import { useSocket } from "../../context/SocketContext";
import SafeComponent from "../../components/SafeComponent";
import FacebookInstagramModal from "../../components/FacebookInstagramModal";
import { getEnvVariable } from "../../config";
import { AuthContext } from "../../context/Auth/AuthContext";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { Can } from "../../components/Can";
import ForbiddenPage from "../../components/ForbiddenPage";
import ConfirmationModal from "../../components/ConfirmationModal";
import QrcodeModal from "../../components/QrcodeModal";
import WhatsAppModal from "../../components/WhatsAppModal";
import EmailChannelModal from "../../components/EmailChannelModal";
import UniversalHttpChannelModal from "../../components/UniversalHttpChannelModal";
import ReassignWhatsappModal from "../../components/ReassignWhatsappModal";
import usePlans from "../../hooks/usePlans";
import formatSerializedId from "../../utils/formatSerializedId";
import notificame_logo from "../../assets/notificame_logo.png";
import ChannelHubConnect from "../../components/ChannelHubConnect";

const confirmationModalInitialState = {
  action: "",
  title: "",
  message: "",
  whatsAppId: "",
  channel: "",
};

const ChannelModal = ({ open, onClose }) => {
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle>Canal Hub NotificaMe</DialogTitle>
      <DialogContent>
        <Typography>Configurações do Hub em breve...</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="primary">Fechar</Button>
      </DialogActions>
    </Dialog>
  );
};

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    flexDirection: "column",
    // Altura do espaco que o layout reserva, nao da janela inteira: a area
    // de conteudo ja desconta cabecalho e barra inferior do celular. Com
    // 100vh a pagina passava do fim da tela e o rodape dela ficava
    // inalcancavel no mobile.
    height: "100%",
    minHeight: 0,
    backgroundColor: "#f5f5f5",
    ...theme.scrollbarStyles
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "20px 24px",
    borderBottom: "1px solid #e0e0e0",
    backgroundColor: "#f5f5f5",
    flexWrap: "wrap",
    gap: 12
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 16
  },
  headerIcon: {
    width: 56,
    height: 56,
    borderRadius: "50%",
    backgroundColor: "#e8f5e9",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    "& svg": {
      fontSize: 28,
      color: "#43a047"
    }
  },
  headerTitle: {
    fontSize: "1.5rem",
    fontWeight: 600,
    color: "#1a1a1a"
  },
  headerSubtitle: {
    fontSize: "0.85rem",
    color: "#666",
    marginTop: 4
  },
  headerActions: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap"
  },
  addButton: {
    width: 48,
    height: 48,
    minWidth: 48,
    borderRadius: "50%",
    backgroundColor: "#1a1a1a",
    color: "#fff",
    padding: 0,
    "&:hover": {
      backgroundColor: "#333",
      transform: "scale(1.05)"
    },
    transition: "all 0.2s ease"
  },
  ghostButton: {
    borderRadius: 999,
    border: "1px solid #d0d0d0",
    color: "#333",
    padding: "8px 16px",
    textTransform: "none",
    fontWeight: 600,
    fontSize: "0.8rem",
    "&:hover": {
      borderColor: "#1a1a1a",
      color: "#1a1a1a",
      backgroundColor: "transparent"
    }
  },
  searchField: {
    minWidth: 200,
    "& .MuiInputBase-root": {
      backgroundColor: "#fff",
      borderRadius: 8,
      border: "1px solid #e0e0e0",
      padding: "4px 12px",
      fontSize: "0.875rem",
      "&:hover": {
        borderColor: "#e0e0e0"
      },
      "&.Mui-focused": {
        borderColor: "#e0e0e0"
      },
      "&::before, &::after": {
        display: "none"
      }
    },
    "& .MuiInputBase-input": {
      padding: "6px 0",
      "&::placeholder": {
        color: "#9e9e9e",
        opacity: 1
      }
    }
  },
  content: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    padding: "20px 24px",
    gap: 16,
    minHeight: 0
  },
  listWrapper: {
    flex: 1,
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: 12,
    paddingBottom: 20
  },
  card: {
    display: "flex",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: "18px 20px",
    boxShadow: "0 12px 24px rgba(15,23,42,0.08)",
    gap: 16,
    transition: "transform 0.2s ease, box-shadow 0.2s ease",
    "&:hover": {
      transform: "translateY(-2px)",
      boxShadow: "0 20px 32px rgba(15,23,42,0.12)"
    }
  },
  channelIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    "& svg": {
      fontSize: 28
    }
  },
  cardInfo: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    gap: 4
  },
  metaRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    fontSize: "0.85rem",
    color: "#555"
  },
  statusBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px",
    borderRadius: 999,
    fontSize: "0.75rem",
    fontWeight: 600
  },
  statusConnected: {
    backgroundColor: "#e8f5e9",
    color: "#2e7d32"
  },
  statusDisconnected: {
    backgroundColor: "#ffebee",
    color: "#c62828"
  },
  statusOpening: {
    backgroundColor: "#fff3e0",
    color: "#ef6c00"
  },
  statusQrcode: {
    backgroundColor: "#e3f2fd",
    color: "#1565c0"
  },
  cardActions: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap"
  },
  actionButton: {
    borderRadius: 10,
    textTransform: "none",
    fontWeight: 600,
    fontSize: "0.75rem",
    padding: "6px 10px",
    minHeight: 34
  },
  editButton: {
    backgroundColor: "#e3f2fd",
    color: "#1976d2",
    "&:hover": {
      backgroundColor: "#bbdefb"
    }
  },
  deleteButton: {
    backgroundColor: "#ffebee",
    color: "#d32f2f",
    "&:hover": {
      backgroundColor: "#ffcdd2"
    }
  },
  qrButton: {
    backgroundColor: "#e8f5e9",
    color: "#43a047",
    "&:hover": {
      backgroundColor: "#c8e6c9"
    }
  },
  loadingBox: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "40px 0",
    justifyContent: "center"
  },
  emptyState: {
    borderRadius: 16,
    backgroundColor: "#fff",
    textAlign: "center",
    padding: "60px 20px",
    color: "#999",
    "& svg": {
      fontSize: 48,
      marginBottom: 12,
      color: "#d9d9d9"
    }
  },
  importCard: {
    backgroundColor: "#fff3e0",
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    display: "flex",
    alignItems: "center",
    gap: 16
  },
  customTableCell: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  tooltip: {
    backgroundColor: "#f5f5f9",
    color: "rgba(0, 0, 0, 0.87)",
    fontSize: theme.typography.pxToRem(14),
    border: "1px solid #dadde9",
    maxWidth: 450,
  },
  tooltipPopper: {
    textAlign: "center",
  },
  buttonProgress: {
    color: green[500],
  },
}));

function CircularProgressWithLabel(props) {
  return (
    <Box position="relative" display="inline-flex">
      <CircularProgress variant="determinate" {...props} />
      <Box
        top={0}
        left={0}
        bottom={0}
        right={0}
        position="absolute"
        display="flex"
        alignItems="center"
        justifyContent="center"
      >
        <Typography
          variant="caption"
          component="div"
          color="textSecondary"
        >{`${Math.round(props.value)}%`}</Typography>
      </Box>
    </Box>
  );
}

const CustomToolTip = ({ title, content, children }) => {
  const classes = useStyles();

  return (
    <Tooltip
      arrow
      classes={{
        tooltip: classes.tooltip,
        popper: classes.tooltipPopper,
      }}
      title={
        <React.Fragment>
          <Typography gutterBottom color="inherit">
            {title}
          </Typography>
          {content && <Typography>{content}</Typography>}
        </React.Fragment>
      }
    >
      {children}
    </Tooltip>
  );
};

const IconChannel = (channel) => {
  switch (channel) {
    case "facebook":
      return <Facebook style={{ color: "#3b5998" }} />;
    case "instagram":
      return <Instagram style={{ color: "#e1306c" }} />;
    case "whatsapp":
      return <WhatsApp style={{ color: "#25d366" }} />;
    case "whatsapp_official":
      return <WhatsApp style={{ color: "#128C7E" }} />;
    case "whatsapp_whaileys":
      return <WhatsApp style={{ color: "#00897B" }} />;
    case "whatsapp_wacalls":
      return <WhatsApp style={{ color: "#00897B" }} />;
    case "email":
      return <EmailIcon style={{ color: "#2e7d32" }} />;
    case "http":
      return <LanguageIcon style={{ color: "#1976d2" }} />;
    default:
      return "error";
  }
};

const Connections = () => {
  const classes = useStyles();

  const { whatsApps, loading, error: whatsAppError } = useContext(WhatsAppsContext);
  const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false);
  const [statusImport, setStatusImport] = useState([]);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedWhatsApp, setSelectedWhatsApp] = useState(null);
  const [modalChannel, setModalChannel] = useState(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [hubChannelModalOpen, setHubChannelModalOpen] = useState(false);
  const [fbIgModalOpen, setFbIgModalOpen] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [httpModalOpen, setHttpModalOpen] = useState(false);
  const [reassignModalOpen, setReassignModalOpen] = useState(false);
  const [selectedEmailChannel, setSelectedEmailChannel] = useState(null);
  const [selectedHttpChannel, setSelectedHttpChannel] = useState(null);
  const [searchParam, setSearchParam] = useState("");
  const { handleLogout, user } = useContext(AuthContext);
  const history = useHistory();
  const { isReady, on } = useSocket();
  const [planConfig, setPlanConfig] = useState([]);
  const [confirmModalInfo, setConfirmModalInfo] = useState(confirmationModalInitialState);
  const plan = planConfig?.plan || {};
  const canUseWhatsapp = plan.useWhatsapp !== false;
  const canUseFacebook = plan.useFacebook !== false;
  const canUseInstagram = plan.useInstagram !== false;
  // Integrações preservadas no código, mas indisponíveis durante a nova arquitetura.
  const canUseWhatsMeow = false;
  const canUseWacalls = Boolean(plan.useWhatsmeowVoip);
  const canUseWhaleys = Boolean(plan.whatsapp_whaleys);
  const canUseEmail = Boolean(plan.email);
  const canUseNotificaMehub = Boolean(plan.notifica_mehub);
  const backendUrl = getEnvVariable("REACT_APP_BACKEND_URL");
  const facebookAppId = getEnvVariable("REACT_APP_FACEBOOK_APP_ID");

  const handleSearch = (event) => {
    setSearchParam(event.target.value.toLowerCase());
  };

  const nativeConnections = whatsApps.filter((conn) => !conn.zernioAccountId && conn.provider !== "zernio" && (conn.channel !== "support" || user?.super));
  const filteredConnections = nativeConnections.filter((conn) =>
    conn.name.toLowerCase().includes(searchParam)
  );

  const companyId = user.companyId;

  const { getPlanCompany } = usePlans();

  useEffect(() => {
    async function fetchData() {
      const planConfigs = await getPlanCompany(undefined, companyId);
      setPlanConfig(planConfigs);
    }
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  var before = moment(moment().format()).isBefore(user.company.dueDate);

  // Se a empresa estiver ativa, permite acesso mesmo com fatura vencida
  if (before !== true && !user.company.status) {
    handleLogout();
  }

  const openMetaOAuth = (channel) => {
    if (!facebookAppId) {
      toast.error("FACEBOOK_APP_ID não configurado no frontend.");
      return;
    }

    if (!backendUrl) {
      toast.error("BACKEND_URL não configurado no frontend.");
      return;
    }

    const state = String(companyId);

    if (channel === "instagram") {
      const params = new URLSearchParams({
        force_reauth: "true",
        client_id: facebookAppId,
        redirect_uri: `${backendUrl}/instagram-callback`,
        response_type: "code",
        scope: [
          "instagram_business_basic",
          "instagram_business_manage_messages",
          "instagram_business_manage_comments",
          "instagram_business_content_publish",
          "instagram_business_manage_insights"
        ].join(","),
        state
      });

      window.open(`https://www.instagram.com/oauth/authorize?${params.toString()}`, "_blank", "width=720,height=720");
      return;
    }

    const params = new URLSearchParams({
      client_id: facebookAppId,
      redirect_uri: `${backendUrl}/facebook-callback`,
      response_type: "code",
      scope: [
        "public_profile",
        "pages_messaging",
        "pages_show_list",
        "pages_manage_metadata",
        "pages_read_engagement",
        "business_management"
      ].join(","),
      state
    });

    window.open(`https://www.facebook.com/v18.0/dialog/oauth?${params.toString()}`, "_blank", "width=720,height=720");
  };

  useEffect(() => {
    if (!isReady || !user.companyId) return;

    const channel = `importMessages-${user.companyId}`;

    const cleanup = on(channel, (data) => {
      if (data.action === "refresh") {
        setStatusImport([]);
        history.go(0);
      }
      if (data.action === "update") {
        setStatusImport(data.status);
      }
    });

    return cleanup;
  }, [isReady, user.companyId, history]);

  const handleStartWhatsAppSession = async (whatsAppId, whatsApp) => {
    try {
      if (whatsApp?.channel === "whatsapp_wacalls") {
        await api.post(`/call-providers/wacalls/connections/${whatsAppId}/pair`);
        handleOpenQrModal(whatsApp);
        return;
      }
      if (whatsApp?.zernioAccountId) { toast.info("Conecte novamente esta conta em Canais Sociais (Hub)."); return; }
      await api.post(`/whatsappsession/${whatsAppId}`);
      // whatsmeow: o QR vem do serviço Go — abre a modal que faz o polling.
      if (whatsApp?.channel === "whatsapp_whatsmeow" || whatsApp?.provider === "whatsmeow") {
        handleOpenQrModal(whatsApp);
      }
    } catch (err) {
      toastError(err);
    }
  };

  const handleRequestNewQrCode = async (whatsAppId) => {
    try {
      const connection = whatsApps.find(item => String(item.id) === String(whatsAppId));
      if (connection?.channel === "whatsapp_wacalls") {
        await api.post(`/call-providers/wacalls/connections/${whatsAppId}/pair`);
        handleOpenQrModal(connection);
        return;
      }
      if (connection?.zernioAccountId) { toast.info("Conecte novamente esta conta em Canais Sociais (Hub)."); return; }
      await api.put(`/whatsappsession/${whatsAppId}`);
    } catch (err) {
      toastError(err);
    }
  };

  const handleOpenWhatsAppModal = () => {
    setSelectedWhatsApp(null);
    setModalChannel("whatsapp");
    setWhatsAppModalOpen(true);
  };

  const handleOpenWhatsAppOfficialModal = () => {
    console.log("Abrindo modal WhatsApp Oficial");
    setSelectedWhatsApp(null);
    setModalChannel("whatsapp_official");
    setWhatsAppModalOpen(true);
  };

  const handleOpenWhatsAppWhaileysModal = () => {
    setSelectedWhatsApp(null);
    setModalChannel("whatsapp_whaileys");
    setWhatsAppModalOpen(true);
  };

  const handleOpenWhatsAppWhatsMeowModal = () => {
    setSelectedWhatsApp(null);
    setModalChannel("whatsapp_whatsmeow");
    setWhatsAppModalOpen(true);
  };

  const handleOpenEmailModal = () => {
    setSelectedEmailChannel(null);
    setEmailModalOpen(true);
  };

  const handleOpenHttpModal = () => {
    setSelectedHttpChannel(null);
    setHttpModalOpen(true);
  };

  const handleCloseEmailModal = () => {
    setEmailModalOpen(false);
    setSelectedEmailChannel(null);
  };

  const handleCloseHttpModal = () => {
    setHttpModalOpen(false);
    setSelectedHttpChannel(null);
  };

  const handleSyncEmailChannel = async (channelId) => {
    try {
      await api.post(`/email-channels/${channelId}/sync`);
      toast.success("Sincronização de e-mail iniciada.");
    } catch (err) {
      toastError(err);
    }
  };

  const handleCloseWhatsAppModal = useCallback(() => {
    setWhatsAppModalOpen(false);
    setSelectedWhatsApp(null);
    setModalChannel(null);
  }, [setSelectedWhatsApp, setWhatsAppModalOpen]);

  const handleOpenQrModal = (whatsApp) => {
    setSelectedWhatsApp(whatsApp);
    setQrModalOpen(true);
  };

  const handleCloseQrModal = useCallback(() => {
    setSelectedWhatsApp(null);
    setQrModalOpen(false);
  }, [setQrModalOpen, setSelectedWhatsApp]);

  const handleEditConnection = (whatsApp) => {
    if (whatsApp.channel === "support") {
      history.push("/support-channels");
      return;
    }
    if (whatsApp.channel === "email") {
      setSelectedEmailChannel(whatsApp);
      setEmailModalOpen(true);
      return;
    }

    if (whatsApp.channel === "http") {
      setSelectedHttpChannel(whatsApp);
      setHttpModalOpen(true);
      return;
    }

    setSelectedWhatsApp(whatsApp);
    setModalChannel(whatsApp.channel);

    // Abrir modal específico baseado no canal
    if (whatsApp.channel === "facebook" || whatsApp.channel === "instagram") {
      setFbIgModalOpen(true);
    } else {
      setWhatsAppModalOpen(true);
    }
  };

  const openInNewTab = (url) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleOpenConfirmationModal = (action, whatsAppId, channel) => {
    if (action === "disconnect") {
      setConfirmModalInfo({
        action: action,
        title: i18n.t("connections.confirmationModal.disconnectTitle"),
        message: i18n.t("connections.confirmationModal.disconnectMessage"),
        whatsAppId: whatsAppId,
        channel: channel,
      });
    }

    if (action === "delete") {
      setConfirmModalInfo({
        action: action,
        title: channel === "support" ? "Excluir canal de suporte?" : i18n.t("connections.confirmationModal.deleteTitle"),
        message: channel === "support" ? "O canal será removido de Suporte e Canais. O widget deixará de funcionar; tickets e mensagens existentes serão preservados." : i18n.t("connections.confirmationModal.deleteMessage"),
        whatsAppId: whatsAppId,
        channel: channel,
      });
    }
    if (action === "closedImported") {
      setConfirmModalInfo({
        action: action,
        title: i18n.t("connections.confirmationModal.closedImportedTitle"),
        message: i18n.t("connections.confirmationModal.closedImportedMessage"),
        whatsAppId: whatsAppId,
        channel: "",
      });
    }
    setConfirmModalOpen(true);
  };

  const handleSubmitConfirmationModal = async () => {
    if (confirmModalInfo.action === "disconnect") {
      try {
        const connection = whatsApps.find(item => String(item.id) === String(confirmModalInfo.whatsAppId));
        if (connection?.zernioAccountId) {
          await api.post("/channel-hub/disconnect", { accountId: connection.zernioAccountId });
        } else if (confirmModalInfo.channel === "whatsapp" || confirmModalInfo.channel === "whatsapp_whaileys") {
          await api.delete(`/whatsappsession/${confirmModalInfo.whatsAppId}`);
        } else {
          await api.put(`/whatsapp/${confirmModalInfo.whatsAppId}`, {
            status: "DISCONNECTED",
          });
        }
      } catch (err) {
        toastError(err);
      }
    }

    if (confirmModalInfo.action === "delete") {
      try {
        // Usar endpoint diferente dependendo do canal
        const endpoint = confirmModalInfo.channel === "whatsapp_official"
          ? `/whatsapp-official/${confirmModalInfo.whatsAppId}`
          : confirmModalInfo.channel === "email"
            ? `/email-channels/${confirmModalInfo.whatsAppId}`
            : `/whatsapp/${confirmModalInfo.whatsAppId}`;
        await api.delete(endpoint);
        if (confirmModalInfo.channel === "support") window.dispatchEvent(new Event("wa-support-channels-changed"));
        toast.success(i18n.t("connections.toasts.deleted"));
      } catch (err) {
        toastError(err);
      }
    }
    if (confirmModalInfo.action === "closedImported") {
      try {
        await api.post(`/closedimported/${confirmModalInfo.whatsAppId}`);
        toast.success(i18n.t("connections.toasts.closedimported"));
      } catch (err) {
        toastError(err);
      }
    }

    setConfirmModalInfo(confirmationModalInitialState);
  };

  const renderImportButton = (whatsApp) => {
    if (whatsApp?.statusImportMessages === "renderButtonCloseTickets") {
      return (
        <Button
          style={{ marginLeft: 12 }}
          size="small"
          variant="outlined"
          color="primary"
          onClick={() => {
            handleOpenConfirmationModal("closedImported", whatsApp.id, whatsApp.channel);
          }}
        >
          {i18n.t("connections.buttons.closedImported")}
        </Button>
      );
    }

    if (whatsApp?.importOldMessages) {
      let isTimeStamp = !isNaN(
        new Date(Math.floor(whatsApp?.statusImportMessages)).getTime()
      );

      if (isTimeStamp) {
        const ultimoStatus = new Date(
          Math.floor(whatsApp?.statusImportMessages)
        ).getTime();
        const dataLimite = +add(ultimoStatus, { seconds: +35 }).getTime();
        if (dataLimite > new Date().getTime()) {
          return (
            <>
              <Button
                disabled
                style={{ marginLeft: 12 }}
                size="small"
                endIcon={
                  <CircularProgress
                    size={12}
                    className={classes.buttonProgress}
                  />
                }
                variant="outlined"
                color="primary"
              >
                {i18n.t("connections.buttons.preparing")}
              </Button>
            </>
          );
        }
      }
    }
  };

  const renderActionButtons = (whatsApp) => {
    if (whatsApp.channel === "support") return null;
    if (whatsApp.channel === "email") {
      return (
        <Button
          startIcon={<RepeatIcon />}
          size="small"
          variant="outlined"
          style={{
            color: "white",
            backgroundColor: "#2e7d32",
            boxShadow: "none",
            borderRadius: "5px",
          }}
          onClick={() => handleSyncEmailChannel(whatsApp.id)}
        >
          Sincronizar
        </Button>
      );
    }

    return (
      <>
        {whatsApp.channel === "whatsapp_whatsmeow" && whatsApp.status !== "CONNECTED" && (
          <Can
            role={
              user.profile === "user" && user.allowConnections === "enabled"
                ? "admin"
                : user.profile
            }
            perform="connections-page:addConnection"
            yes={() => (
              <Button
                startIcon={<QrCodeIcon />}
                size="small"
                variant="contained"
                style={{
                  color: "white",
                  backgroundColor: "#437db5",
                  boxShadow: "none",
                  borderRadius: "5px",
                }}
                onClick={() => handleStartWhatsAppSession(whatsApp.id, whatsApp)}
              >
                {i18n.t("connections.buttons.qrcode")}
              </Button>
            )}
          />
        )}
        {whatsApp.status === "qrcode" && (whatsApp.channel === "whatsapp" || whatsApp.channel === "whatsapp_whaileys" || whatsApp.channel === "whatsapp_wacalls") && (
          <Can
            role={
              user.profile === "user" && user.allowConnections === "enabled"
                ? "admin"
                : user.profile
            }
            perform="connections-page:addConnection"
            yes={() => (
              <Button
                startIcon={<QrCodeIcon />}
                size="small"
                variant="contained"
                style={{
                  color: "white",
                  backgroundColor: "#437db5",
                  boxShadow: "none",
                  borderRadius: "5px",
                }}
                onClick={() => handleOpenQrModal(whatsApp)}
              >
                {i18n.t("connections.buttons.qrcode")}
              </Button>
            )}
          />
        )}
        {whatsApp.status === "DISCONNECTED" && (whatsApp.channel === "whatsapp" || whatsApp.channel === "whatsapp_whaileys" || whatsApp.channel === "whatsapp_whatsmeow" || whatsApp.channel === "whatsapp_wacalls") && (
          <Can
            role={
              user.profile === "user" && user.allowConnections === "enabled"
                ? "admin"
                : user.profile
            }
            perform="connections-page:addConnection"
            yes={() => (
              <>
                <Button
                  startIcon={<RepeatIcon />}
                  size="small"
                  variant="outlined"
                  style={{
                    color: "white",
                    backgroundColor: "#4ec24e",
                    boxShadow: "none",
                    borderRadius: "5px",
                  }}
                  onClick={() => handleStartWhatsAppSession(whatsApp.id, whatsApp)}
                >
                  {i18n.t("connections.buttons.tryAgain")}
                </Button>{" "}
                <Button
                  startIcon={<AddIcon />}
                  size="small"
                  variant="outlined"
                  style={{
                    color: "white",
                    backgroundColor: "#8A2BE2",
                    boxShadow: "none",
                    borderRadius: "5px",
                  }}
                  onClick={() => handleRequestNewQrCode(whatsApp.id)}
                >
                  {i18n.t("connections.buttons.newQr")}
                </Button>
              </>
            )}
          />
        )}
        {whatsApp.status === "DISCONNECTED" && whatsApp.channel === "whatsapp_official" && (
          <Can
            role={
              user.profile === "user" && user.allowConnections === "enabled"
                ? "admin"
                : user.profile
            }
            perform="connections-page:addConnection"
            yes={() => (
              <Button
                startIcon={<PowerIcon />}
                size="small"
                variant="contained"
                style={{
                  color: "white",
                  backgroundColor: "#128C7E",
                  boxShadow: "none",
                  borderRadius: "5px",
                }}
                onClick={() => handleStartWhatsAppSession(whatsApp.id)}
              >
                Conectar
              </Button>
            )}
          />
        )}
        {(whatsApp.status === "CONNECTED" ||
          whatsApp.status === "PAIRING" ||
          whatsApp.status === "TIMEOUT") && (
            <Can
              role={user.profile}
              perform="connections-page:addConnection"
              yes={() => (
                <>
                  <Button
                    startIcon={<LogoutIcon />}
                    size="small"
                    variant="outlined"
                    style={{
                      color: "white",
                      backgroundColor: "#db6565",
                      boxShadow: "none",
                      borderRadius: "5px",
                    }}
                    onClick={() => {
                      handleOpenConfirmationModal(
                        "disconnect",
                        whatsApp.id,
                        whatsApp.channel
                      );
                    }}
                  >
                    {i18n.t("connections.buttons.disconnect")}
                  </Button>

                  {renderImportButton(whatsApp)}
                </>
              )}
            />
          )}
        {whatsApp.status === "OPENING" && (
          <Button size="small" variant="outlined" disabled color="default">
            {i18n.t("connections.buttons.connecting")}
          </Button>
        )}
      </>
    );
  };

  const renderStatusToolTips = (whatsApp) => {
    return (
      <div className={classes.customTableCell}>
        {whatsApp.status === "DISCONNECTED" && (
          <CustomToolTip
            title={i18n.t("connections.toolTips.disconnected.title")}
            content={i18n.t("connections.toolTips.disconnected.content")}
          >
            <SignalCellularConnectedNoInternet0Bar color="secondary" />
          </CustomToolTip>
        )}
        {whatsApp.status === "OPENING" && (
          <CircularProgress size={24} className={classes.buttonProgress} />
        )}
        {whatsApp.status === "qrcode" && (
          <CustomToolTip
            title={i18n.t("connections.toolTips.qrcode.title")}
            content={i18n.t("connections.toolTips.qrcode.content")}
          >
            <CropFree style={{ color: "#4ec24e" }} />
          </CustomToolTip>
        )}
        {whatsApp.status === "CONNECTED" && (
          <CustomToolTip title={i18n.t("connections.toolTips.connected.title")}>
            <SignalCellular4Bar style={{ color: green[500] }} />
          </CustomToolTip>
        )}
        {(whatsApp.status === "TIMEOUT" || whatsApp.status === "PAIRING") && (
          <CustomToolTip
            title={i18n.t("connections.toolTips.timeout.title")}
            content={i18n.t("connections.toolTips.timeout.content")}
          >
            <SignalCellularConnectedNoInternet2Bar color="secondary" />
          </CustomToolTip>
        )}
      </div>
    );
  };

  const restartWhatsapps = async () => {
    try {
      await api.post(`/whatsapp-restart/`);
      toast.success(i18n.t("connections.waitConnection"));
    } catch (err) {
      toastError(err);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "CONNECTED":
        return { class: classes.statusConnected, label: "Conectado" };
      case "DISCONNECTED":
        return { class: classes.statusDisconnected, label: "Desconectado" };
      case "OPENING":
        return { class: classes.statusOpening, label: "Conectando..." };
      case "qrcode":
        return { class: classes.statusQrcode, label: "QR Code" };
      case "TIMEOUT":
      case "PAIRING":
        return { class: classes.statusOpening, label: "Timeout" };
      default:
        return { class: classes.statusDisconnected, label: status };
    }
  };

  const getChannelIcon = (channel) => {
    switch (channel) {
      case "support":
        return <LanguageIcon style={{ color: "#1976d2", fontSize: 28 }} />;
      case "facebook":
        return <MessengerIcon style={{ color: "#3b5998", fontSize: 28 }} />;
      case "tiktok":
        return <MusicNote style={{ color: "#111827", fontSize: 28 }} />;
      case "instagram":
        return <Instagram style={{ color: "#e1306c", fontSize: 28 }} />;
      case "email":
        return <EmailIcon style={{ color: "#2e7d32", fontSize: 28 }} />;
      case "http":
        return <LanguageIcon style={{ color: "#1976d2", fontSize: 28 }} />;
      case "whatsapp_official":
        return <WhatsApp style={{ color: "#128C7E", fontSize: 28 }} />;
      case "whatsapp_whaileys":
        return <WhatsApp style={{ color: "#00897B", fontSize: 28 }} />;
      case "whatsapp_whatsmeow":
        return <WhatsApp style={{ color: "#1565C0", fontSize: 28 }} />;
      case "whatsapp_wacalls":
        return <WhatsApp style={{ color: "#00897B", fontSize: 28 }} />;
      case "whatsapp":
      default:
        return <WhatsApp style={{ color: "#25d366", fontSize: 28 }} />;
    }
  };

  const getChannelBg = (channel) => {
    switch (channel) {
      case "support":
        return "#e3f2fd";
      case "facebook":
        return "#e7f3ff";
      case "tiktok":
        return "#f1f5f9";
      case "instagram":
        return "#fce4ec";
      case "email":
        return "#e8f5e9";
      case "http":
        return "#e3f2fd";
      case "whatsapp_official":
        return "#e6f7f2";
      case "whatsapp_whaileys":
        return "#e0f2f1";
      case "whatsapp_whatsmeow":
        return "#e3f2fd";
      case "whatsapp_wacalls":
        return "#e0f2f1";
      case "whatsapp":
      default:
        return "#e8f5e9";
    }
  };


  return (
    <Box className={classes.root}>
      <ConfirmationModal
        title={confirmModalInfo.title}
        open={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={handleSubmitConfirmationModal}
      >
        {confirmModalInfo.message}
      </ConfirmationModal>
      {qrModalOpen && (
        <QrcodeModal
          open={qrModalOpen}
          onClose={handleCloseQrModal}
          whatsAppId={!whatsAppModalOpen && selectedWhatsApp?.id}
        />
      )}
      <WhatsAppModal
        open={whatsAppModalOpen}
        onClose={handleCloseWhatsAppModal}
        whatsAppId={!qrModalOpen && selectedWhatsApp?.id}
        channel={modalChannel}
      />
      <FacebookInstagramModal
        open={fbIgModalOpen}
        onClose={() => {
          setFbIgModalOpen(false);
          setSelectedWhatsApp(null);
        }}
        whatsAppId={!qrModalOpen && fbIgModalOpen && selectedWhatsApp?.id}
      />
      <EmailChannelModal
        open={emailModalOpen}
        onClose={handleCloseEmailModal}
        emailChannelId={emailModalOpen && selectedEmailChannel?.id}
      />
      <UniversalHttpChannelModal
        open={httpModalOpen}
        onClose={handleCloseHttpModal}
        channelId={httpModalOpen && selectedHttpChannel?.id}
      />
      <ReassignWhatsappModal
        open={reassignModalOpen}
        onClose={() => setReassignModalOpen(false)}
        whatsApps={whatsApps}
      />
      <ChannelModal
        open={hubChannelModalOpen}
        onClose={() => setHubChannelModalOpen(false)}
      />

      <Box className={classes.header}>
        <Box className={classes.headerLeft}>
          <Box className={classes.headerIcon}>
            <LinkIcon />
          </Box>
          <Box>
            <Typography className={classes.headerTitle}>
              Conexões
            </Typography>
            <Typography className={classes.headerSubtitle}>
              {nativeConnections.length} conexões configuradas
            </Typography>
          </Box>
        </Box>
        <Box className={classes.headerActions}>
          <TextField
            className={classes.searchField}
            placeholder="Pesquisar..."
            type="search"
            value={searchParam}
            onChange={handleSearch}
            variant="standard"
            InputProps={{
              disableUnderline: true,
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon style={{ color: "#9e9e9e", fontSize: 20 }} />
                </InputAdornment>
              ),
            }}
          />
          <Button
            variant="outlined"
            className={classes.ghostButton}
            startIcon={<RestartAltIcon style={{ fontSize: 18 }} />}
            onClick={restartWhatsapps}
          >
            Reiniciar
          </Button>
          <Button
            variant="outlined"
            className={classes.ghostButton}
            startIcon={<RepeatIcon style={{ fontSize: 18 }} />}
            onClick={() => setReassignModalOpen(true)}
          >
            Mover tickets
          </Button>
          <PopupState variant="popover" popupId="demo-popup-menu">
            {(popupState) => (
              <React.Fragment>
                <Can
                  role={user.profile}
                  perform="connections-page:addConnection"
                  yes={() => (
                    <>
                      <IconButton
                        className={classes.addButton}
                        {...bindTrigger(popupState)}
                      >
                        <AddIcon />
                      </IconButton>
                      <Menu {...bindMenu(popupState)}>
                        {user?.super && <MenuItem onClick={() => { history.push("/support-channels"); popupState.close(); }}>
                          <LanguageIcon fontSize="small" style={{ marginRight: 10, color: "#1976d2" }} />
                          Suporte / Widget do site
                        </MenuItem>}
                        {canUseWhatsapp && (
                          <MenuItem
                            onClick={() => {
                              handleOpenWhatsAppModal();
                              popupState.close();
                            }}
                          >
                            <WhatsApp fontSize="small" style={{ marginRight: 10, color: "#25D366" }} />
                            WhatsApp
                          </MenuItem>
                        )}
                        <MenuItem
                          onClick={() => {
                            handleOpenWhatsAppOfficialModal();
                            popupState.close();
                          }}
                        >
                          <WhatsApp fontSize="small" style={{ marginRight: 10, color: "#128C7E" }} />
                          WhatsApp Oficial
                        </MenuItem>
                        {canUseWhaleys && (
                          <MenuItem
                            onClick={() => {
                              handleOpenWhatsAppWhaileysModal();
                              popupState.close();
                            }}
                          >
                            <WhatsApp fontSize="small" style={{ marginRight: 10, color: "#00897B" }} />
                            WhatsApp Whaileys
                          </MenuItem>
                        )}
                        {canUseWhatsMeow && (
                          <MenuItem
                            onClick={() => {
                              handleOpenWhatsAppWhatsMeowModal();
                              popupState.close();
                            }}
                          >
                            <WhatsApp fontSize="small" style={{ marginRight: 10, color: "#1565C0" }} />
                            WhatsApp WhatsMeow
                          </MenuItem>
                        )}
                        {canUseWacalls && (
                          <MenuItem onClick={() => { setSelectedWhatsApp(null); setModalChannel("whatsapp_wacalls"); setWhatsAppModalOpen(true); popupState.close(); }}>
                            <WhatsApp fontSize="small" style={{ marginRight: 10, color: "#00897B" }} />
                            WhatsApp e Ligações (Wacalls)
                          </MenuItem>
                        )}
                        {canUseEmail && (
                          <MenuItem
                            onClick={() => {
                              handleOpenEmailModal();
                              popupState.close();
                            }}
                          >
                            <EmailIcon fontSize="small" style={{ marginRight: 10, color: "#2e7d32" }} />
                            E-mail
                          </MenuItem>
                        )}
                        <MenuItem
                          onClick={() => {
                            handleOpenHttpModal();
                            popupState.close();
                          }}
                        >
                          <LanguageIcon fontSize="small" style={{ marginRight: 10, color: "#1976d2" }} />
                          HTTP Request
                        </MenuItem>
                        {canUseNotificaMehub && (
                          <MenuItem onClick={() => { setHubChannelModalOpen(true); popupState.close(); }}>
                            <img src={notificame_logo} alt="NotificaMe Hub" style={{ width: 16, height: 16, marginRight: 10, marginLeft: 2 }} />
                            NotificaMe Hub
                          </MenuItem>
                        )}
                        {canUseFacebook && (
                          <MenuItem
                            onClick={() => {
                              openMetaOAuth("facebook");
                              popupState.close();
                            }}
                          >
                            <Facebook fontSize="small" style={{ marginRight: 10, color: "#3b5998" }} />
                            Facebook
                          </MenuItem>
                        )}
                        {canUseInstagram && (
                          <MenuItem
                            onClick={() => {
                              openMetaOAuth("instagram");
                              popupState.close();
                            }}
                          >
                            <Instagram fontSize="small" style={{ marginRight: 10, color: "#e1306c" }} />
                            Instagram
                          </MenuItem>
                        )}
                      </Menu>
                    </>
                  )}
                />
              </React.Fragment>
            )}
          </PopupState>
        </Box>
      </Box>

      <Box className={classes.content}>
        {/* API Canais (hub Zernio): só aparece se o plano tiver o recurso e o
            superadmin tiver atribuído a chave/canais da empresa */}
        <ChannelHubConnect />

        {statusImport?.all && (
          <Box className={classes.importCard}>
            <CircularProgress size={24} />
            <Box>
              <Typography variant="subtitle1" style={{ fontWeight: 600 }}>
                {statusImport?.this === -1 ? i18n.t("connections.buttons.preparing") : i18n.t("connections.buttons.importing")}
              </Typography>
              {statusImport?.this !== -1 && (
                <Typography variant="body2" color="textSecondary">
                  {`${i18n.t("connections.typography.processed")} ${statusImport?.this} ${i18n.t("connections.typography.in")} ${statusImport?.all}`}
                </Typography>
              )}
            </Box>
            {statusImport?.this !== -1 && (
              <CircularProgressWithLabel value={(statusImport?.this / statusImport?.all) * 100} />
            )}
          </Box>
        )}

        <Box className={classes.listWrapper}>
          <SafeComponent
            loading={loading && nativeConnections.length === 0}
            error={whatsAppError}
            data={nativeConnections}
            renderData={() => (
              <>
                {filteredConnections.length === 0 ? (
                  <Box className={classes.emptyState}>
                    <WhatsApp />
                    <Typography>Nenhuma conexão encontrada</Typography>
                  </Box>
                ) : (
                  filteredConnections.map((whatsApp) => {
                    const statusInfo = getStatusBadge(whatsApp.status);
                    return (
                      <Box key={whatsApp.id} className={classes.card}>
                        <Box
                          className={classes.channelIcon}
                          style={{ backgroundColor: getChannelBg(whatsApp.channel) }}
                        >
                          {getChannelIcon(whatsApp.channel)}
                        </Box>
                        <Box className={classes.cardInfo}>
                          <Typography variant="subtitle1" style={{ fontWeight: 600 }}>
                            {whatsApp.name}
                            {whatsApp.channel === "support" && (
                              <span style={{ marginLeft: 8, fontSize: "0.7rem", color: "#1976d2" }}>Suporte / Widget</span>
                            )}
                            {whatsApp.channel === "facebook" && (
                              <span style={{ marginLeft: 8, fontSize: "0.7rem", color: "#3b5998", fontWeight: 500 }}>
                                <Facebook style={{ fontSize: 14, verticalAlign: 'middle' }} /> Facebook
                              </span>
                            )}
                            {whatsApp.channel === "instagram" && (
                              <span style={{ marginLeft: 8, fontSize: "0.7rem", color: "#e1306c", fontWeight: 500 }}>
                                <Instagram style={{ fontSize: 14, verticalAlign: 'middle' }} /> Instagram
                              </span>
                            )}
                            {whatsApp.channel === "tiktok" && <span style={{ marginLeft: 8, fontSize: "0.7rem" }}><MusicNote style={{ fontSize: 14, verticalAlign: "middle" }} /> TikTok</span>}
                            {whatsApp.channel === "email" && (
                              <span style={{ marginLeft: 8, fontSize: "0.7rem", color: "#2e7d32", fontWeight: 500 }}>
                                <EmailIcon style={{ fontSize: 14, verticalAlign: "middle" }} /> E-mail
                              </span>
                            )}
                            {whatsApp.channel === "http" && (
                              <span style={{ marginLeft: 8, fontSize: "0.7rem", color: "#1976d2", fontWeight: 500 }}>
                                <LanguageIcon style={{ fontSize: 14, verticalAlign: "middle" }} /> HTTP Request
                              </span>
                            )}
                            {whatsApp.isDefault && (
                              <span style={{ marginLeft: 8, fontSize: "0.7rem", color: green[500], fontWeight: 500 }}>
                                (Padrão)
                              </span>
                            )}
                          </Typography>
                          <Box className={classes.metaRow}>
                            {whatsApp.channel === "whatsapp" && (
                              <>
                                <span>
                                  {whatsApp.number
                                    ? formatSerializedId(whatsApp.number)
                                    : "Sem número"}
                                </span>
                                <span>•</span>
                              </>
                            )}
                            <span>{format(parseISO(whatsApp.updatedAt), "dd/MM/yy HH:mm")}</span>
                            <span>•</span>
                            <span style={{ fontFamily: "monospace", fontSize: "0.8rem", color: "#888" }}>ID: {whatsApp.id}</span>
                          </Box>
                          <Box style={{ marginTop: 4 }}>
                            {(whatsApp.zernioAccountId || whatsApp.provider === "zernio") && (
                              <Typography variant="caption" display="block">Conexão do Hub — configura os atendimentos desta conta. Para desconectar, use o Hub acima.</Typography>
                            )}
                            <span className={`${classes.statusBadge} ${statusInfo.class}`}>
                              {renderStatusToolTips(whatsApp)}
                              {statusInfo.label}
                            </span>
                          </Box>
                        </Box>
                        <Box className={classes.cardActions}>
                          {renderActionButtons(whatsApp)}
                          <Can
                            role={user.profile}
                            perform="connections-page:addConnection"
                            yes={() => (
                              <>
                                <Tooltip title="Editar">
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<Edit fontSize="small" />}
                                    className={`${classes.actionButton} ${classes.editButton}`}
                                    onClick={() => handleEditConnection(whatsApp)}
                                  >
                                    {whatsApp.channel === "support" ? "Gerenciar suporte" : "Editar"}
                                  </Button>
                                </Tooltip>
                                {(whatsApp.channel !== "support" || user?.super) && !whatsApp.zernioAccountId && whatsApp.provider !== "zernio" && (
                                <Tooltip title="Excluir">
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<DeleteOutline fontSize="small" />}
                                    className={`${classes.actionButton} ${classes.deleteButton}`}
                                    onClick={() => handleOpenConfirmationModal("delete", whatsApp.id, whatsApp.channel)}
                                  >
                                    Excluir
                                  </Button>
                                </Tooltip>
                                )}
                              </>
                            )}
                          />
                        </Box>
                      </Box>
                    );
                  })
                )}
              </>
            )}
          />
        </Box>
      </Box>
    </Box>
  );
};

export default Connections;
