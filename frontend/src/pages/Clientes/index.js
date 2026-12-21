import React, {
  useReducer,
  useEffect,
  useState,
  useContext,
  Component,
} from "react";
import { useHistory } from "react-router-dom";
import {
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  makeStyles,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
  Checkbox,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
} from "@material-ui/core";
import SearchIcon from "@material-ui/icons/Search";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import BusinessCenterIcon from "@material-ui/icons/BusinessCenter";
import ReceiptIcon from "@material-ui/icons/Receipt";
import LaunchIcon from "@material-ui/icons/Launch";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import LabelIcon from "@material-ui/icons/Label";
import Autocomplete from "@material-ui/lab/Autocomplete";
import { Chip as MuiChip } from "@material-ui/core";

import api from "../../services/api";
import ClientModal from "../../components/ClientModal";
import ConfirmationModal from "../../components/ConfirmationModal";
import FaturaModal from "../../components/FaturaModal";
import ImportClientsModal from "../../components/ImportClientsModal";
import QuickSendModal from "../../components/QuickSendModal";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { toast } from "react-toastify";

class ClientListErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error("[Clients] Render error caught by boundary:", error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <Box style={{ padding: 24, textAlign: "center", color: "#dc2626" }}>
          <Typography variant="h6">
            Erro ao renderizar a lista de clientes
          </Typography>
          <Typography variant="body2" style={{ marginTop: 8 }}>
            {String(this.state.error?.message || "Erro desconhecido")}
          </Typography>
          <Button
            style={{ marginTop: 16 }}
            variant="outlined"
            onClick={() => this.setState({ hasError: false, error: null })}
          >
            Tentar novamente
          </Button>
        </Box>
      );
    }
    return this.props.children;
  }
}

const STATUS_OPTIONS = [
  { label: "Todos", value: "" },
  { label: "Ativo", value: "active" },
  { label: "Inativo", value: "inactive" },
  { label: "Bloqueado", value: "blocked" },
];

const STATUS_LABEL = {
  active: "Ativo",
  inactive: "Inativo",
  blocked: "Bloqueado",
};

const STATUS_COLORS = {
  active: "#059669",
  inactive: "#6b7280",
  blocked: "#dc2626",
};

const TYPE_OPTIONS = [
  { label: "Todos", value: "" },
  { label: "Pessoa Física", value: "pf" },
  { label: "Pessoa Jurídica", value: "pj" },
];

const TYPE_LABEL = {
  pf: "Pessoa Física",
  pj: "Pessoa Jurídica",
};

const EXPIRATION_OPTIONS = [
  { label: "Todos", value: "" },
  { label: "Vencidos", value: "expired" },
  { label: "Vencem hoje", value: "today" },
  { label: "Proximos 7 dias", value: "next_7" },
  { label: "Proximos 15 dias", value: "next_15" },
  { label: "Proximos 30 dias", value: "next_30" },
  { label: "Proximos 60 dias", value: "next_60" },
  { label: "Proximos 90 dias", value: "next_90" },
  { label: "Sem vencimento", value: "no_expiration" },
];

const reducer = (state, action) => {
  switch (action.type) {
    case "RESET":
      return [];
    case "LOAD_CLIENTS": {
      const incoming = (action.payload || []).filter((c) => c && c.id != null);
      const clone = [...state];
      incoming.forEach((client) => {
        const index = clone.findIndex((item) => item.id === client.id);
        if (index > -1) {
          clone[index] = client;
        } else {
          clone.push(client);
        }
      });
      return clone;
    }
    case "DELETE_CLIENT":
      return state.filter((client) => client.id !== action.payload);
    default:
      return state;
  }
};

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100vh",
    backgroundColor: theme.palette.background.default,
    padding: theme.spacing(3),
    gap: theme.spacing(3),
    overflowY: "auto",
    overflowX: "hidden",
    ...theme.scrollbarStyles,
    [theme.breakpoints.down("sm")]: {
      padding: theme.spacing(1),
      gap: theme.spacing(1),
    },
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing(2),
    [theme.breakpoints.down("sm")]: {
      flexDirection: "column",
      alignItems: "stretch",
    },
  },
  titleContainer: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1.5),
    [theme.breakpoints.down("sm")]: {
      width: "100%",
    },
  },
  titleIcon: {
    fontSize: 36,
    color: theme.palette.primary.main,
  },
  title: {
    fontSize: 24,
    fontWeight: 600,
    color: theme.palette.text.primary,
  },
  subtitle: {
    fontSize: 14,
    color: theme.palette.text.secondary,
  },
  actions: {
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(1),
    [theme.breakpoints.down("sm")]: {
      width: "100%",
    },
  },
  filtersGroup: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1),
    flexWrap: "wrap",
    [theme.breakpoints.down("sm")]: {
      width: "100%",
      "& > *": { flex: 1, minWidth: "calc(50% - 4px)" },
    },
  },
  buttonsGroup: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1),
    flexWrap: "wrap",
    [theme.breakpoints.down("sm")]: {
      width: "100%",
      "& > *": { flex: 1 },
    },
  },
  searchField: {
    minWidth: 220,
    backgroundColor: theme.palette.background.paper,
    borderRadius: 8,
    "& .MuiOutlinedInput-root": {
      borderRadius: 8,
    },
    [theme.breakpoints.down("sm")]: {
      flex: 1,
      minWidth: "unset",
    },
  },
  selectField: {
    minWidth: 160,
    [theme.breakpoints.down("sm")]: {
      flex: 1,
      minWidth: "unset",
    },
  },
  addButton: {
    backgroundColor: theme.palette.primary.main,
    color: "#fff",
    "&:hover": {
      backgroundColor: theme.palette.primary.dark,
    },
  },
  content: {
    display: "flex",
    flexDirection: "column",
    backgroundColor: theme.palette.background.paper,
    borderRadius: 16,
    boxShadow: "0 10px 30px rgba(15,23,42,0.08)",
    overflow: "hidden",
  },
  list: {
    display: "flex",
    flexDirection: "column",
  },
  listItem: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(2),
    padding: theme.spacing(2.5, 3),
    borderBottom: `1px solid ${theme.palette.divider}`,
    "&:last-child": {
      borderBottom: "none",
    },
    "&:hover": {
      backgroundColor: theme.palette.action.hover,
    },
    [theme.breakpoints.down("sm")]: {
      flexDirection: "column",
      alignItems: "flex-start",
    },
  },
  itemAvatar: {
    width: 56,
    height: 56,
    fontSize: 20,
    fontWeight: 600,
    backgroundColor: theme.palette.secondary.light,
    color: theme.palette.secondary.contrastText,
  },
  itemInfo: {
    flex: 1,
    minWidth: 0,
  },
  itemNameRow: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1),
    flexWrap: "wrap",
  },
  itemName: {
    fontSize: 16,
    fontWeight: 600,
    color: theme.palette.text.primary,
  },
  itemDetails: {
    fontSize: 13,
    color: theme.palette.text.secondary,
    display: "flex",
    flexWrap: "wrap",
    gap: theme.spacing(1),
    marginTop: theme.spacing(0.5),
  },
  itemMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: theme.spacing(2),
    marginTop: theme.spacing(1),
    color: theme.palette.text.secondary,
    fontSize: 13,
  },
  statusChip: {
    textTransform: "capitalize",
    fontWeight: 600,
    color: "#fff",
  },
  actionsColumn: {
    display: "flex",
    gap: theme.spacing(1),
  },
  emptyState: {
    padding: theme.spacing(6),
    textAlign: "center",
    color: theme.palette.text.secondary,
  },
  bulkActions: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1),
    padding: theme.spacing(1, 2),
    backgroundColor: theme.palette.action.selected,
    borderRadius: 8,
    marginBottom: theme.spacing(2),
    flexWrap: "wrap",
  },
  hideOnMobile: {
    [theme.breakpoints.down("sm")]: {
      display: "none",
    },
  },
  loadingBox: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing(1),
    padding: theme.spacing(2),
    borderTop: `1px solid ${theme.palette.divider}`,
  },
}));

const Clients = () => {
  const classes = useStyles();
  const history = useHistory();
  const { user } = useContext(AuthContext);

  const [clients, dispatch] = useReducer(reducer, []);
  const [pageNumber, setPageNumber] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchParam, setSearchParam] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [productFilter, setProductFilter] = useState("");
  const [expirationFilter, setExpirationFilter] = useState("");
  const [clientSinceYearFilter, setClientSinceYearFilter] = useState("");
  const [totalCount, setTotalCount] = useState(null);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [exportConfirmModalOpen, setExportConfirmModalOpen] = useState(false);
  const [deletingClient, setDeletingClient] = useState(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [faturaModalOpen, setFaturaModalOpen] = useState(false);
  const [faturaClient, setFaturaClient] = useState(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const [selectedClients, setSelectedClients] = useState([]);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);
  const [bulkAssignModalOpen, setBulkAssignModalOpen] = useState(false);
  const [selectedUserToAssign, setSelectedUserToAssign] = useState("");
  const [users, setUsers] = useState([]);
  const [availableProducts, setAvailableProducts] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [bulkPipelineModalOpen, setBulkPipelineModalOpen] = useState(false);
  const [selectedPipelineId, setSelectedPipelineId] = useState("");
  const [selectedStageId, setSelectedStageId] = useState("");
  const [selectedPipelineUserId, setSelectedPipelineUserId] = useState("");
  const [bulkPipelineLoading, setBulkPipelineLoading] = useState(false);

  // Bulk tags state
  const [bulkTagsModalOpen, setBulkTagsModalOpen] = useState(false);
  const [availableTags, setAvailableTags] = useState([]);
  const [selectedTagsToAssign, setSelectedTagsToAssign] = useState([]);
  const [bulkTagsLoading, setBulkTagsLoading] = useState(false);

  // Bulk remove tags state
  const [bulkRemoveTagsModalOpen, setBulkRemoveTagsModalOpen] = useState(false);
  const [selectedTagsToRemove, setSelectedTagsToRemove] = useState([]);
  const [bulkRemoveTagsLoading, setBulkRemoveTagsLoading] = useState(false);

  // Quick send state
  const [quickSendModalOpen, setQuickSendModalOpen] = useState(false);
  const [quickSendClient, setQuickSendClient] = useState(null);

  useEffect(() => {
    dispatch({ type: "RESET" });
    setPageNumber(1);
    setTotalCount(null);
    setRefreshToken((prev) => prev + 1);
  }, [
    searchParam,
    statusFilter,
    typeFilter,
    productFilter,
    expirationFilter,
    clientSinceYearFilter,
  ]);

  useEffect(() => {
    const fetchAuxiliaryData = async () => {
      try {
        const [usersResponse, productsResponse, pipelinesResponse] =
          await Promise.allSettled([
          api.get("/users/"),
          api.get("/produtos", { params: { limit: 100 } }),
          api.get("/pipelines"),
        ]);

        if (usersResponse.status === "fulfilled") {
          setUsers(usersResponse.value.data.users || []);
        }

        if (productsResponse.status === "fulfilled") {
          const productsData = productsResponse.value.data;
          setAvailableProducts(
            Array.isArray(productsData?.produtos)
              ? productsData.produtos
              : Array.isArray(productsData)
                ? productsData
              : [],
          );
        }

        if (pipelinesResponse.status === "fulfilled") {
          setPipelines(
            Array.isArray(pipelinesResponse.value.data)
              ? pipelinesResponse.value.data
              : [],
          );
        }
      } catch (err) {
        toastError(err);
      }
    };
    fetchAuxiliaryData();
  }, []);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    const controller = new AbortController();

    const fetchClients = async () => {
      console.info("[Clients] Fetching clients", {
        searchParam,
        statusFilter,
        typeFilter,
        productFilter,
        expirationFilter,
        clientSinceYearFilter,
        pageNumber,
      });
      try {
        const { data } = await api.get("/crm/clients", {
          params: {
            searchParam,
            status: statusFilter,
            type: typeFilter,
            product: productFilter || undefined,
            expirationFilter: expirationFilter || undefined,
            clientSinceYear:
              clientSinceYearFilter.length === 4
                ? clientSinceYearFilter
                : undefined,
            pageNumber,
          },
          signal: controller.signal,
        });

        if (isMounted) {
          dispatch({ type: "LOAD_CLIENTS", payload: data.clients });
          setHasMore(data.hasMore);
          setTotalCount(data.count ?? null);
          console.info("[Clients] Clients fetched", {
            received: data.clients?.length ?? 0,
            total: data.count,
            hasMore: data.hasMore,
          });
        }
      } catch (err) {
        if (isMounted && err.name !== "CanceledError") {
          console.error("[Clients] Error fetching clients", err);
          toastError(err);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchClients();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [
    searchParam,
    statusFilter,
    typeFilter,
    productFilter,
    expirationFilter,
    clientSinceYearFilter,
    pageNumber,
    refreshToken,
  ]);

  const handleScroll = (event) => {
    if (!hasMore || loading) return;
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 160) {
      setPageNumber((prev) => prev + 1);
    }
  };

  const handleOpenModal = (clientId = null) => {
    setSelectedClientId(clientId);
    setClientModalOpen(true);
  };

  const handleCloseModal = () => {
    setSelectedClientId(null);
    setClientModalOpen(false);
  };

  const handleModalSuccess = () => {
    handleCloseModal();
    dispatch({ type: "RESET" });
    setPageNumber(1);
    setRefreshToken((prev) => prev + 1);
  };

  const handleToggleSelectClient = (clientId) => {
    setSelectedClients((prev) =>
      prev.includes(clientId)
        ? prev.filter((id) => id !== clientId)
        : [...prev, clientId],
    );
  };

  const handleSelectAll = () => {
    setSelectedClients(clients.map((c) => c.id));
  };

  const handleClearSelection = () => {
    setSelectedClients([]);
  };

  const handleDeleteSelectedClients = async () => {
    try {
      console.log("Bulk deleting clients:", selectedClients);
      for (const id of selectedClients) {
        await api.delete(`/crm/clients/${id}`);
        dispatch({ type: "DELETE_CLIENT", payload: id });
      }
    } catch (err) {
      toastError(err);
    }
    setConfirmBulkDeleteOpen(false);
    setSelectedClients([]);
  };

  const handleBulkAssign = async () => {
    try {
      const assignValue =
        selectedUserToAssign === "" ? null : Number(selectedUserToAssign);
      for (const id of selectedClients) {
        await api.put(`/crm/clients/${id}`, { ownerUserId: assignValue });
      }
      setBulkAssignModalOpen(false);
      setSelectedUserToAssign("");
      setSelectedClients([]);
      dispatch({ type: "RESET" });
      setPageNumber(1);
      setRefreshToken((prev) => prev + 1);
    } catch (err) {
      toastError(err);
    }
  };

  const handleOpenPipelineModal = (clientIds = selectedClients) => {
    const ids = Array.isArray(clientIds) ? clientIds : [clientIds];
    setSelectedClients(ids.filter(Boolean));
    setSelectedPipelineId("");
    setSelectedStageId("");
    setSelectedPipelineUserId("");
    setBulkPipelineModalOpen(true);
  };

  const handleClosePipelineModal = () => {
    setBulkPipelineModalOpen(false);
    setSelectedPipelineId("");
    setSelectedStageId("");
    setSelectedPipelineUserId("");
  };

  const handleBulkAssignPipeline = async () => {
    if (!selectedPipelineId || !selectedStageId) return;

    setBulkPipelineLoading(true);
    try {
      await api.post("/crm/clients/bulk-pipeline", {
        clientIds: selectedClients,
        pipelineId: Number(selectedPipelineId),
        stageId: Number(selectedStageId),
        ownerUserId:
          selectedPipelineUserId === "" ? null : Number(selectedPipelineUserId),
      });

      toast.success(
        `${selectedClients.length} cliente(s) enviado(s) para o funil.`,
      );
      setBulkPipelineModalOpen(false);
      setSelectedPipelineId("");
      setSelectedStageId("");
      setSelectedPipelineUserId("");
      setSelectedClients([]);
      dispatch({ type: "RESET" });
      setPageNumber(1);
      setRefreshToken((prev) => prev + 1);
    } catch (err) {
      toastError(err);
    } finally {
      setBulkPipelineLoading(false);
    }
  };

  const handleOpenBulkTagsModal = async () => {
    try {
      const { data } = await api.get("/tags/list", { params: { kanban: 0 } });
      setAvailableTags(data || []);
      setSelectedTagsToAssign([]);
      setBulkTagsModalOpen(true);
    } catch (err) {
      toastError(err);
    }
  };

  const handleOpenBulkRemoveTagsModal = async () => {
    try {
      const { data } = await api.get("/tags/list", { params: { kanban: 0 } });
      setAvailableTags(data || []);
      setSelectedTagsToRemove([]);
      setBulkRemoveTagsModalOpen(true);
    } catch (err) {
      toastError(err);
    }
  };

  const handleBulkRemoveTags = async () => {
    if (selectedTagsToRemove.length === 0) return;
    setBulkRemoveTagsLoading(true);
    try {
      await api.post("/crm/clients/bulk-remove-tags", {
        clientIds: selectedClients,
        tagIds: selectedTagsToRemove.map((t) => t.id),
      });
      toast.success(
        `Etiquetas removidas de ${selectedClients.length} cliente(s).`,
      );
      setBulkRemoveTagsModalOpen(false);
      setSelectedTagsToRemove([]);
      dispatch({ type: "RESET" });
      setPageNumber(1);
      setRefreshToken((prev) => prev + 1);
    } catch (err) {
      toastError(err);
    } finally {
      setBulkRemoveTagsLoading(false);
    }
  };

  const handleBulkAssignTags = async () => {
    if (selectedTagsToAssign.length === 0) return;
    setBulkTagsLoading(true);
    try {
      await api.post("/crm/clients/bulk-tags", {
        clientIds: selectedClients,
        tagIds: selectedTagsToAssign.map((t) => t.id),
      });
      toast.success(
        `Etiquetas adicionadas a ${selectedClients.length} cliente(s).`,
      );
      setBulkTagsModalOpen(false);
      setSelectedTagsToAssign([]);
      dispatch({ type: "RESET" });
      setPageNumber(1);
      setRefreshToken((prev) => prev + 1);
    } catch (err) {
      toastError(err);
    } finally {
      setBulkTagsLoading(false);
    }
  };

  const handleOpenQuickSend = (client) => {
    setQuickSendClient(client);
    setQuickSendModalOpen(true);
  };

  const handleCloseQuickSend = () => {
    setQuickSendClient(null);
    setQuickSendModalOpen(false);
  };

  const handleExportClients = async () => {
    try {
      const { data } = await api.get("/crm/clients", {
        params: {
          searchParam,
          status: statusFilter,
          type: typeFilter,
          product: productFilter || undefined,
          expirationFilter: expirationFilter || undefined,
          clientSinceYear:
            clientSinceYearFilter.length === 4
              ? clientSinceYearFilter
              : undefined,
          limit: -1,
        },
      });
      const clientsToExport = data.clients;
      if (!clientsToExport || clientsToExport.length === 0) {
        return toastError(new Error("Nenhum cliente para exportar."));
      }
      const csvRows = [
        [
          "ID",
          "Nome",
          "Email",
          "Telefone",
          "Tipo",
          "Documento",
          "Cidade",
          "Responsável",
          "Produto",
          "Desde",
          "Vencimento",
          "Status",
        ],
      ];
      clientsToExport.forEach((client) => {
        csvRows.push([
          client.id,
          `"${client.name || ""}"`,
          `"${client.email || ""}"`,
          `"${client.phone || ""}"`,
          `"${client.type || ""}"`,
          `"${client.document || ""}"`,
          `"${client.city || ""}"`,
          `"${client.ownerUserId || ""}"`,
          `"${client.acquiredProduct || ""}"`,
          `"${client.clientSince || ""}"`,
          `"${client.expirationDate || ""}"`,
          `"${client.status || ""}"`,
        ]);
      });
      const csvString = csvRows.map((e) => e.join(",")).join("\n");
      const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.setAttribute("href", url);
      link.setAttribute("download", `clientes_${new Date().getTime()}.csv`);
      link.style.visibility = "hidden";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      toastError(err);
    }
  };

  const handleOpenFaturaModal = (client) => {
    setFaturaClient(client);
    setFaturaModalOpen(true);
  };

  const handleCloseFaturaModal = () => {
    setFaturaClient(null);
    setFaturaModalOpen(false);
  };

  const handleDeleteClient = async () => {
    if (!deletingClient) return;
    try {
      console.log("Deleting client:", deletingClient.id);
      await api.delete(`/crm/clients/${deletingClient.id}`);
      dispatch({ type: "DELETE_CLIENT", payload: deletingClient.id });
    } catch (err) {
      toastError(err);
    } finally {
      setConfirmModalOpen(false);
      setDeletingClient(null);
      setRefreshToken((prev) => prev + 1);
    }
  };

  const getInitials = (name) => {
    if (!name || typeof name !== "string" || !name.trim()) return "C";
    const pieces = name.trim().split(" ").filter(Boolean);
    return pieces
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");
  };

  const formatStatus = (status) => STATUS_LABEL[status] || "Ativo";

  const statusColor = (status) => STATUS_COLORS[status] || STATUS_COLORS.active;

  const formatType = (type) => TYPE_LABEL[type] || "Pessoa Física";

  const handleClientSinceYearChange = (event) => {
    const digitsOnly = event.target.value.replace(/\D/g, "").slice(0, 4);
    setClientSinceYearFilter(digitsOnly);
  };

  const getProductName = (product) =>
    product?.nome || product?.name || product?.titulo || "";

  const selectedPipeline = pipelines.find(
    (pipeline) => String(pipeline.id) === String(selectedPipelineId),
  );
  const selectedPipelineStages = selectedPipeline?.stages || [];

  return (
    <Box className={classes.root} onScroll={handleScroll}>
      <FaturaModal
        open={faturaModalOpen}
        onClose={handleCloseFaturaModal}
        fatura={
          faturaClient
            ? {
                clientId: faturaClient.id,
                client: faturaClient,
                descricao: "",
                valor: "",
              }
            : null
        }
        onSaved={() => {
          handleCloseFaturaModal();
        }}
      />
      <ClientModal
        open={clientModalOpen}
        onClose={handleCloseModal}
        clientId={selectedClientId}
        onSuccess={handleModalSuccess}
      />
      <ImportClientsModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onSuccess={handleModalSuccess}
      />

      <QuickSendModal
        open={quickSendModalOpen}
        onClose={handleCloseQuickSend}
        initialNumber={quickSendClient?.phone || ""}
        initialName={quickSendClient?.name || ""}
      />

      <ConfirmationModal
        open={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        title="Excluir cliente"
        onConfirm={handleDeleteClient}
      >
        Tem certeza que deseja excluir este cliente? Ele retornará ao estado de
        Lead Novo e deixará de aparecer nesta lista.
      </ConfirmationModal>

      <ConfirmationModal
        open={confirmBulkDeleteOpen}
        onClose={() => setConfirmBulkDeleteOpen(false)}
        title="Excluir clientes selecionados"
        onConfirm={handleDeleteSelectedClients}
      >
        {`Você tem ${selectedClients.length} cliente(s) selecionado(s). Deseja realmente movê-los de volta para Leads Novos?`}
      </ConfirmationModal>

      <ConfirmationModal
        open={exportConfirmModalOpen}
        onClose={() => setExportConfirmModalOpen(false)}
        title="Exportar clientes"
        onConfirm={handleExportClients}
      >
        Isso exportarÃ¡ todos os clientes retornados pelos filtros atuais.
        Deseja continuar com a exportaÃ§Ã£o?
      </ConfirmationModal>

      <Dialog
        open={bulkAssignModalOpen}
        onClose={() => setBulkAssignModalOpen(false)}
      >
        <DialogTitle>Atribuir a Usuário</DialogTitle>
        <DialogContent dividers style={{ minWidth: 300 }}>
          <FormControl variant="outlined" fullWidth>
            <InputLabel>Selecione um usuário</InputLabel>
            <Select
              value={selectedUserToAssign}
              onChange={(e) => setSelectedUserToAssign(e.target.value)}
              label="Selecione um usuário"
            >
              <MenuItem value="">Nenhum (Remover responsável)</MenuItem>
              {users.map((user) => (
                <MenuItem key={user.id} value={user.id}>
                  {user.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBulkAssignModalOpen(false)}>
            Cancelar
          </Button>
          <Button
            onClick={handleBulkAssign}
            color="primary"
            variant="contained"
          >
            Atribuir
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={bulkPipelineModalOpen}
        onClose={handleClosePipelineModal}
      >
        <DialogTitle>Enviar para Funil</DialogTitle>
        <DialogContent dividers style={{ minWidth: 360 }}>
          <Typography
            variant="body2"
            style={{ marginBottom: 12, color: "#6b7280" }}
          >
            Selecione o funil, a etapa e, se quiser, um responsavel para os{" "}
            {selectedClients.length} cliente(s) selecionado(s).
          </Typography>

          <FormControl variant="outlined" fullWidth style={{ marginBottom: 12 }}>
            <InputLabel>Funil</InputLabel>
            <Select
              value={selectedPipelineId}
              onChange={(e) => {
                setSelectedPipelineId(e.target.value);
                setSelectedStageId("");
              }}
              label="Funil"
            >
              <MenuItem value="">Selecione um funil</MenuItem>
              {pipelines.map((pipeline) => (
                <MenuItem key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl variant="outlined" fullWidth style={{ marginBottom: 12 }}>
            <InputLabel>Etapa</InputLabel>
            <Select
              value={selectedStageId}
              onChange={(e) => setSelectedStageId(e.target.value)}
              label="Etapa"
              disabled={!selectedPipelineId}
            >
              <MenuItem value="">Selecione uma etapa</MenuItem>
              {selectedPipelineStages.map((stage) => (
                <MenuItem key={stage.id} value={stage.id}>
                  {stage.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl variant="outlined" fullWidth>
            <InputLabel>Responsavel</InputLabel>
            <Select
              value={selectedPipelineUserId}
              onChange={(e) => setSelectedPipelineUserId(e.target.value)}
              label="Responsavel"
            >
              <MenuItem value="">Manter sem responsavel</MenuItem>
              {users.map((user) => (
                <MenuItem key={user.id} value={user.id}>
                  {user.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={handleClosePipelineModal}
            disabled={bulkPipelineLoading}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleBulkAssignPipeline}
            color="primary"
            variant="contained"
            disabled={
              !selectedPipelineId || !selectedStageId || bulkPipelineLoading
            }
          >
            {bulkPipelineLoading ? "Salvando..." : "Enviar"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={bulkTagsModalOpen}
        onClose={() => setBulkTagsModalOpen(false)}
      >
        <DialogTitle>Adicionar Etiquetas</DialogTitle>
        <DialogContent dividers style={{ minWidth: 340 }}>
          <Typography
            variant="body2"
            style={{ marginBottom: 12, color: "#6b7280" }}
          >
            Selecione as etiquetas que serão adicionadas aos{" "}
            {selectedClients.length} cliente(s) selecionado(s).
          </Typography>
          <Autocomplete
            multiple
            size="small"
            options={availableTags}
            value={selectedTagsToAssign}
            onChange={(_, newValue) => setSelectedTagsToAssign(newValue)}
            getOptionLabel={(option) => option.name || ""}
            renderTags={(value, getTagProps) =>
              value.map((option, index) => (
                <MuiChip
                  key={option.id}
                  variant="default"
                  label={option.name}
                  size="small"
                  style={{
                    backgroundColor: option.color || "#e5e7eb",
                    color: "#fff",
                    fontWeight: 600,
                    marginRight: 2,
                  }}
                  {...getTagProps({ index })}
                />
              ))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                variant="outlined"
                placeholder="Buscar etiquetas..."
                size="small"
              />
            )}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setBulkTagsModalOpen(false)}
            disabled={bulkTagsLoading}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleBulkAssignTags}
            color="primary"
            variant="contained"
            disabled={selectedTagsToAssign.length === 0 || bulkTagsLoading}
          >
            {bulkTagsLoading ? "Salvando..." : "Adicionar"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={bulkRemoveTagsModalOpen}
        onClose={() => setBulkRemoveTagsModalOpen(false)}
      >
        <DialogTitle>Remover Etiquetas</DialogTitle>
        <DialogContent dividers style={{ minWidth: 340 }}>
          <Typography
            variant="body2"
            style={{ marginBottom: 12, color: "#6b7280" }}
          >
            Selecione as etiquetas que serão removidas dos{" "}
            {selectedClients.length} cliente(s) selecionado(s).
          </Typography>
          <Autocomplete
            multiple
            size="small"
            options={availableTags}
            value={selectedTagsToRemove}
            onChange={(_, newValue) => setSelectedTagsToRemove(newValue)}
            getOptionLabel={(option) => option.name || ""}
            renderTags={(value, getTagProps) =>
              value.map((option, index) => (
                <MuiChip
                  key={option.id}
                  variant="default"
                  label={option.name}
                  size="small"
                  style={{
                    backgroundColor: option.color || "#e5e7eb",
                    color: "#fff",
                    fontWeight: 600,
                    marginRight: 2,
                  }}
                  {...getTagProps({ index })}
                />
              ))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                variant="outlined"
                placeholder="Buscar etiquetas..."
                size="small"
              />
            )}
          />
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setBulkRemoveTagsModalOpen(false)}
            disabled={bulkRemoveTagsLoading}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleBulkRemoveTags}
            variant="contained"
            disabled={selectedTagsToRemove.length === 0 || bulkRemoveTagsLoading}
            style={{
              backgroundColor: selectedTagsToRemove.length === 0 || bulkRemoveTagsLoading ? undefined : "#dc2626",
              color: "#fff",
            }}
          >
            {bulkRemoveTagsLoading ? "Removendo..." : "Remover"}
          </Button>
        </DialogActions>
      </Dialog>

      <Box className={classes.header}>
        <Box className={classes.titleContainer}>
          <BusinessCenterIcon className={classes.titleIcon} />
          <Box>
            <Typography className={classes.title}>Clientes</Typography>
            <Typography className={classes.subtitle}>
              Gerencie a sua carteira de clientes •{" "}
              {totalCount != null
                ? `${clients.length} carregado(s) de ${totalCount.toLocaleString("pt-BR")} total`
                : `${clients.length} cliente(s)`}
            </Typography>
          </Box>
        </Box>

        <Box className={classes.actions}>
          <Box className={classes.filtersGroup}>
            <TextField
              size="small"
              variant="outlined"
              placeholder="Pesquisar por nome, documento ou email"
              value={searchParam}
              onChange={(event) => setSearchParam(event.target.value)}
              className={classes.searchField}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon color="disabled" />
                  </InputAdornment>
                ),
              }}
            />

            <TextField
              select
              size="small"
              label="Tipo"
              variant="outlined"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              className={classes.selectField}
            >
              {TYPE_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Status"
              variant="outlined"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className={classes.selectField}
            >
              {STATUS_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              size="small"
              label="Produto"
              variant="outlined"
              value={productFilter}
              onChange={(event) => setProductFilter(event.target.value)}
              className={classes.selectField}
            >
              <MenuItem value="">Todos</MenuItem>
              {availableProducts.map((product) => {
                const productName = getProductName(product);
                if (!productName) return null;
                return (
                  <MenuItem key={product.id || productName} value={productName}>
                    {productName}
                  </MenuItem>
                );
              })}
            </TextField>

            <TextField
              select
              size="small"
              label="Vencimento"
              variant="outlined"
              value={expirationFilter}
              onChange={(event) => setExpirationFilter(event.target.value)}
              className={classes.selectField}
            >
              {EXPIRATION_OPTIONS.map((option) => (
                <MenuItem key={option.value || "all"} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              size="small"
              label="Ano (desde)"
              variant="outlined"
              value={clientSinceYearFilter}
              onChange={handleClientSinceYearChange}
              className={classes.selectField}
              placeholder="AAAA"
              inputProps={{ inputMode: "numeric" }}
            />
          </Box>

          <Box className={classes.buttonsGroup}>
            <Button
              variant="contained"
              color="primary"
              startIcon={<AddIcon />}
              className={classes.addButton}
              onClick={() => handleOpenModal()}
            >
              Novo Cliente
            </Button>

            <Button
              variant="outlined"
              style={{ color: "#10b981", borderColor: "#10b981" }}
              onClick={() => setExportConfirmModalOpen(true)}
            >
              Exportar
            </Button>

            <Button
              variant="outlined"
              color="primary"
              onClick={() => setImportModalOpen(true)}
            >
              Importar
            </Button>
          </Box>
        </Box>
      </Box>

      {clients.length > 0 && (
        <Box className={classes.bulkActions}>
          <Checkbox
            className={classes.hideOnMobile}
            color="primary"
            indeterminate={
              selectedClients.length > 0 &&
              selectedClients.length < clients.length
            }
            checked={
              clients.length > 0 && selectedClients.length === clients.length
            }
            onChange={() =>
              selectedClients.length === clients.length
                ? handleClearSelection()
                : handleSelectAll()
            }
            title={
              selectedClients.length === clients.length
                ? "Desmarcar todos"
                : "Selecionar todos"
            }
          />
          <Typography variant="body2">
            {selectedClients.length > 0
              ? `${selectedClients.length} selecionado(s)`
              : totalCount != null
                ? `${clients.length} carregado(s) de ${totalCount.toLocaleString("pt-BR")} total`
                : `${clients.length} cliente(s)`}
          </Typography>
          {selectedClients.length > 0 &&
            selectedClients.length < clients.length && (
              <Button
                size="small"
                onClick={handleSelectAll}
                style={{ textTransform: "none" }}
              >
                Selecionar todos os {clients.length}
              </Button>
            )}
          {hasMore &&
            selectedClients.length === clients.length &&
            selectedClients.length > 0 && (
              <Typography variant="caption" style={{ color: "#f57c00" }}>
                (apenas os carregados — role para baixo para carregar mais)
              </Typography>
            )}
          {selectedClients.length > 0 && (
            <>
              {user.profile === "admin" && (
                <Button
                  size="small"
                  color="secondary"
                  onClick={() => setConfirmBulkDeleteOpen(true)}
                >
                  Excluir selecionados
                </Button>
              )}
              <Button
                size="small"
                color="primary"
                onClick={() => setBulkAssignModalOpen(true)}
              >
                Atribuir selecionados
              </Button>
              <Button
                size="small"
                color="primary"
                onClick={() => handleOpenPipelineModal()}
              >
                Enviar para funil
              </Button>
              <Button
                size="small"
                style={{ color: "#059669" }}
                startIcon={<LabelIcon style={{ fontSize: 16 }} />}
                onClick={handleOpenBulkTagsModal}
              >
                Adicionar etiquetas
              </Button>
              <Button
                size="small"
                style={{ color: "#dc2626" }}
                startIcon={<LabelIcon style={{ fontSize: 16 }} />}
                onClick={handleOpenBulkRemoveTagsModal}
              >
                Remover etiquetas
              </Button>
              <Button size="small" onClick={handleClearSelection}>
                Limpar seleção
              </Button>
            </>
          )}
        </Box>
      )}

      <Box className={classes.content}>
        {clients.length === 0 && !loading ? (
          <Box className={classes.emptyState}>
            <BusinessCenterIcon
              style={{ fontSize: 48, marginBottom: 12 }}
              color="disabled"
            />
            <Typography variant="h6">Nenhum cliente encontrado</Typography>
            <Typography variant="body2">
              Ajuste os filtros ou cadastre um novo cliente para começar.
            </Typography>
          </Box>
        ) : (
          <ClientListErrorBoundary>
            <Box className={classes.list}>
              {clients
                .filter((c) => c && c.id != null)
                .map((client) => (
                  <Box key={client.id} className={classes.listItem}>
                    <Checkbox
                      className={classes.hideOnMobile}
                      color="primary"
                      checked={selectedClients.includes(client.id)}
                      onChange={() => handleToggleSelectClient(client.id)}
                    />
                    <Avatar className={classes.itemAvatar}>
                      {getInitials(client.name)}
                    </Avatar>

                    <Box className={classes.itemInfo}>
                      <Box className={classes.itemNameRow}>
                        <Typography className={classes.itemName}>
                          {client.name || "Cliente sem nome"}
                        </Typography>
                        <Chip
                          size="small"
                          label={formatStatus(client.status)}
                          className={classes.statusChip}
                          style={{
                            backgroundColor: statusColor(client.status),
                          }}
                        />
                      </Box>
                      <Box className={classes.itemDetails}>
                        <span>ID: {client.id}</span>
                        <span>•</span>
                        <span>{client.email || "Sem email"}</span>
                        <span>•</span>
                        <span>{client.phone || "Sem telefone"}</span>
                      </Box>
                      <Box className={classes.itemMeta}>
                        <span>Tipo: {formatType(client.type)}</span>
                        <span>Documento: {client.document || "N/A"}</span>
                        <span>Cidade: {client.city || "N/A"}</span>
                        <span>Endereço: {client.address || "N/A"}</span>
                        <span>
                          Responsável:{" "}
                          {typeof client.ownerUserId === "object"
                            ? "N/A"
                            : client.ownerUserId || "N/A"}
                        </span>
                        <span>Produto: {client.acquiredProduct || "N/A"}</span>
                        <Box style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                          <span style={{ whiteSpace: "nowrap" }}>Etiquetas:</span>
                          {Array.isArray(client.assignedTags) && client.assignedTags.length > 0
                            ? client.assignedTags.map((tag) => (
                                <MuiChip
                                  key={tag.id}
                                  label={tag.name}
                                  size="small"
                                  style={{
                                    backgroundColor: tag.color || "#6b7280",
                                    color: "#fff",
                                    fontSize: 11,
                                    height: 18,
                                  }}
                                />
                              ))
                            : <span>N/A</span>}
                        </Box>
                        <span>
                          Cliente desde: {client.clientSince || "N/A"}
                        </span>
                        <span>
                          Vencimento: {client.expirationDate || "N/A"}
                        </span>
                      </Box>
                    </Box>

                    <Box className={classes.actionsColumn}>
                      <Tooltip title="Enviar mensagem WhatsApp">
                        <IconButton
                          size="small"
                          style={{ color: "#25D366" }}
                          onClick={() => handleOpenQuickSend(client)}
                        >
                          <WhatsAppIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Editar">
                        <IconButton
                          size="small"
                          onClick={() => handleOpenModal(client.id)}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Nova fatura">
                        <IconButton
                          size="small"
                          onClick={() => handleOpenFaturaModal(client)}
                        >
                          <ReceiptIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Enviar para funil">
                        <IconButton
                          size="small"
                          color="primary"
                          onClick={() => handleOpenPipelineModal([client.id])}
                        >
                          <BusinessCenterIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Ver detalhes">
                        <IconButton
                          size="small"
                          onClick={() => history.push(`/clientes/${client.id}`)}
                        >
                          <LaunchIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {user.profile === "admin" && (
                        <Tooltip title="Excluir">
                          <IconButton
                            size="small"
                            onClick={() => {
                              setDeletingClient(client);
                              setConfirmModalOpen(true);
                            }}
                          >
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Box>
                  </Box>
                ))}
            </Box>
          </ClientListErrorBoundary>
        )}

        {loading && (
          <Box className={classes.loadingBox}>
            <CircularProgress size={20} />
            <Typography variant="body2">Carregando clientes...</Typography>
          </Box>
        )}
        {!loading && hasMore && (
          <Box className={classes.loadingBox}>
            <Button
              size="small"
              onClick={() => setPageNumber((prev) => prev + 1)}
            >
              Carregar mais
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default Clients;
