import React, { useEffect, useReducer, useState, useContext } from "react";
import {
  Box,
  IconButton,
  makeStyles,
  Typography,
  TextField,
  InputAdornment,
  Tooltip,
  CircularProgress
} from "@material-ui/core";
import SearchIcon from "@material-ui/icons/Search";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import EditIcon from "@material-ui/icons/Edit";
import QueueIcon from "@material-ui/icons/Queue";
import AddIcon from "@material-ui/icons/Add";
import { i18n } from "../../translate/i18n";
import toastError from "../../errors/toastError";
import { useSocket } from "../../context/SocketContext";
import useSafeApi from "../../hooks/useSafeApi";
import SafeComponent from "../../components/SafeComponent";
import api from "../../services/api";
import QueueModal from "../../components/QueueModal";
import { toast } from "react-toastify";
import ConfirmationModal from "../../components/ConfirmationModal";
import { AuthContext } from "../../context/Auth/AuthContext";
import ForbiddenPage from "../../components/ForbiddenPage";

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
    backgroundColor: "#fff3e0",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    "& svg": {
      fontSize: 28,
      color: "#ff9800"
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
  colorBadge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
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
  cardActions: {
    display: "flex",
    alignItems: "center",
    gap: 8
  },
  actionButton: {
    width: 40,
    height: 40,
    borderRadius: 12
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
  }
}));

const reducer = (state, action) => {
  if (action.type === "LOAD_QUEUES") {
    const queues = action.payload;
    const newQueues = [];

    queues.forEach((queue) => {
      const queueIndex = state.findIndex((q) => q.id === queue.id);
      if (queueIndex !== -1) {
        state[queueIndex] = queue;
      } else {
        newQueues.push(queue);
      }
    });

    return [...state, ...newQueues];
  }

  if (action.type === "UPDATE_QUEUES") {
    const queue = action.payload;
    const queueIndex = state.findIndex((u) => u.id === queue.id);

    if (queueIndex !== -1) {
      state[queueIndex] = queue;
      return [...state];
    } else {
      return [queue, ...state];
    }
  }

  if (action.type === "DELETE_QUEUE") {
    const queueId = action.payload;
    const queueIndex = state.findIndex((q) => q.id === queueId);
    if (queueIndex !== -1) {
      state.splice(queueIndex, 1);
    }
    return [...state];
  }

  if (action.type === "RESET") {
    return [];
  }
};

const Queues = () => {
  const classes = useStyles();

  const [queues, setQueues] = useState([]);
  const {
    loading: loadingQueues,
    error: errorQueues,
    request: fetchQueues
  } = useSafeApi("/queue", { manual: true });

  useEffect(() => {
    const fetchList = async () => {
      const data = await fetchQueues();
      if (data) {
        setQueues(data.queues || data || []);
      }
    };
    fetchList();
  }, [fetchQueues]);
  const [searchParam, setSearchParam] = useState("");
  const [queueModalOpen, setQueueModalOpen] = useState(false);
  const [selectedQueue, setSelectedQueue] = useState(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  const { user } = useContext(AuthContext);
  const { isReady, on } = useSocket();

  const handleSearch = (event) => {
    setSearchParam(event.target.value.toLowerCase());
  };

  const filteredQueues = Array.isArray(queues) ? queues.filter((queue) =>
    queue.name.toLowerCase().includes(searchParam)
  ) : [];

  useEffect(() => {
    if (!isReady || !user.companyId) return;

    const cleanup = on(`company-${user.companyId}-queue`, (data) => {
      if (data.action === "update" || data.action === "create") {
        setQueues((prev) => {
          const aux = [...prev];
          const queueIndex = aux.findIndex((q) => q.id === data.queue.id);
          if (queueIndex !== -1) {
            aux[queueIndex] = data.queue;
            return aux;
          } else {
            return [data.queue, ...aux];
          }
        });
      }

      if (data.action === "delete") {
        setQueues((prev) => {
          const aux = [...prev];
          const queueIndex = aux.findIndex((q) => q.id === data.queueId);
          if (queueIndex !== -1) {
            aux.splice(queueIndex, 1);
          }
          return aux;
        });
      }
    });

    return cleanup;
  }, [isReady, user.companyId, on, setQueues]);

  const handleOpenQueueModal = () => {
    setQueueModalOpen(true);
    setSelectedQueue(null);
  };

  const handleCloseQueueModal = () => {
    setQueueModalOpen(false);
    setSelectedQueue(null);
  };

  const handleEditQueue = (queue) => {
    setSelectedQueue(queue);
    setQueueModalOpen(true);
  };

  const handleCloseConfirmationModal = () => {
    setConfirmModalOpen(false);
    setSelectedQueue(null);
  };

  const handleDeleteQueue = async (queueId) => {
    try {
      await api.delete(`/queue/${queueId}`);
      toast.success(i18n.t("Fila deletada com Sucesso"));
    } catch (err) {
      toastError(err);
    }
    setSelectedQueue(null);
  };

  if (user.profile === "user") {
    return <ForbiddenPage />;
  }

  return (
    <Box className={classes.root}>
      <ConfirmationModal
        title={
          selectedQueue &&
          `${i18n.t("queues.confirmationModal.deleteTitle")} ${selectedQueue.name}?`
        }
        open={confirmModalOpen}
        onClose={handleCloseConfirmationModal}
        onConfirm={() => handleDeleteQueue(selectedQueue.id)}
      >
        {i18n.t("queues.confirmationModal.deleteMessage")}
      </ConfirmationModal>
      <QueueModal
        open={queueModalOpen}
        onClose={handleCloseQueueModal}
        queueId={selectedQueue?.id}
        onEdit={(res) => {
          if (res) {
            setTimeout(() => {
              handleEditQueue(res);
            }, 500);
          }
        }}
      />

      <Box className={classes.header}>
        <Box className={classes.headerLeft}>
          <Box className={classes.headerIcon}>
            <QueueIcon />
          </Box>
          <Box>
            <Typography className={classes.headerTitle}>
              Departamentos
            </Typography>
            <Typography className={classes.headerSubtitle}>
              {queues.length} departamentos cadastrados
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
          <IconButton
            className={classes.addButton}
            onClick={handleOpenQueueModal}
          >
            <AddIcon />
          </IconButton>
        </Box>
      </Box>

      <Box className={classes.content}>
        <Box className={classes.listWrapper}>
          <SafeComponent
            loading={loadingQueues && queues.length === 0}
            error={errorQueues}
            data={queues}
            renderData={(records) => {
              const filtered = records.filter((queue) =>
                queue.name.toLowerCase().includes(searchParam)
              );

              if (filtered.length === 0) {
                return (
                  <Box className={classes.emptyState}>
                    <QueueIcon />
                    <Typography>Nenhuma fila encontrada</Typography>
                  </Box>
                );
              }

              return filtered.map((queue) => (
                <Box key={queue.id} className={classes.card}>
                  <Box
                    className={classes.colorBadge}
                    style={{ backgroundColor: queue.color || "#e0e0e0" }}
                  >
                    <QueueIcon style={{ color: "#fff", fontSize: 24 }} />
                  </Box>
                  <Box className={classes.cardInfo}>
                    <Typography variant="subtitle1" style={{ fontWeight: 600 }}>
                      {queue.name}
                    </Typography>
                    <Box className={classes.metaRow}>
                      <span>ID: {queue.id}</span>
                      <span>•</span>
                      <span>Ordenação: {queue.orderQueue || "N/A"}</span>
                    </Box>
                  </Box>
                  <Box className={classes.cardActions}>
                    <Tooltip title="Editar">
                      <IconButton
                        className={`${classes.actionButton} ${classes.editButton}`}
                        onClick={() => handleEditQueue(queue)}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Excluir">
                      <IconButton
                        className={`${classes.actionButton} ${classes.deleteButton}`}
                        onClick={() => {
                          setSelectedQueue(queue);
                          setConfirmModalOpen(true);
                        }}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </Box>
              ));
            }}
          />
        </Box>
      </Box>
    </Box>
  );
};

export default Queues;
