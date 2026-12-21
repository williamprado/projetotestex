import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  TextField,
  Tooltip,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import { DragDropContext, Droppable, Draggable } from "react-beautiful-dnd";
import AddIcon from "@material-ui/icons/Add";
import SearchIcon from "@material-ui/icons/Search";
import RefreshIcon from "@material-ui/icons/Refresh";
import EditOutlinedIcon from "@material-ui/icons/EditOutlined";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import LinkIcon from "@material-ui/icons/Link";
import ViewListIcon from "@material-ui/icons/ViewList";
import ViewColumnIcon from "@material-ui/icons/ViewColumn";
import SendOutlinedIcon from "@material-ui/icons/SendOutlined";
import EmojiObjectsOutlinedIcon from "@material-ui/icons/EmojiObjectsOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../ConfirmationModal";
import SocialIdeaModal, { IDEA_STATUSES, getIdeaStatusInfo, isSafeHttpUrl } from "../SocialIdeaModal";
import { SOCIAL_PLATFORMS, getFormatInfo } from "../../utils/socialPlatforms";

// Postagens > Ideias: banco de ideias de conteúdo em modo LISTA ou KANBAN
// (em elaboração, em execução, postada). Arrastar no Kanban muda a etapa e a
// ordem; "Criar publicação" abre o editor de post com o conteúdo da ideia.

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  const border = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)";
  return {
    toolbar: {
      display: "flex",
      alignItems: "center",
      gap: 10,
      flexWrap: "wrap",
      marginBottom: 16,
    },
    viewToggle: {
      display: "flex",
      padding: 4,
      borderRadius: 14,
      background: dark ? "rgba(255,255,255,0.06)" : "#e9eef1",
      gap: 4,
    },
    viewToggleButton: {
      display: "flex",
      alignItems: "center",
      gap: 6,
      padding: "7px 14px",
      borderRadius: 11,
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      color: dark ? "#8696a0" : "#667781",
      transition: "all .18s ease",
    },
    viewToggleButtonActive: {
      color: "#fff",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      boxShadow: "0 6px 14px rgba(0,168,132,0.28)",
    },
    search: {
      minWidth: 240,
      marginLeft: "auto",
      "& .MuiOutlinedInput-root": {
        borderRadius: 12,
        background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      },
      [theme.breakpoints.down("xs")]: { marginLeft: 0, width: "100%" },
    },
    newButton: {
      color: "#fff",
      fontWeight: 700,
      textTransform: "none",
      borderRadius: 12,
      padding: "8px 16px",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      boxShadow: "0 6px 14px rgba(0,168,132,0.28)",
    },
    board: {
      display: "grid",
      gridTemplateColumns: "repeat(3, minmax(260px, 1fr))",
      gap: 14,
      alignItems: "start",
      overflowX: "auto",
      paddingBottom: 8,
      [theme.breakpoints.down("sm")]: { gridTemplateColumns: "repeat(3, 280px)" },
    },
    column: {
      borderRadius: 16,
      background: dark ? "rgba(255,255,255,0.03)" : "#eef2f3",
      border: `1px solid ${border}`,
      display: "flex",
      flexDirection: "column",
      minHeight: 220,
      maxHeight: "calc(100vh - 330px)",
    },
    columnHeader: {
      display: "flex",
      alignItems: "center",
      gap: 8,
      padding: "12px 14px",
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
    },
    columnDot: { width: 10, height: 10, borderRadius: "50%" },
    columnTitle: { fontSize: 13.5, fontWeight: 800, color: dark ? "#e9edef" : "#111b21" },
    countBadge: {
      marginLeft: "auto",
      minWidth: 22,
      height: 22,
      borderRadius: 11,
      fontSize: 11.5,
      fontWeight: 800,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "0 7px",
      color: "#fff",
    },
    columnBody: {
      flex: 1,
      overflowY: "auto",
      padding: "6px 10px 12px",
      display: "flex",
      flexDirection: "column",
      gap: 10,
      transition: "background .15s ease",
      borderBottomLeftRadius: 16,
      borderBottomRightRadius: 16,
    },
    columnBodyOver: {
      background: dark ? "rgba(0,168,132,0.10)" : "rgba(0,168,132,0.08)",
    },
    columnEmpty: {
      border: `1.5px dashed ${dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)"}`,
      borderRadius: 12,
      padding: 16,
      textAlign: "center",
      fontSize: 12.5,
      color: dark ? "#8696a0" : "#667781",
    },
    card: {
      position: "relative",
      borderRadius: 13,
      padding: 12,
      display: "flex",
      flexDirection: "column",
      gap: 8,
      border: `1px solid ${border}`,
      background: dark ? "#1f2c34" : "#fff",
      boxShadow: dark ? "none" : "0 6px 18px rgba(17,27,33,0.06)",
      transition: "transform .18s ease, box-shadow .18s ease",
      "&:hover": {
        boxShadow: dark ? "0 10px 26px rgba(0,0,0,0.45)" : "0 12px 28px rgba(17,27,33,0.12)",
      },
    },
    cardDragging: {
      boxShadow: "0 16px 34px rgba(0,0,0,0.25)",
      transform: "rotate(1deg)",
    },
    cardTop: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" },
    formatPill: {
      padding: "2px 7px",
      borderRadius: 999,
      fontSize: 9.5,
      fontWeight: 800,
      letterSpacing: 0.3,
      color: "#fff",
      background: "linear-gradient(120deg, #6d28d9 0%, #c026d3 100%)",
    },
    statusPill: {
      marginLeft: "auto",
      padding: "2px 8px",
      borderRadius: 999,
      fontSize: 9.5,
      fontWeight: 800,
      letterSpacing: 0.3,
      textTransform: "uppercase",
      color: "#fff",
    },
    aiTag: {
      display: "inline-flex",
      alignItems: "center",
      gap: 3,
      fontSize: 10,
      fontWeight: 800,
      color: "#9333ea",
    },
    cardTitle: {
      fontSize: 14,
      fontWeight: 800,
      lineHeight: 1.3,
      color: dark ? "#e9edef" : "#111b21",
      wordBreak: "break-word",
    },
    cardText: {
      fontSize: 12.5,
      lineHeight: 1.45,
      color: dark ? "#c9d1d7" : "#3b4a54",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
      display: "-webkit-box",
      WebkitLineClamp: 3,
      WebkitBoxOrient: "vertical",
      overflow: "hidden",
    },
    platformDots: { display: "flex", gap: 4, flexWrap: "wrap" },
    platformDot: {
      padding: "2px 7px",
      borderRadius: 999,
      fontSize: 10,
      fontWeight: 700,
      color: "#fff",
    },
    meta: {
      display: "flex",
      alignItems: "center",
      gap: 8,
      fontSize: 11.5,
      color: dark ? "#8696a0" : "#667781",
      flexWrap: "wrap",
    },
    links: { display: "flex", flexDirection: "column", gap: 3 },
    link: {
      fontSize: 11.5,
      color: "#0a66c2",
      textDecoration: "none",
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
      "&:hover": { textDecoration: "underline" },
    },
    cardActions: {
      display: "flex",
      alignItems: "center",
      gap: 2,
      marginTop: 2,
      paddingTop: 8,
      borderTop: `1px solid ${border}`,
    },
    createPost: {
      marginLeft: "auto",
      textTransform: "none",
      fontWeight: 700,
      fontSize: 12,
      borderRadius: 10,
      color: "#0b6b52",
    },
    list: { display: "flex", flexDirection: "column", gap: 10 },
    listGroupTitle: {
      display: "flex",
      alignItems: "center",
      gap: 8,
      fontSize: 12.5,
      fontWeight: 800,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      color: dark ? "#8696a0" : "#667781",
      margin: "10px 0 4px",
    },
    listCard: {
      display: "grid",
      gridTemplateColumns: "minmax(0, 1fr) auto",
      gap: 12,
      alignItems: "center",
    },
    empty: {
      padding: "50px 20px",
      textAlign: "center",
      borderRadius: 18,
      border: `1.5px dashed ${dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)"}`,
    },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 20,
      margin: "0 auto 12px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "linear-gradient(135deg, rgba(0,168,132,0.15) 0%, rgba(11,107,82,0.15) 100%)",
      color: "#0b6b52",
    },
  };
});

const groupByStatus = (ideas) =>
  IDEA_STATUSES.reduce((acc, status) => {
    acc[status.value] = ideas
      .filter((idea) => idea.status === status.value)
      .sort((a, b) => a.order - b.order || b.id - a.id);
    return acc;
  }, {});

const SocialIdeas = ({ creditInfo = null, onCreatePost, refreshKey = 0 }) => {
  const classes = useStyles();
  const [ideas, setIdeas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem("socialIdeasView") === "list" ? "list" : "kanban";
    } catch (err) {
      return "kanban";
    }
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [defaultStatus, setDefaultStatus] = useState("elaboracao");
  const [confirmDelete, setConfirmDelete] = useState(null);

  const fetchIdeas = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/social-ideas");
      setIdeas(Array.isArray(data?.ideas) ? data.ideas : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchIdeas();
  }, [fetchIdeas, refreshKey]);

  const changeView = (value) => {
    setView(value);
    try {
      localStorage.setItem("socialIdeasView", value);
    } catch (err) {
      // sem localStorage: segue só em memória
    }
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return ideas;
    return ideas.filter((idea) =>
      [idea.title, idea.summary, idea.content, ...(idea.tags || [])]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [ideas, search]);

  const grouped = useMemo(() => groupByStatus(filtered), [filtered]);
  // Com busca ativa as colunas mostram um recorte; arrastar nesse estado
  // embaralharia as posições reais, então o arrasto fica desligado.
  const searchActive = Boolean(search.trim());

  const openNew = (status = "elaboracao") => {
    setEditing(null);
    setDefaultStatus(status);
    setModalOpen(true);
  };

  const openEdit = (idea) => {
    setEditing(idea);
    setModalOpen(true);
  };

  const handleSaved = (saved, created) => {
    setIdeas((prev) => (created ? [saved, ...prev] : prev.map((idea) => (idea.id === saved.id ? saved : idea))));
  };

  const handleDelete = async () => {
    const idea = confirmDelete;
    setConfirmDelete(null);
    if (!idea) return;
    try {
      await api.delete(`/social-ideas/${idea.id}`);
      setIdeas((prev) => prev.filter((item) => item.id !== idea.id));
      toast.success("Ideia excluída.");
    } catch (err) {
      toastError(err);
    }
  };

  // Kanban: atualização otimista + persistência da etapa/posição
  const handleDragEnd = async (result) => {
    const { source, destination, draggableId } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;
    const ideaId = Number(draggableId);
    const idea = ideas.find((item) => item.id === ideaId);
    if (!idea) return;
    const status = destination.droppableId;
    if (!IDEA_STATUSES.some((s) => s.value === status)) return;

    const previous = ideas;
    const columns = groupByStatus(ideas);
    const sourceList = columns[source.droppableId].filter((item) => item.id !== ideaId);
    const targetList = source.droppableId === status ? sourceList : columns[status];
    const nextTarget = [...targetList];
    nextTarget.splice(destination.index, 0, { ...idea, status });
    const reindex = (list, st) => list.map((item, index) => ({ ...item, status: st, order: index }));
    const updatedColumns = {
      ...columns,
      [source.droppableId]: reindex(sourceList, source.droppableId),
      [status]: reindex(nextTarget, status),
    };
    setIdeas(Object.values(updatedColumns).flat());

    try {
      const { data } = await api.post(`/social-ideas/${ideaId}/move`, { status, order: destination.index });
      setIdeas((prev) => prev.map((item) => (item.id === data.id ? { ...item, ...data } : item)));
    } catch (err) {
      setIdeas(previous);
      toastError(err);
    }
  };

  const renderCard = (idea, dragging = false, listMode = false) => {
    const status = getIdeaStatusInfo(idea.status);
    const format = getFormatInfo(idea.contentFormat);
    const safeLinks = (idea.links || []).filter((link) => isSafeHttpUrl(link.url));
    return (
      <div className={`${classes.card} ${dragging ? classes.cardDragging : ""} ${listMode ? classes.listCard : ""}`}>
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <div className={classes.cardTop}>
            <span className={classes.formatPill}>{format.label.toUpperCase()}</span>
            {idea.aiGenerated && (
              <span className={classes.aiTag}>
                <AutoAwesomeIcon style={{ fontSize: 12 }} /> IA
              </span>
            )}
            <span className={classes.statusPill} style={{ background: status.color }}>
              {status.label}
            </span>
          </div>
          <Typography className={classes.cardTitle}>{idea.title}</Typography>
          {(idea.summary || idea.content) && (
            <Typography className={classes.cardText}>{idea.content || idea.summary}</Typography>
          )}
          {idea.platforms?.length > 0 && (
            <div className={classes.platformDots}>
              {idea.platforms.map((key) => {
                const info = SOCIAL_PLATFORMS[key];
                if (!info) return null;
                return (
                  <span key={key} className={classes.platformDot} style={{ background: info.color }}>
                    {info.label}
                  </span>
                );
              })}
            </div>
          )}
          {safeLinks.length > 0 && (
            <div className={classes.links}>
              {safeLinks.slice(0, 3).map((link, index) => (
                <a
                  key={`${link.url}-${index}`}
                  className={classes.link}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.url}
                >
                  <LinkIcon style={{ fontSize: 12, verticalAlign: "middle", marginRight: 3 }} />
                  {link.label || link.url}
                </a>
              ))}
              {safeLinks.length > 3 && (
                <span style={{ fontSize: 11, opacity: 0.7 }}>+{safeLinks.length - 3} link(s)</span>
              )}
            </div>
          )}
          <div className={classes.meta}>
            {idea.tags?.length > 0 && idea.tags.slice(0, 4).map((tag) => (
              <Chip key={tag} label={`#${tag}`} size="small" style={{ height: 20, fontSize: 10.5 }} />
            ))}
            {idea.user?.name && <span>por {idea.user.name}</span>}
          </div>
        </div>
        <div className={classes.cardActions} style={listMode ? { borderTop: "none", paddingTop: 0 } : undefined}>
          <Tooltip title="Editar ideia">
            <IconButton size="small" onClick={() => openEdit(idea)}>
              <EditOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Excluir ideia">
            <IconButton size="small" onClick={() => setConfirmDelete(idea)}>
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {onCreatePost && idea.status !== "postada" && (
            <Button className={classes.createPost} size="small" startIcon={<SendOutlinedIcon />} onClick={() => onCreatePost(idea)}>
              Criar publicação
            </Button>
          )}
          {idea.status === "postada" && idea.socialPostId && (
            <span style={{ marginLeft: "auto", fontSize: 11, opacity: 0.7 }}>publicação #{idea.socialPostId}</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className={classes.toolbar}>
        <div className={classes.viewToggle}>
          <div
            className={`${classes.viewToggleButton} ${view === "kanban" ? classes.viewToggleButtonActive : ""}`}
            onClick={() => changeView("kanban")}
          >
            <ViewColumnIcon style={{ fontSize: 17 }} /> Kanban
          </div>
          <div
            className={`${classes.viewToggleButton} ${view === "list" ? classes.viewToggleButtonActive : ""}`}
            onClick={() => changeView("list")}
          >
            <ViewListIcon style={{ fontSize: 17 }} /> Lista
          </div>
        </div>
        <TextField
          className={classes.search}
          variant="outlined"
          size="small"
          placeholder={view === "kanban" ? "Buscar ideias (o arrasto pausa durante a busca)..." : "Buscar ideias..."}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon style={{ fontSize: 18, opacity: 0.6 }} />
              </InputAdornment>
            ),
          }}
        />
        <Tooltip title="Atualizar">
          <IconButton onClick={fetchIdeas}>
            <RefreshIcon />
          </IconButton>
        </Tooltip>
        <Button className={classes.newButton} startIcon={<AddIcon />} onClick={() => openNew("elaboracao")}>
          Nova ideia
        </Button>
      </div>

      {loading && ideas.length === 0 ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 60 }}>
          <CircularProgress />
        </div>
      ) : ideas.length === 0 ? (
        <div className={classes.empty}>
          <div className={classes.emptyIcon}>
            <EmojiObjectsOutlinedIcon style={{ fontSize: 34 }} />
          </div>
          <Typography style={{ fontWeight: 800, fontSize: 16 }}>Nenhuma ideia ainda</Typography>
          <Typography style={{ fontSize: 13, opacity: 0.8, marginTop: 4, marginBottom: 14 }}>
            Anote um trecho, junte referências e deixe a IA elaborar o conteúdo. Depois arraste pelas etapas até postar.
          </Typography>
          <Button className={classes.newButton} startIcon={<AddIcon />} onClick={() => openNew("elaboracao")}>
            Criar a primeira ideia
          </Button>
        </div>
      ) : view === "kanban" ? (
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className={classes.board}>
            {IDEA_STATUSES.map((status) => {
              const items = grouped[status.value] || [];
              return (
                <div key={status.value} className={classes.column}>
                  <div className={classes.columnHeader} style={{ borderTop: `3px solid ${status.color}` }}>
                    <span className={classes.columnDot} style={{ background: status.color }} />
                    <Typography className={classes.columnTitle}>{status.label}</Typography>
                    <span className={classes.countBadge} style={{ background: status.color }}>
                      {items.length}
                    </span>
                    <Tooltip title={`Nova ideia em "${status.label}"`}>
                      <IconButton size="small" onClick={() => openNew(status.value)}>
                        <AddIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </div>
                  <Droppable droppableId={status.value}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`${classes.columnBody} ${snapshot.isDraggingOver ? classes.columnBodyOver : ""}`}
                      >
                        {items.length === 0 && !snapshot.isDraggingOver && (
                          <div className={classes.columnEmpty}>Arraste uma ideia para cá</div>
                        )}
                        {items.map((idea, index) => (
                          <Draggable key={idea.id} draggableId={String(idea.id)} index={index} isDragDisabled={searchActive}>
                            {(dragProvided, dragSnapshot) => (
                              <div
                                ref={dragProvided.innerRef}
                                {...dragProvided.draggableProps}
                                {...dragProvided.dragHandleProps}
                              >
                                {renderCard(idea, dragSnapshot.isDragging)}
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      ) : (
        <div className={classes.list}>
          {IDEA_STATUSES.map((status) => {
            const items = grouped[status.value] || [];
            if (!items.length) return null;
            return (
              <div key={status.value}>
                <div className={classes.listGroupTitle}>
                  <span className={classes.columnDot} style={{ background: status.color }} />
                  {status.label} ({items.length})
                </div>
                <div className={classes.list}>
                  {items.map((idea) => (
                    <div key={idea.id}>{renderCard(idea, false, true)}</div>
                  ))}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <Typography style={{ padding: 20, textAlign: "center", opacity: 0.7 }}>
              Nenhuma ideia corresponde à busca.
            </Typography>
          )}
        </div>
      )}

      <SocialIdeaModal
        open={modalOpen}
        idea={editing}
        creditInfo={creditInfo}
        defaultStatus={defaultStatus}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <ConfirmationModal
        title={confirmDelete ? `Excluir a ideia "${confirmDelete.title}"?` : ""}
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={handleDelete}
      >
        A ideia e seus links de referência serão removidos. Publicações já criadas a partir dela continuam existindo.
      </ConfirmationModal>
    </div>
  );
};

export default SocialIdeas;
