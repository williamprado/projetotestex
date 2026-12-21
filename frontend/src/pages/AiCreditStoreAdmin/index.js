import React, { useCallback, useEffect, useState } from "react";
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
  FormControlLabel,
  Switch,
  Tabs,
  Tab,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  FormHelperText,
  Grid,
  InputAdornment,
  Divider
} from "@material-ui/core";
import SearchIcon from "@material-ui/icons/Search";
import TuneIcon from "@material-ui/icons/Tune";
import VisibilityIcon from "@material-ui/icons/Visibility";
import { makeStyles } from "@material-ui/core/styles";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";
import RefreshIcon from "@material-ui/icons/Refresh";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    minHeight: "100vh",
    backgroundColor: "#f5f7fb",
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
  listPaper: {
    padding: theme.spacing(3),
    borderRadius: 16
  },
  emptyState: {
    textAlign: "center",
    padding: theme.spacing(4),
    color: "#94a3b8"
  }
}));

const emptyForm = {
  name: "",
  description: "",
  credits: "",
  price: "",
  active: true,
  highlight: false,
  sortOrder: 0,
  paymentProvider: "auto"
};

const providerLabel = (key, gateways) => {
  if (!key || key === "auto") return "Automático";
  const found = gateways.find(g => g.key === key);
  return found ? found.label : key;
};

// "1.500" e "1,500" viram 1500; campo numérico do navegador lia "1.500" como 1,5.
const parseCreditsInput = value => {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? parseInt(digits, 10) : 0;
};

// "49,90", "49.90" e "1.299,90" viram número.
const parsePriceInput = value => {
  let text = String(value ?? "").trim().replace(/[^\d.,-]/g, "");
  if (!text) return 0;
  if (text.includes(",")) {
    text = text.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, "");
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
};

const formatCurrency = value =>
  Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const statusLabel = {
  pending: "Aguardando",
  paid: "Pago",
  cancelled: "Cancelado"
};

const ADJUST_TYPES = [
  { value: "add", label: "Adicionar créditos (bônus)" },
  { value: "remove", label: "Remover créditos" },
  { value: "set", label: "Definir saldo exato" }
];

const formatDateTime = value => (value ? new Date(value).toLocaleString("pt-BR") : "-");
const formatDate = value => (value ? new Date(value).toLocaleDateString("pt-BR") : "-");

const REQUEST_TYPE_LABELS = {
  agent: "Agente de IA",
  ticket_copilot: "Copiloto do ticket",
  crm_assistant: "Assistente CRM",
  copilot: "Copiloto IA",
  social: "Social IA",
  gestor_financas: "Gestor Financeiro IA"
};

const AiCreditStoreAdmin = () => {
  const classes = useStyles();
  const [tab, setTab] = useState(0);
  const [companies, setCompanies] = useState([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [companySearch, setCompanySearch] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ type: "add", credits: "", reason: "" });
  const [adjusting, setAdjusting] = useState(false);

  const loadCompanies = useCallback(async () => {
    setCompaniesLoading(true);
    try {
      const { data } = await api.get("/ai-credit-store/admin/companies", {
        params: { search: companySearch }
      });
      setCompanies(Array.isArray(data) ? data : []);
    } catch (err) {
      toastError(err);
    } finally {
      setCompaniesLoading(false);
    }
  }, [companySearch]);

  useEffect(() => {
    const timer = setTimeout(() => loadCompanies(), 400);
    return () => clearTimeout(timer);
  }, [loadCompanies]);

  const openDetail = async company => {
    setDetailLoading(true);
    setDetail({ company });
    try {
      const { data } = await api.get(`/ai-credit-store/admin/companies/${company.id}`);
      setDetail(data);
    } catch (err) {
      toastError(err);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const openAdjust = company => {
    setAdjustTarget(company);
    setAdjustForm({ type: "add", credits: "", reason: "" });
  };

  const adjustPreview = (() => {
    if (!adjustTarget) return null;
    const before = Number(adjustTarget.purchasedBalance || 0);
    const qty = parseCreditsInput(adjustForm.credits);
    if (adjustForm.type === "add") return before + qty;
    if (adjustForm.type === "remove") return before - qty;
    return qty;
  })();

  const handleAdjust = async () => {
    if (!adjustTarget) return;
    const qty = parseCreditsInput(adjustForm.credits);
    if (adjustForm.type !== "set" && qty <= 0) {
      toast.info("Informe a quantidade de créditos.");
      return;
    }
    if (!adjustForm.reason.trim()) {
      toast.info("Informe o motivo do ajuste. Ele fica registrado no histórico.");
      return;
    }
    if (adjustPreview !== null && adjustPreview < 0) {
      toast.info("O saldo não pode ficar negativo.");
      return;
    }
    setAdjusting(true);
    try {
      const { data } = await api.post(`/ai-credit-store/admin/companies/${adjustTarget.id}/adjust`, {
        type: adjustForm.type,
        credits: qty,
        reason: adjustForm.reason.trim()
      });
      toast.success(`Saldo atualizado: ${data?.creditInfo?.purchased ?? adjustPreview} crédito(s) comprados.`);
      setAdjustTarget(null);
      await loadCompanies();
      if (detail?.company?.id === adjustTarget.id) {
        openDetail(adjustTarget);
      }
    } catch (err) {
      toastError(err);
    } finally {
      setAdjusting(false);
    }
  };

  const renderCompanies = () => (
    <Paper className={classes.listPaper}>
      <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" style={{ gap: 12, marginBottom: 12 }}>
        <TextField
          size="small"
          variant="outlined"
          placeholder="Buscar empresa por nome ou e-mail"
          value={companySearch}
          onChange={event => setCompanySearch(event.target.value)}
          style={{ minWidth: 320 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            )
          }}
        />
        <Typography variant="body2" color="textSecondary">
          {companies.length} empresa(s) · saldo comprado total:{" "}
          {companies.reduce((sum, c) => sum + Number(c.purchasedBalance || 0), 0).toLocaleString("pt-BR")} créditos
        </Typography>
      </Box>
      {companiesLoading && !companies.length ? (
        <Box display="flex" justifyContent="center" padding={4}>
          <CircularProgress />
        </Box>
      ) : !companies.length ? (
        <Typography className={classes.emptyState}>Nenhuma empresa encontrada.</Typography>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Empresa</TableCell>
              <TableCell>Plano</TableCell>
              <TableCell align="center">Cota diária</TableCell>
              <TableCell align="center">Usado hoje</TableCell>
              <TableCell align="center">Saldo comprado</TableCell>
              <TableCell align="center">Comprado (total)</TableCell>
              <TableCell align="center">Usado 30d / total</TableCell>
              <TableCell align="center">Último uso</TableCell>
              <TableCell align="center">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {companies.map(company => (
              <TableRow key={company.id} hover>
                <TableCell>
                  <Typography style={{ fontWeight: 600 }}>{company.name}</Typography>
                  <Typography variant="caption" color="textSecondary">
                    {company.email || "sem e-mail"} · {company.status ? "ativa" : "inativa"} · vence {formatDate(company.dueDate)}
                  </Typography>
                </TableCell>
                <TableCell>{company.plan?.name || <span style={{ color: "#b91c1c" }}>sem plano</span>}</TableCell>
                <TableCell align="center">{company.unlimited ? "Ilimitada" : company.dailyQuota}</TableCell>
                <TableCell align="center">
                  {company.usedToday}
                  {!company.unlimited && (
                    <Typography variant="caption" color="textSecondary" display="block">
                      restam {company.dailyRemaining}
                    </Typography>
                  )}
                </TableCell>
                <TableCell align="center">
                  <Chip
                    size="small"
                    label={company.purchasedBalance}
                    style={{ backgroundColor: company.purchasedBalance > 0 ? "#dcfce7" : "#f1f5f9", fontWeight: 700 }}
                  />
                </TableCell>
                <TableCell align="center">
                  {company.purchasedTotal}
                  <Typography variant="caption" color="textSecondary" display="block">
                    {company.purchasesCount} compra(s) · {formatCurrency(company.purchasedValue)}
                    {company.adjustmentsTotal ? ` · ajustes ${company.adjustmentsTotal > 0 ? "+" : ""}${company.adjustmentsTotal}` : ""}
                  </Typography>
                </TableCell>
                <TableCell align="center">
                  {company.used30d} / {company.usedTotal}
                  <Typography variant="caption" color="textSecondary" display="block">
                    {company.actions30d} ação(ões) em 30d
                  </Typography>
                </TableCell>
                <TableCell align="center">{formatDateTime(company.lastUsageAt)}</TableCell>
                <TableCell align="center">
                  <Tooltip title="Detalhes e histórico">
                    <IconButton size="small" onClick={() => openDetail(company)}>
                      <VisibilityIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Ajustar créditos (bônus, correção)">
                    <IconButton size="small" onClick={() => openAdjust(company)}>
                      <TuneIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Paper>
  );
  const [packages, setPackages] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [gateways, setGateways] = useState([]);
  const [autoProvider, setAutoProvider] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [packagesRes, purchasesRes, gatewaysRes] = await Promise.all([
        api.get("/ai-credit-store/admin/packages"),
        api.get("/ai-credit-store/purchases", { params: { all: "1" } }),
        api.get("/ai-credit-store/admin/gateways")
      ]);
      setPackages(Array.isArray(packagesRes.data) ? packagesRes.data : []);
      setPurchases(Array.isArray(purchasesRes.data) ? purchasesRes.data : []);
      setGateways(Array.isArray(gatewaysRes.data?.gateways) ? gatewaysRes.data.gateways : []);
      setAutoProvider(gatewaysRes.data?.autoProvider || null);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = pkg => {
    setEditing(pkg);
    setForm({
      name: pkg.name || "",
      description: pkg.description || "",
      credits: pkg.credits || "",
      price: pkg.price || "",
      active: Boolean(pkg.active),
      highlight: Boolean(pkg.highlight),
      sortOrder: pkg.sortOrder || 0,
      paymentProvider: pkg.paymentProvider || "auto"
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    const credits = parseCreditsInput(form.credits);
    const price = parsePriceInput(form.price);
    if (!form.name.trim() || credits <= 0 || price <= 0) {
      toast.info("Preencha nome, créditos (número inteiro, ex.: 1500) e preço (ex.: 49,90).");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        credits,
        price,
        sortOrder: Number(form.sortOrder) || 0
      };
      if (editing) {
        await api.put(`/ai-credit-store/admin/packages/${editing.id}`, payload);
        toast.success("Pacote atualizado.");
      } else {
        await api.post("/ai-credit-store/admin/packages", payload);
        toast.success("Pacote criado.");
      }
      setDialogOpen(false);
      await loadData();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async pkg => {
    if (!window.confirm(`Remover o pacote "${pkg.name}"?`)) return;
    try {
      await api.delete(`/ai-credit-store/admin/packages/${pkg.id}`);
      toast.success("Pacote removido.");
      await loadData();
    } catch (err) {
      toastError(err);
    }
  };

  return (
    <Box className={classes.root}>
      <Box className={classes.header}>
        <Box>
          <Typography variant="h5" style={{ fontWeight: 700 }}>
            Loja de Créditos de IA
          </Typography>
          <Typography variant="body2" color="textSecondary">
            Cadastre pacotes de créditos e acompanhe as vendas de todas as empresas.
          </Typography>
        </Box>
        <Box display="flex" style={{ gap: 8 }}>
          <Tooltip title="Atualizar">
            <IconButton onClick={loadData}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
          <Button variant="contained" color="primary" startIcon={<AddIcon />} onClick={openCreate}>
            Novo pacote
          </Button>
        </Box>
      </Box>

      <Tabs
        value={tab}
        onChange={(event, value) => setTab(value)}
        indicatorColor="primary"
        textColor="primary"
      >
        <Tab label={`Pacotes (${packages.length})`} />
        <Tab label={`Vendas (${purchases.length})`} />
        <Tab label={`Empresas (${companies.length})`} />
      </Tabs>

      {loading ? (
        <Box display="flex" justifyContent="center" padding={4}>
          <CircularProgress />
        </Box>
      ) : tab === 0 ? (
        <Paper className={classes.listPaper}>
          {!packages.length ? (
            <Typography className={classes.emptyState}>
              Nenhum pacote cadastrado. Clique em "Novo pacote".
            </Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Nome</TableCell>
                  <TableCell align="center">Créditos</TableCell>
                  <TableCell align="right">Preço</TableCell>
                  <TableCell align="center">Gateway</TableCell>
                  <TableCell align="center">Destaque</TableCell>
                  <TableCell align="center">Status</TableCell>
                  <TableCell align="center">Ações</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {packages.map(pkg => (
                  <TableRow key={pkg.id}>
                    <TableCell>
                      <Typography style={{ fontWeight: 600 }}>{pkg.name}</Typography>
                      {pkg.description && (
                        <Typography variant="caption" color="textSecondary">
                          {pkg.description}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="center">{pkg.credits}</TableCell>
                    <TableCell align="right">{formatCurrency(pkg.price)}</TableCell>
                    <TableCell align="center">
                      {(() => {
                        const key = pkg.paymentProvider || "auto";
                        const effective = key === "auto" ? autoProvider : key;
                        const gw = gateways.find(g => g.key === effective);
                        const ready = Boolean(gw?.configured);
                        return (
                          <Chip
                            size="small"
                            label={
                              key === "auto"
                                ? `Automático${effective ? ` (${providerLabel(effective, gateways)})` : ""}`
                                : providerLabel(key, gateways)
                            }
                            style={
                              ready
                                ? { backgroundColor: "#e0f2fe", color: "#0369a1" }
                                : { backgroundColor: "#fee2e2", color: "#b91c1c" }
                            }
                            title={ready ? "Gateway configurado" : "Gateway não configurado"}
                          />
                        );
                      })()}
                    </TableCell>
                    <TableCell align="center">{pkg.highlight ? "⭐" : "-"}</TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={pkg.active ? "Ativo" : "Inativo"}
                        style={
                          pkg.active
                            ? { backgroundColor: "#10b981", color: "#fff" }
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell align="center">
                      <IconButton size="small" onClick={() => openEdit(pkg)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" onClick={() => handleDelete(pkg)}>
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Paper>
      ) : tab === 1 ? (
        <Paper className={classes.listPaper}>
          {!purchases.length ? (
            <Typography className={classes.emptyState}>Nenhuma venda registrada.</Typography>
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Data</TableCell>
                  <TableCell>Empresa</TableCell>
                  <TableCell>Pacote</TableCell>
                  <TableCell align="center">Créditos</TableCell>
                  <TableCell align="right">Valor</TableCell>
                  <TableCell align="center">Gateway</TableCell>
                  <TableCell align="center">Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {purchases.map(purchase => (
                  <TableRow key={purchase.id}>
                    <TableCell>{new Date(purchase.createdAt).toLocaleString("pt-BR")}</TableCell>
                    <TableCell>{purchase.company?.name || purchase.companyId}</TableCell>
                    <TableCell>{purchase.package?.name || "-"}</TableCell>
                    <TableCell align="center">{purchase.credits}</TableCell>
                    <TableCell align="right">{formatCurrency(purchase.value)}</TableCell>
                    <TableCell align="center">{purchase.provider || "-"}</TableCell>
                    <TableCell align="center">
                      <Chip
                        size="small"
                        label={statusLabel[purchase.status] || purchase.status}
                        style={
                          purchase.status === "paid"
                            ? { backgroundColor: "#10b981", color: "#fff" }
                            : undefined
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Paper>
      ) : (
        renderCompanies()
      )}

      {!loading && tab === 0 && (
        <Paper className={classes.listPaper}>
          <Typography variant="h6" style={{ fontWeight: 700, marginBottom: 4 }}>
            Gateways de pagamento do sistema
          </Typography>
          <Typography variant="body2" color="textSecondary" style={{ marginBottom: 12 }}>
            As credenciais são as mesmas da assinatura (Configurações do superadmin). Cadastre a URL
            do webhook no painel de cada gateway para os créditos entrarem automaticamente.
          </Typography>
          <Grid container spacing={2}>
            {gateways.map(gw => (
              <Grid item xs={12} sm={6} md={4} key={gw.key}>
                <Box
                  style={{
                    border: `1px solid ${gw.configured ? "#bbf7d0" : "#fecaca"}`,
                    borderRadius: 12,
                    padding: 12,
                    height: "100%"
                  }}
                >
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <Typography style={{ fontWeight: 600 }}>{gw.label}</Typography>
                    <Chip
                      size="small"
                      label={gw.configured ? "Configurado" : "Não configurado"}
                      style={
                        gw.configured
                          ? { backgroundColor: "#10b981", color: "#fff" }
                          : { backgroundColor: "#ef4444", color: "#fff" }
                      }
                    />
                  </Box>
                  <Typography variant="caption" color="textSecondary" display="block">
                    {gw.methods}
                  </Typography>
                  {!gw.configured && gw.missing?.length > 0 && (
                    <Typography variant="caption" style={{ color: "#b91c1c" }} display="block">
                      Falta: {gw.missing.join(", ")}
                    </Typography>
                  )}
                  {gw.webhookUrl && (
                    <Typography
                      variant="caption"
                      color="textSecondary"
                      display="block"
                      style={{ wordBreak: "break-all", marginTop: 4 }}
                    >
                      Webhook: {gw.webhookUrl}
                    </Typography>
                  )}
                </Box>
              </Grid>
            ))}
          </Grid>
        </Paper>
      )}

      <Dialog open={Boolean(adjustTarget)} onClose={() => !adjusting && setAdjustTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Ajustar créditos · {adjustTarget?.name}</DialogTitle>
        <DialogContent style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Typography variant="body2" color="textSecondary">
            Saldo comprado atual: <strong>{adjustTarget?.purchasedBalance ?? 0}</strong> crédito(s). O ajuste altera só o saldo
            comprado (não expira e é usado depois da cota diária do plano).
          </Typography>
          <FormControl variant="outlined" size="small" fullWidth>
            <InputLabel id="adjust-type-label">Tipo de ajuste</InputLabel>
            <Select
              labelId="adjust-type-label"
              label="Tipo de ajuste"
              value={adjustForm.type}
              onChange={event => setAdjustForm({ ...adjustForm, type: event.target.value })}
            >
              {ADJUST_TYPES.map(option => (
                <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label={adjustForm.type === "set" ? "Novo saldo" : "Quantidade de créditos"}
            variant="outlined"
            size="small"
            fullWidth
            placeholder="Ex.: 100"
            inputProps={{ inputMode: "numeric" }}
            value={adjustForm.credits}
            onChange={event => setAdjustForm({ ...adjustForm, credits: event.target.value.replace(/[^\d.]/g, "") })}
            helperText={adjustPreview !== null && adjustForm.credits ? `Saldo após o ajuste: ${adjustPreview}` : " "}
            error={adjustPreview !== null && adjustPreview < 0}
          />
          <TextField
            label="Motivo (obrigatório, fica no histórico)"
            variant="outlined"
            size="small"
            fullWidth
            multiline
            minRows={2}
            placeholder="Ex.: bônus de boas-vindas, compensação por instabilidade..."
            value={adjustForm.reason}
            onChange={event => setAdjustForm({ ...adjustForm, reason: event.target.value })}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAdjustTarget(null)} disabled={adjusting}>Cancelar</Button>
          <Button variant="contained" color="primary" onClick={handleAdjust} disabled={adjusting}>
            {adjusting ? <CircularProgress size={18} /> : "Aplicar ajuste"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} maxWidth="md" fullWidth>
        <DialogTitle>Créditos de IA · {detail?.company?.name}</DialogTitle>
        <DialogContent style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {detailLoading || !detail?.creditInfo ? (
            <Box display="flex" justifyContent="center" padding={4}>
              <CircularProgress />
            </Box>
          ) : (
            <>
              <Grid container spacing={2}>
                {[
                  { label: "Plano", value: detail.plan?.name || "sem plano" },
                  { label: "Cota diária", value: detail.creditInfo.allowed === 0 ? "Ilimitada" : detail.creditInfo.allowed },
                  { label: "Usado hoje", value: detail.usedToday },
                  { label: "Saldo comprado", value: detail.creditInfo.purchased },
                  { label: "Disponível agora", value: detail.creditInfo.allowed === 0 ? "Ilimitado" : detail.creditInfo.remaining },
                  { label: "Vencimento do plano", value: formatDate(detail.company?.dueDate) }
                ].map(item => (
                  <Grid item xs={6} sm={4} md={2} key={item.label}>
                    <Box style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 10 }}>
                      <Typography variant="caption" color="textSecondary">{item.label}</Typography>
                      <Typography style={{ fontWeight: 700 }}>{item.value}</Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>

              <Box>
                <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Uso por recurso (últimos 30 dias)</Typography>
                {!detail.usageByType?.length ? (
                  <Typography variant="body2" color="textSecondary">Sem uso de IA no período.</Typography>
                ) : (
                  <Box display="flex" flexWrap="wrap" style={{ gap: 8, marginTop: 6 }}>
                    {detail.usageByType.map(row => (
                      <Chip
                        key={row.requestType}
                        size="small"
                        label={`${REQUEST_TYPE_LABELS[row.requestType] || row.requestType}: ${row.credits} crédito(s) · ${row.count} ação(ões)`}
                      />
                    ))}
                  </Box>
                )}
              </Box>

              <Divider />
              <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Compras de pacotes</Typography>
              {!detail.purchases?.length ? (
                <Typography variant="body2" color="textSecondary">Nenhuma compra registrada.</Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Data</TableCell>
                      <TableCell>Pacote</TableCell>
                      <TableCell align="center">Créditos</TableCell>
                      <TableCell align="right">Valor</TableCell>
                      <TableCell align="center">Gateway</TableCell>
                      <TableCell align="center">Status</TableCell>
                      <TableCell align="center">Pago em</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {detail.purchases.map(purchase => (
                      <TableRow key={purchase.id}>
                        <TableCell>{formatDateTime(purchase.createdAt)}</TableCell>
                        <TableCell>{purchase.package?.name || "-"}</TableCell>
                        <TableCell align="center">{purchase.credits}</TableCell>
                        <TableCell align="right">{formatCurrency(purchase.value)}</TableCell>
                        <TableCell align="center">{purchase.provider || "-"}</TableCell>
                        <TableCell align="center">
                          <Chip
                            size="small"
                            label={statusLabel[purchase.status] || purchase.status}
                            style={purchase.status === "paid" ? { backgroundColor: "#10b981", color: "#fff" } : undefined}
                          />
                        </TableCell>
                        <TableCell align="center">{formatDateTime(purchase.paidAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}

              <Divider />
              <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Ajustes manuais</Typography>
              {!detail.adjustments?.length ? (
                <Typography variant="body2" color="textSecondary">Nenhum ajuste manual.</Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Data</TableCell>
                      <TableCell>Por</TableCell>
                      <TableCell align="center">Ajuste</TableCell>
                      <TableCell align="center">Saldo antes → depois</TableCell>
                      <TableCell>Motivo</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {detail.adjustments.map(adj => (
                      <TableRow key={adj.id}>
                        <TableCell>{formatDateTime(adj.createdAt)}</TableCell>
                        <TableCell>{adj.user?.name || "-"}</TableCell>
                        <TableCell align="center" style={{ fontWeight: 700, color: adj.delta >= 0 ? "#15803d" : "#b91c1c" }}>
                          {adj.delta >= 0 ? "+" : ""}{adj.delta}
                        </TableCell>
                        <TableCell align="center">{adj.balanceBefore} → {adj.balanceAfter}</TableCell>
                        <TableCell>{adj.reason}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}

              <Divider />
              <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Faturas da assinatura (últimas)</Typography>
              {!detail.invoices?.length ? (
                <Typography variant="body2" color="textSecondary">Nenhuma fatura.</Typography>
              ) : (
                <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}>
                  {detail.invoices.map(inv => (
                    <Chip
                      key={inv.id}
                      size="small"
                      label={`${formatDate(inv.dueDate)} · ${formatCurrency(inv.value)} · ${inv.status === "paid" ? "paga" : inv.status === "cancelled" ? "cancelada" : "em aberto"}`}
                      style={inv.status === "paid" ? { backgroundColor: "#dcfce7" } : inv.status === "open" ? { backgroundColor: "#fee2e2" } : undefined}
                    />
                  ))}
                </Box>
              )}
            </>
          )}
        </DialogContent>
        <DialogActions>
          {detail?.company && (
            <Button onClick={() => openAdjust(companies.find(c => c.id === detail.company.id) || { ...detail.company, purchasedBalance: detail.creditInfo?.purchased })} startIcon={<TuneIcon />}>
              Ajustar créditos
            </Button>
          )}
          <Button onClick={() => setDetail(null)} color="primary" variant="contained">Fechar</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editing ? "Editar pacote" : "Novo pacote de créditos"}</DialogTitle>
        <DialogContent style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <TextField
            label="Nome do pacote"
            variant="outlined"
            size="small"
            fullWidth
            value={form.name}
            onChange={event => setForm({ ...form, name: event.target.value })}
          />
          <TextField
            label="Descrição (opcional)"
            variant="outlined"
            size="small"
            fullWidth
            multiline
            minRows={2}
            value={form.description}
            onChange={event => setForm({ ...form, description: event.target.value })}
          />
          <Box display="flex" style={{ gap: 16 }}>
            <TextField
              label="Créditos"
              variant="outlined"
              size="small"
              fullWidth
              placeholder="Ex.: 1500"
              inputProps={{ inputMode: "numeric" }}
              value={form.credits}
              onChange={event => setForm({ ...form, credits: event.target.value.replace(/[^\d.]/g, "") })}
              helperText={
                form.credits && parseCreditsInput(form.credits) !== Number(form.credits)
                  ? `Será salvo como ${parseCreditsInput(form.credits).toLocaleString("pt-BR")} créditos`
                  : "Número inteiro de créditos"
              }
            />
            <TextField
              label="Preço (R$)"
              variant="outlined"
              size="small"
              fullWidth
              placeholder="Ex.: 49,90"
              inputProps={{ inputMode: "decimal" }}
              value={form.price}
              onChange={event => setForm({ ...form, price: event.target.value })}
              helperText={form.price ? formatCurrency(parsePriceInput(form.price)) : "Use vírgula para centavos"}
            />
            <TextField
              label="Ordem"
              variant="outlined"
              size="small"
              type="number"
              fullWidth
              value={form.sortOrder}
              onChange={event => setForm({ ...form, sortOrder: event.target.value })}
            />
          </Box>
          <FormControl variant="outlined" size="small" fullWidth>
            <InputLabel id="ai-credit-package-gateway-label">Gateway de pagamento</InputLabel>
            <Select
              labelId="ai-credit-package-gateway-label"
              label="Gateway de pagamento"
              value={form.paymentProvider || "auto"}
              onChange={event => setForm({ ...form, paymentProvider: event.target.value })}
            >
              <MenuItem value="auto">
                Automático{autoProvider ? ` (hoje: ${providerLabel(autoProvider, gateways)})` : " (nenhum configurado)"}
              </MenuItem>
              {gateways.map(gw => (
                <MenuItem key={gw.key} value={gw.key}>
                  {gw.label} · {gw.methods}
                  {gw.configured ? "" : " · não configurado"}
                </MenuItem>
              ))}
            </Select>
            <FormHelperText>
              {(() => {
                const key = form.paymentProvider || "auto";
                if (key === "auto") return "Usa o primeiro gateway configurado nas Configurações do superadmin.";
                const gw = gateways.find(g => g.key === key);
                if (!gw) return "";
                return gw.configured
                  ? `O cliente paga por ${gw.methods.toLowerCase()} no ${gw.label}.`
                  : `Atenção: falta configurar ${gw.missing.join(", ")}. O cliente não conseguirá comprar este pacote.`;
              })()}
            </FormHelperText>
          </FormControl>
          <Box display="flex" style={{ gap: 16 }}>
            <FormControlLabel
              control={
                <Switch
                  checked={form.active}
                  onChange={event => setForm({ ...form, active: event.target.checked })}
                  color="primary"
                />
              }
              label="Ativo"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={form.highlight}
                  onChange={event => setForm({ ...form, highlight: event.target.checked })}
                  color="primary"
                />
              }
              label="Destaque (mais vendido)"
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancelar</Button>
          <Button variant="contained" color="primary" onClick={handleSave} disabled={saving}>
            {saving ? <CircularProgress size={18} /> : "Salvar"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AiCreditStoreAdmin;
