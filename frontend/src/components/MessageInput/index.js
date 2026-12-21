import AddIcon from "@material-ui/icons/Add";
import FlashOnIcon from "@material-ui/icons/FlashOn";
import ButtonModal from "../ButtonModal";
import CameraModal from "../CameraModal";
import ContactSendModal from "../ContactSendModal";
import LeadTaskCreateModal from "../LeadTaskCreateModal";
import MenuIcon from '@material-ui/icons/Menu';
import MessageUploadMedias from "../MessageUploadMedias";
import MicRecorder from "mic-recorder-to-mp3";
import React, { useState, useEffect, useContext, useRef } from "react";
import RecordingTimer from "./RecordingTimer";
import ScheduleModal from "../ScheduleModal";
import MediaDrivePickerModal from "../MediaDrivePickerModal";
import MessageComposerModal from "../MessageComposerModal";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import api from "../../services/api";
import { fetchQuickReplies } from "../../services/quickReplyLibrary";
import { takeTicketPrefill } from "../../utils/whatsappLink";
import clsx from "clsx";
import toastError from "../../errors/toastError";
import useCompanySettings from "../../hooks/useSettings/companySettings";
import QuickRepliesModal from "../QuickRepliesModal";
import { Assignment, AttachFile, CheckCircleOutline, Clear, Comment, Create, Description, Folder, HighlightOff, Mic, Mood, MoreVert, Send, PermMedia, Person, Reply, Duo, Timer, } from "@material-ui/icons";
import { AuthContext } from "../../context/Auth/AuthContext";
import { CameraAlt } from "@material-ui/icons";
import { CircularProgress, ClickAwayListener, IconButton, InputBase, makeStyles, Paper, Hidden, Menu, MenuItem, Tooltip, Fab, Dialog, DialogTitle, DialogContent, Button, Grid, } from "@material-ui/core";
import { EditMessageContext } from "../../context/EditingMessage/EditingMessageContext";
import { ForwardMessageContext } from "../../context/ForwarMessage/ForwardMessageContext";
import Picker from "@emoji-mart/react";
import loadEmojiData from "../../utils/loadEmojiData";
import { ReplyMessageContext } from "../../context/ReplyingMessage/ReplyingMessageContext";
import { blue, green, pink, grey, } from "@material-ui/core/colors";
import { i18n } from "../../translate/i18n";
import LinkPreviewCard from "../LinkPreviewCard";
import { firstUrlInText } from "../../utils/links";
import { isNil } from "lodash";
import { isString, isEmpty } from "lodash";
import { useMediaQuery, useTheme } from '@material-ui/core';
import { useParams } from "react-router-dom/cjs/react-router-dom.min";



const Mp3Recorder = new MicRecorder({ bitRate: 128 });

const useStyles = makeStyles((theme) => ({
  mainWrapper: {
    background: "#eee",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    borderTop: "1px solid rgba(0, 0, 0, 0.12)",
    [theme.breakpoints.down("sm")]: {
      position: "fixed",
      bottom: 0,
      width: "100%",
    },
  },
  avatar: {
    width: "50px",
    height: "50px",
    borderRadius: "25%",
  },
  dropInfo: {
    background: "#eee",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    width: "100%",
    padding: 15,
    left: 0,
    right: 0,
  },
  dropInfoOut: {
    display: "none",
  },
  gridFiles: {
    maxHeight: "100%",
    overflow: "scroll",
  },
  newMessageBox: {
    background: theme.palette.background.default,
    width: "100%",
    display: "flex",
    padding: "7px",
    alignItems: "center",
  },
  messageInputWrapper: {
    padding: 6,
    marginRight: 7,
    background: theme.palette.background.paper,
    display: "flex",
    borderRadius: 20,
    flex: 1,
    position: "relative",
  },
  messageInputWrapperPrivate: {
    padding: 6,
    marginRight: 7,
    background: "#F0E68C",
    display: "flex",
    borderRadius: 20,
    flex: 1,
    position: "relative",
  },
  messageInput: {
    paddingLeft: 10,
    flex: 1,
    border: "none",
  },
  expandComposerButton: {
    alignSelf: "flex-end",
    padding: 6,
    marginLeft: 4,
    color: grey[600],
    "&:hover": {
      color: theme.palette.primary.main,
    },
  },
  messageInputPrivate: {
    paddingLeft: 10,
    flex: 1,
    border: "none",
    color: grey[800],
  },
  sendMessageIcons: {
    color: grey[700],
  },
  ForwardMessageIcons: {
    color: grey[700],
    transform: 'scaleX(-1)'
  },
  uploadInput: {
    display: "none",
  },
  viewMediaInputWrapper: {
    maxHeight: "100%",
    display: "flex",
    padding: "10px 13px",
    position: "relative",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: theme.mode === 'light' ? "#ffffff" : "#202c33",
    borderTop: "1px solid rgba(0, 0, 0, 0.12)",
  },
  emojiBox: {
    position: "absolute",
    bottom: 63,
    width: 40,
    borderTop: "1px solid #e8e8e8",
  },
  circleLoading: {
    color: green[500],
    opacity: "70%",
    position: "absolute",
    top: "20%",
    left: "50%",
    marginLeft: -12,
  },
  audioLoading: {
    color: green[500],
    opacity: "70%",
  },
  recorderWrapper: {
    display: "flex",
    alignItems: "center",
    alignContent: "middle",
  },
  cancelAudioIcon: {
    color: "red",
  },
  sendAudioIcon: {
    color: "green",
  },
  replyginMsgWrapper: {
    display: "flex",
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 8,
    paddingLeft: 73,
    paddingRight: 7,
    backgroundColor: theme.palette.optionsBackground,
  },
  replyginMsgContainer: {
    flex: 1,
    marginRight: 5,
    overflowY: "hidden",
    backgroundColor: theme.mode === "light" ? "#f0f0f0" : "#1d282f",
    borderRadius: "7.5px",
    display: "flex",
    position: "relative",
  },
  replyginMsgBody: {
    padding: 10,
    height: "auto",
    display: "block",
    whiteSpace: "pre-wrap",
    overflow: "hidden",
  },
  replyginContactMsgSideColor: {
    flex: "none",
    width: "4px",
    backgroundColor: "#35cd96",
  },
  replyginSelfMsgSideColor: {
    flex: "none",
    width: "4px",
    backgroundColor: "#6bcbef",
  },
  messageContactName: {
    display: "flex",
    color: "#6bcbef",
    fontWeight: 500,
  },
  messageQuickAnswersWrapper: {
    margin: 0,
    position: "absolute",
    bottom: "50px",
    background: theme.palette.background.default,
    padding: 0,
    border: "none",
    left: 0,
    width: "100%",
    "& li": {
      listStyle: "none",
      "& a": {
        display: "block",
        padding: "8px",
        textOverflow: "ellipsis",
        overflow: "hidden",
        maxHeight: "30px",
        "&:hover": {
          background: theme.palette.background.paper,
          cursor: "pointer",
        },
      },
    },
  },
  invertedFabMenu: {
    border: "none",
    borderRadius: 50,
    boxShadow: "none",
    padding: theme.spacing(1),
    backgroundColor: "transparent",
    color: "grey",
    "&:hover": {
      backgroundColor: "transparent",
    },
    "&:disabled": {
      backgroundColor: "transparent !important",
    },
  },
  invertedFabMenuMP: {
    border: "none",
    borderRadius: 0,
    boxShadow: "none",
    width: theme.spacing(4),
    height: theme.spacing(4),
    backgroundColor: "transparent",
    color: blue[800],
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  invertedFabMenuCont: {
    border: "none",
    borderRadius: 0,
    boxShadow: "none",
    minHeight: "auto",
    width: theme.spacing(4),
    height: theme.spacing(4),
    backgroundColor: "transparent",
    color: blue[500],
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  invertedFabMenuMeet: {
    border: "none",
    borderRadius: 0,
    boxShadow: "none",
    minHeight: "auto",
    width: theme.spacing(4),
    height: theme.spacing(4),
    backgroundColor: "transparent",
    color: green[500],
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  invertedFabMenuDoc: {
    border: "none",
    borderRadius: 0,
    boxShadow: "none",
    width: theme.spacing(4),
    height: theme.spacing(4),
    backgroundColor: "transparent",
    color: "#7f66ff",
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  invertedFabMenuCamera: {
    border: "none",
    borderRadius: 0,
    boxShadow: "none",
    width: theme.spacing(4),
    height: theme.spacing(4),
    backgroundColor: "transparent",
    color: pink[500],
    "&:hover": {
      backgroundColor: "transparent",
    },
  },
  flexContainer: {
    display: "flex",
    flex: 1,
    flexDirection: "column",
  },
  flexItem: {
    flex: 1,
  },
  quickMessageDialog: {
    backgroundColor: "#ffffff",
    borderRadius: "8px", // Bordas arredondadas
    padding: 0, // Removido o padding
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)", // Centraliza a janela
    width: "500px", // Largura fixa
    maxHeight: "50vh", // Altura máxima
    overflow: "hidden", // Esconde o overflow do container principal
    boxShadow: "0px 8px 24px rgba(0, 0, 0, 0.2)", // Sombra mais pronunciada
  },
  quickMessageTitle: {
    backgroundColor: "#3f51b5", // Fundo azul para o título
    color: "#ffffff",
    fontWeight: "bold",
    padding: theme.spacing(2),
    textAlign: "center",
    width: "100%",
    position: "sticky",
    top: 0,
    zIndex: 1,
  },
  quickMessageContent: {
    maxHeight: "calc(80vh - 64px)", // Altura máxima para a lista de botões
    overflowY: "auto", // Barra de rolagem vertical
    padding: theme.spacing(2),
  },
  quickMessageButton: {
    backgroundColor: "#415b73", // Cor dos botões
    color: "#ffffff",
    margin: theme.spacing(0.5),
    borderRadius: 0, // Removido o arredondamento
    padding: "10px 20px",
    fontSize: "12px",
    textTransform: "none",
    width: "100%",
    height: "50px",
    transition: "background-color 0.3s ease",
    "&:hover": {
      backgroundColor: "#385168", // Cor ao passar o mouse
    },
  },
}));

const MessageInput = ({ ticketId, ticketStatus, droppedFiles, contactId, ticketChannel, notificameHub, ticket }) => {
  const classes = useStyles();
  const theme = useTheme();
  const [mediasUpload, setMediasUpload] = useState([]);
  const isMounted = useRef(true);
  const [buttonModalOpen, setButtonModalOpen] = useState(false);
  const [inputMessage, setInputMessage] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [dismissedPreview, setDismissedPreview] = useState("");
  const [showEmoji, setShowEmoji] = useState(false);
  const [emojiData, setEmojiData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [quickAnswers, setQuickAnswer] = useState([]);
  const [typeBar, setTypeBar] = useState(false);
  const inputRef = useRef();
  const [onDragEnter, setOnDragEnter] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const { setReplyingMessage, replyingMessage } = useContext(ReplyMessageContext);
  const { setEditingMessage, editingMessage } = useContext(EditMessageContext);
  const { user } = useContext(AuthContext);
  const [appointmentModalOpen, setAppointmentModalOpen] = useState(false);
  const [signMessagePar, setSignMessagePar] = useState(false);
  const { get: getSetting } = useCompanySettings();
  const [signMessage, setSignMessage] = useState(true);
  const [privateMessage, setPrivateMessage] = useState(false);
  const [privateMessageInputVisible, setPrivateMessageInputVisible] = useState(false);
  const [senVcardModalOpen, setSenVcardModalOpen] = useState(false);
  const [showModalMedias, setShowModalMedias] = useState(false);
  const [mediaDriveOpen, setMediaDriveOpen] = useState(false);
  const [quickMessagesDialogOpen, setQuickMessagesDialogOpen] = useState(false);
  const [leadTaskModalOpen, setLeadTaskModalOpen] = useState(false);
  const [composerModalOpen, setComposerModalOpen] = useState(false);

  const {
    selectedMessages,
    setForwardMessageModalOpen,
    showSelectMessageCheckbox,
  } = useContext(ForwardMessageContext);

  const isMobile = useMediaQuery('(max-width: 767px)');
  const [placeholderText, setPlaceHolderText] = useState("");

  // Espera o atendente parar de digitar antes de buscar o cartão. Sem isso,
  // colar um endereço dispararia uma requisição por caractere digitado depois.
  useEffect(() => {
    const timer = setTimeout(() => {
      setPreviewUrl(firstUrlInText(inputMessage) || "");
    }, 600);
    return () => clearTimeout(timer);
  }, [inputMessage]);

  useEffect(() => {
    if (ticketStatus === "open" || ticketStatus === "group") {
      setPlaceHolderText(i18n.t("messagesInput.placeholderOpen"));
    } else {
      setPlaceHolderText(i18n.t("messagesInput.placeholderClosed"));
    }

    const maxLength = isMobile ? 20 : Infinity;

    if (isMobile && placeholderText.length > maxLength) {
      setPlaceHolderText(placeholderText.substring(0, maxLength) + "...");
    }
  }, [ticketStatus]);

  // O picker de emoji só renderiza com o dataset carregado. Carrega sob
  // demanda, no primeiro clique, para não pesar a abertura do ticket.
  useEffect(() => {
    if (!showEmoji || emojiData) return;
    let active = true;
    loadEmojiData()
      .then((dataset) => active && setEmojiData(dataset))
      .catch(() => active && setEmojiData(null));
    return () => {
      active = false;
    };
  }, [showEmoji, emojiData]);

  useEffect(() => {
    if (droppedFiles && droppedFiles.length > 0) {
      const selectedMedias = Array.from(droppedFiles).map(file => ({ file, caption: "", type: file.type || "" }));
      setMediasUpload(selectedMedias);
      setShowModalMedias(true);
    }
  }, [droppedFiles]);

  useEffect(() => {
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    inputRef.current.focus();
    if (editingMessage) {
      setInputMessage(editingMessage.body);
    }
  }, [replyingMessage, editingMessage]);

  useEffect(() => {
    inputRef.current.focus();
    // Conversa aberta a partir de um link wa.me / api.whatsapp.com: a
    // mensagem do link já vem pronta no composer para o atendente enviar.
    const prefill = takeTicketPrefill(ticketId);
    if (prefill) {
      setInputMessage(prefill);
    }
    return () => {
      setInputMessage("");
      setShowEmoji(false);
      setMediasUpload([]);
      setReplyingMessage(null);
      setPrivateMessage(false);
      setPrivateMessageInputVisible(false);
      setEditingMessage(null);
    };
  }, [ticketId, setReplyingMessage, setEditingMessage]);

  useEffect(() => {
    setTimeout(() => {
      if (isMounted.current)
        setOnDragEnter(false);
    }, 1000);
  }, [onDragEnter === true]);

  useEffect(() => {
    const fetchSettings = async () => {
      const setting = await getSetting({
        "column": "sendSignMessage"
      });

      if (isMounted.current) {
        if (setting.sendSignMessage === "enabled") {
          setSignMessagePar(true);
          const signMessageStorage = JSON.parse(
            localStorage.getItem("persistentSignMessage")
          );
          if (isNil(signMessageStorage)) {
            setSignMessage(true);
          } else {
            setSignMessage(signMessageStorage);
          }
        } else {
          setSignMessagePar(false);
        }
      }
    };
    fetchSettings();
  }, []);

  const capitalizeFirstLetter = (string) => {
    return string.charAt(0).toUpperCase() + string.slice(1);
  };

  const handleSendLinkVideo = async () => {
    const link = `https://meet.jit.si/${ticketId}`;
    setInputMessage(link);
  };

  const handleChangeInput = (e) => {
    setInputMessage(e.target.value);
  };

  const handlePrivateMessage = (e) => {
    setPrivateMessage(!privateMessage);
    setPrivateMessageInputVisible(!privateMessageInputVisible);
  };

  const handleButtonModalOpen = () => {
    handleMenuItemClick();
    setButtonModalOpen(true);
  };

  const handleLeadTaskModalOpen = () => {
    handleMenuItemClick();
    setLeadTaskModalOpen(true);
  };

  const handleQuickAnswersClick = (value) => {
    // Media quick replies are temporarily disabled. Keep slash-command
    // insertion text-only even for legacy records that still have media metadata.
    handleSendMessage(value.value);
    setInputMessage("");
    setTypeBar(false);
  };

  const handleAddEmoji = (e) => {
    let emoji = e.native;
    setInputMessage((prevState) => prevState + emoji);
  };

  const [modalCameraOpen, setModalCameraOpen] = useState(false);

  const handleCapture = (imageData) => {
    if (imageData) {
      handleUploadCamera(imageData);
    }
  };

  const handleChangeMedias = (e) => {
    if (!e.target.files) {
      return;
    }
    const selectedMedias = Array.from(e.target.files).map(file => ({ file, caption: "", type: file.type || "" }));
    setMediasUpload(selectedMedias);
    setShowModalMedias(true);
  };

  const handleSelectFromMediaDrive = (media) => {
    setMediasUpload([{ file: media.file, caption: "", type: media.mimeType || media.file.type || "", mediaFileId: media.id }]);
    setShowModalMedias(true);
  };

  const handleChangeSign = (e) => {
    getStatusSingMessageLocalstogare();
  };

  const handleOpenModalForward = () => {
    if (selectedMessages.length === 0) {
      setForwardMessageModalOpen(false);
      toastError(i18n.t("messagesList.header.notMessage"));
      return;
    }
    setForwardMessageModalOpen(true);
  };

  const getStatusSingMessageLocalstogare = () => {
    const signMessageStorage = JSON.parse(
      localStorage.getItem("persistentSignMessage")
    );
    if (signMessageStorage !== null) {
      if (signMessageStorage) {
        localStorage.setItem("persistentSignMessage", false);
        setSignMessage(false);
      } else {
        localStorage.setItem("persistentSignMessage", true);
        setSignMessage(true);
      }
    } else {
      localStorage.setItem("persistentSignMessage", false);
      setSignMessage(false);
    }
  };

  const handleInputPaste = (e) => {
    if (e.clipboardData.files[0]) {
      const selectedMedias = Array.from(e.clipboardData.files).map(file => ({ file, caption: "", type: file.type || "" }));
      setMediasUpload(selectedMedias);
      setShowModalMedias(true);
    }
  };

  const handleInputDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files[0]) {
      const selectedMedias = Array.from(e.dataTransfer.files).map(file => ({ file, caption: "", type: file.type || "" }));
      setMediasUpload(selectedMedias);
      setShowModalMedias(true);
    }
  };

  const handleUploadMedia = async (mediasUpload) => {
    setLoading(true);
    if (!mediasUpload.length) {
      console.log("Nenhuma mídia selecionada.");
      setLoading(false);
      return;
    }

    const formData = new FormData();
    formData.append("fromMe", true);
    formData.append("isPrivate", privateMessage ? "true" : "false");
    mediasUpload.forEach((media) => {
      const fileType = media.type || media.file.type || "";
      const isAudio = fileType.startsWith("audio");
      const validCaption = isAudio ? "" : (media.caption || "");
      formData.append("body", validCaption);
      if (media.mediaFileId) {
        formData.append("mediaFileIds", media.mediaFileId);
      } else {
        formData.append("medias", media.file);
      }
    });

    try {
      if (notificameHub) {
        await api.post(`/hub-message/${ticketId}`, formData);
      } else {
        await api.post(`/messages/${ticketId}`, formData);
      }
    } catch (err) {
      toastError(err);
    }

    setLoading(false);
    setMediasUpload([]);
    setShowModalMedias(false);
    setPrivateMessage(false);
    setPrivateMessageInputVisible(false);
  };

  const handleSendContatcMessage = async (vcard) => {
    setSenVcardModalOpen(false);
    setLoading(true);

    if (isNil(vcard)) {
      setLoading(false);
      return;
    }

    const message = {
      read: 1,
      fromMe: true,
      mediaUrl: "",
      body: null,
      quotedMsg: replyingMessage,
      isPrivate: privateMessage ? "true" : "false",
      vCard: vcard,
    };
    try {
      if (notificameHub) {
        await api.post(`/hub-message/${ticketId}`, message);
      } else {
        await api.post(`/messages/${ticketId}`, message);
      }
    } catch (err) {
      toastError(err);
    }

    setInputMessage("");
    setShowEmoji(false);
    setLoading(false);
    setReplyingMessage(null);
    setEditingMessage(null);
    setPrivateMessage(false);
    setPrivateMessageInputVisible(false);
  };

  const handleSendMessage = async (customMessage) => {
    const messageToSend = (customMessage || inputMessage).trim();
    if (messageToSend === "") return;
    setLoading(true);

    const previousInputMessage = customMessage || inputMessage;
    const previousReplyingMessage = replyingMessage;
    const previousPrivateMessage = privateMessage;
    const previousPrivateMessageInputVisible = privateMessageInputVisible;

    const userName = privateMessage
      ? `${user.name} - Mensagem Privada`
      : user.name;

    const sendMessage = messageToSend;

    const message = {
      read: 1,
      fromMe: true,
      mediaUrl: "",
      body: (signMessage || privateMessage) && !editingMessage
        ? `*${userName}:*\n${sendMessage}`
        : sendMessage,
      quotedMsg: replyingMessage,
      isPrivate: privateMessage ? "true" : "false",
    };

    const optimisticMessageId = !editingMessage && ticket?.uuid
      ? `optimistic-${ticket.id}-${Date.now()}`
      : null;

    if (!editingMessage) {
      setInputMessage("");
      setShowEmoji(false);
      setReplyingMessage(null);
      setPrivateMessage(false);
      setPrivateMessageInputVisible(false);
      handleMenuItemClick();

      if (optimisticMessageId) {
        window.dispatchEvent(new CustomEvent("ticket:optimistic-message", {
          detail: {
            ticketUuid: ticket.uuid,
            message: {
              id: optimisticMessageId,
              ticketId: ticket.id,
              body: message.body,
              fromMe: true,
              read: 1,
              ack: 0,
              mediaType: "conversation",
              mediaUrl: "",
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              quotedMsg: replyingMessage,
              isPrivate: privateMessage,
              isOptimistic: true,
              contact: ticket.contact,
              ticket,
            },
          },
        }));
      }
    }

    try {
      let response;

      if (editingMessage !== null) {
        response = await api.post(`/messages/edit/${editingMessage.id}`, message);
      } else {
        if (notificameHub) {
          response = await api.post(`/hub-message/${ticketId}`, message);
        } else {
          response = await api.post(`/messages/${ticketId}`, message);
        }
      }

      if (optimisticMessageId && response?.data?.id) {
        window.dispatchEvent(new CustomEvent("ticket:optimistic-message:confirm", {
          detail: {
            ticketUuid: ticket.uuid,
            tempId: optimisticMessageId,
            message: response.data,
          },
        }));
      }
    } catch (err) {
      if (!editingMessage) {
        setInputMessage(previousInputMessage);
        setReplyingMessage(previousReplyingMessage);
        setPrivateMessage(previousPrivateMessage);
        setPrivateMessageInputVisible(previousPrivateMessageInputVisible);

        if (optimisticMessageId) {
          window.dispatchEvent(new CustomEvent("ticket:optimistic-message:fail", {
            detail: {
              ticketUuid: ticket.uuid,
              tempId: optimisticMessageId,
            },
          }));
        }
      }
      toastError(err);
    } finally {
      setLoading(false);
    }

    if (editingMessage) {
      setInputMessage("");
      setShowEmoji(false);
      setReplyingMessage(null);
      setPrivateMessage(false);
      setEditingMessage(null);
      setPrivateMessageInputVisible(false);
      handleMenuItemClick();
    }
  };

  const handleSubmitSend = (e) => {
    if (e?.preventDefault) {
      e.preventDefault();
    }

    if (showSelectMessageCheckbox) {
      handleOpenModalForward();
      return;
    }

    handleSendMessage();
  };

  // Editor expandido: "Minimizar" devolve o texto para o campo; "Enviar"
  // usa o mesmo fluxo de envio/edição do campo normal.
  const handleOpenComposerModal = () => {
    setShowEmoji(false);
    setTypeBar(false);
    setComposerModalOpen(true);
  };

  const handleComposerMinimize = (text) => {
    setComposerModalOpen(false);
    setInputMessage(typeof text === "string" ? text : inputMessage);
    setTimeout(() => inputRef.current && inputRef.current.focus(), 0);
  };

  const handleComposerSend = (text) => {
    setComposerModalOpen(false);
    if (showSelectMessageCheckbox) {
      setInputMessage(text);
      handleOpenModalForward();
      return;
    }
    handleSendMessage(text);
  };

  const handleStartRecording = async () => {
    setLoading(true);
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      await Mp3Recorder.start();
      setRecording(true);
      setLoading(false);
    } catch (err) {
      toastError(err);
      setLoading(false);
    }
  };

  useEffect(() => {
    async function fetchData() {
      try {
        const records = await fetchQuickReplies();
        const options = records.map((m) => {
          let truncatedMessage = m.message;
          if (isString(truncatedMessage) && truncatedMessage.length > 90) {
            truncatedMessage = m.message.substring(0, 90) + "...";
          }
          return {
            id: m.id,
            value: m.message,
            label: `${m.shortcut} - ${truncatedMessage}`,
            hasLegacyMedia: Boolean(m.mediaUrl)
          };
        });
        if (isMounted.current) {
          setQuickAnswer(options);
        }
      } catch (err) {
        toastError(err);
      }
    }
    fetchData();
  }, []);

  useEffect(() => {
    if (
      isString(inputMessage) &&
      !isEmpty(inputMessage) &&
      inputMessage.length >= 1
    ) {
      const firstWord = inputMessage.charAt(0);

      if (firstWord === "/") {
        setTypeBar(firstWord.indexOf("/") > -1);

        const filteredOptions = quickAnswers.filter(
          (m) => m.label.toLowerCase().indexOf(inputMessage.toLowerCase()) > -1
        );
        setTypeBar(filteredOptions);
      } else {
        setTypeBar(false);
      }
    } else {
      setTypeBar(false);
    }
  }, [inputMessage]);

  const disableOption = () => {
    return (
      loading ||
      recording ||
      (ticketStatus !== "open" && ticketStatus !== "group")
    );
  };

  const handleUploadCamera = async (blob) => {
    setLoading(true);
    try {
      const formData = new FormData();
      const filename = `${new Date().getTime()}.png`;
      formData.append("medias", blob, filename);
      formData.append("body", privateMessage ? `\u200d` : "");
      formData.append("fromMe", true);

      if (notificameHub) {
        await api.post(`/hub-message/${ticketId}`, formData);
      } else {
        await api.post(`/messages/${ticketId}`, formData);
      }
    } catch (err) {
      toastError(err);
      setLoading(false);
    }
    setLoading(false);
  };

  const handleUploadAudio = async () => {
    setLoading(true);
    try {
      const [, blob] = await Mp3Recorder.stop().getMp3();
      if (blob.size < 10000) {
        setLoading(false);
        setRecording(false);
        return;
      }

      const formData = new FormData();
      const filename = ticketChannel === "whatsapp" ? `${new Date().getTime()}.mp3` : `${new Date().getTime()}.m4a`;
      formData.append("medias", blob, filename);
      formData.append("body", filename);
      formData.append("fromMe", true);

      if (isMounted.current) {
        if (notificameHub) {
          await api.post(`/hub-message/${ticketId}`, formData);
        } else {
          await api.post(`/messages/${ticketId}`, formData);
        }
      }
    } catch (err) {
      toastError(err);
    } finally {
      if (isMounted.current) {
        setLoading(false);
        setRecording(false);
      }
    }
  };

  const handleCloseModalMedias = () => {
    setShowModalMedias(false);
  };

  const handleCancelAudio = async () => {
    try {
      await Mp3Recorder.stop().getMp3();
      setRecording(false);
    } catch (err) {
      toastError(err);
    }
  };

  const handleOpenMenuClick = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuItemClick = (event) => {
    setAnchorEl(null);
  };

  const handleSendContactModalOpen = async () => {
    handleMenuItemClick();
    setSenVcardModalOpen(true);
  };

  const handleCameraModalOpen = async () => {
    handleMenuItemClick();
    setModalCameraOpen(true);
  };

  const handleCancelSelection = () => {
    setMediasUpload([]);
    setShowModalMedias(false);
  };

  const renderReplyingMessage = (message) => {
    return (
      <div className={classes.replyginMsgWrapper}>
        <div className={classes.replyginMsgContainer}>
          <span
            className={clsx(classes.replyginContactMsgSideColor, {
              [classes.replyginSelfMsgSideColor]: !message.fromMe,
            })}
          ></span>
          {replyingMessage && (
            <div className={classes.replyginMsgBody}>
              {!message.fromMe && (
                <span className={classes.messageContactName}>
                  {message.contact?.name}
                </span>
              )}
              {message.body}
            </div>
          )}
        </div>
        <IconButton
          aria-label="showRecorder"
          component="span"
          disabled={disableOption()}
          onClick={() => {
            setReplyingMessage(null);
            setEditingMessage(null);
            setInputMessage("");
          }}
        >
          <Clear className={classes.sendMessageIcons} />
        </IconButton>
      </div>
    );
  };

  const handleOpenQuickMessagesDialog = () => {
    setQuickMessagesDialogOpen(true);
  };

  const handleCloseQuickMessagesDialog = () => {
    setQuickMessagesDialogOpen(false);
  };

  const sendInteractiveQuickReply = async (reply) => {
    if (!ticketId) return false;
    let config = reply?.interactiveConfig;
    if (typeof config === "string") {
      try {
        config = JSON.parse(config);
      } catch (_) {
        config = {};
      }
    } else {
      config = config ? JSON.parse(JSON.stringify(config)) : {};
    }

    if (reply.interactiveType === "buttons") {
      const buttons = (Array.isArray(config.buttons) ? config.buttons : []).map((b) => {
        const val = String(b.value || b.url || b.phoneNumber || b.code || b.id || "").trim();
        const item = { type: b.type, displayText: String(b.displayText || "").trim() };
        if (b.type === "quick_reply") item.id = val || item.displayText;
        else if (b.type === "cta_url") item.url = val;
        else if (b.type === "cta_call") item.phoneNumber = val;
        else if (b.type === "cta_copy") item.code = val;
        return item;
      });
      await api.post(`/messages/buttons/${ticketId}`, {
        text: String(config.text || "").trim(),
        footer: String(config.footer || "").trim(),
        buttons,
      });
      return true;
    }

    if (reply.interactiveType === "list") {
      await api.post(`/messages/lista/${ticketId}`, {
        title: String(config.title || "").trim(),
        text: String(config.text || "").trim(),
        buttonText: String(config.buttonText || "Ver opções").trim(),
        footer: String(config.footer || "").trim(),
        sections: Array.isArray(config.sections) ? config.sections : [],
      });
      return true;
    }

    if (reply.interactiveType === "carousel") {
      const cards = (Array.isArray(config.cards) ? config.cards : []).map((c) => {
        const title = String(c.headerTitle || c.header?.title || "").trim();
        const imageUrl = String(c.imageUrl || c.header?.imageUrl || "").trim();
        const subtitle = String(c.header?.subtitle || "").trim();
        const cardButtons = (Array.isArray(c.buttons) ? c.buttons : []).map((b) => {
          const val = String(b.value || b.url || b.phoneNumber || b.code || b.id || "").trim();
          const item = { type: b.type, displayText: String(b.displayText || "").trim() };
          if (b.type === "quick_reply") item.id = val || item.displayText;
          else if (b.type === "cta_url") item.url = val;
          else if (b.type === "cta_call") item.phoneNumber = val;
          else if (b.type === "cta_copy") item.code = val;
          return item;
        });
        return {
          header: { title, imageUrl, subtitle },
          body: String(c.body || "").trim(),
          footer: String(c.footer || "").trim(),
          buttons: cardButtons,
        };
      });
      await api.post(`/messages/carousel/${ticketId}`, { cards });
      return true;
    }

    if (reply.interactiveType === "poll") {
      await api.post(`/messages/poll/${ticketId}`, {
        name: String(config.name || "").trim(),
        options: (Array.isArray(config.options) ? config.options : []).map((o) => String(o || "").trim()).filter(Boolean),
        selectableCount: Number(config.selectableCount) || 1,
      });
      return true;
    }

    return false;
  };

  const handleSelectQuickMessage = async (message, file, autoSend = true, reply = null) => {
    if (autoSend && reply?.interactiveType && reply.interactiveType !== "text") {
      try {
        await sendInteractiveQuickReply(reply);
        handleCloseQuickMessagesDialog();
      } catch (err) {
        toastError(err);
      }
      return;
    }

    if (file) {
      setMediasUpload([{ file, caption: message || "", type: file.type || "" }]);
      setShowModalMedias(true);
      setInputMessage("");
    } else {
      if (autoSend) {
        handleSendMessage(message);
      } else {
        setInputMessage(message);
      }
    }
    handleCloseQuickMessagesDialog();
  };

  if (mediasUpload.length > 0) {
    return (
      <Paper
        elevation={0}
        square
        className={classes.viewMediaInputWrapper}
        onDragEnter={() => setOnDragEnter(true)}
        onDrop={(e) => handleInputDrop(e)}
      >
        {showModalMedias && (
          <MessageUploadMedias
            isOpen={showModalMedias}
            files={mediasUpload}
            onClose={handleCloseModalMedias}
            onSend={handleUploadMedia}
            onCancelSelection={handleCancelSelection}
          />
        )}
      </Paper>
    );
  } else {
    return (
      <>
        {modalCameraOpen && (
          <CameraModal
            isOpen={modalCameraOpen}
            onRequestClose={() => setModalCameraOpen(false)}
            onCapture={handleCapture}
          />
        )}
        <MediaDrivePickerModal
          open={mediaDriveOpen}
          onClose={() => setMediaDriveOpen(false)}
          onSelect={handleSelectFromMediaDrive}
          title="Selecionar do Mídia Drive"
        />
        <LeadTaskCreateModal
          open={leadTaskModalOpen}
          onClose={() => setLeadTaskModalOpen(false)}
          ticket={ticket}
          ticketId={ticketId}
        />
        {senVcardModalOpen && (
          <ContactSendModal
            modalOpen={senVcardModalOpen}
            onClose={(c) => {
              handleSendContatcMessage(c);
            }}
          />
        )}
        <Paper
          square
          elevation={0}
          className={classes.mainWrapper}
          onDragEnter={() => setOnDragEnter(true)}
          onDrop={(e) => handleInputDrop(e)}
        >
          {(replyingMessage && renderReplyingMessage(replyingMessage)) || (editingMessage && renderReplyingMessage(editingMessage))}
          <form className={classes.newMessageBox} onSubmit={handleSubmitSend}>
            <Hidden only={["sm", "xs"]}>
              <IconButton
                aria-label="emojiPicker"
                component="span"
                disabled={disableOption()}
                onClick={(e) => setShowEmoji((prevState) => !prevState)}
              >
                <Mood className={classes.sendMessageIcons} />
              </IconButton>
              {showEmoji && emojiData ? (
                <div className={classes.emojiBox}>
                  <ClickAwayListener onClickAway={(e) => setShowEmoji(true)}>
                    <Picker
                      data={emojiData}
                      perLine={16}
                      theme="dark"
                      previewPosition="bottom"
                      skinTonePosition="none"
                      onEmojiSelect={handleAddEmoji}
                    />
                  </ClickAwayListener>
                </div>
              ) : null}

              <Fab
                disabled={disableOption()}
                aria-label="uploadMedias"
                component="span"
                className={classes.invertedFabMenu}
                onClick={handleOpenMenuClick}
              >
                <AddIcon />
              </Fab>
              <Menu
                anchorEl={anchorEl}
                keepMounted
                open={Boolean(anchorEl)}
                onClose={handleMenuItemClick}
                id="simple-menu"
              >
                <MenuItem onClick={handleMenuItemClick}>
                  <input
                    multiple
                    type="file"
                    id="upload-img-button"
                    accept="image/*, video/*, audio/* "
                    className={classes.uploadInput}
                    onChange={handleChangeMedias}
                  />
                  <label htmlFor="upload-img-button">
                    <Fab
                      aria-label="upload-img"
                      component="span"
                      className={classes.invertedFabMenuMP}
                    >
                      <PermMedia />
                    </Fab>
                    {i18n.t("messageInput.type.imageVideo")}
                  </label>
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    handleMenuItemClick();
                    setMediaDriveOpen(true);
                  }}
                >
                  <Fab aria-label="upload-drive" component="span" className={classes.invertedFabMenuMP}>
                    <Folder />
                  </Fab>
                  Selecionar do Mídia Drive
                </MenuItem>
                <MenuItem onClick={handleCameraModalOpen}>
                  <Fab className={classes.invertedFabMenuCamera}>
                    <CameraAlt />
                  </Fab>
                  {i18n.t("messageInput.type.cam")}
                </MenuItem>
                <MenuItem onClick={handleMenuItemClick}>
                  <input
                    multiple
                    type="file"
                    id="upload-doc-button"
                    accept="application/*, text/*"
                    className={classes.uploadInput}
                    onChange={handleChangeMedias}
                  />
                  <label htmlFor="upload-doc-button">
                    <Fab aria-label="upload-img"
                      component="span" className={classes.invertedFabMenuDoc}>
                      <Description />
                    </Fab>
                    Documento
                  </label>
                </MenuItem>
                <MenuItem onClick={handleSendContactModalOpen}>
                  <Fab className={classes.invertedFabMenuCont}>
                    <Person />
                  </Fab>
                  {i18n.t("messageInput.type.contact")}
                </MenuItem>
                <MenuItem onClick={handleSendLinkVideo}>
                  <Fab className={classes.invertedFabMenuMeet}>
                    <Duo />
                  </Fab>
                  {i18n.t("messageInput.type.meet")}
                </MenuItem>
                {buttonModalOpen && (
                  <ButtonModal
                    modalOpen={buttonModalOpen}
                    onClose={() => setButtonModalOpen(false)}
                    ticketId={ticketId}
                  />
                )}
                <MenuItem onClick={handleButtonModalOpen}>
                  <Fab className={classes.invertedFabMenuCont}>
                    <MenuIcon />
                  </Fab>
                  Botões
                </MenuItem>
                <MenuItem onClick={handleLeadTaskModalOpen}>
                  <Fab className={classes.invertedFabMenuCont}>
                    <Assignment />
                  </Fab>
                  Adicionar tarefa
                </MenuItem>
              </Menu>
              {signMessagePar && (
                <Tooltip title={i18n.t("messageInput.tooltip.signature")}>
                  <IconButton
                    aria-label="send-upload"
                    component="span"
                    onClick={handleChangeSign}
                  >
                    {signMessage === true ? (
                      <Create style={{ color: theme.mode === "light" ? theme.palette.primary.main : "#EEE" }} />
                    ) : (
                      <Create style={{ color: "grey" }} />
                    )}
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title={i18n.t("messageInput.tooltip.privateMessage")}>
                <IconButton
                  aria-label="send-upload"
                  component="span"
                  onClick={handlePrivateMessage}
                >
                  {privateMessage === true ? (
                    <Comment style={{ color: theme.mode === "light" ? theme.palette.primary.main : "#EEE" }} />
                  ) : (
                    <Comment style={{ color: "grey" }} />
                  )}
                </IconButton>
              </Tooltip>
            </Hidden>
            <Hidden only={["md", "lg", "xl"]}>
              <IconButton
                aria-controls="simple-menu"
                aria-haspopup="true"
                onClick={handleOpenMenuClick}
              >
                <MoreVert></MoreVert>
              </IconButton>
              <Menu
                id="simple-menu"
                keepMounted
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={handleMenuItemClick}
              >
                <MenuItem onClick={handleMenuItemClick}>
                  <IconButton
                    aria-label="emojiPicker"
                    component="span"
                    disabled={disableOption()}
                    onClick={(e) => setShowEmoji((prevState) => !prevState)}
                  >
                    <Mood className={classes.sendMessageIcons} />
                  </IconButton>
                </MenuItem>
                <MenuItem onClick={handleMenuItemClick}>
                  <input
                    multiple
                    type="file"
                    id="upload-button"
                    disabled={disableOption()}
                    className={classes.uploadInput}
                    onChange={handleChangeMedias}
                  />
                  <label htmlFor="upload-button">
                    <IconButton
                      aria-label="upload"
                      component="span"
                      disabled={disableOption()}
                    >
                      <AttachFile className={classes.sendMessageIcons} />
                    </IconButton>
                  </label>
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    handleMenuItemClick();
                    setMediaDriveOpen(true);
                  }}
                >
                  <IconButton component="span" disabled={disableOption()}>
                    <Folder className={classes.sendMessageIcons} />
                  </IconButton>
                  Selecionar do Mídia Drive
                </MenuItem>
                <MenuItem onClick={handleCameraModalOpen}>
                  <IconButton component="span" disabled={disableOption()}>
                    <CameraAlt className={classes.sendMessageIcons} />
                  </IconButton>
                  {i18n.t("messageInput.type.cam")}
                </MenuItem>
                <MenuItem onClick={handleMenuItemClick}>
                  <input
                    multiple
                    type="file"
                    id="upload-doc-button-mobile"
                    accept="application/*, text/*"
                    className={classes.uploadInput}
                    onChange={handleChangeMedias}
                  />
                  <label htmlFor="upload-doc-button-mobile" style={{ display: 'flex', alignItems: 'center', cursor: 'pointer' }}>
                    <IconButton component="span" disabled={disableOption()}>
                      <Description className={classes.sendMessageIcons} />
                    </IconButton>
                    Documento
                  </label>
                </MenuItem>
                <MenuItem onClick={handleSendContactModalOpen}>
                  <IconButton component="span" disabled={disableOption()}>
                    <Person className={classes.sendMessageIcons} />
                  </IconButton>
                  {i18n.t("messageInput.type.contact")}
                </MenuItem>
                <MenuItem onClick={handleSendLinkVideo}>
                  <IconButton component="span" disabled={disableOption()}>
                    <Duo className={classes.sendMessageIcons} />
                  </IconButton>
                  {i18n.t("messageInput.type.meet")}
                </MenuItem>
                <MenuItem onClick={handleButtonModalOpen}>
                  <IconButton component="span" disabled={disableOption()}>
                    <MenuIcon className={classes.sendMessageIcons} />
                  </IconButton>
                  Botões
                </MenuItem>
                {signMessagePar && (
                  <MenuItem onClick={handleChangeSign}>
                    <IconButton
                      aria-label="send-upload"
                      component="span"
                    >
                      {signMessage === true ? (
                        <Create style={{ color: theme.mode === "light" ? theme.palette.primary.main : "#EEE" }} />
                      ) : (
                        <Create style={{ color: "grey" }} />
                      )}
                    </IconButton>
                    Assinatura
                  </MenuItem>
                )}
                <MenuItem onClick={handlePrivateMessage}>
                  <IconButton
                    aria-label="send-upload"
                    component="span"
                  >
                    {privateMessage === true ? (
                      <Comment style={{ color: theme.mode === "light" ? theme.palette.primary.main : "#EEE" }} />
                    ) : (
                      <Comment style={{ color: "grey" }} />
                    )}
                  </IconButton>
                  Nota privada
                </MenuItem>
                <MenuItem onClick={handleLeadTaskModalOpen}>
                  <IconButton component="span" disabled={disableOption()}>
                    <Assignment className={classes.sendMessageIcons} />
                  </IconButton>
                  Adicionar tarefa
                </MenuItem>
              </Menu>
            </Hidden>
            {/* Pré-visualização do link enquanto digita: o atendente confere o
                que vai sair antes de enviar, e o X descarta o cartão sem
                apagar o endereço do texto. */}
            {previewUrl && previewUrl !== dismissedPreview && (
              <LinkPreviewCard
                url={previewUrl}
                variant="compositor"
                onDismiss={() => setDismissedPreview(previewUrl)}
              />
            )}

            <div className={classes.flexContainer}>
              {privateMessageInputVisible && (
                <div className={classes.flexItem}>
                  <div className={classes.messageInputWrapperPrivate}>
                    <InputBase
                      inputRef={(input) => {
                        input && input.focus();
                        input && (inputRef.current = input);
                      }}
                      className={classes.messageInputPrivate}
                      placeholder={
                        ticketStatus === "open" || ticketStatus === "group"
                          ? i18n.t("messagesInput.placeholderPrivateMessage")
                          : i18n.t("messagesInput.placeholderClosed")
                      }
                      multiline
                      maxRows={isMobile ? 8 : 16}
                      value={inputMessage}
                      onChange={handleChangeInput}
                      disabled={disableOption()}
                      onPaste={(e) => {
                        (ticketStatus === "open" || ticketStatus === "group") &&
                          handleInputPaste(e);
                      }}
                      onKeyDown={(e) => {
                        if (loading || e.shiftKey || e.key !== "Enter") return;
                        handleSubmitSend(e);
                      }}
                    />
                    <Tooltip title="Expandir editor">
                      <span>
                        <IconButton
                          aria-label="expandComposer"
                          className={classes.expandComposerButton}
                          size="small"
                          disabled={disableOption()}
                          onClick={handleOpenComposerModal}
                        >
                          <OpenInFullIcon style={{ fontSize: 18 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    {typeBar ? (
                      <ul className={classes.messageQuickAnswersWrapper}>
                        {typeBar.map((value, index) => {
                          return (
                            <li
                              className={classes.messageQuickAnswersWrapperItem}
                              key={index}
                            >
                              <a onClick={() => handleQuickAnswersClick(value)}>
                                {`${value.label} - ${value.value}`}
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div></div>
                    )}
                  </div>
                </div>
              )}
              {!privateMessageInputVisible && (
                <div className={classes.flexItem}>
                  <div className={classes.messageInputWrapper}>
                    <InputBase
                      inputRef={(input) => {
                        input && input.focus();
                        input && (inputRef.current = input);
                      }}
                      className={classes.messageInput}
                      placeholder={placeholderText}
                      multiline
                      maxRows={isMobile ? 8 : 16}
                      value={inputMessage}
                      onChange={handleChangeInput}
                      disabled={disableOption()}
                      onPaste={(e) => {
                        (ticketStatus === "open" || ticketStatus === "group") &&
                          handleInputPaste(e);
                      }}
                      onKeyDown={(e) => {
                        if (loading || e.shiftKey || e.key !== "Enter") return;
                        handleSubmitSend(e);
                      }}
                    />
                    <Tooltip title="Expandir editor">
                      <span>
                        <IconButton
                          aria-label="expandComposer"
                          className={classes.expandComposerButton}
                          size="small"
                          disabled={disableOption()}
                          onClick={handleOpenComposerModal}
                        >
                          <OpenInFullIcon style={{ fontSize: 18 }} />
                        </IconButton>
                      </span>
                    </Tooltip>
                    {typeBar ? (
                      <ul className={classes.messageQuickAnswersWrapper}>
                        {typeBar.map((value, index) => {
                          return (
                            <li
                              className={classes.messageQuickAnswersWrapperItem}
                              key={index}
                            >
                              <a onClick={() => handleQuickAnswersClick(value)}>
                                {`${value.label} - ${value.value}`}
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div></div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <Tooltip title={i18n.t("messageInput.type.imageVideo")}>
              <IconButton
                aria-label="uploadMediasDirect"
                component="label"
                disabled={disableOption()}
              >
                <AttachFile className={classes.sendMessageIcons} />
                <input
                  multiple
                  type="file"
                  accept="image/*,video/*,audio/*,application/pdf,text/*"
                  className={classes.uploadInput}
                  onChange={handleChangeMedias}
                />
              </IconButton>
            </Tooltip>
            {!privateMessageInputVisible && (
              <>
                <Tooltip title={i18n.t("tickets.buttons.quickmessageflash")}>
                  <IconButton
                    aria-label="flash"
                    component="span"
                    onClick={handleOpenQuickMessagesDialog}
                  >
                    <FlashOnIcon className={classes.sendMessageIcons} />
                  </IconButton>
                </Tooltip>
                <Tooltip title={i18n.t("tickets.buttons.scredule")}>
                  <IconButton
                    aria-label="scheduleMessage"
                    component="span"
                    onClick={() => setAppointmentModalOpen(true)}
                    disabled={loading}
                  >
                    <Timer className={classes.sendMessageIcons} />
                  </IconButton>
                </Tooltip>
                {inputMessage || showSelectMessageCheckbox ? (
                  <>
                    <IconButton
                      aria-label="sendMessage"
                      type="submit"
                      onClick={handleSubmitSend}
                      disabled={loading}
                    >
                      {showSelectMessageCheckbox ?
                        <Reply className={classes.ForwardMessageIcons} /> : <Send className={classes.sendMessageIcons} />}
                    </IconButton>
                  </>
                ) : recording ? (
                  <div className={classes.recorderWrapper}>
                    <IconButton
                      aria-label="cancelRecording"
                      component="span"
                      fontSize="large"
                      disabled={loading}
                      onClick={handleCancelAudio}
                    >
                      <HighlightOff className={classes.cancelAudioIcon} />
                    </IconButton>
                    {loading ? (
                      <div>
                        <CircularProgress className={classes.audioLoading} />
                      </div>
                    ) : (
                      <RecordingTimer />
                    )}

                    <IconButton
                      aria-label="sendRecordedAudio"
                      component="span"
                      onClick={handleUploadAudio}
                      disabled={loading}
                    >
                      <CheckCircleOutline className={classes.sendAudioIcon} />
                    </IconButton>
                  </div>
                ) : (
                  <IconButton
                    aria-label="showRecorder"
                    component="span"
                    disabled={disableOption()}
                    onClick={handleStartRecording}
                  >
                    <Mic className={classes.sendMessageIcons} />
                  </IconButton>
                )}
              </>
            )}

            {privateMessageInputVisible && (
              <>
                <IconButton
                  aria-label="sendMessage"
                  component="span"
                  type="submit"
                  onClick={handleSubmitSend}
                  disabled={loading}
                >
                  {showSelectMessageCheckbox ?
                    <Reply className={classes.ForwardMessageIcons} /> : <Send className={classes.sendMessageIcons} />}
                </IconButton>
              </>
            )}
            {appointmentModalOpen && (
              <ScheduleModal
                open={appointmentModalOpen}
                onClose={() => setAppointmentModalOpen(false)}
                message={inputMessage}
                contactId={contactId}
              />
            )}
          </form>
        </Paper>
        <QuickRepliesModal
          open={quickMessagesDialogOpen}
          onClose={handleCloseQuickMessagesDialog}
          onSelect={handleSelectQuickMessage}
        />
        <MessageComposerModal
          open={composerModalOpen}
          initialText={inputMessage}
          ticketId={ticketId}
          disabled={disableOption()}
          isEditing={Boolean(editingMessage)}
          onMinimize={handleComposerMinimize}
          onSend={handleComposerSend}
        />
      </>
    );
  }
};

export default MessageInput;
