import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Badge,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  List,
  ListItem,
  ListItemText,
  TextField,
  Tooltip,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@material-ui/icons/ArrowBack";
import CloseIcon from "@material-ui/icons/Close";
import SearchIcon from "@material-ui/icons/Search";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { useSocket } from "../../context/SocketContext";
import { useDate } from "../../hooks/useDate";
import ChatMessages from "../../pages/Chat/ChatMessages";
import { UsersFilter } from "../UsersFilter";

// Chat interno da equipe. Nasceu dentro do ConversationTools (painel estreito
// ao lado do rail) e foi extraído para também abrir em tela cheia pela barra
// de módulos da tela de conversas, com as mesmas funcionalidades.
// variant="panel"      -> painel de 356px do rail
// variant="fullscreen" -> lista + conversa lado a lado, ocupando a área toda
const useStyles = makeStyles((theme) => ({
  panel: {
    width: 356,
    minWidth: 300,
    maxWidth: 356,
    height: "100%",
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    backgroundColor: "#ffffff",
    borderRight: "1px solid #e9edef",
    boxShadow: "8px 0 24px rgba(15, 23, 42, 0.06)",
    overflow: "hidden",
  },
  panelHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 12px",
    minHeight: 60,
    backgroundColor: "#f0f2f5",
    borderBottom: "1px solid #e9edef",
    flexShrink: 0,
  },
  panelHeaderIcon: {
    color: "#00a884",
    marginLeft: 4,
  },
  panelHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: 700,
    color: "#111b21",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  panelSubtitle: {
    fontSize: 12,
    color: "#667781",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  panelSearch: {
    padding: "10px 12px 8px",
    flexShrink: 0,
  },
  panelList: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    ...theme.scrollbarStyles,
  },
  panelBody: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  chatRow: {
    alignItems: "flex-start",
    paddingTop: 10,
    paddingBottom: 10,
  },
  chatRowActive: {
    backgroundColor: "rgba(0, 168, 132, 0.10)",
    "&:hover": {
      backgroundColor: "rgba(0, 168, 132, 0.14)",
    },
  },
  chatRowTitle: {
    fontWeight: 700,
    fontSize: 13,
    color: "#111b21",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  chatRowPreview: {
    fontSize: 12,
    color: "#667781",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  emptyState: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: "32px 20px",
    color: "#667781",
    textAlign: "center",
    lineHeight: 1.5,
  },
  loadingState: {
    display: "flex",
    justifyContent: "center",
    padding: "28px 0",
  },
  // Tela cheia: lista à esquerda, conversa à direita.
  fullscreen: {
    flex: 1,
    height: "100%",
    minHeight: 0,
    minWidth: 0,
    display: "flex",
    overflow: "hidden",
    backgroundColor: "#ffffff",
  },
  fullscreenList: {
    width: 340,
    minWidth: 300,
    maxWidth: 340,
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    borderRight: "1px solid #e9edef",
    backgroundColor: "#ffffff",
    overflow: "hidden",
    [theme.breakpoints.down("sm")]: {
      width: "100%",
      maxWidth: "none",
      borderRight: "none",
    },
  },
  fullscreenListHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "14px 16px",
    minHeight: 60,
    borderBottom: "1px solid #e9edef",
    flexShrink: 0,
  },
  fullscreenTitle: {
    flex: 1,
    fontWeight: 700,
    fontSize: 16,
    color: "#111b21",
  },
  fullscreenChat: {
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
    [theme.breakpoints.down("sm")]: {
      display: "none",
    },
  },
  fullscreenChatHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    minHeight: 60,
    padding: "10px 16px",
    borderBottom: "1px solid #e9edef",
    backgroundColor: "#f0f2f5",
    flexShrink: 0,
  },
  fullscreenChatBody: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
}));

const normalizeSearch = (value = "") =>
  String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const stripHtml = (value = "") =>
  String(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const upsertChat = (records, chat) => {
  if (!chat?.id) return records;
  const exists = records.some((record) => record.id === chat.id);
  if (exists) {
    return records.map((record) => (record.id === chat.id ? chat : record));
  }
  return [chat, ...records];
};

const InternalChat = ({
  variant = "panel",
  visible = true,
  onClose,
  onUnreadChange,
}) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { isReady, on } = useSocket();
  const { datetimeToClient } = useDate();
  const isFullscreen = variant === "fullscreen";

  const [chats, setChats] = useState([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [searchParam, setSearchParam] = useState("");
  const [currentChat, setCurrentChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesPage, setMessagesPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ hasMore: false });
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Modais
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatTitle, setNewChatTitle] = useState("");
  const [newChatUsers, setNewChatUsers] = useState([]);
  const [savingNewChat, setSavingNewChat] = useState(false);

  const scrollToBottomRef = useRef(null);
  const currentChatIdRef = useRef(null);

  useEffect(() => {
    currentChatIdRef.current = currentChat?.id || null;
  }, [currentChat?.id]);

  const totalUnread = useMemo(() => {
    if (!Array.isArray(chats)) return 0;
    return chats.reduce((acc, chat) => {
      const chatUser = (chat.users || []).find((u) => u.userId === user.id);
      return acc + (chatUser?.unreads || 0);
    }, 0);
  }, [chats, user.id]);

  useEffect(() => {
    if (typeof onUnreadChange === "function") onUnreadChange(totalUnread);
  }, [totalUnread, onUnreadChange]);

  const filteredChats = useMemo(() => {
    const search = normalizeSearch(searchParam);
    if (!search) return chats;
    return chats.filter((chat) => {
      const users = Array.isArray(chat.users)
        ? chat.users
            .map((chatUser) => chatUser?.user?.name || chatUser?.name || "")
            .join(" ")
        : "";
      return normalizeSearch(`${chat.title || ""} ${chat.lastMessage || ""} ${users}`).includes(search);
    });
  }, [chats, searchParam]);

  const fetchChats = useCallback(async () => {
    setLoadingChats(true);
    try {
      const { data } = await api.get("/chats/", {
        params: { searchParam: "", pageNumber: 1 },
      });
      setChats(data?.records || []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoadingChats(false);
    }
  }, []);

  useEffect(() => {
    const delay = setTimeout(() => {
      fetchChats();
    }, 300);
    return () => clearTimeout(delay);
  }, [fetchChats]);

  const fetchMessages = useCallback(async (chatId, page) => {
    setLoadingMessages(true);
    try {
      const { data } = await api.get(`/chats/${chatId}/messages?pageNumber=${page}`);
      // Descarta a resposta se o usuário já abriu outra conversa, para não
      // misturar mensagens de chats diferentes no painel.
      if (currentChatIdRef.current !== chatId) return;
      const records = data?.records || [];
      setMessages((prev) => (page === 1 ? records : [...records, ...prev]));
      setPageInfo({ hasMore: Boolean(data?.hasMore) });
      if (page === 1) {
        setTimeout(() => scrollToBottomRef.current?.(), 150);
      }
    } catch (err) {
      toastError(err);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const selectChat = useCallback(
    async (chat) => {
      setCurrentChat(chat);
      setMessages([]);
      setMessagesPage(1);
      setPageInfo({ hasMore: false });
      await fetchMessages(chat.id, 1);

      const chatUser = (chat.users || []).find((u) => u.userId === user.id);
      if (chatUser?.unreads > 0) {
        try {
          await api.post(`/chats/${chat.id}/read`, { userId: user.id });
          setChats((prev) =>
            prev.map((record) =>
              record.id === chat.id
                ? {
                    ...record,
                    users: (record.users || []).map((u) =>
                      u.userId === user.id ? { ...u, unreads: 0 } : u
                    ),
                  }
                : record
            )
          );
        } catch (err) {
          // Leitura é otimista: falha aqui não impede a conversa.
        }
      }
    },
    [fetchMessages, user.id]
  );

  useEffect(() => {
    if (!isReady) return undefined;

    const companyId = user.companyId;

    const cleanupChatUser = on(`company-${companyId}-chat-user-${user.id}`, (data) => {
      if (!data?.record) return;
      if (data.action === "create" || data.action === "update") {
        setChats((prev) => upsertChat(prev, data.record));
      }
    });

    const cleanupChat = on(`company-${companyId}-chat`, (data) => {
      if (data.action === "new-message") {
        const record = data.chat || data.newMessage?.chat;
        if (record) {
          setChats((prev) => upsertChat(prev, record));
          if (currentChatIdRef.current === record.id) setCurrentChat(record);
        }
        return;
      }
      if (data.action === "update" && data.chat) {
        setChats((prev) => upsertChat(prev, data.chat));
        if (currentChatIdRef.current === data.chat.id) setCurrentChat(data.chat);
        return;
      }
      if (data.action === "delete") {
        setChats((prev) => prev.filter((chat) => chat.id !== +data.id));
        if (currentChatIdRef.current === +data.id) {
          setCurrentChat(null);
          setMessages([]);
        }
      }
    });

    let cleanupCurrentChat;
    if (currentChat?.id) {
      cleanupCurrentChat = on(`company-${companyId}-chat-${currentChat.id}`, (data) => {
        if (data.action === "new-message" && data.newMessage) {
          setMessages((prev) =>
            prev.some((message) => message.id === data.newMessage.id)
              ? prev
              : [...prev, data.newMessage]
          );
          setTimeout(() => scrollToBottomRef.current?.(), 120);
          return;
        }
        if (data.action === "update-message" && data.message) {
          setMessages((prev) =>
            prev.map((message) =>
              message.id === data.message.id ? data.message : message
            )
          );
          return;
        }
        if (data.action === "delete-message" && data.messageId) {
          setMessages((prev) => prev.filter((message) => message.id !== data.messageId));
        }
      });
    }

    return () => {
      if (cleanupChatUser) cleanupChatUser();
      if (cleanupChat) cleanupChat();
      if (cleanupCurrentChat) cleanupCurrentChat();
    };
  }, [isReady, on, user.companyId, user.id, currentChat?.id]);

  const handleSendMessage = useCallback(
    async (content, medias) => {
      if (!currentChat?.id) return;
      try {
        if (medias && medias.length > 0) {
          const formData = new FormData();
          formData.append("message", content || " ");
          medias.forEach((media) => formData.append("medias", media));
          await api.post(`/chats/${currentChat.id}/messages`, formData);
        } else {
          await api.post(`/chats/${currentChat.id}/messages`, { message: content });
        }
      } catch (err) {
        toastError(err);
      }
    },
    [currentChat?.id]
  );

  const handleUpdateMessage = useCallback(
    async (message, content) => {
      if (!currentChat?.id) return;
      try {
        await api.put(`/chats/${currentChat.id}/messages/${message.id}`, {
          message: content,
        });
      } catch (err) {
        toastError(err);
        throw err;
      }
    },
    [currentChat?.id]
  );

  const handleDeleteMessage = useCallback(
    async (message) => {
      if (!currentChat?.id) return;
      try {
        await api.delete(`/chats/${currentChat.id}/messages/${message.id}`);
      } catch (err) {
        toastError(err);
        throw err;
      }
    },
    [currentChat?.id]
  );

  const handleLoadMore = useCallback(() => {
    if (!pageInfo.hasMore || loadingMessages || !currentChat?.id) return;
    const nextPage = messagesPage + 1;
    setMessagesPage(nextPage);
    fetchMessages(currentChat.id, nextPage);
  }, [pageInfo.hasMore, loadingMessages, messagesPage, currentChat?.id, fetchMessages]);

  const handleCreateChat = async () => {
    if (!newChatUsers.length) return;
    setSavingNewChat(true);
    try {
      const { data } = await api.post("/chats", {
        users: newChatUsers,
        title: newChatTitle,
      });
      setChats((prev) => upsertChat(prev, data));
      setShowNewChat(false);
      setNewChatTitle("");
      setNewChatUsers([]);
      await selectChat(data);
    } catch (err) {
      toastError(err);
    } finally {
      setSavingNewChat(false);
    }
  };

  // Painel fechado no rail: mantém os dados (badge de não lidas) sem ocupar
  // espaço na tela.
  if (!isFullscreen && !visible) return null;

  const renderChatList = (onSelect) => {
    if (loadingChats && filteredChats.length === 0) {
      return (
        <div className={classes.loadingState}>
          <CircularProgress size={26} />
        </div>
      );
    }
    if (filteredChats.length === 0) {
      return (
        <div className={classes.emptyState}>
          <ForumOutlinedIcon style={{ fontSize: 38, opacity: 0.5 }} />
          <Typography variant="body2">
            {searchParam
              ? "Nenhum chat interno encontrado."
              : "Nenhum chat interno ainda. Crie um para falar com a equipe."}
          </Typography>
          <Button
            size="small"
            variant="outlined"
            startIcon={<AddIcon />}
            onClick={() => setShowNewChat(true)}
          >
            Novo chat
          </Button>
        </div>
      );
    }
    return (
      <List disablePadding>
        {filteredChats.map((chat) => {
          const chatUser = (chat.users || []).find((u) => u.userId === user.id);
          const unreads = chatUser?.unreads || 0;
          const preview = stripHtml(chat.lastMessage || "");
          return (
            <ListItem
              key={chat.id}
              button
              className={`${classes.chatRow} ${
                currentChat?.id === chat.id ? classes.chatRowActive : ""
              }`}
              onClick={() => onSelect(chat)}
            >
              <ListItemText
                primary={
                  <span className={classes.chatRowTitle}>
                    {chat.title || "Chat interno"}
                  </span>
                }
                secondary={
                  <span className={classes.chatRowPreview}>
                    {preview
                      ? preview.length > 48
                        ? `${preview.substring(0, 48)}...`
                        : preview
                      : "Sem mensagens"}
                    {chat.updatedAt ? ` · ${datetimeToClient(chat.updatedAt)}` : ""}
                  </span>
                }
              />
              {unreads > 0 && <Badge color="error" badgeContent={unreads} max={99} />}
            </ListItem>
          );
        })}
      </List>
    );
  };

  const newChatDialog = (
    <Dialog
      open={showNewChat}
      onClose={() => setShowNewChat(false)}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle>Novo chat interno</DialogTitle>
      <DialogContent>
        <TextField
          label="Título"
          placeholder="Ex.: Time comercial"
          value={newChatTitle}
          onChange={(event) => setNewChatTitle(event.target.value)}
          variant="outlined"
          size="small"
          fullWidth
          style={{ marginTop: 4, marginBottom: 16 }}
        />
        <UsersFilter onFiltered={(users) => setNewChatUsers(users)} initialUsers={[]} />
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setShowNewChat(false)}>Cancelar</Button>
        <Button
          variant="contained"
          color="primary"
          onClick={handleCreateChat}
          disabled={savingNewChat || newChatUsers.length === 0}
        >
          {savingNewChat ? <CircularProgress size={18} color="inherit" /> : "Criar"}
        </Button>
      </DialogActions>
    </Dialog>
  );

  if (isFullscreen) {
    return (
      <>
        <div className={classes.fullscreen}>
          <div className={classes.fullscreenList}>
            <div className={classes.fullscreenListHeader}>
              <ForumOutlinedIcon className={classes.panelHeaderIcon} />
              <div className={classes.panelHeaderText}>
                <Typography className={classes.fullscreenTitle}>Chat Interno</Typography>
                <Typography className={classes.panelSubtitle}>
                  Converse com a equipe
                </Typography>
              </div>
              <Tooltip title="Novo chat interno">
                <IconButton size="small" onClick={() => setShowNewChat(true)}>
                  <AddIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </div>

            <div className={classes.panelSearch}>
              <TextField
                value={searchParam}
                onChange={(event) => setSearchParam(event.target.value)}
                placeholder="Buscar chats internos"
                variant="outlined"
                size="small"
                fullWidth
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon style={{ fontSize: 18 }} />
                    </InputAdornment>
                  ),
                }}
              />
            </div>

            <div className={classes.panelList}>
              {renderChatList((chat) => selectChat(chat))}
            </div>
          </div>

          <div className={classes.fullscreenChat}>
            {currentChat ? (
              <>
                <div className={classes.fullscreenChatHeader}>
                  <div className={classes.panelHeaderText}>
                    <Typography className={classes.panelTitle}>
                      {currentChat.title || "Chat interno"}
                    </Typography>
                    <Typography className={classes.panelSubtitle}>
                      {(currentChat.users || []).length} participante(s)
                    </Typography>
                  </div>
                </div>
                <div className={classes.fullscreenChatBody}>
                  <ChatMessages
                    chat={currentChat}
                    messages={messages}
                    handleSendMessage={handleSendMessage}
                    handleUpdateMessage={handleUpdateMessage}
                    handleDeleteMessage={handleDeleteMessage}
                    handleLoadMore={handleLoadMore}
                    scrollToBottomRef={scrollToBottomRef}
                    pageInfo={pageInfo}
                    loading={loadingMessages}
                  />
                </div>
              </>
            ) : (
              <div className={classes.emptyState} style={{ flex: 1 }}>
                <ForumOutlinedIcon style={{ fontSize: 44, opacity: 0.4 }} />
                <Typography variant="body2">
                  Selecione uma conversa interna para começar.
                </Typography>
              </div>
            )}
          </div>
        </div>
        {newChatDialog}
      </>
    );
  }

  return (
    <>
      <div className={classes.panel}>
        <div className={classes.panelHeader}>
          {currentChat ? (
            <IconButton
              size="small"
              title="Voltar para a lista"
              onClick={() => {
                setCurrentChat(null);
                setMessages([]);
              }}
            >
              <ArrowBackIcon fontSize="small" />
            </IconButton>
          ) : (
            <ForumOutlinedIcon className={classes.panelHeaderIcon} />
          )}
          <div className={classes.panelHeaderText}>
            <Typography className={classes.panelTitle}>
              {currentChat ? currentChat.title || "Chat interno" : "Chat Interno"}
            </Typography>
            <Typography className={classes.panelSubtitle}>
              {currentChat
                ? `${(currentChat.users || []).length} participante(s)`
                : "Converse com a equipe"}
            </Typography>
          </div>
          <Tooltip title="Novo chat interno">
            <IconButton size="small" onClick={() => setShowNewChat(true)}>
              <AddIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Fechar ferramentas">
            <IconButton size="small" onClick={() => onClose?.()}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </div>

        {currentChat ? (
          <div className={classes.panelBody}>
            <ChatMessages
              chat={currentChat}
              messages={messages}
              handleSendMessage={handleSendMessage}
              handleUpdateMessage={handleUpdateMessage}
              handleDeleteMessage={handleDeleteMessage}
              handleLoadMore={handleLoadMore}
              scrollToBottomRef={scrollToBottomRef}
              pageInfo={pageInfo}
              loading={loadingMessages}
            />
          </div>
        ) : (
          <>
            <div className={classes.panelSearch}>
              <TextField
                value={searchParam}
                onChange={(event) => setSearchParam(event.target.value)}
                placeholder="Buscar chats internos"
                variant="outlined"
                size="small"
                fullWidth
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon style={{ fontSize: 18 }} />
                    </InputAdornment>
                  ),
                }}
              />
            </div>

            <div className={classes.panelList}>
              {renderChatList((chat) => selectChat(chat))}
            </div>
          </>
        )}
      </div>
      {newChatDialog}
    </>
  );
};

export default InternalChat;
