import React, { useState, useEffect, useContext, useCallback, useMemo, useRef } from "react";
import { makeStyles } from "@material-ui/core/styles";
import {
  Paper,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  Chip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  IconButton,
  Tooltip,
  CircularProgress,
  InputAdornment,
  Divider
} from "@material-ui/core";
import Alert from "@material-ui/lab/Alert";
import SearchIcon from "@material-ui/icons/Search";
import RefreshIcon from "@material-ui/icons/Refresh";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import OpenInNewIcon from "@material-ui/icons/OpenInNew";
import ReceiptIcon from "@material-ui/icons/Receipt";
import AttachMoneyIcon from "@mui/icons-material/AttachMoney";
import QrCode2Icon from "@mui/icons-material/QrCode2";
import QRCode from "react-qr-code";
import moment from "moment";
import { toast } from "react-toastify";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { useSocket } from "../../context/SocketContext";
import useSubscriptionSummary from "./useSubscriptionSummary";
import { subscriptionStatusInfo } from "./subscriptionSync";

const useStyles = makeStyles((theme) => ({
  mainPaper: {
    flex: 1,
    padding: theme.spacing(3),
    overflowY: "scroll",
    ...theme.scrollbarStyles,
    backgroundColor: theme.palette.type === "dark" ? theme.palette.background.default : "#f8fafc"
  },
  headerCard: {
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "white",
    padding: theme.spacing(3),
    borderRadius: 16,
    marginBottom: theme.spacing(3),
    boxShadow: "0 8px 32px rgba(0, 0, 0, 0.1)"
  },
  headerGrid: {
    display: "flex",
    flexWrap: "wrap",
    gap: theme.spacing(3),
    marginTop: theme.spacing(2)
  },
  headerItem: {
    minWidth: 140
  },
  headerLabel: {
    opacity: 0.85,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.5
  },
  headerValue: {
    fontSize: 20,
    fontWeight: 700
  },
  statsCard: {
    padding: theme.spacing(1),
    borderRadius: 12,
    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.08)",
    height: "100%",
    color: "white"
  },
  openCard: { background: "linear-gradient(135deg, #60a5fa 0%, #3b82f6 100%)" },
  overdueCard: { background: "linear-gradient(135deg, #f87171 0%, #ef4444 100%)" },
  paidCard: { background: "linear-gradient(135deg, #4ade80 0%, #22c55e 100%)" },
  totalCard: { background: "linear-gradient(135deg, #a78bfa 0%, #7c3aed 100%)" },
  sectionTitle: {
    fontWeight: 700,
    marginTop: theme.spacing(3),
    marginBottom: theme.spacing(1.5),
    display: "flex",
    alignItems: "center",
    gap: 8
  },
  invoiceCard: {
    borderRadius: 12,
    height: "100%",
    display: "flex",
    flexDirection: "column",
    border: "1px solid",
    borderColor: theme.palette.divider
  },
  invoiceCardOverdue: {
    borderColor: "#ef4444",
    boxShadow: "0 0 0 2px rgba(239, 68, 68, 0.15)"
  },
  invoiceCardNext: {
    borderColor: "#3b82f6",
    boxShadow: "0 0 0 2px rgba(59, 130, 246, 0.15)"
  },
  invoiceActions: {
    marginTop: "auto",
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    paddingTop: theme.spacing(1.5)
  },
  tableCard: {
    borderRadius: 12,
    overflow: "hidden",
    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.08)"
  },
  statusChip: {
    fontWeight: "bold",
    fontSize: 12
  },
  paidChip: { backgroundColor: "#dcfce7", color: "#166534" },
  openChip: { backgroundColor: "#dbeafe", color: "#1d4ed8" },
  overdueChip: { backgroundColor: "#fee2e2", color: "#b91c1c" },
  cancelledChip: { backgroundColor: "#e5e7eb", color: "#374151" },
  payButton: {
    background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
    color: "white",
    fontWeight: "bold",
    "&:hover": { background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)" }
  },
  filters: {
    display: "flex",
    gap: theme.spacing(2),
    flexWrap: "wrap",
    alignItems: "center",
    marginBottom: theme.spacing(2)
  }
}));

const formatCurrency = (value) =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const STATUS_LABELS = {
  paid: "Paga",
  open: "Em aberto",
  overdue: "Vencida",
  cancelled: "Cancelada"
};

const RECURRENCE_LABELS = {
  MENSAL: "mês",
  TRIMESTRAL: "trimestre",
  SEMESTRAL: "semestre",
  ANUAL: "ano",
  ILIMITADO: "vitalício"
};

const copyText = async (text, okMessage) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(okMessage || "Copiado.");
  } catch (err) {
    toast.error("Não foi possível copiar. Selecione o texto manualmente.");
  }
};

// Diálogo com o resultado da cobrança: link do gateway e/ou Pix (QR + copia e cola).
const PaymentDialog = ({ open, data, onClose, onRegenerate, regenerating }) => {
  const pix = data?.pix || null;
  const boleto = data?.boleto || null;
  const expiresAt = pix?.expiresAt ? moment(pix.expiresAt) : null;
  const expired = expiresAt ? expiresAt.isBefore(moment()) : false;
  const invoice = data?.invoice || {};

  // Formas disponíveis nesta cobrança: Pix e boleto pagam dentro do sistema;
  // cartão (e outras) abrem a página do gateway.
  const methods = [
    pix ? { key: "pix", label: "Pix" } : null,
    boleto ? { key: "boleto", label: "Boleto" } : null,
    data?.paymentLink ? { key: "link", label: pix || boleto ? "Cartão / outras" : "Pagar" } : null
  ].filter(Boolean);
  const [method, setMethod] = useState(null);
  useEffect(() => {
    if (open) setMethod(methods[0]?.key || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, data]);
  const active = methods.find((m) => m.key === method) ? method : methods[0]?.key;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Pagar fatura {invoice.referenceMonth ? `de ${invoice.referenceMonth}` : ""}</DialogTitle>
      <DialogContent style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
        {invoice.value ? (
          <Typography variant="h5" style={{ fontWeight: 700 }}>
            {formatCurrency(invoice.value)}
          </Typography>
        ) : null}
        {data?.providerLabel && (
          <Typography variant="body2" color="textSecondary" align="center">
            {data.providerMethods} via {data.providerLabel}
            {data.reused ? " (cobrança já gerada anteriormente)" : ""}
          </Typography>
        )}

        {methods.length > 1 && (
          <Box display="flex" style={{ gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
            {methods.map((m) => (
              <Chip
                key={m.key}
                label={m.label}
                clickable
                color={active === m.key ? "primary" : "default"}
                onClick={() => setMethod(m.key)}
              />
            ))}
          </Box>
        )}

        {active === "link" && data?.paymentLink && (
          <>
            <Typography variant="body2" color="textSecondary" align="center">
              O pagamento com cartão é concluído na página segura do gateway.
            </Typography>
            <Button
              variant="contained"
              color="primary"
              disableElevation
              fullWidth
              startIcon={<OpenInNewIcon />}
              onClick={() => window.open(data.paymentLink, "_blank", "noopener")}
            >
              Abrir página de pagamento
            </Button>
            <TextField
              value={data.paymentLink}
              variant="outlined"
              size="small"
              fullWidth
              InputProps={{
                readOnly: true,
                endAdornment: (
                  <IconButton size="small" onClick={() => copyText(data.paymentLink, "Link copiado.")} title="Copiar link">
                    <FileCopyIcon fontSize="small" />
                  </IconButton>
                )
              }}
            />
          </>
        )}

        {active === "boleto" && boleto && (
          <>
            <Typography variant="body2" color="textSecondary" align="center">
              Copie a linha digitável e pague no app do seu banco{boleto.dueDate ? ` até ${moment(boleto.dueDate).format("DD/MM/YYYY")}` : ""}. A compensação leva até 2 dias úteis.
            </Typography>
            {boleto.identificationField && (
              <TextField
                value={boleto.identificationField}
                variant="outlined"
                size="small"
                fullWidth
                multiline
                InputProps={{
                  readOnly: true,
                  endAdornment: (
                    <IconButton size="small" onClick={() => copyText(boleto.identificationField, "Linha digitável copiada.")} title="Copiar linha digitável">
                      <FileCopyIcon fontSize="small" />
                    </IconButton>
                  )
                }}
              />
            )}
            <Box display="flex" style={{ gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              {boleto.identificationField && (
                <Button variant="contained" color="primary" disableElevation startIcon={<FileCopyIcon />} onClick={() => copyText(boleto.identificationField, "Linha digitável copiada.")}>
                  Copiar código
                </Button>
              )}
              {boleto.bankSlipUrl && (
                <Button variant="outlined" startIcon={<OpenInNewIcon />} onClick={() => window.open(boleto.bankSlipUrl, "_blank", "noopener")}>
                  Abrir boleto (PDF)
                </Button>
              )}
            </Box>
          </>
        )}

        {active === "pix" && pix && (
          <>
            {pix.imagemQrcode ? (
              <img
                src={pix.imagemQrcode}
                alt="QR Code Pix"
                style={{ width: 220, height: 220, borderRadius: 8, border: "1px solid #e2e8f0" }}
              />
            ) : (
              <QRCode value={pix.qrcode || ""} size={200} />
            )}
            <TextField
              value={pix.qrcode || ""}
              variant="outlined"
              size="small"
              fullWidth
              multiline
              minRows={3}
              InputProps={{
                readOnly: true,
                endAdornment: (
                  <IconButton size="small" onClick={() => copyText(pix.qrcode, "Código Pix copiado.")} title="Copiar código">
                    <FileCopyIcon fontSize="small" />
                  </IconButton>
                )
              }}
            />
            <Typography variant="caption" color={expired ? "error" : "textSecondary"} align="center">
              {expiresAt
                ? expired
                  ? "Este Pix expirou. Gere uma segunda via."
                  : `Válido até ${expiresAt.format("DD/MM/YYYY HH:mm")}.`
                : ""}
            </Typography>
          </>
        )}

        {methods.length === 0 && (
          <Typography variant="body2" color="textSecondary" align="center">
            Cobrança sem forma de pagamento disponível. Gere uma 2ª via ou fale com o suporte.
          </Typography>
        )}

        <Typography variant="caption" color="textSecondary" align="center">
          Assim que o pagamento for confirmado, seu plano é renovado automaticamente e a fatura muda para "Paga".
        </Typography>
      </DialogContent>
      <DialogActions>
        {onRegenerate && (
          <Button onClick={onRegenerate} disabled={regenerating} startIcon={regenerating ? <CircularProgress size={14} /> : <ReceiptIcon />}>
            Gerar 2ª via
          </Button>
        )}
        <Button onClick={onClose} color="primary" variant="contained" disableElevation>
          Fechar
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const StatusChip = ({ status, classes }) => (
  <Chip
    size="small"
    label={STATUS_LABELS[status] || status}
    className={`${classes.statusChip} ${classes[`${status}Chip`] || ""}`}
  />
);

const matchesSearch = (invoice, term) => {
  if (!term) return true;
  const haystack = [
    invoice.detail,
    invoice.referenceMonth,
    moment(invoice.dueDate).format("DD/MM/YYYY"),
    formatCurrency(invoice.value),
    STATUS_LABELS[invoice.status],
    invoice.paymentProviderLabel,
    invoice.company?.name,
    String(invoice.id)
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(term);
};

const MeuPlano = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { isConnected, on } = useSocket();
  const isSuperAdmin = Boolean(user?.super) && user?.companyId === 1;

  const { summary, loading, refreshing, error: summaryError, refresh: loadSummary } = useSubscriptionSummary({ companyId: user?.companyId });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [payingId, setPayingId] = useState(null);
  const [paymentDialog, setPaymentDialog] = useState(null);
  const [regenerating, setRegenerating] = useState(false);

  // Superadmin: faturas de todas as empresas
  const [adminInvoices, setAdminInvoices] = useState([]);
  const [adminSearch, setAdminSearch] = useState("");
  const [adminStatus, setAdminStatus] = useState("all");
  const checkoutScope = useRef(null);

  useEffect(() => {
    const scope = { companyId: user?.companyId, active: true };
    checkoutScope.current = scope;
    setPaymentDialog(null); setPayingId(null); setRegenerating(false);
    return () => { scope.active = false; };
  }, [user?.companyId]);

  const loadAdminInvoices = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const { data } = await api.get("/saas-billing/admin/invoices", {
        params: { search: adminSearch, status: adminStatus }
      });
      setAdminInvoices(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    }
  }, [isSuperAdmin, adminSearch, adminStatus]);

  useEffect(() => {
    const timer = setTimeout(() => loadAdminInvoices(), 400);
    return () => clearTimeout(timer);
  }, [loadAdminInvoices]);

  // Webhook confirmou o pagamento: o backend avisa por socket.
  useEffect(() => {
    if (!isConnected || !user?.companyId) return undefined;
    const cleanup = on(`company-${user.companyId}-payment`, (data) => {
      if (data?.action === "CONCLUIDA") {
        toast.success(
          `Pagamento confirmado! Seu plano foi renovado até ${moment(data.company?.dueDate).format("DD/MM/YYYY")}.`
        );
        setPaymentDialog(null);
        loadSummary();
      }
    });
    return cleanup;
  }, [isConnected, on, user?.companyId, loadSummary]);

  const handleCheckout = async (invoice, regenerate = false) => {
    const scope = checkoutScope.current;
    if (!scope?.active || Number(scope.companyId) !== Number(user?.companyId)) return;
    const isCurrent = () => scope.active && checkoutScope.current === scope;
    setPayingId(invoice.id);
    if (regenerate) setRegenerating(true);
    try {
      const { data } = await api.post(`/saas-billing/invoices/${invoice.id}/checkout`, { regenerate });
      if (!isCurrent()) return;
      setPaymentDialog({ ...data, invoice: data.invoice || invoice });
      if (regenerate) toast.success("Segunda via gerada.");
      else if (!data.reused) toast.success("Cobrança gerada. Conclua o pagamento.");
      loadSummary();
      if (isSuperAdmin) loadAdminInvoices();
    } catch (err) {
      if (isCurrent()) toastError(err);
    } finally {
      if (isCurrent()) {
        setPayingId(null);
        setRegenerating(false);
      }
    }
  };

  const term = search.trim().toLowerCase();
  const filteredInvoices = useMemo(() => {
    const list = summary?.invoices || [];
    return list.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      return matchesSearch(inv, term);
    });
  }, [summary, statusFilter, term]);

  const adminTerm = adminSearch.trim().toLowerCase();
  const filteredAdminInvoices = useMemo(
    () => adminInvoices.filter((inv) => matchesSearch(inv, adminTerm)),
    [adminInvoices, adminTerm]
  );

  const status = summary ? subscriptionStatusInfo(summary.planStatus, summary.daysToDue) : null;
  const gatewayReady = Boolean(summary?.gateway?.configured);
  const openInvoices = summary?.openInvoices || [];

  return (
    <MainContainer>
      <MainHeader>
        <Title>Assinatura</Title>
      </MainHeader>

      <Paper className={classes.mainPaper} variant="outlined">
        {summaryError && <Alert severity="error" action={<Button color="inherit" size="small" onClick={loadSummary} disabled={refreshing}>Tentar novamente</Button>}>Não foi possível atualizar a assinatura. As informações podem estar desatualizadas.</Alert>}
        {loading ? (
          <Box display="flex" justifyContent="center" py={8}>
            <CircularProgress />
          </Box>
        ) : summary ? (
          <>
            <Card className={classes.headerCard}>
              <Box display="flex" justifyContent="space-between" alignItems="flex-start" flexWrap="wrap" style={{ gap: 12 }}>
                <Box>
                  <Typography variant="body2" style={{ opacity: 0.85 }}>
                    Plano contratado
                  </Typography>
                  <Typography variant="body2" style={{ opacity: 0.85, overflowWrap: "anywhere" }}>
                    {summary.company.name} · Empresa #{summary.company.id}
                  </Typography>
                  <Typography variant="h4" style={{ fontWeight: 700 }}>
                    {summary.plan?.name || "Sem plano"}
                  </Typography>
                  {status && (
                    <Chip
                      size="small"
                      label={status.label}
                      style={{ backgroundColor: status.color, color: "#fff", fontWeight: 700, marginTop: 8 }}
                    />
                  )}
                </Box>
                <Tooltip title="Atualizar">
                  <IconButton onClick={loadSummary} disabled={refreshing} aria-label="Atualizar assinatura" style={{ color: "#fff" }}>
                    <RefreshIcon />
                  </IconButton>
                </Tooltip>
              </Box>

              <Box className={classes.headerGrid}>
                <Box className={classes.headerItem}>
                  <Typography className={classes.headerLabel}>Vencimento da assinatura</Typography>
                  <Typography className={classes.headerValue}>
                    {summary.company.billing_cycle === "unlimited" ? "Ilimitado" : summary.company.dueDate ? moment(summary.company.dueDate).format("DD/MM/YYYY") : "-"}
                  </Typography>
                </Box>
                <Box className={classes.headerItem}>
                  <Typography className={classes.headerLabel}>Valor</Typography>
                  <Typography className={classes.headerValue}>
                    {summary.plan ? formatCurrency(summary.plan.amount) : "-"}
                    {summary.plan?.recurrence && RECURRENCE_LABELS[summary.plan.recurrence] && summary.plan.recurrence !== "ILIMITADO" ? (
                      <span style={{ fontSize: 13, fontWeight: 400 }}> / {RECURRENCE_LABELS[summary.plan.recurrence]}</span>
                    ) : null}
                  </Typography>
                </Box>
                <Box className={classes.headerItem}>
                  <Typography className={classes.headerLabel}>Usuários</Typography>
                  <Typography className={classes.headerValue}>{summary.plan?.users ?? "-"}</Typography>
                </Box>
                <Box className={classes.headerItem}>
                  <Typography className={classes.headerLabel}>Conexões</Typography>
                  <Typography className={classes.headerValue}>{summary.plan?.connections ?? "-"}</Typography>
                </Box>
                <Box className={classes.headerItem}>
                  <Typography className={classes.headerLabel}>Filas</Typography>
                  <Typography className={classes.headerValue}>{summary.plan?.queues ?? "-"}</Typography>
                </Box>
                <Box className={classes.headerItem}>
                  <Typography className={classes.headerLabel}>Forma de pagamento</Typography>
                  <Typography className={classes.headerValue} style={{ fontSize: 15 }}>
                    {summary.gateway?.label
                      ? `${summary.gateway.methods} via ${summary.gateway.label}`
                      : "Não configurada"}
                  </Typography>
                </Box>
              </Box>
            </Card>

            {summary.planStatus === "inactive" && Number(summary.counters?.overdue) === 0 && (
              <Alert severity="warning" style={{ marginBottom: 24 }}>
                A empresa {summary.company.name} (#{summary.company.id}) está desativada no cadastro.
                Não há faturas vencidas; faturas a vencer não causam bloqueio por inadimplência.
                Solicite ao administrador que confira a ativação desta empresa.
              </Alert>
            )}

            {summary.hasHistoricalDebt && (
              <Alert severity="info" style={{ marginBottom: 24 }}>
                O acesso foi liberado até a data acima. Faturas anteriores continuam pendentes até pagamento ou cancelamento pelo administrador; a liberação não representa uma baixa de pagamento.
              </Alert>
            )}

            {!isSuperAdmin && !gatewayReady && Number(summary.counters?.open) > 0 && (
              <Alert severity="warning" style={{ marginBottom: 24 }}>
                O pagamento online ainda não está disponível. Fale com o administrador do sistema para quitar suas faturas.
              </Alert>
            )}
            {!isSuperAdmin && gatewayReady && summary.gateway?.provider === "asaas" && summary.company?.hasDocument === false && (
              <Alert severity="info" style={{ marginBottom: 24 }}>
                Para pagar com Pix ou boleto sem sair do sistema, cadastre o CPF/CNPJ da empresa nas configurações. Sem ele, o pagamento abre a página do gateway.
              </Alert>
            )}

            {!isSuperAdmin && (
              <Grid container spacing={2} style={{ marginBottom: 8 }}>
                <Grid item xs={12} sm={6} md={3}>
                  <Card className={`${classes.statsCard} ${classes.openCard}`}>
                    <CardContent>
                      <Typography variant="subtitle2">Faturas em aberto</Typography>
                      <Typography variant="h4" style={{ fontWeight: 700 }}>{summary.counters.open}</Typography>
                      <Typography variant="body2">{formatCurrency(summary.counters.openTotal)}</Typography>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Card className={`${classes.statsCard} ${classes.overdueCard}`}>
                    <CardContent>
                      <Typography variant="subtitle2">Vencidas</Typography>
                      <Typography variant="h4" style={{ fontWeight: 700 }}>{summary.counters.overdue}</Typography>
                      <Typography variant="body2">{summary.counters.overdue ? "Pendências financeiras registradas" : "Tudo em dia"}</Typography>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Card className={`${classes.statsCard} ${classes.paidCard}`}>
                    <CardContent>
                      <Typography variant="subtitle2">Faturas pagas</Typography>
                      <Typography variant="h4" style={{ fontWeight: 700 }}>{summary.counters.paid}</Typography>
                      <Typography variant="body2">{formatCurrency(summary.counters.paidTotal)}</Typography>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid item xs={12} sm={6} md={3}>
                  <Card className={`${classes.statsCard} ${classes.totalCard}`}>
                    <CardContent>
                      <Typography variant="subtitle2">Cliente desde</Typography>
                      <Typography variant="h4" style={{ fontWeight: 700 }}>
                        {summary.company.createdAt ? moment(summary.company.createdAt).format("MM/YYYY") : "-"}
                      </Typography>
                      <Typography variant="body2">Obrigado pela parceria</Typography>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>
            )}

            {!isSuperAdmin && (
              <>
                <Typography variant="h6" className={classes.sectionTitle}>
                  <AttachMoneyIcon /> Próximas faturas
                </Typography>
                {openInvoices.length === 0 ? (
                  <Alert severity="success">Nenhuma fatura em aberto. As próximas aparecem aqui automaticamente.</Alert>
                ) : (
                  <Grid container spacing={2}>
                    {openInvoices.map((invoice, index) => {
                      const isOverdue = invoice.status === "overdue";
                      const isNext = !isOverdue && index === openInvoices.findIndex((inv) => inv.status !== "overdue");
                      return (
                        <Grid item xs={12} sm={6} md={4} key={invoice.id}>
                          <Card
                            className={`${classes.invoiceCard} ${isOverdue ? classes.invoiceCardOverdue : ""} ${isNext ? classes.invoiceCardNext : ""}`}
                            elevation={0}
                          >
                            <CardContent style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                              <Box display="flex" justifyContent="space-between" alignItems="center">
                                <Typography variant="subtitle1" style={{ fontWeight: 700 }}>
                                  Referência {invoice.referenceMonth}
                                </Typography>
                                <StatusChip status={invoice.status} classes={classes} />
                              </Box>
                              <Typography variant="body2" color="textSecondary">
                                {invoice.detail}
                              </Typography>
                              <Typography variant="h5" style={{ fontWeight: 700, marginTop: 8 }}>
                                {formatCurrency(invoice.value)}
                              </Typography>
                              <Typography variant="body2" color={isOverdue ? "error" : "textSecondary"}>
                                Vence em {moment(invoice.dueDate).format("DD/MM/YYYY")}
                                {isOverdue
                                  ? ` (há ${Math.abs(invoice.daysToDue)} dia(s))`
                                  : invoice.daysToDue === 0
                                    ? " (hoje)"
                                    : ` (em ${invoice.daysToDue} dia(s))`}
                              </Typography>
                              {isNext && !isOverdue && (
                                <Typography variant="caption" color="primary">
                                  Próximo vencimento. Você pode antecipar as demais.
                                </Typography>
                              )}
                              <Box className={classes.invoiceActions}>
                                <Button
                                  size="small"
                                  className={classes.payButton}
                                  startIcon={payingId === invoice.id ? <CircularProgress size={14} style={{ color: "#fff" }} /> : <AttachMoneyIcon />}
                                  disabled={Boolean(payingId) || !gatewayReady}
                                  onClick={() => handleCheckout(invoice)}
                                >
                                  {invoice.hasPaymentLink || invoice.pix ? "Pagar agora" : "Gerar cobrança"}
                                </Button>
                                {(invoice.hasPaymentLink || invoice.pix || invoice.pixExpired) && (
                                  <Tooltip title="Gera um novo link/Pix para esta fatura">
                                    <span>
                                      <Button
                                        size="small"
                                        variant="outlined"
                                        startIcon={<ReceiptIcon />}
                                        disabled={Boolean(payingId) || !gatewayReady}
                                        onClick={() => handleCheckout(invoice, true)}
                                      >
                                        2ª via
                                      </Button>
                                    </span>
                                  </Tooltip>
                                )}
                                {(invoice.pix || invoice.boleto) && (
                                  <Button
                                    size="small"
                                    variant="outlined"
                                    startIcon={<QrCode2Icon />}
                                    onClick={() => setPaymentDialog({ pix: invoice.pix, boleto: invoice.boleto, paymentLink: invoice.paymentLink, providerLabel: invoice.paymentProviderLabel, providerMethods: invoice.pix && invoice.boleto ? "Pix ou boleto" : invoice.pix ? "Pix" : "Boleto", invoice })}
                                  >
                                    {invoice.pix ? "Ver Pix" : "Ver boleto"}
                                  </Button>
                                )}
                              </Box>
                            </CardContent>
                          </Card>
                        </Grid>
                      );
                    })}
                  </Grid>
                )}
              </>
            )}

            {!isSuperAdmin && (
              <>
                <Typography variant="h6" className={classes.sectionTitle}>
                  <ReceiptIcon /> Histórico de faturas
                </Typography>
                <Box className={classes.filters}>
                  <TextField
                    size="small"
                    variant="outlined"
                    placeholder="Buscar por mês, valor, status..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ minWidth: 280 }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" />
                        </InputAdornment>
                      )
                    }}
                  />
                  <FormControl variant="outlined" size="small" style={{ minWidth: 180 }}>
                    <InputLabel>Status</InputLabel>
                    <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} label="Status">
                      <MenuItem value="all">Todas</MenuItem>
                      <MenuItem value="paid">Pagas</MenuItem>
                      <MenuItem value="open">Em aberto</MenuItem>
                      <MenuItem value="overdue">Vencidas</MenuItem>
                      <MenuItem value="cancelled">Canceladas</MenuItem>
                    </Select>
                  </FormControl>
                  <Typography variant="body2" color="textSecondary">
                    {filteredInvoices.length} fatura(s)
                  </Typography>
                </Box>
                <Card className={classes.tableCard}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Referência</TableCell>
                        <TableCell>Plano</TableCell>
                        <TableCell align="center">Vencimento</TableCell>
                        <TableCell align="right">Valor</TableCell>
                        <TableCell align="center">Status</TableCell>
                        <TableCell align="center">Pagamento</TableCell>
                        <TableCell align="center">Ação</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredInvoices.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} align="center" style={{ padding: 32, color: "#94a3b8" }}>
                            Nenhuma fatura encontrada.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredInvoices.map((invoice) => (
                          <TableRow key={invoice.id} hover>
                            <TableCell>{invoice.referenceMonth}</TableCell>
                            <TableCell>{invoice.detail}</TableCell>
                            <TableCell align="center">{moment(invoice.dueDate).format("DD/MM/YYYY")}</TableCell>
                            <TableCell align="right" style={{ fontWeight: 700 }}>{formatCurrency(invoice.value)}</TableCell>
                            <TableCell align="center"><StatusChip status={invoice.status} classes={classes} /></TableCell>
                            <TableCell align="center">
                              {invoice.status === "paid"
                                ? `${invoice.paymentProviderLabel || "Confirmado"}${invoice.paidAt ? ` em ${moment(invoice.paidAt).format("DD/MM/YYYY")}` : ""}`
                                : invoice.paymentProviderLabel || "-"}
                            </TableCell>
                            <TableCell align="center">
                              {invoice.status === "open" || invoice.status === "overdue" ? (
                                <Button size="small" color="primary" disabled={Boolean(payingId) || !gatewayReady} onClick={() => handleCheckout(invoice)}>
                                  Pagar
                                </Button>
                              ) : (
                                "-"
                              )}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </Card>
              </>
            )}

            {isSuperAdmin && (
              <>
                <Alert severity="info" style={{ marginBottom: 16 }}>
                  Painel do superadmin: faturas da assinatura de todas as empresas. O gateway de cada cobrança é o definido no plano da empresa.
                </Alert>
                <Box className={classes.filters}>
                  <TextField
                    size="small"
                    variant="outlined"
                    placeholder="Buscar por empresa, e-mail, mês, valor..."
                    value={adminSearch}
                    onChange={(e) => setAdminSearch(e.target.value)}
                    style={{ minWidth: 300 }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon fontSize="small" />
                        </InputAdornment>
                      )
                    }}
                  />
                  <FormControl variant="outlined" size="small" style={{ minWidth: 180 }}>
                    <InputLabel>Status</InputLabel>
                    <Select value={adminStatus} onChange={(e) => setAdminStatus(e.target.value)} label="Status">
                      <MenuItem value="all">Todas</MenuItem>
                      <MenuItem value="paid">Pagas</MenuItem>
                      <MenuItem value="open">Em aberto</MenuItem>
                      <MenuItem value="overdue">Vencidas</MenuItem>
                      <MenuItem value="cancelled">Canceladas</MenuItem>
                    </Select>
                  </FormControl>
                  <Typography variant="body2" color="textSecondary">
                    {filteredAdminInvoices.length} fatura(s)
                  </Typography>
                </Box>
                <Card className={classes.tableCard}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Empresa</TableCell>
                        <TableCell>Plano</TableCell>
                        <TableCell>Referência</TableCell>
                        <TableCell align="center">Vencimento</TableCell>
                        <TableCell align="right">Valor</TableCell>
                        <TableCell align="center">Status</TableCell>
                        <TableCell align="center">Gateway</TableCell>
                        <TableCell align="center">Ação</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredAdminInvoices.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} align="center" style={{ padding: 32, color: "#94a3b8" }}>
                            Nenhuma fatura encontrada.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredAdminInvoices.map((invoice) => (
                          <TableRow key={invoice.id} hover>
                            <TableCell>
                              <Typography variant="body2" style={{ fontWeight: 600 }}>{invoice.company?.name || invoice.companyId}</Typography>
                              <Typography variant="caption" color="textSecondary">
                                Vencimento do plano: {invoice.company?.dueDate ? moment(invoice.company.dueDate).format("DD/MM/YYYY") : "-"}
                                {invoice.company?.status === false ? " · inativa" : ""}
                              </Typography>
                            </TableCell>
                            <TableCell>{invoice.detail}</TableCell>
                            <TableCell>{invoice.referenceMonth}</TableCell>
                            <TableCell align="center">{moment(invoice.dueDate).format("DD/MM/YYYY")}</TableCell>
                            <TableCell align="right" style={{ fontWeight: 700 }}>{formatCurrency(invoice.value)}</TableCell>
                            <TableCell align="center"><StatusChip status={invoice.status} classes={classes} /></TableCell>
                            <TableCell align="center">{invoice.paymentProviderLabel || "-"}</TableCell>
                            <TableCell align="center">
                              {invoice.status === "open" || invoice.status === "overdue" ? (
                                <Tooltip title="Gera o link de pagamento no gateway do plano para enviar ao cliente">
                                  <span>
                                    <Button size="small" color="primary" disabled={Boolean(payingId)} onClick={() => handleCheckout(invoice)}>
                                      {invoice.hasPaymentLink || invoice.pix ? "Ver cobrança" : "Gerar cobrança"}
                                    </Button>
                                  </span>
                                </Tooltip>
                              ) : (
                                "-"
                              )}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </Card>
              </>
            )}
          </>
        ) : null}

        <Divider style={{ marginTop: 24, opacity: 0 }} />

        <PaymentDialog
          open={Boolean(paymentDialog)}
          data={paymentDialog}
          onClose={() => setPaymentDialog(null)}
          onRegenerate={
            paymentDialog?.invoice?.id && (paymentDialog?.paymentLink || paymentDialog?.pix)
              ? () => handleCheckout(paymentDialog.invoice, true)
              : null
          }
          regenerating={regenerating}
        />
      </Paper>
    </MainContainer>
  );
};

export default MeuPlano;
