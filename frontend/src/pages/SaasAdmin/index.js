import React, { useCallback, useEffect, useMemo, useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import {
  Box,
  Typography,
  Paper,
  Button,
  Chip,
  CircularProgress,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  InputAdornment,
  Checkbox,
  FormControlLabel,
  Divider
} from "@material-ui/core";
import Alert from "@material-ui/lab/Alert";
import SearchIcon from "@material-ui/icons/Search";
import RefreshIcon from "@material-ui/icons/Refresh";
import ViewListIcon from "@material-ui/icons/ViewList";
import ViewColumnIcon from "@material-ui/icons/ViewColumn";
import SendIcon from "@material-ui/icons/Send";
import ReceiptIcon from "@material-ui/icons/Receipt";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import EmailIcon from "@material-ui/icons/Email";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import OpenInNewIcon from "@material-ui/icons/OpenInNew";
import moment from "moment";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    minHeight: "100vh",
    backgroundColor: theme.palette.type === "dark" ? theme.palette.background.default : "#f5f7fb",
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(3)
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing(2)
  },
  kpi: {
    padding: theme.spacing(2),
    borderRadius: 14,
    height: "100%",
    color: "#fff"
  },
  kpiLabel: { fontSize: 12, opacity: 0.9, textTransform: "uppercase", letterSpacing: 0.4 },
  kpiValue: { fontSize: 24, fontWeight: 700, lineHeight: 1.2 },
  kpiHint: { fontSize: 12, opacity: 0.9 },
  filters: {
    display: "flex",
    gap: theme.spacing(2),
    flexWrap: "wrap",
    alignItems: "center"
  },
  listPaper: { padding: theme.spacing(2), borderRadius: 16 },
  kanban: {
    display: "flex",
    gap: theme.spacing(2),
    overflowX: "auto",
    paddingBottom: theme.spacing(1)
  },
  column: {
    minWidth: 280,
    maxWidth: 320,
    flex: "0 0 auto",
    borderRadius: 14,
    padding: theme.spacing(1.5),
    backgroundColor: theme.palette.type === "dark" ? theme.palette.background.paper : "#eef2f7",
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(1.5),
    maxHeight: "70vh",
    overflowY: "auto"
  },
  columnHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    fontWeight: 700
  },
  card: {
    borderRadius: 12,
    padding: theme.spacing(1.5),
    display: "flex",
    flexDirection: "column",
    gap: 4,
    borderLeft: "4px solid transparent"
  },
  bars: { display: "flex", alignItems: "flex-end", gap: 6, height: 60, marginTop: 8 },
  bar: { flex: 1, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.7)", minHeight: 3 }
}));

const formatCurrency = value =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const formatDate = value => (value ? moment(value).format("DD/MM/YYYY") : "-");
const formatDateTime = value => (value ? moment(value).format("DD/MM/YYYY HH:mm") : "-");

const BILLING = {
  ok: { label: "Em dia", color: "#22c55e" },
  due_soon: { label: "Vence em 7 dias", color: "#f59e0b" },
  overdue: { label: "Vencida", color: "#ef4444" },
  inactive: { label: "Inativa", color: "#6b7280" },
  no_plan: { label: "Sem plano", color: "#8b5cf6" }
};
const BILLING_ORDER = ["overdue", "due_soon", "ok", "no_plan", "inactive"];

const INVOICE_STATUS = {
  paid: { label: "Paga", bg: "#dcfce7", fg: "#166534" },
  open: { label: "Em aberto", bg: "#dbeafe", fg: "#1d4ed8" },
  overdue: { label: "Vencida", bg: "#fee2e2", fg: "#b91c1c" },
  cancelled: { label: "Cancelada", bg: "#e5e7eb", fg: "#374151" }
};

const copyText = async (text, ok) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(ok || "Copiado.");
  } catch (err) {
    toast.error("Não foi possível copiar.");
  }
};

const dueLabel = company => {
  if (company.daysToDue === null || company.daysToDue === undefined) return "sem vencimento";
  if (company.daysToDue < 0) return `vencido há ${Math.abs(company.daysToDue)} dia(s)`;
  if (company.daysToDue === 0) return "vence hoje";
  return `vence em ${company.daysToDue} dia(s)`;
};

const BillingChip = ({ status }) => {
  const info = BILLING[status] || BILLING.no_plan;
  return <Chip size="small" label={info.label} style={{ backgroundColor: info.color, color: "#fff", fontWeight: 700 }} />;
};

const InvoiceChip = ({ status }) => {
  const info = INVOICE_STATUS[status] || INVOICE_STATUS.open;
  return <Chip size="small" label={info.label} style={{ backgroundColor: info.bg, color: info.fg, fontWeight: 700 }} />;
};

const SaasAdmin = () => {
  const classes = useStyles();
  const [overview, setOverview] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [billingFilter, setBillingFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("");
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem("saas_admin_view") || "list";
    } catch (err) {
      return "list";
    }
  });

  const [dispatchTarget, setDispatchTarget] = useState(null);
  const [dispatchForm, setDispatchForm] = useState({ email: true, whatsapp: true, regenerate: false, message: "" });
  const [dispatching, setDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState(null);

  const [billingTarget, setBillingTarget] = useState(null);
  const [billingData, setBillingData] = useState(null);
  const [billingLoading, setBillingLoading] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [overviewRes, companiesRes] = await Promise.all([
        api.get("/saas-admin/overview"),
        api.get("/saas-admin/companies", { params: { search, billing: billingFilter, planId: planFilter } })
      ]);
      setOverview(overviewRes.data);
      setCompanies(Array.isArray(companiesRes.data) ? companiesRes.data : []);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, [search, billingFilter, planFilter]);

  useEffect(() => {
    const timer = setTimeout(() => loadAll(), 350);
    return () => clearTimeout(timer);
  }, [loadAll]);

  const changeView = mode => {
    setViewMode(mode);
    try {
      localStorage.setItem("saas_admin_view", mode);
    } catch (err) {
      // storage indisponível
    }
  };

  const plans = useMemo(() => {
    const map = new Map();
    companies.forEach(c => {
      if (c.plan) map.set(c.plan.id, c.plan.name);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [companies]);

  const grouped = useMemo(() => {
    const groups = {};
    BILLING_ORDER.forEach(key => (groups[key] = []));
    companies.forEach(c => {
      (groups[c.billingStatus] || groups.no_plan).push(c);
    });
    return groups;
  }, [companies]);

  const openBilling = async company => {
    setBillingTarget(company);
    setBillingLoading(true);
    setBillingData(null);
    try {
      const { data } = await api.get(`/saas-admin/companies/${company.id}/billing`);
      setBillingData(data);
    } catch (err) {
      toastError(err);
      setBillingTarget(null);
    } finally {
      setBillingLoading(false);
    }
  };

  const openDispatch = (company, invoice = null) => {
    const target = invoice || company.nextInvoice;
    if (!target) {
      toast.info("Esta empresa não tem fatura em aberto para cobrar.");
      return;
    }
    setDispatchTarget({ company, invoice: target });
    setDispatchForm({ email: Boolean(company.email), whatsapp: Boolean(company.phone), regenerate: false, message: "" });
    setDispatchResult(null);
  };

  const handleDispatch = async () => {
    if (!dispatchTarget) return;
    const channels = [];
    if (dispatchForm.email) channels.push("email");
    if (dispatchForm.whatsapp) channels.push("whatsapp");
    if (!channels.length) {
      toast.info("Escolha ao menos um canal.");
      return;
    }
    setDispatching(true);
    try {
      const { data } = await api.post(`/saas-admin/invoices/${dispatchTarget.invoice.id}/dispatch`, {
        channels,
        regenerate: dispatchForm.regenerate,
        message: dispatchForm.message
      });
      setDispatchResult(data);
      if (data.results?.some(r => r.channel === "email" && r.status === "sent")) toast.success("E-mail de cobrança enviado.");
      if (data.chargeError) toast.warn(data.chargeError);
      loadAll();
      if (billingTarget?.id === dispatchTarget.company.id) openBilling(billingTarget);
    } catch (err) {
      toastError(err);
    } finally {
      setDispatching(false);
    }
  };

  const kpis = overview
    ? [
        { label: "MRR", value: formatCurrency(overview.mrr), hint: `ARPU ${formatCurrency(overview.arpu)} · em risco ${formatCurrency(overview.mrrAtRisk)}`, bg: "linear-gradient(135deg, #667eea, #764ba2)" },
        { label: "Recebido no mês", value: formatCurrency(overview.receivedMonth), hint: `${overview.receivedMonthCount} fatura(s) · créditos IA ${formatCurrency(overview.creditsRevenueMonth)}`, bg: "linear-gradient(135deg, #4ade80, #16a34a)" },
        { label: "A receber", value: formatCurrency(overview.openTotal), hint: `${overview.openCount} fatura(s) em aberto no prazo`, bg: "linear-gradient(135deg, #60a5fa, #2563eb)" },
        { label: "Vencido", value: formatCurrency(overview.overdueTotal), hint: `${overview.overdueCount} fatura(s) vencidas`, bg: "linear-gradient(135deg, #f87171, #dc2626)" },
        { label: "Empresas", value: `${overview.companies.active} ativas`, hint: `${overview.companies.overdue} vencidas · ${overview.companies.due_soon} a vencer · ${overview.companies.inactive} inativas · ${overview.companies.no_plan} sem plano`, bg: "linear-gradient(135deg, #a78bfa, #6d28d9)" },
        { label: "Últimos 30 dias", value: `+${overview.newCompanies30d} novas`, hint: `${overview.churned30d} inativada(s) no período`, bg: "linear-gradient(135deg, #fbbf24, #d97706)" }
      ]
    : [];

  const maxPaid = overview?.paidByMonth?.reduce((max, row) => Math.max(max, row.total), 0) || 0;

  const CompanyActions = ({ company }) => (
    <Box display="flex" style={{ gap: 4 }}>
      <Tooltip title="Faturas, pagamentos e disparos">
        <IconButton size="small" onClick={() => openBilling(company)}>
          <ReceiptIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Tooltip title={company.nextInvoice ? "Cobrar (e-mail / WhatsApp)" : "Sem fatura em aberto"}>
        <span>
          <IconButton size="small" color="primary" disabled={!company.nextInvoice} onClick={() => openDispatch(company)}>
            <SendIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );

  return (
    <Box className={classes.root}>
      <Box className={classes.header}>
        <Box>
          <Typography variant="h5" style={{ fontWeight: 700 }}>
            Gestão SaaS
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Receita, cobranças e situação de todas as empresas. Somente superadmin.
          </Typography>
        </Box>
        <Box display="flex" alignItems="center" style={{ gap: 8 }}>
          <Tooltip title="Modo lista">
            <IconButton onClick={() => changeView("list")} style={viewMode === "list" ? { backgroundColor: "#3f51b5", color: "#fff" } : undefined}>
              <ViewListIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Modo kanban (por situação de cobrança)">
            <IconButton onClick={() => changeView("kanban")} style={viewMode === "kanban" ? { backgroundColor: "#3f51b5", color: "#fff" } : undefined}>
              <ViewColumnIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Atualizar">
            <IconButton onClick={loadAll}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {loading && !overview ? (
        <Box display="flex" justifyContent="center" padding={4}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          <Grid container spacing={2}>
            {kpis.map(kpi => (
              <Grid item xs={12} sm={6} md={4} lg={2} key={kpi.label}>
                <Paper className={classes.kpi} style={{ background: kpi.bg }} elevation={0}>
                  <Typography className={classes.kpiLabel}>{kpi.label}</Typography>
                  <Typography className={classes.kpiValue}>{kpi.value}</Typography>
                  <Typography className={classes.kpiHint}>{kpi.hint}</Typography>
                </Paper>
              </Grid>
            ))}
          </Grid>

          {overview?.paidByMonth?.length > 0 && (
            <Paper className={classes.listPaper}>
              <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Recebido por mês (assinaturas)</Typography>
              <Box display="flex" style={{ gap: 12, marginTop: 8, flexWrap: "wrap" }}>
                {overview.paidByMonth.map(row => (
                  <Box key={row.month} style={{ minWidth: 110 }}>
                    <Box style={{ height: 60, display: "flex", alignItems: "flex-end" }}>
                      <Box style={{ width: "100%", borderRadius: 6, backgroundColor: "#3b82f6", height: `${maxPaid ? Math.max(6, (row.total / maxPaid) * 100) : 6}%` }} />
                    </Box>
                    <Typography variant="caption" display="block" style={{ fontWeight: 700 }}>
                      {moment(row.month, "YYYY-MM").format("MMM/YY")}
                    </Typography>
                    <Typography variant="caption" color="textSecondary">
                      {formatCurrency(row.total)} · {row.count}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Paper>
          )}

          <Paper className={classes.listPaper}>
            <Box className={classes.filters}>
              <TextField
                size="small"
                variant="outlined"
                placeholder="Buscar por empresa, e-mail, telefone ou documento"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ minWidth: 320 }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  )
                }}
              />
              <FormControl variant="outlined" size="small" style={{ minWidth: 190 }}>
                <InputLabel>Situação</InputLabel>
                <Select value={billingFilter} onChange={e => setBillingFilter(e.target.value)} label="Situação">
                  <MenuItem value="all">Todas</MenuItem>
                  <MenuItem value="ok">Em dia</MenuItem>
                  <MenuItem value="due_soon">Vencem em 7 dias</MenuItem>
                  <MenuItem value="overdue">Vencidas (inadimplentes)</MenuItem>
                  <MenuItem value="inactive">Inativas</MenuItem>
                  <MenuItem value="no_plan">Sem plano</MenuItem>
                </Select>
              </FormControl>
              <FormControl variant="outlined" size="small" style={{ minWidth: 170 }}>
                <InputLabel>Plano</InputLabel>
                <Select value={planFilter} onChange={e => setPlanFilter(e.target.value)} label="Plano">
                  <MenuItem value="">Todos</MenuItem>
                  {plans.map(plan => (
                    <MenuItem key={plan.id} value={String(plan.id)}>{plan.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Typography variant="body2" color="textSecondary">
                {companies.length} empresa(s) · {formatCurrency(companies.reduce((s, c) => s + c.monthlyValue, 0))}/mês
              </Typography>
            </Box>

            {viewMode === "list" ? (
              <Box style={{ overflowX: "auto", marginTop: 12 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Empresa</TableCell>
                      <TableCell>Plano</TableCell>
                      <TableCell align="center">Vencimento</TableCell>
                      <TableCell align="center">Situação</TableCell>
                      <TableCell align="center">Próxima fatura</TableCell>
                      <TableCell align="center">Vencido</TableCell>
                      <TableCell align="center">Último pagamento</TableCell>
                      <TableCell align="center">Cobranças</TableCell>
                      <TableCell align="center">Ações</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {companies.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} align="center" style={{ padding: 32, color: "#94a3b8" }}>
                          Nenhuma empresa encontrada.
                        </TableCell>
                      </TableRow>
                    ) : (
                      companies.map(company => (
                        <TableRow key={company.id} hover>
                          <TableCell>
                            <Typography style={{ fontWeight: 600 }}>{company.name}</Typography>
                            <Typography variant="caption" color="textSecondary" display="block">
                              {company.email || "sem e-mail"}{company.phone ? ` · ${company.phone}` : ""}
                            </Typography>
                            <Typography variant="caption" color="textSecondary">
                              Último login: {formatDateTime(company.lastLogin)}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            {company.plan ? (
                              <>
                                <Typography variant="body2" style={{ fontWeight: 600 }}>{company.plan.name}</Typography>
                                <Typography variant="caption" color="textSecondary">
                                  {formatCurrency(company.plan.amount)} · {String(company.plan.recurrence || "MENSAL").toLowerCase()}
                                </Typography>
                              </>
                            ) : (
                              <span style={{ color: "#b91c1c" }}>sem plano</span>
                            )}
                          </TableCell>
                          <TableCell align="center">
                            {formatDate(company.dueDate)}
                            <Typography variant="caption" color="textSecondary" display="block">{dueLabel(company)}</Typography>
                          </TableCell>
                          <TableCell align="center"><BillingChip status={company.billingStatus} /></TableCell>
                          <TableCell align="center">
                            {company.nextInvoice ? (
                              <>
                                {formatCurrency(company.nextInvoice.value)}
                                <Typography variant="caption" color="textSecondary" display="block">
                                  {formatDate(company.nextInvoice.dueDate)}{company.nextInvoice.hasPaymentLink ? " · link gerado" : ""}
                                </Typography>
                              </>
                            ) : "-"}
                          </TableCell>
                          <TableCell align="center" style={{ color: company.overdueCount ? "#b91c1c" : undefined, fontWeight: company.overdueCount ? 700 : 400 }}>
                            {company.overdueCount ? `${formatCurrency(company.overdueTotal)} (${company.overdueCount})` : "-"}
                          </TableCell>
                          <TableCell align="center">
                            {company.lastPaidAt ? formatDate(company.lastPaidAt) : "-"}
                            <Typography variant="caption" color="textSecondary" display="block">
                              {company.paidCount} paga(s) · {formatCurrency(company.totalPaid)}
                            </Typography>
                          </TableCell>
                          <TableCell align="center">
                            {company.dispatchCount || 0}
                            <Typography variant="caption" color="textSecondary" display="block">{company.lastDispatchAt ? formatDate(company.lastDispatchAt) : ""}</Typography>
                          </TableCell>
                          <TableCell align="center"><CompanyActions company={company} /></TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </Box>
            ) : (
              <Box className={classes.kanban} style={{ marginTop: 12 }}>
                {BILLING_ORDER.map(key => (
                  <Box className={classes.column} key={key}>
                    <Box className={classes.columnHeader}>
                      <span style={{ color: BILLING[key].color }}>{BILLING[key].label}</span>
                      <Chip size="small" label={`${grouped[key].length} · ${formatCurrency(grouped[key].reduce((s, c) => s + c.monthlyValue, 0))}`} />
                    </Box>
                    {grouped[key].length === 0 ? (
                      <Typography variant="caption" color="textSecondary">Nenhuma empresa.</Typography>
                    ) : (
                      grouped[key].map(company => (
                        <Paper key={company.id} className={classes.card} elevation={1} style={{ borderLeftColor: BILLING[key].color }}>
                          <Typography style={{ fontWeight: 700 }}>{company.name}</Typography>
                          <Typography variant="caption" color="textSecondary">
                            {company.plan ? `${company.plan.name} · ${formatCurrency(company.monthlyValue)}/mês` : "sem plano"}
                          </Typography>
                          <Typography variant="caption">
                            {formatDate(company.dueDate)} · {dueLabel(company)}
                          </Typography>
                          {company.overdueCount > 0 && (
                            <Typography variant="caption" style={{ color: "#b91c1c", fontWeight: 700 }}>
                              {formatCurrency(company.overdueTotal)} vencido
                            </Typography>
                          )}
                          <Box display="flex" justifyContent="space-between" alignItems="center">
                            <Typography variant="caption" color="textSecondary">
                              {company.lastPaidAt ? `pago em ${formatDate(company.lastPaidAt)}` : "sem pagamentos"}
                            </Typography>
                            <CompanyActions company={company} />
                          </Box>
                        </Paper>
                      ))
                    )}
                  </Box>
                ))}
              </Box>
            )}
          </Paper>
        </>
      )}

      <Dialog open={Boolean(dispatchTarget)} onClose={() => !dispatching && setDispatchTarget(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Cobrar {dispatchTarget?.company?.name}</DialogTitle>
        <DialogContent style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {dispatchTarget && (
            <Alert severity="info">
              Fatura de {formatDate(dispatchTarget.invoice.dueDate)} · {formatCurrency(dispatchTarget.invoice.value)}. A cobrança é gerada no gateway do plano
              {dispatchTarget.company.plan?.paymentProvider && dispatchTarget.company.plan.paymentProvider !== "auto" ? ` (${dispatchTarget.company.plan.paymentProvider})` : " (automático)"}.
            </Alert>
          )}
          <FormControlLabel
            control={<Checkbox checked={dispatchForm.email} onChange={e => setDispatchForm({ ...dispatchForm, email: e.target.checked })} color="primary" />}
            label={`E-mail pelo SMTP do superadmin${dispatchTarget?.company?.email ? ` (${dispatchTarget.company.email})` : " (empresa sem e-mail)"}`}
          />
          <FormControlLabel
            control={<Checkbox checked={dispatchForm.whatsapp} onChange={e => setDispatchForm({ ...dispatchForm, whatsapp: e.target.checked })} color="primary" />}
            label={`WhatsApp (abre o wa.me com a mensagem pronta)${dispatchTarget?.company?.phone ? ` (${dispatchTarget.company.phone})` : " (empresa sem telefone)"}`}
          />
          <FormControlLabel
            control={<Checkbox checked={dispatchForm.regenerate} onChange={e => setDispatchForm({ ...dispatchForm, regenerate: e.target.checked })} color="primary" />}
            label="Gerar nova cobrança (2ª via) antes de enviar"
          />
          <TextField
            label="Mensagem personalizada (opcional)"
            variant="outlined"
            size="small"
            fullWidth
            multiline
            minRows={2}
            placeholder="Ex.: Notamos que sua fatura está em aberto. Podemos ajudar?"
            value={dispatchForm.message}
            onChange={e => setDispatchForm({ ...dispatchForm, message: e.target.value })}
          />
          {dispatchResult && (
            <Box style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Divider />
              {dispatchResult.results?.map(r => (
                <Alert key={r.channel} severity={r.status === "failed" ? "error" : "success"} icon={r.channel === "email" ? <EmailIcon /> : <WhatsAppIcon />}>
                  {r.channel === "email" ? "E-mail" : "WhatsApp"}: {r.status === "sent" ? `enviado para ${r.target}` : r.status === "link" ? "link pronto" : r.error}
                </Alert>
              ))}
              {dispatchResult.chargeError && <Alert severity="warning">{dispatchResult.chargeError}</Alert>}
              <Box display="flex" style={{ gap: 8, flexWrap: "wrap" }}>
                {dispatchResult.whatsappUrl && (
                  <Button variant="contained" style={{ backgroundColor: "#25d366", color: "#fff" }} startIcon={<WhatsAppIcon />} onClick={() => window.open(dispatchResult.whatsappUrl, "_blank", "noopener")}>
                    Abrir WhatsApp
                  </Button>
                )}
                {dispatchResult.paymentLink && (
                  <Button variant="outlined" startIcon={<FileCopyIcon />} onClick={() => copyText(dispatchResult.paymentLink, "Link de pagamento copiado.")}>
                    Copiar link
                  </Button>
                )}
                <Button variant="outlined" startIcon={<FileCopyIcon />} onClick={() => copyText(dispatchResult.message, "Mensagem copiada.")}>
                  Copiar mensagem
                </Button>
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDispatchTarget(null)} disabled={dispatching}>Fechar</Button>
          <Button variant="contained" color="primary" onClick={handleDispatch} disabled={dispatching} startIcon={dispatching ? <CircularProgress size={14} /> : <SendIcon />}>
            {dispatchResult ? "Enviar novamente" : "Enviar cobrança"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(billingTarget)} onClose={() => setBillingTarget(null)} maxWidth="md" fullWidth>
        <DialogTitle>Cobranças · {billingTarget?.name}</DialogTitle>
        <DialogContent style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {billingLoading || !billingData ? (
            <Box display="flex" justifyContent="center" padding={4}>
              <CircularProgress />
            </Box>
          ) : (
            <>
              <Grid container spacing={2}>
                {[
                  { label: "Plano", value: billingData.company.plan?.name || "sem plano" },
                  { label: "Vencimento", value: `${formatDate(billingData.company.dueDate)} (${dueLabel(billingData.company)})` },
                  { label: "Situação", value: <BillingChip status={billingData.company.billingStatus} /> },
                  { label: "Cliente desde", value: formatDate(billingData.company.createdAt) },
                  { label: "E-mail", value: billingData.company.email || "-" },
                  { label: "Telefone", value: billingData.company.phone || "-" }
                ].map(item => (
                  <Grid item xs={6} sm={4} md={2} key={item.label}>
                    <Box style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 10, height: "100%" }}>
                      <Typography variant="caption" color="textSecondary">{item.label}</Typography>
                      <Typography style={{ fontWeight: 700, fontSize: 13, wordBreak: "break-word" }}>{item.value}</Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Faturas da assinatura</Typography>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Ref.</TableCell>
                    <TableCell align="center">Vencimento</TableCell>
                    <TableCell align="right">Valor</TableCell>
                    <TableCell align="center">Status</TableCell>
                    <TableCell align="center">Gateway</TableCell>
                    <TableCell align="center">Pago em</TableCell>
                    <TableCell align="center">Ações</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {billingData.invoices.length === 0 ? (
                    <TableRow><TableCell colSpan={7} align="center" style={{ color: "#94a3b8" }}>Nenhuma fatura.</TableCell></TableRow>
                  ) : (
                    billingData.invoices.map(inv => (
                      <TableRow key={inv.id} hover>
                        <TableCell>{inv.referenceMonth}</TableCell>
                        <TableCell align="center">{formatDate(inv.dueDate)}</TableCell>
                        <TableCell align="right" style={{ fontWeight: 700 }}>{formatCurrency(inv.value)}</TableCell>
                        <TableCell align="center"><InvoiceChip status={inv.computedStatus} /></TableCell>
                        <TableCell align="center">{inv.paymentProviderLabel || "-"}</TableCell>
                        <TableCell align="center">{inv.paidAt ? formatDateTime(inv.paidAt) : "-"}</TableCell>
                        <TableCell align="center">
                          {inv.computedStatus === "open" || inv.computedStatus === "overdue" ? (
                            <Box display="flex" justifyContent="center" style={{ gap: 4 }}>
                              {inv.paymentLink && (
                                <Tooltip title="Copiar link de pagamento">
                                  <IconButton size="small" onClick={() => copyText(inv.paymentLink, "Link copiado.")}><FileCopyIcon fontSize="small" /></IconButton>
                                </Tooltip>
                              )}
                              {inv.paymentLink && (
                                <Tooltip title="Abrir link">
                                  <IconButton size="small" onClick={() => window.open(inv.paymentLink, "_blank", "noopener")}><OpenInNewIcon fontSize="small" /></IconButton>
                                </Tooltip>
                              )}
                              <Tooltip title="Cobrar esta fatura">
                                <IconButton size="small" color="primary" onClick={() => openDispatch({ ...billingData.company, nextInvoice: inv }, inv)}><SendIcon fontSize="small" /></IconButton>
                              </Tooltip>
                            </Box>
                          ) : "-"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>

              <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Disparos de cobrança</Typography>
              {billingData.dispatches.length === 0 ? (
                <Typography variant="body2" color="textSecondary">Nenhum disparo registrado.</Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Data</TableCell>
                      <TableCell>Canal</TableCell>
                      <TableCell>Destino</TableCell>
                      <TableCell align="center">Fatura</TableCell>
                      <TableCell align="center">Status</TableCell>
                      <TableCell>Por</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {billingData.dispatches.map(d => (
                      <TableRow key={d.id}>
                        <TableCell>{formatDateTime(d.createdAt)}</TableCell>
                        <TableCell>{d.channel === "email" ? "E-mail" : "WhatsApp"}</TableCell>
                        <TableCell>{d.target || "-"}</TableCell>
                        <TableCell align="center">#{d.invoiceId || "-"}</TableCell>
                        <TableCell align="center">
                          <Chip size="small" label={d.status === "sent" ? "Enviado" : d.status === "link" ? "Link gerado" : `Falhou${d.error ? `: ${d.error}` : ""}`} style={d.status === "failed" ? { backgroundColor: "#fee2e2", color: "#b91c1c" } : { backgroundColor: "#dcfce7", color: "#166534" }} />
                        </TableCell>
                        <TableCell>{d.user?.name || "-"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}

              {billingData.creditPurchases?.length > 0 && (
                <>
                  <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Compras de créditos de IA</Typography>
                  <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}>
                    {billingData.creditPurchases.map(p => (
                      <Chip key={p.id} size="small" label={`${formatDate(p.paidAt)} · ${p.credits} créditos · ${formatCurrency(p.value)} · ${p.provider || ""}`} />
                    ))}
                  </Box>
                </>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBillingTarget(null)} color="primary" variant="contained">Fechar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SaasAdmin;
