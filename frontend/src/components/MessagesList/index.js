import React, { useContext, useState, useEffect, useReducer, useRef, memo, useCallback } from "react";
import { isSameDay, parseISO, format } from "date-fns";
import clsx from "clsx";
import { isNil } from "lodash";
import { blue, green, red } from "@material-ui/core/colors";
import {
  Button,
  CircularProgress,
  Divider,
  IconButton,
  makeStyles,
  Badge
} from "@material-ui/core";

import {
  AccessTime,
  Block,
  Done,
  DoneAll,
  ExpandMore,
  GetApp,
  Facebook,
  Instagram,
  Reply,
  Close,
} from "@material-ui/icons";

import MarkdownWrapper from "../MarkdownWrapper";
import LinkPreviewCard from "../LinkPreviewCard";
import { firstUrlInText } from "../../utils/links";
import VcardPreview from "../VcardPreview";
import LocationPreview from "../LocationPreview";
import ModalImageCors from "../ModalImageCors";
import MessageOptionsMenu from "../MessageOptionsMenu";
import whatsBackground from "../../assets/wa-background.png";
import whatsBackgroundDark from "../../assets/wa-background-dark.png";
import YouTubePreview from "../ModalYoutubeCors";
import CarouselPreview from "../CarouselPreview";
import PollPreview, { parsePollFromMessage, isPollMessage } from "../PollPreview";
import ListPreview from "../ListPreview";
import PixPreview from "../PixPreview";
import ButtonPreview from "../ButtonPreview";
import EventPreview from "../EventPreview";
import { ReplyMessageContext } from "../../context/ReplyingMessage/ReplyingMessageContext";
import { ForwardMessageContext } from "../../context/ForwarMessage/ForwardMessageContext";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import AdMetaPreview from "../AdMetaPreview"; // Adicionado componente de preview de anúncio
// import { SocketContext } from "../../context/Socket/SocketContext";
import { i18n } from "../../translate/i18n";
import SelectMessageCheckbox from "./SelectMessageCheckbox";
import useCompanySettings from "../../hooks/useSettings/companySettings";
import { AuthContext } from "../../context/Auth/AuthContext";
import { useSocket } from "../../context/SocketContext";
import { QueueSelectedContext } from "../../context/QueuesSelected/QueuesSelectedContext";
import AudioModal from "../AudioModal";
import VideoPreview from "../VideoPreview";
import { messages } from "../../translate/languages";
import { useParams, useHistory } from 'react-router-dom';
import { downloadResource } from "../../utils";

const useStyles = makeStyles((theme) => ({
  messagesListWrapper: {
    overflow: "hidden",
    position: "relative",
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    width: "100%",
    minWidth: 300,
    minHeight: 200,
  },

  currentTick: {
    alignItems: "center",
    textAlign: "center",
    alignSelf: "center",
    width: "95%",
    backgroundColor: theme.palette.primary.main,
    margin: "10px",
    borderRadius: "10px",
    boxShadow: "1px 5px 10px #b3b3b3",
  },

  currentTicktText: {
    color: theme.palette.primary,
    fontWeight: 'bold',
    padding: 8,
    alignSelf: "center",
    marginLeft: "0px",
  },

  messagesList: {
    backgroundImage: theme.mode === 'light' ? `url(${whatsBackground})` : `url(${whatsBackgroundDark})`,
    backgroundColor: theme.mode === 'light' ? "transparent" : "#0b0b0d",
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    padding: "20px 20px 30px 20px",
    overflowY: "scroll",
    ...theme.scrollbarStyles,
  },
  dragElement: {
    background: 'rgba(255, 255, 255, 0.8)',
    position: "absolute",
    width: "100%",
    height: "100%",
    zIndex: 999999,
    textAlign: "center",
    fontSize: "3em",
    border: "5px dashed #333",
    color: '#333',
    display: "flex",
    justifyContent: "center",
    alignItems: "center"
  },
  circleLoading: {
    color: blue[500],
    position: "absolute",
    opacity: "70%",
    top: 0,
    left: "50%",
    marginTop: 12,
  },

  messageLeft: {
    marginRight: 20,
    marginTop: 2,
    minWidth: 100,
    maxWidth: "min(85%, 500px)",
    height: "auto",
    display: "block",
    position: "relative",
    "&:hover #messageActionsButton": {
      display: "flex",
      position: "absolute",
      top: 0,
      right: 0,
    },
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    overflowWrap: "break-word",
    backgroundColor: theme.mode === 'light' ? "#ffffff" : "#202c33",
    color: theme.mode === 'light' ? "#303030" : "#ffffff",
    alignSelf: "flex-start",
    borderTopLeftRadius: 0,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    paddingLeft: 12,
    paddingRight: 12,
    paddingTop: 8,
    paddingBottom: 8,
    boxShadow: theme.mode === 'light' ? "0 1px 2px rgba(0,0,0,0.1)" : "0 1px 2px rgba(0,0,0,0.3)"
  },

  quotedContainerLeft: {
    margin: "4px 0 8px 0",
    overflow: "hidden",
    backgroundColor: theme.mode === 'light' ? "#f0f0f0" : "#1d282f",
    borderRadius: 8,
    display: "flex",
    position: "relative",
    maxWidth: "100%",
  },

  quotedMsg: {
    padding: 10,
    maxWidth: 300,
    height: "auto",
    display: "block",
    whiteSpace: "pre-wrap",
    overflow: "hidden",
  },

  quotedSideColorLeft: {
    flex: "none",
    width: "4px",
    backgroundColor: "#388aff",
  },

  messageRight: {
    marginLeft: 20,
    marginTop: 2,
    minWidth: 100,
    maxWidth: "min(85%, 500px)",
    height: "auto",
    display: "block",
    position: "relative",
    "&:hover #messageActionsButton": {
      display: "flex",
      position: "absolute",
      top: 0,
      right: 0,
    },
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    overflowWrap: "break-word",
    backgroundColor: theme.mode === 'light' ? "#dcf8c6" : "#005c4b",
    color: theme.mode === 'light' ? "#303030" : "#ffffff",
    alignSelf: "flex-end",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 0,
    paddingLeft: 12,
    paddingRight: 12,
    paddingTop: 8,
    paddingBottom: 8,
    boxShadow: theme.mode === 'light' ? "0 1px 2px rgba(0,0,0,0.1)" : "0 1px 2px rgba(0,0,0,0.3)"
  },

  messageRightPrivate: {
    marginLeft: 20,
    marginTop: 2,
    minWidth: 100,
    maxWidth: "min(85%, 500px)",
    height: "auto",
    display: "block",
    position: "relative",
    "&:hover #messageActionsButton": {
      display: "flex",
      position: "absolute",
      top: 0,
      right: 0,
    },
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    overflowWrap: "break-word",
    backgroundColor: "#F0E68C",
    color: "#303030",
    alignSelf: "flex-end",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 0,
    paddingLeft: 12,
    paddingRight: 12,
    paddingTop: 8,
    paddingBottom: 8,
    boxShadow: theme.mode === 'light' ? "0 1px 2px rgba(0,0,0,0.1)" : "0 1px 2px rgba(0,0,0,0.3)"
  },

  quotedContainerRight: {
    margin: "4px 0 8px 0",
    overflow: "hidden",
    backgroundColor: theme.mode === 'light' ? "#cfe9ba" : "#025144",
    borderRadius: 8,
    display: "flex",
    position: "relative",
    maxWidth: "100%",
  },

  quotedMsgRight: {
    padding: 10,
    maxWidth: 300,
    height: "auto",
    whiteSpace: "pre-wrap",
  },

  quotedSideColorRight: {
    flex: "none",
    width: "4px",
    backgroundColor: "#35cd96",
  },

  messageActionsButton: {
    display: "none",
    position: "relative",
    color: "#999",
    zIndex: 1,
    backgroundColor: "inherit",
    opacity: "90%",
    "&:hover, &.Mui-focusVisible": { backgroundColor: "inherit" },
  },

  messageContactName: {
    display: "flex",
    color: "#6bcbef",
    fontWeight: 500,
  },

  textContentItem: {
    overflowWrap: "break-word",
    wordBreak: "break-word",
    padding: "3px 0px 3px 0px",
    maxWidth: "100%",
    overflow: "hidden",
  },

  textContentItemDeleted: {
    fontStyle: "italic",
    color: "rgba(0, 0, 0, 0.36)",
    overflowWrap: "break-word",
    padding: "3px 6px 3px 6px",
  },

  messageMedia: {
    objectFit: "cover",
    width: "100%",
    maxWidth: 350,
    height: "auto",
    borderRadius: 8,
    display: "block",
  },

  timestamp: {
    fontSize: 11,
    color: "#999",
    whiteSpace: "nowrap",
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    marginTop: 4,
    gap: 2,
  },

  senderName: {
    fontWeight: 500,
  },

  forwardMessage: {
    fontSize: 12,
    fontStyle: "italic",
    position: "absolute",
    top: 0,
    left: 5,
    color: "#999",
    display: "flex",
    alignItems: "center"
  },

  dailyTimestamp: {
    alignItems: "center",
    textAlign: "center",
    alignSelf: "center",
    width: "110px",
    backgroundColor: "#e1f3fb",
    margin: "10px",
    borderRadius: "10px",
    boxShadow: "0 1px 1px #b3b3b3",
  },

  dailyTimestampText: {
    color: "#808888",
    padding: 8,
    alignSelf: "center",
    marginLeft: "0px",
  },

  ackIcons: {
    fontSize: 18,
    verticalAlign: "middle",
    marginLeft: 4,
  },

  deletedIcon: {
    fontSize: 18,
    verticalAlign: "middle",
    marginRight: 4,
  },

  ackDoneAllIcon: {
    color: blue[500],
    fontSize: 18,
    verticalAlign: "middle",
    marginLeft: 4,
  },

  ackPlayedIcon: {
    color: green[500],
    fontSize: 18,
    verticalAlign: "middle",
    marginLeft: 4,
  },
  downloadMedia: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.mode === 'light' ? "#f5f5f5" : "#1a2c38",
    padding: 12,
    borderRadius: 8,
    marginTop: 4,
    marginBottom: 4,
    color: theme.mode === "light" ? "#333" : "#fff",
    "& .MuiButton-root": {
      textTransform: "none",
      fontWeight: 500,
    },
  },

  messageCenter: {
    marginTop: 5,
    alignItems: "center",
    verticalAlign: "center",
    alignContent: "center",
    backgroundColor: "#E1F5FEEB",
    fontSize: "12px",
    minWidth: 100,
    maxWidth: 270,
    color: "#272727",
    borderTopLeftRadius: 0,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    paddingLeft: 5,
    paddingRight: 5,
    paddingTop: 5,
    paddingBottom: 0,
    boxShadow: "0 1px 1px #b3b3b3",
  },

  deletedMessage: {
    color: '#f55d65'
  }
}));

const reducer = (state, action) => {
  if (action.type === "LOAD_MESSAGES") {
    const messages = action.payload;
    const newMessages = [];

    messages.forEach((message) => {

      const messageIndex = state.findIndex((m) => m.id === message.id);
      if (messageIndex !== -1) {
        state[messageIndex] = message;
      } else {
        newMessages.push(message);
      }
    });

    return [...newMessages, ...state];
  }

  if (action.type === "ADD_MESSAGE") {
    const newMessage = action.payload;
    const messageIndex = state.findIndex((m) => m.id === newMessage.id);

    if (messageIndex !== -1) {
      state[messageIndex] = newMessage;
    } else {
      const optimisticIndex = state.findIndex((message) =>
        message.isOptimistic &&
        message.fromMe &&
        newMessage.fromMe &&
        message.ticketId === newMessage.ticketId &&
        message.body === newMessage.body
      );

      if (optimisticIndex !== -1) {
        state[optimisticIndex] = newMessage;
      } else {
        state.push(newMessage);
      }
    }

    return [...state];
  }

  if (action.type === "CONFIRM_OPTIMISTIC_MESSAGE") {
    const { tempId, message } = action.payload;
    const messageIndex = state.findIndex((m) => m.id === tempId);

    if (messageIndex !== -1) {
      state[messageIndex] = message;
    }

    return [...state];
  }

  if (action.type === "FAIL_OPTIMISTIC_MESSAGE") {
    const tempId = action.payload;
    const messageIndex = state.findIndex((m) => m.id === tempId);

    if (messageIndex !== -1) {
      state[messageIndex] = {
        ...state[messageIndex],
        ack: -1,
        sendError: true,
        isOptimistic: false,
      };
    }

    return [...state];
  }

  if (action.type === "UPDATE_MESSAGE") {
    const messageToUpdate = action.payload;
    const messageIndex = state.findIndex((m) => m.id === messageToUpdate.id);

    if (messageIndex !== -1) {
      state[messageIndex] = messageToUpdate;
    }

    return [...state];
  }

  if (action.type === "RESET") {
    return [];
  }
};

const MessagesList = ({
  isGroup,
  onDrop,
  whatsappId,
  queueId,
  channel,
  ticketId: propTicketId
}) => {
  const classes = useStyles();
  const [messagesList, dispatch] = useReducer(reducer, []);
  const [pageNumber, setPageNumber] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const history = useHistory();
  const lastMessageRef = useRef();

  const [selectedMessage, setSelectedMessage] = useState({});
  const { setReplyingMessage } = useContext(ReplyMessageContext);
  const [anchorEl, setAnchorEl] = useState(null);
  const messageOptionsMenuOpen = Boolean(anchorEl);
  const { ticketId: paramTicketId } = useParams();
  const ticketId = propTicketId || paramTicketId;

  const currentTicketId = useRef(ticketId);
  const { getAll } = useCompanySettings();
  const [dragActive, setDragActive] = useState(false);

  const [lgpdDeleteMessage, setLGPDDeleteMessage] = useState(false);
  const { selectedQueuesMessage } = useContext(QueueSelectedContext);

  const { showSelectMessageCheckbox } = useContext(ForwardMessageContext);
  const { user } = useContext(AuthContext);
  const { isConnected, on, emit } = useSocket();

  const companyId = user.companyId;

  useEffect(() => {

    async function fetchData() {

      const settings = await getAll(companyId);

      let settinglgpdDeleteMessage;
      let settingEnableLGPD;

      for (const [key, value] of Object.entries(settings)) {

        if (key === "lgpdDeleteMessage") settinglgpdDeleteMessage = value
        if (key === "enableLGPD") settingEnableLGPD = value
      }
      if (settingEnableLGPD === "enabled" && settinglgpdDeleteMessage === "enabled") {
        setLGPDDeleteMessage(true);
      }
    }
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    dispatch({ type: "RESET" });
    setPageNumber(1);

    currentTicketId.current = ticketId;
  }, [ticketId, selectedQueuesMessage]);

  useEffect(() => {
    const handleOptimisticMessage = (event) => {
      const { ticketUuid, message } = event.detail || {};

      if (ticketUuid !== ticketId || !message) return;

      dispatch({ type: "ADD_MESSAGE", payload: message });
      scrollToBottom();
    };

    const handleOptimisticMessageConfirm = (event) => {
      const { ticketUuid, tempId, message } = event.detail || {};

      if (ticketUuid !== ticketId || !tempId || !message) return;

      dispatch({
        type: "CONFIRM_OPTIMISTIC_MESSAGE",
        payload: { tempId, message },
      });
    };

    const handleOptimisticMessageFail = (event) => {
      const { ticketUuid, tempId } = event.detail || {};

      if (ticketUuid !== ticketId || !tempId) return;

      dispatch({ type: "FAIL_OPTIMISTIC_MESSAGE", payload: tempId });
    };

    window.addEventListener("ticket:optimistic-message", handleOptimisticMessage);
    window.addEventListener("ticket:optimistic-message:confirm", handleOptimisticMessageConfirm);
    window.addEventListener("ticket:optimistic-message:fail", handleOptimisticMessageFail);

    return () => {
      window.removeEventListener("ticket:optimistic-message", handleOptimisticMessage);
      window.removeEventListener("ticket:optimistic-message:confirm", handleOptimisticMessageConfirm);
      window.removeEventListener("ticket:optimistic-message:fail", handleOptimisticMessageFail);
    };
  }, [ticketId]);

  useEffect(() => {
    let isActive = true;

    setLoading(true);

    const fetchMessages = async () => {
      if (ticketId === "undefined") {
        history.push("/tickets");
        return;
      }
      if (isNil(ticketId)) {
        setLoading(false);
        return;
      }
      try {
        const { data } = await api.get("/messages/" + ticketId, {
          params: { pageNumber, selectedQueues: JSON.stringify(selectedQueuesMessage) },
        });

        if (isActive && currentTicketId.current === ticketId) {
          dispatch({ type: "LOAD_MESSAGES", payload: data.messages });
          setHasMore(data.hasMore);
          setLoading(false);
          setLoadingMore(false);
        }

        if (isActive && pageNumber === 1 && data.messages.length > 1) {
          scrollToBottom();
        }
      } catch (err) {
        if (!isActive) return;

        setLoading(false);
        toastError(err);
        setLoadingMore(false);
      }
    };

    fetchMessages();

    return () => {
      isActive = false;
    };
  }, [pageNumber, ticketId, selectedQueuesMessage]);

  useEffect(() => {
    if (!isConnected || !user.companyId || !ticketId || ticketId === "undefined") {
      return;
    }

    const companyId = user.companyId;

    const connectEventMessagesList = () => {
      emit("joinChatBox", `${ticketId}`);
    }

    // Se já está conectado, entra na sala imediatamente
    connectEventMessagesList();

    const onAppMessageMessagesList = (data) => {
      // ticket pode vir ausente em emissões de recuperação — sem o optional
      // chaining o TypeError matava o processamento deste evento e a mensagem
      // só aparecia ao sair e voltar na conversa.
      if (data.action === "create" && data.ticket?.uuid === ticketId) {
        dispatch({ type: "ADD_MESSAGE", payload: data.message });
        scrollToBottom();
      }

      if (data.action === "update" && data?.message?.ticket?.uuid === ticketId) {
        dispatch({ type: "UPDATE_MESSAGE", payload: data.message });
      }

      if (data.action == "delete" && data.message.ticket?.uuid === ticketId) {
        dispatch({ type: "DELETE_MESSAGE", payload: data.messageId });
      }
    }

    const cleanupAppMessage = on(`company-${companyId}-appMessage`, onAppMessageMessagesList);

    return () => {
      emit("joinChatBoxLeave", `${ticketId}`)
      cleanupAppMessage();
    };

  }, [isConnected, on, emit, ticketId, user.companyId]);

  const loadMore = () => {
    if (loadingMore) return;
    setLoadingMore(true);
    setPageNumber((prevPageNumber) => prevPageNumber + 1);
  };

  const scrollToBottom = () => {
    setTimeout(() => {
      if (lastMessageRef.current) {
        lastMessageRef.current.scrollIntoView({});
      }
    }, 100);
  };

  const handleScroll = (e) => {
    if (!hasMore) return;
    const { scrollTop } = e.currentTarget;

    if (scrollTop === 0) {
      document.getElementById("messagesList").scrollTop = 1;
    }

    if (loading) {
      return;
    }

    if (scrollTop < 50) {
      loadMore();
    }
  };

  const handleOpenMessageOptionsMenu = (e, message) => {
    setAnchorEl(e.currentTarget);
    setSelectedMessage(message);
  };

  const handleCloseMessageOptionsMenu = (e) => {
    setAnchorEl(null);
  };

  const hanldeReplyMessage = (e, message) => {
    //if (ticket.status === "open" || ticket.status === "group") {
    setAnchorEl(null);
    setReplyingMessage(message);
    //}
  };

  const checkMessageMedia = (message) => {
    console.log(message)
    const parseStructuredPreviewBody = (text, prefix) => {
      if (!text || typeof text !== "string" || !text.startsWith(prefix)) {
        return null;
      }

      try {
        return JSON.parse(text.substring(prefix.length).trim() || "{}");
      } catch {
        return null;
      }
    };

    if (message.mediaType === "eventMessage") {
      try {
        // Parsear o dataJson diretamente da coluna do banco de dados
        const parsedData = JSON.parse(message.dataJson);
        const eventMessage = parsedData.message.eventMessage;

        const titulo = eventMessage.name || "Sem título";
        const descricao = eventMessage.description || "Sem descrição";
        const local = eventMessage.location?.name || "Local não especificado";
        const link = eventMessage.joinLink || "#";
        const linkTipo = link.includes("video") ? "video" : "voice";

        // Converter timestamps para data/hora formatada
        const startTime = Number(eventMessage.startTime); // Em segundos
        const endTime = startTime + 7200; // Exemplo: reunião de 2h

        const formatDateTime = (timestamp) => {
          const date = new Date(timestamp * 1000);
          const day = String(date.getDate()).padStart(2, '0');
          const month = String(date.getMonth() + 1).padStart(2, '0');
          const year = date.getFullYear();
          const time = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          return `${day}/${month}/${year}, ${time}`;
        };

        return (
          <EventPreview
            name={titulo}
            description={descricao}
            location={local}
            startTime={startTime}
            endTime={endTime}
            joinLink={link}
            linkType={linkTipo}
          />
        );
      } catch (error) {
        console.error("Erro ao processar a mensagem de evento: ", error);
      }
    } else
      if (message.body && message.body.startsWith('[LIST]')) {
        try {
          const payload = parseStructuredPreviewBody(message.body, '[LIST]');
          if (payload?.secoes?.length) {
            return (
              <ListPreview
                titulo={payload.titulo || ""}
                descricao={payload.descricao || ""}
                textoBotao={payload.textoBotao || "Ver opcoes"}
                secoes={payload.secoes}
                rodape={payload.rodape || ""}
                ticketId={message?.ticket?.id}
              />
            );
          }
        } catch (error) {
          console.error("Erro ao processar mensagem [LIST]:", error);
        }
      } else
      if (message.mediaType === "listMessage") {
        try {
          // Parsear o dataJson diretamente da coluna do banco de dados
          const parsedData = JSON.parse(message.dataJson);
          const listMessage = parsedData.message.listMessage;
          let titulo = listMessage.title || "";
          let descricao = listMessage.description || "";
          let rodape = listMessage.footerText || "";
          let secoes = [];
          let rows = [];
          listMessage.sections.forEach((section, index) => {
            let currentSection = section.title || "";
            section.rows.forEach((row, rowIndex) => {
              rows.push({
                titulo: row.title,           // Título do item da linha
                descricao: row.description,  // Descrição do item da linha
                idLinha: row.rowId           // ID da linha
              });
            });
            secoes.push({ titulo: currentSection, linhas: rows });
            rows = [];
          });
          return (
            <ListPreview
              titulo={titulo}
              descricao={descricao}
              textoBotao={listMessage.buttonText || "Clique aqui"} // Texto do botão
              secoes={secoes}
              rodape={rodape}
              ticketId={message?.ticket?.id}
            />
          );
        } catch (error) {
          console.error("Erro ao processar a lista de mensagens: ", error);
        }
      }

      const pollData = parsePollFromMessage(message);
      if (pollData) {
        return (
          <PollPreview
            name={pollData.name}
            options={pollData.options}
            selectableCount={pollData.selectableCount}
            ticketId={message?.ticket?.id || ticketId}
          />
        );
      }

        if (message.body && message.body.startsWith('[CAROUSEL]')) {
          try {
            const payload = parseStructuredPreviewBody(message.body, '[CAROUSEL]');
            if (Array.isArray(payload?.cards) && payload.cards.length > 0) {
              return <CarouselPreview cards={payload.cards} ticketId={message?.ticket?.id || ticketId} />;
            }
          } catch (error) {
            console.error("Erro ao processar mensagem [CAROUSEL]:", error);
          }
        } else
        if (message.body && message.body.startsWith('[BOTOES]')) {
          try {
            // Extract button data embedded in the body: [BOTOES]{...json...}
            const bodyPayload = message.body.substring('[BOTOES]'.length).trim();
            let titulo = "";
            let rodape = "";
            let botoes = [];
            let imagem = null;

            if (bodyPayload) {
              const data = JSON.parse(bodyPayload);
              titulo = data.titulo || "";
              rodape = data.rodape || "";
              botoes = data.botoes || [];
            } else {
              // Fallback: try to parse from dataJson (legacy messages)
              const dataJsonString = message.dataJson;
              if (dataJsonString && typeof dataJsonString === 'string') {
                const parsedData = JSON.parse(dataJsonString);
                const interactiveMsg =
                  parsedData?.message?.viewOnceMessage?.message?.interactiveMessage ||
                  parsedData?.message?.interactiveMessage;
                if (interactiveMsg) {
                  titulo = interactiveMsg.body?.text || "";
                  rodape = interactiveMsg.footer?.text || "";
                  botoes = (interactiveMsg.nativeFlowMessage?.buttons || []).map(btn => {
                    try {
                      const params = typeof btn.buttonParamsJson === 'string'
                        ? JSON.parse(btn.buttonParamsJson)
                        : (btn.buttonParamsJson || {});
                      return {
                        tipo: btn.name,
                        texto: params.display_text || "",
                        conteudo: params.phone_number || params.phoneNumber || params.url || params.copy_code || params.id || ""
                      };
                    } catch { return { tipo: btn.name, texto: "", conteudo: "" }; }
                  });
                  if (interactiveMsg.header?.imageMessage?.jpegThumbnail) {
                    imagem = interactiveMsg.header.imageMessage.jpegThumbnail;
                  }
                }
              }
            }

            return (
              <ButtonPreview
                titulo={titulo}
                rodape={rodape}
                secoes={[{ titulo: "Botões", linhas: botoes }]}
                imagem={imagem}
                ticketId={message?.ticket?.id}
              />
            );
          } catch (error) {
            console.error("Erro ao processar mensagem [BOTOES]:", error);
          }
        } else
          if (message.body && message.body.startsWith('[PIX]')) {
            try {
              // Verifica se o dataJson existe e é uma string antes de tentar fazer o parse
              const dataJsonString = message.dataJson;
              if (!dataJsonString || typeof dataJsonString !== 'string') {
                console.error("dataJson não está definido ou não é uma string válida.");
                return; // Sai da função se não for válido
              }
              // Parse do JSON
              const parsedData = JSON.parse(dataJsonString);
              const nativeFlowMessage =
                parsedData.message?.interactiveMessage?.nativeFlowMessage ||
                parsedData.message?.viewOnceMessage?.message?.interactiveMessage?.nativeFlowMessage;
              if (!nativeFlowMessage) {
                console.error("Mensagem de fluxo nativa não encontrada.");
                return; // Sai da função se não encontrar o fluxo nativo
              }
              const button = nativeFlowMessage.buttons?.[0]; // Considera que há um único botão
              if (!button) {
                console.error("Botão não encontrado.");
                return;
              }
              const { name, buttonParamsJson } = button;
              const params = JSON.parse(buttonParamsJson);
              const numeroCobranca = params.reference_id || "N/A";
              const total = params.total_amount?.value || "N/A";
              const produto = params.order?.items?.[0]?.name || "N/A";
              let imagem = null;
              if (nativeFlowMessage.header?.imageMessage?.jpegThumbnail) {
                imagem = nativeFlowMessage.header.imageMessage.jpegThumbnail;
              } else {
              }
              // Renderizar o componente PixPreview
              return (
                <PixPreview
                  companyId={message.companyId}
                  avatarUser={message.ticket?.user?.profileImage}
                  avatarName={message.ticket?.user?.name}
                  avatarUrl={message.contact?.urlPicture}
                  name={message.contact?.name}
                  numeroCobranca={numeroCobranca}
                  total={total}
                  produto={produto}
                  imagem={imagem}
                  ticketId={message?.ticket?.id}
                />
              );
            } catch (error) {
              console.error("Erro ao processar a mensagem de pagamento: ", error);
            }
          } else
            if (message.mediaType === "locationMessage" && message.body.split('|').length >= 2) {
              let locationParts = message.body.split('|')
              let imageLocation = locationParts[0]
              let linkLocation = locationParts[1]

              let descriptionLocation = null

              if (locationParts.length > 2)
                descriptionLocation = message.body.split('|')[2]

              return <LocationPreview image={imageLocation} link={linkLocation} description={descriptionLocation} />
            } else

              if (message.mediaType === "contactMessage") {
                const vcardBody = String(message.body || "");
                const normalizedVcard = vcardBody.replace(/\r/g, "");
                const contactMatch = normalizedVcard.match(/(?:^|\n)FN:(.+)/i);
                const waidMatch = normalizedVcard.match(/waid=(\d+)/i);
                const phoneMatch = normalizedVcard.match(/(?:^|\n)TEL[^:]*:(\+?\d+)/i);
                const contact = contactMatch?.[1]?.trim() || "Contato compartilhado";
                const contactNumber = phoneMatch?.[1]?.trim() || waidMatch?.[1]?.trim() || "";

                return (
                  <VcardPreview
                    contact={contact}
                    numbers={contactNumber}
                    queueId={message?.ticket?.queueId}
                    whatsappId={message?.ticket?.whatsappId}
                  />
                );
              }
              else if (message.mediaType === "adMetaPreview") { // Adicionado para renderizar o componente de preview de anúncio
                console.log("Entrou no MetaPreview");
                let [image, sourceUrl, title, body, messageUser] = message.body.split('|');
                return <AdMetaPreview image={image} sourceUrl={sourceUrl} title={title} body={body} messageUser={messageUser} />;
              }
              // Tratar mensagens de visualização única (viewOnce) como mídia normal
              else if (message.mediaType === "viewOnceMessageV2" && message.mediaUrl) {
                // Detectar o tipo de mídia pela URL ou mimetype
                const mediaUrl = message.mediaUrl.toLowerCase();
                if (mediaUrl.includes('.jpg') || mediaUrl.includes('.jpeg') || mediaUrl.includes('.png') || mediaUrl.includes('.gif') || mediaUrl.includes('.webp') || mediaUrl.includes('image')) {
                  return <ModalImageCors imageUrl={message.mediaUrl} />;
                } else if (mediaUrl.includes('.mp4') || mediaUrl.includes('.mov') || mediaUrl.includes('.avi') || mediaUrl.includes('video')) {
                  return (
                    <VideoPreview url={message.mediaUrl} className={classes.messageMedia} />
                  );
                } else if (mediaUrl.includes('.ogg') || mediaUrl.includes('.mp3') || mediaUrl.includes('.opus') || mediaUrl.includes('audio') || mediaUrl.includes('ptt')) {
                  return <AudioModal url={message.mediaUrl} />;
                } else {
                  // Fallback para download
                  return (
                    <>
                      <div className={classes.downloadMedia}>
                        <Button
                          startIcon={<GetApp />}
                          variant="outlined"
                          target="_blank"
                          onClick={() => {
                            downloadResource(message.mediaUrl || message.body)
                          }}
                        >
                          Download
                        </Button>
                      </div>
                      <Divider />
                    </>
                  );
                }
              }
              else if (message.mediaType === "image") {
                return <ModalImageCors imageUrl={message.mediaUrl} />;
              } else

                if (message.mediaType === "audio") {
                  return (
                    <AudioModal url={message.mediaUrl} />
                    // <audio controls>
                    //   <source src={message.mediaUrl} type="audio/ogg"></source>
                    //   {/* <source src={message.mediaUrl} type="audio/mp3"></source> */}
                    // </audio>
                  );
                } else

                  if (message.mediaType === "video") {
                    return (
                      <VideoPreview url={message.mediaUrl} className={classes.messageMedia} />
                    );
                  } else {
                    return (
                      <>
                        <div className={classes.downloadMedia}>
                          <Button
                            startIcon={<GetApp />}
                            variant="outlined"
                            target="_blank"
                            onClick={() => {
                              downloadResource(message.mediaUrl || message.body)
                            }}
                          >
                            Download
                          </Button>
                        </div>
                        <Divider />
                      </>
                    );
                  }
  };

  const renderMessageAck = (message) => {
    if (message.sendError) {
      return <AccessTime fontSize="small" className={classes.ackIcons} style={{ color: red[500] }} />;
    }

    if (message.ack === 0) {
      return <AccessTime fontSize="small" className={classes.ackIcons} />;
    } else
      if (message.ack === 1) {
        return <Done fontSize="small" className={classes.ackIcons} />;
      } else
        if (message.ack === 2) {
          return <DoneAll fontSize="small" className={classes.ackIcons} />;
        } else
          if (message.ack === 3 || message.ack === 4) {
            return <DoneAll fontSize="small" className={message.mediaType === "audio" ? classes.ackPlayedIcon : classes.ackDoneAllIcon} />;
          } else
            if (message.ack === 5) {
              return <DoneAll fontSize="small" className={classes.ackDoneAllIcon} />
            }
  };

  const renderDailyTimestamps = (message, index) => {
    const today = format(new Date(), "dd/MM/yyyy")

    if (index === 0) {
      return (
        <span
          className={classes.dailyTimestamp}
          key={`timestamp-${message.id}`}
        >
          <div className={classes.dailyTimestampText}>
            {today === format(parseISO(messagesList[index].createdAt), "dd/MM/yyyy") ? "HOJE" : format(parseISO(messagesList[index].createdAt), "dd/MM/yyyy")}
          </div>
        </span>
      );
    } else
      if (index < messagesList.length - 1) {
        let messageDay = parseISO(messagesList[index].createdAt);
        let previousMessageDay = parseISO(messagesList[index - 1].createdAt);

        if (!isSameDay(messageDay, previousMessageDay)) {
          return (
            <span
              className={classes.dailyTimestamp}
              key={`timestamp-${message.id}`}
            >
              <div className={classes.dailyTimestampText}>
                {today === format(parseISO(messagesList[index].createdAt), "dd/MM/yyyy") ? "HOJE" : format(parseISO(messagesList[index].createdAt), "dd/MM/yyyy")}
              </div>
            </span>
          );
        }
      } else
        if (index === messagesList.length - 1) {
          return (
            <div
              key={`ref-${message.id}`}
              ref={lastMessageRef}
              style={{ float: "left", clear: "both" }}
            />
          );
        }
  };


  const renderTicketsSeparator = (message, index) => {
    let lastTicket = messagesList[index - 1]?.ticketId;
    let currentTicket = message.ticketId;

    if (lastTicket !== currentTicket && lastTicket !== undefined) {
      if (message?.ticket?.queue) {
        return (
          <span
            className={classes.currentTick}
            key={`timestamp-${message.id}a`}
          >
            <div
              className={classes.currentTicktText}
              style={{ backgroundColor: message?.ticket?.queue?.color || "grey" }}
            >
              #{i18n.t("ticketsList.called")} {message?.ticketId} - {message?.ticket?.queue?.name}
            </div>

          </span>
        );
      } else {
        return (
          <span
            className={classes.currentTick}
            key={`timestamp-${message.id}b`}
          >
            <div
              className={classes.currentTicktText}
              style={{ backgroundColor: "grey" }}
            >
              #{i18n.t("ticketsList.called")} {message.ticketId} - {i18n.t("ticketsList.noQueue")}
            </div>

          </span>
        );
      }
    }

  };

  const renderMessageDivider = (message, index) => {
    if (index < messagesList.length && index > 0) {
      let messageUser = messagesList[index].fromMe;
      let previousMessageUser = messagesList[index - 1].fromMe;
      if (messageUser !== previousMessageUser) {
        return (

          <span style={{ marginTop: 16 }} key={`divider-${message.id}`}></span>
        );
      }
    }
  };



  const renderQuotedMessage = (message) => {

    return (
      <div
        className={clsx(classes.quotedContainerLeft, {
          [classes.quotedContainerRight]: message.fromMe,
        })}
      >
        <span
          className={clsx(classes.quotedSideColorLeft, {
            [classes.quotedSideColorRight]: message.quotedMsg?.fromMe,
          })}
        ></span>
        <div className={classes.quotedMsg}>
          {!message.quotedMsg?.fromMe && (
            <span className={classes.messageContactName}>
              {message.quotedMsg?.contact?.name}
            </span>
          )}

          {message.quotedMsg.mediaType === "audio"
            && (
              <div className={classes.downloadMedia}>
                <AudioModal url={message.quotedMsg.mediaUrl} />

                {/* <audio controls>
                  <source src={message.quotedMsg.mediaUrl} type="audio/mp3"></source>
                  {/* <source src={message.quotedMsg.mediaUrl} type="audio/ogg"></source> 
                </audio> */}
              </div>
            )
          }
          {message.quotedMsg.mediaType === "video"
            && (
              <VideoPreview url={message.quotedMsg.mediaUrl} className={classes.messageMedia} />
            )
          }
          {message.quotedMsg.mediaType === "contactMessage"
            && (
              "Contato"
            )
          }
          {message.quotedMsg.mediaType === "application"
            && (
              <div className={classes.downloadMedia}>
                <Button
                  startIcon={<GetApp />}
                  // color="primary"
                  variant="outlined"
                  onClick={() =>
                    downloadResource(message.quotedMsg.mediaUrl)
                  }
                >
                  Download
                </Button>
              </div>
            )
          }

          {message.quotedMsg.mediaType === "image"
            && (
              <ModalImageCors imageUrl={message.quotedMsg.mediaUrl} />)
            || message.quotedMsg?.body}

          {!message.quotedMsg.mediaType === "image" && message.quotedMsg?.body}


        </div>
      </div>
    );
  };

  const handleDrag = event => {
    event.preventDefault();
    event.stopPropagation();
    if (event.type === "dragenter" || event.type === "dragover") {
      setDragActive(true);
    } else if (event.type === "dragleave") {
      setDragActive(false);
    }
  }

  const isYouTubeLink = (url) => {
    const youtubeRegex = /(?:youtube\.com\/(?:[^\/\n\s]+\/\S+\/|(?:v|e(?:mbed)?)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
    return youtubeRegex.test(url);
  };

  const handleDrop = event => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    if (event.dataTransfer.files && event.dataTransfer.files[0]) {
      if (onDrop) {
        onDrop(event.dataTransfer.files);
      }
    }
  }
  const xmlRegex = /<([^>]+)>/g;
  const boldRegex = /\*(.*?)\*/g;

  const formatXml = (xmlString) => {
    // Verifica se o XML contém a assinatura com nome do atendente
    if (boldRegex.test(xmlString)) {
      // Formata o texto dentro da assinatura em negrito
      xmlString = xmlString.replace(boldRegex, "**$1**");
    }
    return xmlString;
  };

  const renderMessages = () => {

    if (messagesList.length > 0) {
      const viewMessagesList = messagesList.map((message, index) => {
        if (message.mediaType === "call_log") {
          return (
            <React.Fragment key={message.id}>
              {renderDailyTimestamps(message, index)}
              {renderTicketsSeparator(message, index)}
              {renderMessageDivider(message, index)}
              <div className={classes.messageCenter}>
                <IconButton
                  variant="contained"
                  size="small"
                  id="messageActionsButton"
                  disabled={message.isDeleted}
                  className={classes.messageActionsButton}
                  onClick={(e) => handleOpenMessageOptionsMenu(e, message)}
                >
                  <ExpandMore />
                </IconButton>
                {isGroup && (
                  <span className={classes.messageContactName}>
                    {message.contact?.name}
                  </span>
                )}

                {/* {isGroup && (
                  <span className={classes.messageContactName}>
                    {JSON.parse(message.dataJson).pushName} #{message.contact?.name}
                  </span>
                )} */}
                <div>
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 17" width="20" height="17">
                    <path fill="#df3333" d="M18.2 12.1c-1.5-1.8-5-2.7-8.2-2.7s-6.7 1-8.2 2.7c-.7.8-.3 2.3.2 2.8.2.2.3.3.5.3 1.4 0 3.6-.7 3.6-.7.5-.2.8-.5.8-1v-1.3c.7-1.2 5.4-1.2 6.4-.1l.1.1v1.3c0 .2.1.4.2.6.1.2.3.3.5.4 0 0 2.2.7 3.6.7.2 0 1.4-2 .5-3.1zM5.4 3.2l4.7 4.6 5.8-5.7-.9-.8L10.1 6 6.4 2.3h2.5V1H4.1v4.8h1.3V3.2z"></path>
                  </svg> <span>{i18n.t("ticketsList.missedCall")} {format(parseISO(message.createdAt), "HH:mm")}</span>
                </div>
              </div>
            </React.Fragment>
          );
        }

        if (!message.fromMe) {
          return (
            <React.Fragment key={message.id}>
              {renderDailyTimestamps(message, index)}
              {renderTicketsSeparator(message, index)}
              {renderMessageDivider(message, index)}
              <div
                className={classes.messageLeft}
                title={message.queueId && message.queue?.name}
                onDoubleClick={(e) => hanldeReplyMessage(e, message)}
              >
                {showSelectMessageCheckbox && (
                  <SelectMessageCheckbox
                    // showSelectMessageCheckbox={showSelectMessageCheckbox}
                    message={message}
                  // selectedMessagesList={selectedMessagesList}
                  // setSelectedMessagesList={setSelectedMessagesList}
                  />
                )}
                <IconButton
                  variant="contained"
                  size="small"
                  id="messageActionsButton"
                  disabled={message.isDeleted}
                  className={classes.messageActionsButton}
                  onClick={(e) => handleOpenMessageOptionsMenu(e, message)}
                >
                  <ExpandMore />
                </IconButton>

                {message.isForwarded && (
                  <div>
                    <span className={classes.forwardMessage}
                    ><Reply style={{ color: "grey", transform: 'scaleX(-1)' }} /> Encaminhada
                    </span>
                    <br />
                  </div>
                )}
                {isGroup && (
                  <span className={classes.messageContactName}>
                    {message.contact?.name}
                  </span>
                )}
                {isYouTubeLink(message.body) && (
                  <>
                    <YouTubePreview videoUrl={message.body} />
                  </>
                )}
                {/* {isGroup && (
                  <span className={classes.messageContactName}>
                    {JSON.parse(message.dataJson).pushName} #{message.contact?.name}
                  </span>
                )} */}

                {/* aviso de mensagem apagado pelo contato */}

                {!lgpdDeleteMessage && message.isDeleted && (
                  <div>
                    <span className={classes.deletedMessage}
                    >🚫 Essa mensagem foi apagada pelo contato &nbsp;
                    </span>
                  </div>
                )}

                {(message.mediaUrl || message.mediaType === "locationMessage" || message.mediaType === "contactMessage" || message.mediaType === "pollCreationMessageV3" || message.mediaType === "eventMessage" || message.mediaType === "listMessage" || message.mediaType === "viewOnceMessage" || message.mediaType === "viewOnceMessageV2" || message.mediaType === "interactiveMessage" || message.mediaType === "adMetaPreview" // Adicionado para aceitar o componente de preview de anúncio
                  //|| message.mediaType === "multi_vcard"
                  || (message.body && message.body.startsWith('[BOTOES]'))
                  || (message.body && message.body.startsWith('[LIST]'))
                  || (message.body && message.body.startsWith('[CAROUSEL]'))
                  || (message.body && message.body.startsWith('[PIX]'))
                  || isPollMessage(message)
                ) && checkMessageMedia(message)}

                <div className={clsx(classes.textContentItem, {
                  [classes.textContentItemDeleted]: message.isDeleted,
                })}>
                  {message.quotedMsg && renderQuotedMessage(message)}
                  {
                    (
                      (message.mediaUrl !== null && (message.mediaType === "image" || message.mediaType === "video") && message.mediaUrl.split(/[\\/]/).pop().trim() !== message.body.trim()) ||
                      message.mediaType !== "audio" &&
                      message.mediaType !== "image" &&
                      message.mediaType !== "video" &&
                      message.mediaType != "reactionMessage" &&
                      message.mediaType != "locationMessage" && message.mediaType !== "contactMessage" && message.mediaType != "pollCreationMessageV3" && message.mediaType != "eventMessage" &&
                      message.mediaType != "listMessage" &&
                      message.mediaType != "viewOnceMessage" &&
                      message.mediaType != "viewOnceMessageV2" &&
                      message.mediaType != "interactiveMessage" && message.mediaType !== "adMetaPreview" &&
                      !(message.body && message.body.startsWith('[BOTOES]')) &&
                      !(message.body && message.body.startsWith('[LIST]')) &&
                      !(message.body && message.body.startsWith('[CAROUSEL]')) &&
                      !(message.body && message.body.startsWith('[PIX]')) &&
                      !isPollMessage(message)) && (
                      <>
                        {xmlRegex.test(message.body) && (
                          <span>{message.body}</span>

                        )}
                        {!xmlRegex.test(message.body) && (
                          <MarkdownWrapper>{(lgpdDeleteMessage && message.isDeleted) ? "🚫 _Mensagem apagada_ " :
                            message.body
                          }</MarkdownWrapper>)}

                        {/* Cartão do link. Fica depois do texto para não
                            empurrar a mensagem para baixo enquanto carrega: o
                            cartão só ocupa espaço quando a busca retorna algo. */}
                        {!message.isDeleted && !message.mediaUrl && (() => {
                          const url = firstUrlInText(message.body);
                          return url ? <LinkPreviewCard url={url} /> : null;
                        })()}
                      </>

                    )}

                  {/* Reação renderiza SEMPRE (antes exigia quotedMsg resolvido —
                      reação sem vínculo virava bolha invisível na conversa) */}
                  {message.mediaType === "reactionMessage" && (
                    <span style={{ marginLeft: "0px" }}>
                      <MarkdownWrapper>
                        {message.body && message.body !== "reaction"
                          ? `${message?.contact?.name || "Contato"} reagiu ${message.body}`
                          : `${message?.contact?.name || "Contato"} removeu a reação`}
                      </MarkdownWrapper>
                    </span>
                  )}

                  <span className={classes.timestamp}>
                    {message.isEdited ? "Editada " + format(parseISO(message.createdAt), "HH:mm") : format(parseISO(message.createdAt), "HH:mm")}
                  </span>
                </div>
              </div>
            </React.Fragment>
          );
        } else {
          return (
            <React.Fragment key={message.id}>
              {renderDailyTimestamps(message, index)}
              {renderTicketsSeparator(message, index)}
              {renderMessageDivider(message, index)}
              <div
                className={message.isPrivate ? classes.messageRightPrivate : classes.messageRight}
                title={message.queueId && message.queue?.name}
                onDoubleClick={(e) => hanldeReplyMessage(e, message)}
              >
                {showSelectMessageCheckbox && (
                  <SelectMessageCheckbox
                    // showSelectMessageCheckbox={showSelectMessageCheckbox}
                    message={message}
                  // selectedMessagesList={selectedMessagesList}
                  // setSelectedMessagesList={setSelectedMessagesList}
                  />
                )}

                <IconButton
                  variant="contained"
                  size="small"
                  id="messageActionsButton"
                  disabled={message.isDeleted}
                  className={classes.messageActionsButton}
                  onClick={(e) => handleOpenMessageOptionsMenu(e, message)}
                >
                  <ExpandMore />
                </IconButton>
                {message.isForwarded && (
                  <div>
                    <span className={classes.forwardMessage}
                    ><Reply style={{ color: "grey", transform: 'scaleX(-1)' }} /> Encaminhada
                    </span>
                    <br />
                  </div>
                )}
                {isYouTubeLink(message.body) && (
                  <>
                    <YouTubePreview videoUrl={message.body} />
                  </>
                )}
                {!lgpdDeleteMessage && message.isDeleted && (
                  <div>
                    <span className={classes.deletedMessage}
                    >🚫 Essa mensagem foi apagada &nbsp;
                    </span>
                  </div>
                )}
                {(message.mediaUrl || message.mediaType === "locationMessage" || message.mediaType === "contactMessage" || message.mediaType === "pollCreationMessageV3" || message.mediaType === "eventMessage" || message.mediaType === "listMessage" || message.mediaType === "viewOnceMessage" || message.mediaType === "viewOnceMessageV2" || message.mediaType === "interactiveMessage" || message.mediaType === "adMetaPreview" // Adicionado para aceitar o componente de preview de anúncio
                  //|| message.mediaType === "multi_vcard"
                  || (message.body && message.body.startsWith('[BOTOES]'))
                  || (message.body && message.body.startsWith('[LIST]'))
                  || (message.body && message.body.startsWith('[CAROUSEL]'))
                  || (message.body && message.body.startsWith('[PIX]'))
                  || isPollMessage(message)
                ) && checkMessageMedia(message)}
                <div
                  className={clsx(classes.textContentItem, {
                    [classes.textContentItemDeleted]: message.isDeleted,
                  })}
                >

                  {/* {message.isDeleted && (`🚫`)} */}



                  {message.quotedMsg && renderQuotedMessage(message)}

                  {
                    ((message.mediaType === "image" || message.mediaType === "video") && message.mediaUrl.split(/[\\/]/).pop() === message.body) ||
                    (message.mediaType !== "audio" && message.mediaType != "reactionMessage" && message.mediaType != "locationMessage" && message.mediaType !== "contactMessage" && message.mediaType != "pollCreationMessageV3" && message.mediaType != "eventMessage" &&
                      message.mediaType != "listMessage" &&
                      message.mediaType != "viewOnceMessage" &&
                      message.mediaType != "viewOnceMessageV2" &&
                      message.mediaType != "interactiveMessage" && message.mediaType !== "adMetaPreview" &&
                      !(message.body && message.body.startsWith('[BOTOES]')) &&
                      !(message.body && message.body.startsWith('[LIST]')) &&
                      !(message.body && message.body.startsWith('[CAROUSEL]')) &&
                      !(message.body && message.body.startsWith('[PIX]')) &&
                      !isPollMessage(message)) && (
                      <>
                        {xmlRegex.test(message.body) && (
                          <div>{formatXml(message.body)}</div>

                        )}
                        {!xmlRegex.test(message.body) && (<MarkdownWrapper>{message.body}</MarkdownWrapper>)}

                      </>
                    )}

                  {/* Reação renderiza SEMPRE (antes exigia quotedMsg resolvido —
                      reação sem vínculo virava bolha invisível na conversa) */}
                  {message.mediaType === "reactionMessage" && (
                    <span style={{ marginLeft: "0px" }}>
                      <MarkdownWrapper>
                        {message.body && message.body !== "reaction"
                          ? `Você reagiu ${message.body}`
                          : "Você removeu a reação"}
                      </MarkdownWrapper>
                    </span>
                  )}

                  <span className={classes.timestamp}>
                    {user?.name && (
                      <span className={classes.senderName}>
                        {user.name} • {format(parseISO(message.createdAt), "dd/MM/yyyy")} •{" "}
                      </span>
                    )}
                    {message.isEdited ? "Editada " + format(parseISO(message.createdAt), "HH:mm") : format(parseISO(message.createdAt), "HH:mm")}
                    {renderMessageAck(message)}
                  </span>
                </div>
              </div>
            </React.Fragment>
          );
        }
      });
      return viewMessagesList;
    } else {
      return <div>Diga olá para seu novo contato!</div>;
    }
  };

  return (
    <div className={classes.messagesListWrapper} onDragEnter={handleDrag}>
      {dragActive && <div className={classes.dragElement} onDragEnter={handleDrag} onDragLeave={handleDrag} onDragOver={handleDrag} onDrop={handleDrop}>Solte o arquivo aqui</div>}

      <MessageOptionsMenu
        message={selectedMessage}
        anchorEl={anchorEl}
        menuOpen={messageOptionsMenuOpen}
        handleClose={handleCloseMessageOptionsMenu}
        isGroup={isGroup}
        whatsappId={whatsappId}
        queueId={queueId}
      />
      <div
        id="messagesList"
        className={classes.messagesList}
        onScroll={handleScroll}
      >
        {messagesList.length > 0 ?
          renderMessages()
          : []}
      </div>

      {(channel !== "whatsapp" && channel !== undefined) && (
        <div
          style={{
            width: "100%",
            display: "flex",
            padding: "10px",
            alignItems: "center",
            backgroundColor: "#E1F3FB",
          }}
        >
          {channel === "facebook" ? (
            <Facebook />
          ) : (
            <Instagram />
          )}

          <span>
            Você tem 24h para responder após receber uma mensagem, de acordo
            com as políticas do Facebook.
          </span>
        </div>
      )}
      {loading && (
        <div>
          <CircularProgress className={classes.circleLoading} />
        </div>
      )}
    </div>
  );
};

export default MessagesList;
