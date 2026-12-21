import React, { useState, useEffect, useContext } from "react";
import {
  makeStyles,
  Paper,
  Grid,
  TextField,
  Card,
  Typography,
  CardContent,
  CardActions,
  IconButton,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Box,
  Divider,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  Button,
  Tabs,
  Tab
} from "@material-ui/core";
import { Formik, Form, Field } from "formik";
import ButtonWithSpinner from "../ButtonWithSpinner";
import ConfirmationModal from "../ConfirmationModal";

import EditIcon from "@material-ui/icons/Edit";

import { toast } from "react-toastify";
import usePlans from "../../hooks/usePlans";
import api from "../../services/api";
import { i18n } from "../../translate/i18n";
import SaveIcon from "@mui/icons-material/Save";
import CancelIcon from "@mui/icons-material/Cancel";
import DeleteIcon from "@mui/icons-material/Delete";
import { AuthContext } from "../../context/Auth/AuthContext";
import PlansManagerList from "./PlansManagerList";
import SaasBillingPanel from "./SaasBillingPanel";
const useStyles = makeStyles(theme => ({
  pageWrapper: {
    display: "flex",
    flexDirection: "column",
    gap: theme.spacing(3),
    width: "100%",
  },
  modalContent: {
    padding: theme.spacing(2),
    backgroundColor: "#f9fafb",
  },
  formSection: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: theme.spacing(3),
    boxShadow: "0 10px 25px rgba(15, 23, 42, 0.08)",
  },
  fieldGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: theme.spacing(2),
    marginTop: theme.spacing(2),
  },
  actionBar: {
    display: "flex",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: theme.spacing(1),
    marginTop: theme.spacing(3),
  },
  smallButton: {
    borderRadius: 10,
    minWidth: 110,
    padding: theme.spacing(1, 2.5),
    fontSize: "0.85rem",
  },
  sectionPaper: {
    borderRadius: 16,
    padding: theme.spacing(3),
    background:
      "linear-gradient(135deg, rgba(243,246,255,0.9), rgba(255,255,255,0.95))",
    boxShadow: "0 20px 45px rgba(15, 23, 42, 0.08)",
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing(2),
    marginBottom: theme.spacing(2),
  },
  helperText: {
    color: "#6b7280",
    fontSize: "0.9rem",
  },
  fullWidth: {
    width: "100%",
  },
  buttonContainer: {
    textAlign: "right",
    padding: theme.spacing(1),
  },
  planCard: {
    position: "relative",
    borderRadius: 18,
    backgroundColor: "#fff",
    boxShadow: "0 18px 40px rgba(15,23,42,0.12)",
    overflow: "hidden",
  },
  planCardHeader: {
    width: "100%",
    height: 6,
    background:
      "linear-gradient(90deg, rgba(63,131,248,1) 0%, rgba(14,116,144,1) 100%)",
  },
  planCardContent: {
    padding: theme.spacing(3),
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: theme.spacing(1),
  },
  amountTag: {
    fontSize: "2rem",
    fontWeight: 700,
    color: "#1f2937",
  },
  statText: {
    color: "#475467",
    fontSize: "0.95rem",
  },
  chip: {
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
}));

const RECURRENCE_OPTIONS = [
  { value: "MENSAL", label: "Mensal" },
  { value: "TRIMESTRAL", label: "Trimestral" },
  { value: "SEMESTRAL", label: "Semestral" },
  { value: "ANUAL", label: "Anual" },
  { value: "ILIMITADO", label: "Ilimitado" },
];

const defaultPlanValues = {
    name: '',
    users: 0,
    connections: 0,
    queues: 0,
    amount: 0,
    firstMonthAmount: "",
    useWhatsapp: true,
    useFacebook: true,
    useInstagram: true,
    useCampaigns: true,
    useSchedules: true,
    useInternalChat: true,
    useExternalApi: true,
    useKanban: true,
    useOpenAi: true,
    aiEnabled: true,
    aiAgentEnabled: true,
    aiExternalAgentEnabled: true,
    useIntegrations: true,
    notifica_mehub: false,
    whatsapp_whatsmeow: false,
    whatsapp_whaleys: false,
    email: false,
    gestor_financas: false,
    gestor_financeiro_ia: false,
    useMeetings: false,
    useFirecrawl: false,
    usePropostas: false,
    useFollowUps: false,
    useWebphone: false,
    useCopiloto: false,
    useApiCanais: false,
    useWhatsmeowVoip: false,
    useAgentComputer: false,
    recurrence: "MENSAL",
        paymentProvider: "auto",
    isPublic: true,
    aiCredits: 0,
    aiDailyCredits: 0
};

export function PlanManagerForm(props) {
    const { onSubmit, onDelete, onCancel, initialValue, loading } = props;
    const classes = useStyles()

    const [record, setRecord] = useState(defaultPlanValues);
    const [gateways, setGateways] = useState([]);
    const [autoProvider, setAutoProvider] = useState(null);

    // Gateways do sistema (superadmin) para a escolha do gateway do plano.
    useEffect(() => {
        let active = true;
        api.get("/saas-billing/gateways")
            .then(({ data }) => {
                if (!active) return;
                setGateways(Array.isArray(data?.gateways) ? data.gateways : []);
                setAutoProvider(data?.autoProvider || null);
            })
            .catch(() => {
                if (active) setGateways([]);
            });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        setRecord(prev => ({
            ...prev,
            ...defaultPlanValues,
            ...(initialValue || {})
        }));
    }, [initialValue]);

    const handleSubmit = async (data) => onSubmit(data);

    return (
        <Formik
            enableReinitialize
            className={classes.fullWidth}
            initialValues={record}
            onSubmit={handleSubmit}
        >
            {() => (
                <Form className={classes.fullWidth}>
                    <Box className={classes.formSection}>
                      <Box display="flex" alignItems="baseline" justifyContent="space-between">
                        <div>
                          <Typography variant="h6">Informações principais</Typography>
                          <Typography className={classes.helperText}>
                            Defina limites, valores e recorrência do plano.
                          </Typography>
                        </div>
                      </Box>
                      <div className={classes.fieldGrid}>
  {/* Nome */}
  <Box>
    <Field
      as={TextField}
      label={i18n.t("Nome do Plano")}
      name="name"
      variant="outlined"
      size="small"
      fullWidth
      InputLabelProps={{ style: { fontWeight: "bold" } }}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    />
  </Box>

  {/* Público */}
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel
        htmlFor="status-selection"
        style={{ fontWeight: "bold" }}
      >
        {i18n.t("plans.form.public")}
      </InputLabel>
      <Field as={Select} id="status-selection" name="isPublic" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  {/* Usuários */}
  <Box>
    <Field
      as={TextField}
      label={i18n.t("plans.form.users")}
      name="users"
      variant="outlined"
      size="small"
      type="number"
      fullWidth
      InputLabelProps={{ style: { fontWeight: "bold" } }}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    />
  </Box>

  {/* Conexões */}
  <Box>
    <Field
      as={TextField}
      label={i18n.t("plans.form.connections")}
      name="connections"
      variant="outlined"
      size="small"
      type="number"
      fullWidth
      InputLabelProps={{ style: { fontWeight: "bold" } }}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    />
  </Box>

  {/* Filas */}
  <Box>
    <Field
      as={TextField}
      label="Filas"
      name="queues"
      variant="outlined"
      size="small"
      type="number"
      fullWidth
      InputLabelProps={{ style: { fontWeight: "bold" } }}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    />
  </Box>

  {/* Valor */}
  <Box>
    <Field
      as={TextField}
      label="Valor"
      name="amount"
      variant="outlined"
      size="small"
      type="text"
      fullWidth
      InputLabelProps={{ style: { fontWeight: "bold" } }}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
        fontWeight: "bold",
      }}
    />
  </Box>

  <Box>
    <Field as={TextField} label="Valor promocional do primeiro mês" name="firstMonthAmount"
      variant="outlined" size="small" fullWidth
      helperText="Opcional. Apenas novos cadastros em planos mensais. Valor positivo menor que o preço normal; os próximos meses usam o preço cheio." />
  </Box>

  {/* Recorrência */}
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="recurrence-selection" style={{ fontWeight: "bold" }}>
        Recorrência
      </InputLabel>
      <Field as={Select} id="recurrence-selection" name="recurrence" label="Recorrência">
        {RECURRENCE_OPTIONS.map(option => (
          <MenuItem key={option.value} value={option.value}>
            {option.label}
          </MenuItem>
        ))}
      </Field>
    </FormControl>
  </Box>

  {/* Gateway de pagamento das faturas deste plano */}
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="payment-provider-selection" style={{ fontWeight: "bold" }}>
        Gateway de pagamento
      </InputLabel>
      <Field as={Select} id="payment-provider-selection" name="paymentProvider" label="Gateway de pagamento">
        <MenuItem value="auto">
          Automático{autoProvider ? ` (hoje: ${(gateways.find(g => g.key === autoProvider) || {}).label || autoProvider})` : ""}
        </MenuItem>
        {gateways.map(gw => (
          <MenuItem key={gw.key} value={gw.key}>
            {gw.label} · {gw.methods}{gw.configured ? "" : " · não configurado"}
          </MenuItem>
        ))}
      </Field>
    </FormControl>
    <Typography variant="caption" color="textSecondary" style={{ display: "block", marginTop: 4 }}>
      Gateway usado nas faturas da assinatura deste plano. Troque aqui para fazer contingência entre provedores.
    </Typography>
  </Box>

  {/* Facebook */}
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel
        htmlFor="facebook-selection"
        style={{ fontWeight: "bold" }}
      >
        Facebook
      </InputLabel>
      <Field as={Select} id="facebook-selection" name="useFacebook" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  {/* Instagram */}
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel
        htmlFor="instagram-selection"
        style={{ fontWeight: "bold" }}
      >
        Instagram
      </InputLabel>
      <Field as={Select} id="instagram-selection" name="useInstagram" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  {/* Créditos IA */}
  <Box>
    <Field
      as={TextField}
      label="Créditos de IA / dia"
      name="aiDailyCredits"
      variant="outlined"
      size="small"
      type="number"
      fullWidth
      InputLabelProps={{ style: { fontWeight: "bold" } }}
      inputProps={{ min: 0 }}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
      helperText="0 = ilimitado"
    />
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="ai-enabled-selection" style={{ fontWeight: "bold" }}>
        Módulo IA
      </InputLabel>
      <Field as={Select} id="ai-enabled-selection" name="aiEnabled" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="ai-agent-enabled-selection" style={{ fontWeight: "bold" }}>
        Agente Interno
      </InputLabel>
      <Field as={Select} id="ai-agent-enabled-selection" name="aiAgentEnabled" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="ai-external-agent-enabled-selection" style={{ fontWeight: "bold" }}>
        Agente Externo N8N
      </InputLabel>
      <Field as={Select} id="ai-external-agent-enabled-selection" name="aiExternalAgentEnabled" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="notifica-mehub-selection" style={{ fontWeight: "bold" }}>
        Notifica MeHub
      </InputLabel>
      <Field as={Select} id="notifica-mehub-selection" name="notifica_mehub" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="whatsapp-whatsmeow-selection" style={{ fontWeight: "bold", display: "none" }}>
        WhatsMeow
      </InputLabel>
      <Field as={Select} id="whatsapp-whatsmeow-selection" name="whatsapp_whatsmeow" margin="dense" style={{ display: "none" }}>
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="email-selection" style={{ fontWeight: "bold" }}>
        E-mail
      </InputLabel>
      <Field as={Select} id="email-selection" name="email" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="gestor-financeiro-ia-selection" style={{ fontWeight: "bold" }}>
        Gestor Financeiro IA
      </InputLabel>
      <Field as={Select} id="gestor-financeiro-ia-selection" name="gestor_financeiro_ia" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-meetings-selection" style={{ fontWeight: "bold" }}>
        Reuniões Gravadas
      </InputLabel>
      <Field as={Select} id="use-meetings-selection" name="useMeetings" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>

  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-firecrawl-selection" style={{ fontWeight: "bold" }}>
        Buscar Leads Internet
      </InputLabel>
      <Field as={Select} id="use-firecrawl-selection" name="useFirecrawl" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-propostas-selection" style={{ fontWeight: "bold" }}>
        Módulo Propostas
      </InputLabel>
      <Field as={Select} id="use-propostas-selection" name="usePropostas" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-follow-ups-selection" style={{ fontWeight: "bold" }}>
        Módulo Follow-ups
      </InputLabel>
      <Field as={Select} id="use-follow-ups-selection" name="useFollowUps" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-webphone-selection" style={{ fontWeight: "bold" }}>
        Webphone SIP
      </InputLabel>
      <Field as={Select} id="use-webphone-selection" name="useWebphone" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-copiloto-selection" style={{ fontWeight: "bold" }}>
        Copiloto IA
      </InputLabel>
      <Field as={Select} id="use-copiloto-selection" name="useCopiloto" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-api-canais-selection" style={{ fontWeight: "bold" }}>
        API Canais
      </InputLabel>
      <Field as={Select} id="use-api-canais-selection" name="useApiCanais" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-whatsmeow-voip-selection" style={{ fontWeight: "bold" }}>
        WhatsApp e Ligações (Wacalls)
      </InputLabel>
      <Field as={Select} id="use-whatsmeow-voip-selection" name="useWhatsmeowVoip" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
  <Box>
    <FormControl
      variant="outlined"
      size="small"
      fullWidth
      style={{
        backgroundColor: "#ffffff",
        borderRadius: "8px",
      }}
    >
      <InputLabel htmlFor="use-agent-computer-selection" style={{ fontWeight: "bold" }}>
        Computador do Agente
      </InputLabel>
      <Field as={Select} id="use-agent-computer-selection" name="useAgentComputer" margin="dense">
        <MenuItem value={true}>Sim</MenuItem>
        <MenuItem value={false}>Não</MenuItem>
      </Field>
    </FormControl>
  </Box>
</div>

<Divider />

<Box className={classes.actionBar}>
  <ButtonWithSpinner
    startIcon={<CancelIcon />}
    className={classes.smallButton}
    loading={loading}
    onClick={() => onCancel()}
    variant="contained"
    style={{
      color: "#4c1d95",
      backgroundColor: "#ede9fe",
      boxShadow: "none",
    }}
  >
    {i18n.t("plans.form.clear")}
  </ButtonWithSpinner>

  {record.id !== undefined && (
    <ButtonWithSpinner
      startIcon={<DeleteIcon />}
      className={classes.smallButton}
      loading={loading}
      onClick={() => onDelete(record)}
      variant="contained"
      style={{
        color: "#b91c1c",
        backgroundColor: "#fee2e2",
        boxShadow: "none",
      }}
    >
      {i18n.t("plans.form.delete")}
    </ButtonWithSpinner>
  )}

  <ButtonWithSpinner
    startIcon={<SaveIcon />}
    className={classes.smallButton}
    loading={loading}
    type="submit"
    variant="contained"
    style={{
      color: "#0f172a",
      backgroundColor: "#bae6fd",
      boxShadow: "none",
    }}
  >
    {i18n.t("plans.form.save")}
  </ButtonWithSpinner>
</Box>
</Box>
                </Form>
            )}
        </Formik>
    )
}

export function PlansManagerGrid(props) {
    const { records, onSelect } = props
    const classes = useStyles()

    const renderWhatsapp = (row) => {
        return row.useWhatsapp === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderFacebook = (row) => {
        return row.useFacebook === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderInstagram = (row) => {
        return row.useInstagram === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderCampaigns = (row) => {
        return row.useCampaigns === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderSchedules = (row) => {
        return row.useSchedules === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderInternalChat = (row) => {
        return row.useInternalChat === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderExternalApi = (row) => {
        return row.useExternalApi === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderKanban = (row) => {
        return row.useKanban === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderOpenAi = (row) => {
        return row.useOpenAi === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    const renderIntegrations = (row) => {
        return row.useIntegrations === false ? `${i18n.t("plans.form.no")}` : `${i18n.t("plans.form.yes")}`;
    };

    return (
<Grid container spacing={3}>
    {records.map((row) => (
        <Grid item xs={12} sm={6} md={4} lg={3} key={row.id}>
            <Card
                style={{
                    backgroundColor: "#ffffff",
                    boxShadow: "0 4px 6px rgba(0, 0, 0, 0.1)",
                    borderRadius: "10px",
                    padding: "20px",
                    margin: "10px",
                    transition: "transform 0.2s ease-in-out",
                    cursor: "pointer",
                       }}
                    onMouseEnter={(e) => (e.currentTarget.style.transform = "scale(1.03)")}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = "scale(1)")}
                >
                <CardContent style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "10px" }}>
                    <Typography
                        variant="subtitle2"
                        style={{ color: "#64748b", textTransform: "uppercase", letterSpacing: 1 }}
                    >
                        {row.recurrence || "—"}
                    </Typography>
                    <Typography
                        variant="h5"
                        style={{ fontWeight: "bold", color: "#0f172a" }}
                    >
                        {row.name || "-"}
                    </Typography>
                    <Typography
                        variant="h4"
                        style={{ fontWeight: "bold", color: "#0ea5e9" }}
                    >
                        {row.amount ? row.amount.toLocaleString('pt-br', { minimumFractionDigits: 2 }) : "00,00"}
                    </Typography>
                    <Divider />
                    <Typography variant="body2" color="textSecondary">
                        {i18n.t("plans.form.users")}: <strong>{row.users || "-"}</strong>
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                        {i18n.t("plans.form.public")}: <strong>{row.isPublic ? "Sim" : "Não"}</strong>
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                        {i18n.t("plans.form.connections")}: <strong>{row.connections || "-"}</strong>
                    </Typography>
                    <Typography variant="body2" color="textSecondary">
                        Filas: <strong>{row.queues || "-"}</strong>
                    </Typography>
                </CardContent>
                <CardActions style={{ padding: "8px 16px", justifyContent: "flex-end" }}>
                    <IconButton
                        onClick={() => onSelect(row)}
                        aria-label="edit"
                        style={{
                        backgroundColor: "#3DB8FF",
                        borderRadius: "10px",
                        width: "40px",
                        height: "40px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        transition: "0.3s",
                       }}
                    >
                        <EditIcon style={{ color: "#fff" }}/>
                    </IconButton>
                </CardActions>
            </Card>
        </Grid>
    ))}
</Grid>
   )
}

export default function PlansManager() {
    const classes = useStyles()
    const { list, save, update, remove } = usePlans()
    const { user } = useContext(AuthContext);
    const isSuper = user?.super === true;
    const [tab, setTab] = useState(0);
    const [view, setView] = useState("list");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [companyFilter, setCompanyFilter] = useState(null);

    const [showConfirmDialog, setShowConfirmDialog] = useState(false)
    const [loading, setLoading] = useState(false)
    const [records, setRecords] = useState([])
    const [isModalOpen, setIsModalOpen] = useState(false)
    const [record, setRecord] = useState({
        name: '',
        users: 0,
        connections: 0,
        queues: 0,
        amount: 0,
        firstMonthAmount: "",
        useWhatsapp: true,
        useFacebook: true,
        useInstagram: true,
        useCampaigns: true,
        useSchedules: true,
        useInternalChat: true,
        useExternalApi: true,
        useKanban: true,
        useOpenAi: true,
        aiEnabled: true,
        aiAgentEnabled: true,
        aiExternalAgentEnabled: true,
        useIntegrations: true,
        notifica_mehub: false,
        whatsapp_whatsmeow: false,
        whatsapp_whaleys: false,
        email: false,
        gestor_financas: false,
        gestor_financeiro_ia: false,
        useMeetings: false,
        useFirecrawl: false,
        usePropostas: false,
        useFollowUps: false,
        useWebphone: false,
        useCopiloto: false,
        useApiCanais: false,
        useWhatsmeowVoip: false,
        useAgentComputer: false,
        recurrence: "MENSAL",
        paymentProvider: "auto",
        isPublic: true,
        aiCredits: 0,
        aiDailyCredits: 0
    })

    useEffect(() => {
        async function fetchData() {
            await loadPlans()
        }
        fetchData()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const loadPlans = async () => {
        setLoading(true)
        try {
            const planList = await list()
            setRecords(planList)
        } catch (e) {
            toast.error('Não foi possível carregar a lista de registros')
        }
        setLoading(false)
    }

    const handleSubmit = async (data) => {
        setLoading(true)
        try {
            if (data.id !== undefined) {
                await update(data)
            } else {
                await save(data)
            }
            await loadPlans()
            handleCancel()
            setIsModalOpen(false)
            toast.success('Operação realizada com sucesso!')
        } catch (e) {
            toast.error('Não foi possível realizar a operação. Verifique se já existe uma plano com o mesmo nome ou se os campos foram preenchidos corretamente')
        }
        setLoading(false)
    }

    const handleDelete = async () => {
        setLoading(true)
        try {
            await remove(record.id)
            await loadPlans()
            handleCancel()
            toast.success('Operação realizada com sucesso!')
        } catch (e) {
            toast.error('Não foi possível realizar a operação')
        }
        setLoading(false)
    }

    const handleOpenDeleteDialog = () => {
        setShowConfirmDialog(true)
    }

    const handleCancel = () => {
        setRecord({
            id: undefined,
            name: '',
            users: 0,
            connections: 0,
            queues: 0,
            amount: 0,
            firstMonthAmount: "",
            useWhatsapp: true,
            useFacebook: true,
            useInstagram: true,
            useCampaigns: true,
            useSchedules: true,
            useInternalChat: true,
            useExternalApi: true,
            useKanban: true,
            useOpenAi: true,
            aiEnabled: true,
            aiAgentEnabled: true,
            useIntegrations: true,
            notifica_mehub: false,
            whatsapp_whatsmeow: false,
            whatsapp_whaleys: false,
            email: false,
            gestor_financas: false,
            gestor_financeiro_ia: false,
            useMeetings: false,
            useFirecrawl: false,
            usePropostas: false,
            useFollowUps: false,
            useWebphone: false,
            recurrence: "MENSAL",
        paymentProvider: "auto",
            isPublic: true,
            aiCredits: 0,
            aiDailyCredits: 0
        })
    }

    const handleSelect = (data) => {

        let useWhatsapp = data.useWhatsapp === false ? false : true
        let useFacebook = data.useFacebook === false ? false : true
        let useInstagram = data.useInstagram === false ? false : true
        let useCampaigns = data.useCampaigns === false ? false : true
        let useSchedules = data.useSchedules === false ? false : true
        let useInternalChat = data.useInternalChat === false ? false : true
        let useExternalApi = data.useExternalApi === false ? false : true
        let useKanban = data.useKanban === false ? false : true
        let useOpenAi = data.useOpenAi === false ? false : true
        let aiEnabled = typeof data.aiEnabled === "boolean" ? data.aiEnabled : useOpenAi
        let aiAgentEnabled = typeof data.aiAgentEnabled === "boolean" ? data.aiAgentEnabled : aiEnabled
        let aiExternalAgentEnabled = typeof data.aiExternalAgentEnabled === "boolean" ? data.aiExternalAgentEnabled : aiEnabled
        let useIntegrations = data.useIntegrations === false ? false : true
        let notifica_mehub = Boolean(data.notifica_mehub)
        let whatsapp_whatsmeow = Boolean(data.whatsapp_whatsmeow)
        let whatsapp_whaleys = Boolean(data.whatsapp_whaleys)
        let email = Boolean(data.email)
        let gestor_financas = Boolean(data.gestor_financas)
        let gestor_financeiro_ia = Boolean(data.gestor_financeiro_ia)
        let useMeetings = Boolean(data.useMeetings)
        let useFirecrawl = Boolean(data.useFirecrawl)
        let usePropostas = Boolean(data.usePropostas)
        let useFollowUps = Boolean(data.useFollowUps)
        let useWebphone = Boolean(data.useWebphone)
        let useCopiloto = Boolean(data.useCopiloto)
        let useApiCanais = Boolean(data.useApiCanais)
        let useWhatsmeowVoip = Boolean(data.useWhatsmeowVoip)
        let useAgentComputer = Boolean(data.useAgentComputer)

        setRecord({
            id: data.id,
            name: data.name || '',
            users: data.users || 0,
            connections: data.connections || 0,
            queues: data.queues || 0,
            amount: data.amount?.toLocaleString('pt-br', { minimumFractionDigits: 2 }) || 0,
            firstMonthAmount: data.firstMonthAmount ?? "",
            useWhatsapp,
            useFacebook,
            useInstagram,
            useCampaigns,
            useSchedules,
            useInternalChat,
            useExternalApi,
            useKanban,
            useOpenAi,
            aiEnabled,
            aiAgentEnabled,
            aiExternalAgentEnabled,
            useIntegrations,
            notifica_mehub,
            whatsapp_whatsmeow,
            whatsapp_whaleys,
            email,
            gestor_financas,
            gestor_financeiro_ia,
            useMeetings,
            useFirecrawl,
            usePropostas,
            useFollowUps,
            useWebphone,
            useCopiloto,
            useApiCanais,
            useWhatsmeowVoip,
            useAgentComputer,
            recurrence: data.recurrence || "MENSAL",
            paymentProvider: data.paymentProvider || "auto",
            isPublic: data.isPublic,
            aiCredits: data.aiDailyCredits || data.aiCredits || 0,
            aiDailyCredits: data.aiDailyCredits || data.aiCredits || 0
        })
        setIsModalOpen(true)
    }

    const handleCreateNew = () => {
        handleCancel()
        setIsModalOpen(true)
    }

    const handleCloseModal = () => {
        setIsModalOpen(false)
        handleCancel()
    }

    const filteredRecords = records.filter(plan => String(plan.name || "").toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
    const visibleRecords = filteredRecords.slice((page - 1) * 25, page * 25);
    return (
        <div className={classes.pageWrapper}>
            <Paper className={classes.sectionPaper} elevation={0}>
              <div className={classes.sectionHeader}>
                <div>
                  <Typography variant="h5">Planos</Typography>
                  <Typography className={classes.helperText}>
                    Gerencie planos, empresas e faturas das assinaturas.
                  </Typography>
                </div>
                {tab === 0 && <Button color="primary" variant="contained" onClick={handleCreateNew}>
                  Novo plano
                </Button>}
              </div>
              {isSuper && <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" aria-label="Gestão de assinaturas"><Tab label={`Planos (${records.length})`} /><Tab label="Empresas" /><Tab label="Faturas e vendas" /></Tabs>}
              <Box mt={2}>
                {tab === 0 ? <>
                  <Box display="flex" alignItems="center" flexWrap="wrap" gridGap={12} mb={2}>
                    <TextField id="plans-manager-search" label="Buscar plano" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} size="small" variant="outlined" />
                    <Button aria-pressed={view === "list"} onClick={() => setView("list")} variant={view === "list" ? "contained" : "outlined"}>Lista</Button>
                    <Button aria-pressed={view === "cards"} onClick={() => setView("cards")} variant={view === "cards" ? "contained" : "outlined"}>Cartões</Button>
                    <Button disabled={loading} onClick={loadPlans}>Atualizar</Button>
                  </Box>
                  {loading && <Typography role="status">Carregando planos…</Typography>}
                  {view === "list" ? <PlansManagerList records={visibleRecords} onSelect={handleSelect} /> : <PlansManagerGrid records={visibleRecords} onSelect={handleSelect} />}
                  {!filteredRecords.length && !loading && <Box p={3} textAlign="center">Nenhum plano encontrado.</Box>}
                  <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" mt={2}><Typography variant="caption">{filteredRecords.length} plano(s) · Página {page}</Typography><Box><Button disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Anterior</Button><Button disabled={page * 25 >= filteredRecords.length} onClick={() => setPage(value => value + 1)}>Próxima</Button></Box></Box>
                </> : isSuper && <SaasBillingPanel mode={tab === 1 ? "companies" : "invoices"} plans={records} companyFilter={tab === 2 ? companyFilter : null} onClearCompany={() => setCompanyFilter(null)} onSelectCompany={company => { setCompanyFilter({ id: company.id, name: company.name }); setTab(2); }} />}
              </Box>
            </Paper>

            <Dialog
              open={isModalOpen}
              onClose={handleCloseModal}
              maxWidth="md"
              fullWidth
            >
              <DialogTitle>
                {record.id ? "Editar plano" : "Novo plano"}
              </DialogTitle>
              <DialogContent dividers>
                <PlanManagerForm
                  initialValue={record}
                  onDelete={handleOpenDeleteDialog}
                  onSubmit={handleSubmit}
                  onCancel={handleCancel}
                  loading={loading}
                />
              </DialogContent>
            </Dialog>

            <ConfirmationModal
                title="Exclusão de Registro"
                open={showConfirmDialog}
                onClose={() => setShowConfirmDialog(false)}
                onConfirm={() => handleDelete()}
            >
                Deseja realmente excluir esse registro?
            </ConfirmationModal>
        </div>
    )
}
