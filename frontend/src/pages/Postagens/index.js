import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import moment from "moment";

import {
  Button,
  IconButton,
  Typography,
  CircularProgress,
  Tooltip,
  TextField,
  InputAdornment,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import AddIcon from "@material-ui/icons/Add";
import SearchIcon from "@material-ui/icons/Search";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import EditOutlinedIcon from "@material-ui/icons/EditOutlined";
import RefreshIcon from "@material-ui/icons/Refresh";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ScheduleIcon from "@material-ui/icons/Schedule";
import DeviceHubIcon from "@material-ui/icons/DeviceHub";
import DynamicFeedOutlinedIcon from "@mui/icons-material/DynamicFeedOutlined";
import ViewListIcon from "@material-ui/icons/ViewList";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import InsightsIcon from "@mui/icons-material/Insights";
import EmojiObjectsOutlinedIcon from "@material-ui/icons/EmojiObjectsOutlined";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ConfirmationModal from "../../components/ConfirmationModal";
import SocialPostModal from "../../components/SocialPostModal";
import SocialPlatformBadge from "../../components/SocialPlatformBadge";
import SocialPostsCalendar from "../../components/SocialPostsCalendar";
import SocialAnalytics from "../../components/SocialAnalytics";
import SocialIdeas from "../../components/SocialIdeas";
import {
  getPlatformInfo,
  getStatusInfo,
  getFormatInfo,
} from "../../utils/socialPlatforms";

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    root: {
      padding: theme.spacing(3),
      height: "calc(100vh - 64px)",
      overflowY: "auto",
      background: dark ? theme.palette.background.default : "#f6f8f9",
    },
    hero: {
      position: "relative",
      overflow: "hidden",
      borderRadius: 20,
      padding: "26px 28px",
      color: "#fff",
      marginBottom: 22,
      background:
        "linear-gradient(120deg, #062c22 0%, #0b6b52 42%, #00a884 100%)",
      boxShadow: "0 14px 34px rgba(11,107,82,0.28)",
      display: "flex",
      alignItems: "center",
      gap: 18,
      flexWrap: "wrap",
    },
    heroGlow: {
      position: "absolute",
      top: -90,
      right: -30,
      width: 260,
      height: 260,
      borderRadius: "50%",
      background: "rgba(255,255,255,0.14)",
      filter: "blur(4px)",
      pointerEvents: "none",
    },
    heroIcon: {
      width: 54,
      height: 54,
      borderRadius: 16,
      background: "rgba(255,255,255,0.16)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backdropFilter: "blur(4px)",
    },
    heroTitle: { fontSize: 24, fontWeight: 800, lineHeight: 1.15 },
    heroSubtitle: { fontSize: 14, opacity: 0.92, marginTop: 4, maxWidth: 620 },
    heroActions: { marginLeft: "auto", display: "flex", gap: 10, zIndex: 1 },
    newButton: {
      textTransform: "none",
      fontWeight: 700,
      borderRadius: 12,
      padding: "10px 22px",
      color: "#0b6b52",
      background: "#fff",
      boxShadow: "0 8px 20px rgba(0,0,0,0.18)",
      "&:hover": { background: "#eafff7" },
    },
    ghostButton: {
      textTransform: "none",
      fontWeight: 600,
      borderRadius: 12,
      color: "#fff",
      border: "1px solid rgba(255,255,255,0.45)",
      "&:hover": { background: "rgba(255,255,255,0.12)" },
    },
    toolbar: {
      display: "flex",
      alignItems: "center",
      gap: 10,
      marginBottom: 18,
      flexWrap: "wrap",
    },
    viewToggle: {
      display: "flex",
      borderRadius: 999,
      overflow: "hidden",
      border: `1px solid ${dark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.09)"}`,
    },
    viewToggleButton: {
      display: "inline-flex",
      alignItems: "center",
      gap: 5,
      padding: "7px 14px",
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      color: dark ? "#8696a0" : "#667781",
      background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      transition: "all .18s ease",
      "&:hover": { color: "#00a884" },
    },
    viewToggleButtonActive: {
      color: "#fff",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      "&:hover": { color: "#fff" },
    },
    filterChip: {
      padding: "7px 16px",
      borderRadius: 999,
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      border: `1px solid ${dark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.09)"}`,
      background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      color: dark ? "#8696a0" : "#667781",
      transition: "all .18s ease",
      "&:hover": { borderColor: "#00a884", color: "#00a884" },
    },
    filterChipActive: {
      borderColor: "transparent",
      color: "#fff",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
      boxShadow: "0 6px 16px rgba(0,168,132,0.26)",
      "&:hover": { color: "#fff" },
    },
    search: {
      marginLeft: "auto",
      minWidth: 260,
      "& .MuiOutlinedInput-root": {
        borderRadius: 12,
        background: dark ? "rgba(255,255,255,0.04)" : "#fff",
      },
    },
    grid: {
      display: "grid",
      // Cards menores: numa lista de dezenas de publicações o que importa é
      // varrer rápido status, canal e horário, não ler o texto inteiro.
      gridTemplateColumns: "repeat(auto-fill, minmax(232px, 1fr))",
      gap: 12,
    },
    card: {
      position: "relative",
      borderRadius: 13,
      padding: 11,
      display: "flex",
      flexDirection: "column",
      gap: 7,
      border: `1px solid ${dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)"}`,
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
      boxShadow: dark ? "none" : "0 6px 18px rgba(17,27,33,0.06)",
      transition: "transform .18s ease, box-shadow .18s ease",
      "&:hover": {
        transform: "translateY(-3px)",
        boxShadow: dark
          ? "0 10px 26px rgba(0,0,0,0.45)"
          : "0 12px 28px rgba(17,27,33,0.12)",
      },
    },
    cardTop: { display: "flex", alignItems: "center", gap: 5 },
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
    cardText: {
      fontSize: 12.5,
      lineHeight: 1.4,
      color: dark ? "#e9edef" : "#111b21",
      whiteSpace: "pre-wrap",
      wordBreak: "break-word",
      display: "-webkit-box",
      WebkitLineClamp: 2,
      WebkitBoxOrient: "vertical",
      overflow: "hidden",
    },
    cardMedia: {
      display: "flex",
      gap: 6,
      overflow: "hidden",
    },
    thumb: {
      width: 38,
      height: 38,
      borderRadius: 8,
      objectFit: "cover",
      background: dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)",
    },
    thumbFile: {
      width: 38,
      height: 38,
      borderRadius: 8,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: 8,
      textAlign: "center",
      padding: 3,
      color: dark ? "#8696a0" : "#667781",
      background: dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)",
    },
    cardFooter: {
      display: "flex",
      alignItems: "center",
      gap: 6,
      fontSize: 10.5,
      color: dark ? "#8696a0" : "#667781",
      borderTop: `1px solid ${dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}`,
      paddingTop: 7,
      marginTop: "auto",
    },
    errorBox: {
      fontSize: 10.5,
      color: "#e53935",
      background: "rgba(229,57,53,0.08)",
      borderRadius: 7,
      padding: "4px 7px",
      // A mensagem completa fica no title; no card só cabe uma linha.
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    },
    aiTag: {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      fontSize: 11,
      fontWeight: 700,
      color: "#9333ea",
    },
    empty: {
      borderRadius: 20,
      padding: "56px 24px",
      textAlign: "center",
      border: `1px dashed ${dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)"}`,
      background: dark ? "rgba(255,255,255,0.02)" : "#fff",
    },
    emptyIcon: {
      width: 78,
      height: 78,
      borderRadius: "50%",
      margin: "0 auto 16px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "linear-gradient(120deg, rgba(0,168,132,0.16) 0%, rgba(37,211,102,0.16) 100%)",
      color: "#00a884",
    },
    emptyTitle: {
      fontSize: 19,
      fontWeight: 800,
      color: dark ? "#e9edef" : "#111b21",
    },
    emptyText: {
      fontSize: 14,
      marginTop: 6,
      marginBottom: 20,
      color: dark ? "#8696a0" : "#667781",
    },
    loadMore: {
      display: "flex",
      justifyContent: "center",
      marginTop: 20,
    },
  };
});

const FILTERS = [
  { value: "all", label: "Todas" },
  { value: "scheduled", label: "Agendadas" },
  { value: "published", label: "Publicadas" },
  { value: "draft", label: "Rascunhos" },
  { value: "failed", label: "Falhas" },
];

// Toda publicação abre para edição; o que muda é o alcance. Antes de ir ao ar,
// o conteúdo inteiro é reescrito. Depois de publicada, o conteúdo não volta
// atrás (a Meta não reescreve post do Instagram), mas a automação de
// comentário continua editável: ela é um registro separado no hub, e é
// justamente aí que mais se mexe nela — trocar o link do material,
// acrescentar palavra-chave, corrigir a mensagem do direct.
const CONTEUDO_EDITAVEL = ["draft", "scheduled", "failed", "cancelled"];

const Postagens = () => {
  const classes = useStyles();
  const history = useHistory();

  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [pageNumber, setPageNumber] = useState(1);
  const [status, setStatus] = useState("all");
  const [searchParam, setSearchParam] = useState("");

  const [enabled, setEnabled] = useState(true);
  const [accounts, setAccounts] = useState([]);
  const [creditInfo, setCreditInfo] = useState(null);

  const [viewMode, setViewMode] = useState("list");
  const [calendarRefreshKey, setCalendarRefreshKey] = useState(0);
  const [initialScheduledFor, setInitialScheduledFor] = useState(null);
  const [loadingEdit, setLoadingEdit] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  // Publicação aberta para edição. Vem de uma leitura fresca do servidor, e não
  // do card: o card carrega o resumo da listagem, e a edição precisa do registro
  // inteiro, inclusive a automação vinculada.
  const [editingPost, setEditingPost] = useState(null);
  const [confirmPost, setConfirmPost] = useState(null);
  // Ideia (Postagens > Ideias) que originou a publicação em edição: ao salvar,
  // a ideia vai para "Postada" e aponta para a publicação criada.
  const [ideaForPost, setIdeaForPost] = useState(null);
  const [ideasRefreshKey, setIdeasRefreshKey] = useState(0);

  const fetchContext = useCallback(async () => {
    try {
      const { data } = await api.get("/social-posts/context");
      setEnabled(Boolean(data.enabled));
      setAccounts(data.accounts || []);
      setCreditInfo(data.creditInfo || null);
    } catch (err) {
      toastError(err);
    }
  }, []);

  const fetchPosts = useCallback(
    async (page, append = false) => {
      setLoading(true);
      try {
        const { data } = await api.get("/social-posts", {
          params: { pageNumber: page, status, searchParam },
        });
        setPosts((prev) =>
          append ? [...prev, ...(data.posts || [])] : data.posts || []
        );
        setHasMore(Boolean(data.hasMore));
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
    },
    [status, searchParam]
  );

  useEffect(() => {
    fetchContext();
  }, [fetchContext]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setPageNumber(1);
      fetchPosts(1, false);
    }, 400);
    return () => clearTimeout(timeout);
  }, [fetchPosts]);

  const handleLoadMore = () => {
    const next = pageNumber + 1;
    setPageNumber(next);
    fetchPosts(next, true);
  };

  const handleDelete = async () => {
    if (!confirmPost) return;
    try {
      await api.delete(`/social-posts/${confirmPost.id}`);
      setPosts((prev) => prev.filter((item) => item.id !== confirmPost.id));
      toast.success("Publicação removida.");
    } catch (err) {
      toastError(err);
    } finally {
      setConfirmPost(null);
    }
  };

  const handleSaved = async (savedPost) => {
    setPageNumber(1);
    fetchPosts(1, false);
    fetchContext();
    setCalendarRefreshKey((prev) => prev + 1);

    if (ideaForPost?.id) {
      const idea = ideaForPost;
      setIdeaForPost(null);
      try {
        await api.put(`/social-ideas/${idea.id}`, {
          status: "postada",
          socialPostId: savedPost?.id || null,
        });
        setIdeasRefreshKey((prev) => prev + 1);
      } catch (err) {
        toastError(err);
      }
    }
  };

  // "Criar publicação" a partir de uma ideia: abre o editor com o conteúdo
  // elaborado (ou o trecho, se ainda não houver conteúdo).
  const handleCreatePostFromIdea = (idea) => {
    if (!hasAccounts) {
      history.push("/canais");
      return;
    }
    setEditingPost(null);
    setInitialScheduledFor(null);
    setIdeaForPost(idea);
    setModalOpen(true);
  };

  // O card traz o resumo da listagem; a edição precisa do registro inteiro,
  // com a automação vinculada. Por isso relemos a publicação antes de abrir,
  // em vez de reaproveitar o que já está na tela.
  const abrirEdicao = async (post) => {
    setLoadingEdit(post.id);
    try {
      const { data } = await api.get(`/social-posts/${post.id}`);
      setEditingPost(data);
      setInitialScheduledFor(null);
      setModalOpen(true);
    } catch (err) {
      toastError(err);
    } finally {
      setLoadingEdit(null);
    }
  };

  // Clique num dia do planner abre a criação já com aquele horário.
  const handleCreateAt = (date) => {
    setInitialScheduledFor(date ? date.format("YYYY-MM-DDTHH:mm") : null);
    setModalOpen(true);
  };

  const hasAccounts = accounts.length > 0;

  const emptyMessage = useMemo(() => {
    if (!enabled) {
      return "O módulo de canais não está liberado para a sua empresa. Fale com o suporte para habilitar a API Canais.";
    }
    if (!hasAccounts) {
      return "Conecte Instagram, Facebook, TikTok e outras redes na aba Canais para começar a publicar.";
    }
    return "Crie sua primeira publicação, escreva com a ajuda da IA e agende no melhor horário.";
  }, [enabled, hasAccounts]);

  return (
    <div className={classes.root}>
      <div className={classes.hero}>
        <div className={classes.heroGlow} />
        <div className={classes.heroIcon}>
          <DynamicFeedOutlinedIcon style={{ fontSize: 28 }} />
        </div>
        <div>
          <Typography className={classes.heroTitle}>Postagens</Typography>
          <Typography className={classes.heroSubtitle}>
            Publique e agende conteúdo nas redes sociais conectadas da sua
            empresa, com apoio da inteligência artificial para escrever os
            textos.
          </Typography>
        </div>
        <div className={classes.heroActions}>
          <Button
            className={classes.ghostButton}
            startIcon={<DeviceHubIcon />}
            onClick={() => history.push("/canais")}
          >
            Canais
          </Button>
          <Button
            className={classes.newButton}
            startIcon={<AddIcon />}
            onClick={() => {
              setInitialScheduledFor(null);
              setModalOpen(true);
            }}
            disabled={!enabled}
          >
            Nova publicação
          </Button>
        </div>
      </div>

      <div className={classes.toolbar}>
        <div className={classes.viewToggle}>
          <div
            className={`${classes.viewToggleButton} ${
              viewMode === "list" ? classes.viewToggleButtonActive : ""
            }`}
            onClick={() => setViewMode("list")}
          >
            <ViewListIcon style={{ fontSize: 17 }} />
            Lista
          </div>
          <div
            className={`${classes.viewToggleButton} ${
              viewMode === "calendar" ? classes.viewToggleButtonActive : ""
            }`}
            onClick={() => setViewMode("calendar")}
          >
            <CalendarMonthIcon style={{ fontSize: 17 }} />
            Planner
          </div>
          <div
            className={`${classes.viewToggleButton} ${
              viewMode === "analytics" ? classes.viewToggleButtonActive : ""
            }`}
            onClick={() => setViewMode("analytics")}
          >
            <InsightsIcon style={{ fontSize: 17 }} />
            Análise
          </div>
          <div
            className={`${classes.viewToggleButton} ${
              viewMode === "ideas" ? classes.viewToggleButtonActive : ""
            }`}
            onClick={() => setViewMode("ideas")}
          >
            <EmojiObjectsOutlinedIcon style={{ fontSize: 17 }} />
            Ideias
          </div>
        </div>

        {viewMode === "list" &&
          FILTERS.map((filter) => (
          <div
            key={filter.value}
            className={`${classes.filterChip} ${
              status === filter.value ? classes.filterChipActive : ""
            }`}
            onClick={() => setStatus(filter.value)}
            >
              {filter.label}
            </div>
          ))}

        {viewMode === "list" && (
          <>
            <TextField
              className={classes.search}
              variant="outlined"
              size="small"
              placeholder="Buscar no conteúdo..."
              value={searchParam}
              onChange={(e) => setSearchParam(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon style={{ fontSize: 18, opacity: 0.6 }} />
                  </InputAdornment>
                ),
              }}
            />

            <Tooltip title="Atualizar">
              <IconButton
                onClick={() => {
                  setPageNumber(1);
                  fetchPosts(1, false);
                }}
              >
                <RefreshIcon />
              </IconButton>
            </Tooltip>
          </>
        )}
      </div>

      {viewMode === "ideas" ? (
        <SocialIdeas
          creditInfo={creditInfo}
          refreshKey={ideasRefreshKey}
          onCreatePost={handleCreatePostFromIdea}
        />
      ) : viewMode === "analytics" ? (
        <SocialAnalytics />
      ) : viewMode === "calendar" ? (
        <SocialPostsCalendar
          refreshKey={calendarRefreshKey}
          onCreateAt={handleCreateAt}
        />
      ) : loading && posts.length === 0 ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 60 }}>
          <CircularProgress />
        </div>
      ) : posts.length === 0 ? (
        <div className={classes.empty}>
          <div className={classes.emptyIcon}>
            <DynamicFeedOutlinedIcon style={{ fontSize: 36 }} />
          </div>
          <Typography className={classes.emptyTitle}>
            Nenhuma publicação por aqui
          </Typography>
          <Typography className={classes.emptyText}>{emptyMessage}</Typography>
          <Button
            className={classes.newButton}
            style={{ background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)", color: "#fff" }}
            startIcon={<AddIcon />}
            onClick={() => (hasAccounts ? setModalOpen(true) : history.push("/canais"))}
            disabled={!enabled}
          >
            {hasAccounts ? "Criar publicação" : "Conectar canais"}
          </Button>
        </div>
      ) : (
        <>
          <div className={classes.grid}>
            {posts.map((post) => {
              const statusInfo = getStatusInfo(post.status);
              const platforms = Array.from(
                new Set((post.targets || []).map((target) => target.platform))
              );
              return (
                <div className={classes.card} key={post.id}>
                  <div className={classes.cardTop}>
                    {platforms.length === 0 ? (
                      <SocialPlatformBadge platform="draft" size={22} />
                    ) : (
                      platforms.slice(0, 4).map((platform) => (
                        <SocialPlatformBadge
                          key={platform}
                          platform={platform}
                          size={22}
                        />
                      ))
                    )}
                    {post.contentFormat && post.contentFormat !== "post" && (
                      <span className={classes.formatPill}>
                        {getFormatInfo(post.contentFormat).label}
                      </span>
                    )}
                    <span
                      className={classes.statusPill}
                      style={{ background: statusInfo.color }}
                    >
                      {statusInfo.label}
                    </span>
                  </div>

                  <div className={classes.cardText}>
                    {post.content || "(publicação apenas com mídia)"}
                  </div>

                  {post.mediaItems?.length > 0 && (
                    <div className={classes.cardMedia}>
                      {post.mediaItems.slice(0, 3).map((item, index) =>
                        String(item.type || "").startsWith("image") ? (
                          <img
                            key={`${item.url}-${index}`}
                            className={classes.thumb}
                            src={item.url}
                            alt={item.name || "mídia"}
                          />
                        ) : (
                          <div
                            key={`${item.url}-${index}`}
                            className={classes.thumbFile}
                          >
                            {item.name || "arquivo"}
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {post.status === "failed" && post.errorMessage && (
                    <div className={classes.errorBox} title={post.errorMessage}>
                      {post.errorMessage}
                    </div>
                  )}

                  <div className={classes.cardFooter}>
                    {post.scheduledFor ? (
                      <>
                        <ScheduleIcon style={{ fontSize: 13 }} />
                        {moment(post.scheduledFor).format("DD/MM HH:mm")}
                      </>
                    ) : (
                      <>{moment(post.createdAt).format("DD/MM HH:mm")}</>
                    )}

                    {post.aiGenerated && (
                      <span className={classes.aiTag}>
                        <AutoAwesomeIcon style={{ fontSize: 11 }} />
                        IA
                      </span>
                    )}

                    <Tooltip
                      title={
                        CONTEUDO_EDITAVEL.includes(post.status)
                          ? "Editar publicação"
                          : "Editar a automação desta publicação"
                      }
                    >
                      {/* span: o Tooltip precisa de um filho que receba evento,
                          e botão desabilitado não recebe. */}
                      <span style={{ marginLeft: "auto" }}>
                        <IconButton
                          size="small"
                          disabled={loadingEdit === post.id}
                          onClick={() => abrirEdicao(post)}
                        >
                          {loadingEdit === post.id ? (
                            <CircularProgress size={13} />
                          ) : (
                            <EditOutlinedIcon style={{ fontSize: 15 }} />
                          )}
                        </IconButton>
                      </span>
                    </Tooltip>

                    <Tooltip title="Excluir publicação">
                      <IconButton
                        size="small"
                        onClick={() => setConfirmPost(post)}
                      >
                        <DeleteOutlineIcon style={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                  </div>

                  {(post.targets || []).length > 0 && (
                    <Typography
                      variant="caption"
                      style={{
                        opacity: 0.7,
                        marginTop: -2,
                        fontSize: 10,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {(post.targets || [])
                        .map(
                          (target) =>
                            target.username || getPlatformInfo(target.platform).label
                        )
                        .join(" • ")}
                    </Typography>
                  )}
                </div>
              );
            })}
          </div>

          {hasMore && (
            <div className={classes.loadMore}>
              <Button onClick={handleLoadMore} disabled={loading}>
                {loading ? <CircularProgress size={18} /> : "Carregar mais"}
              </Button>
            </div>
          )}
        </>
      )}

      <SocialPostModal
        open={modalOpen}
        initialScheduledFor={initialScheduledFor}
        editingPost={editingPost}
        initialContent={ideaForPost ? ideaForPost.content || ideaForPost.summary || "" : ""}
        initialAiGenerated={Boolean(ideaForPost?.aiGenerated)}
        onClose={() => {
          setModalOpen(false);
          setInitialScheduledFor(null);
          setEditingPost(null);
          setIdeaForPost(null);
        }}
        onSaved={handleSaved}
        accounts={accounts}
        creditInfo={creditInfo}
      />

      <ConfirmationModal
        title="Excluir publicação"
        open={Boolean(confirmPost)}
        onClose={() => setConfirmPost(null)}
        onConfirm={handleDelete}
      >
        Esta publicação será removida do histórico e, se ainda não tiver sido
        publicada, também será cancelada nas redes sociais.
      </ConfirmationModal>
    </div>
  );
};

export default Postagens;
