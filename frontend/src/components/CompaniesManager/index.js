import React, { useState, useEffect } from "react";
import {
  makeStyles,
  Paper,
  Grid,
  FormControl,
  InputLabel,
  MenuItem,
  TextField,
  IconButton,
  Select,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Card,
  CardContent,
  Typography,
  Avatar,
  CardActions,
  InputAdornment,
  Slide,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  TablePagination,
  Tooltip,
  Chip,
  Box,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  CircularProgress,
  FormControlLabel,
  Switch,
} from "@material-ui/core";
import ViewModuleIcon from "@material-ui/icons/ViewModule";
import ViewListIcon from "@material-ui/icons/ViewList";
import PeopleIcon from "@material-ui/icons/People";
import ExpandMoreIcon from "@material-ui/icons/ExpandMore";
import { Formik, Form, Field } from "formik";
import * as Yup from "yup";
import ButtonWithSpinner from "../ButtonWithSpinner";
import ConfirmationModal from "../ConfirmationModal";
import Draggable from "react-draggable";
import { Edit as EditIcon } from "@material-ui/icons";
import { toast } from "react-toastify";
import useCompanies from "../../hooks/useCompanies";
import usePlans from "../../hooks/usePlans";
import ModalUsers from "../ModalUsers";
import api from "../../services/api";
import { head, isArray } from "lodash";
import { useDate } from "../../hooks/useDate";
import SaveIcon from '@mui/icons-material/Save';
import ClearIcon from '@mui/icons-material/Clear';
import DeleteIcon from '@mui/icons-material/Delete';
import PersonIcon from '@mui/icons-material/Person';
import BusinessIcon from '@mui/icons-material/Business';
import EmailIcon from '@mui/icons-material/Email';
import LockIcon from '@mui/icons-material/Lock';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DescriptionIcon from '@mui/icons-material/Description';
import moment from "moment";
import { companyBillingDate, companyBillingDateLabel, companyBillingFormPayload } from "../../utils/companyBillingDate";
import { i18n } from "../../translate/i18n";

// Schema de validação
const CompanySchema = Yup.object().shape({
  name: Yup.string().required("Nome é obrigatório"),
  email: Yup.string().email("Email inválido").required("Email é obrigatório"),
});

const useStyles = makeStyles((theme) => ({
  root: {
    width: "100%",
    padding: "2px",
  },
  mainPaper: {
    width: "100%",
    flex: 1,
  },
  fullWidth: {
    width: "100%",
  },
  textfield: {
    width: "100%",
  },
  textRight: {
    textAlign: "right",
  },
  buttonContainer: {
    textAlign: "right",
  },
  dialogTitle: {
    backgroundColor: "#3f51b5",
    color: "#fff",
    cursor: "move",
  },
  dialogContent: {
    padding: theme.spacing(3),
  },
  dialogActions: {
    padding: theme.spacing(2),
  },
  card: {
    minWidth: 150,
    margin: theme.spacing(0.5),
    backgroundColor: "#f5f5f5",
    borderRadius: "10px",
    boxShadow: "none",
  },
  avatar: {
    backgroundColor: "#3f51b5",
    width: theme.spacing(3),
    height: theme.spacing(3),
  },
  cardContent: {
    padding: theme.spacing(0.5),
  },
  cardActions: {
    justifyContent: "flex-end",
    padding: theme.spacing(0.5),
  },
  smallText: {
    fontSize: "0.75rem",
  },
  companyName: {
    fontSize: "1.1rem",
    fontWeight: "bold",
    color: "#1976d2",
  },
  iconColor: {
    color: theme.palette.primary.main,
  },
  whiteBackground: {
    backgroundColor: "#ffffff",
  },
}));

// Adicionando o componente de transição Slide
const Transition = React.forwardRef(function Transition(props, ref) {
  return <Slide direction="up" ref={ref} {...props} />;
});

function DraggablePaper(props) {
  return (
    <Draggable handle="#draggable-dialog-title" cancel={'[class*="MuiDialogContent-root"]'}>
      <Paper {...props} />
    </Draggable>
  );
}

export function CompanyForm(props) {
  const { onSubmit, onDelete, onCancel, initialValue, loading } = props;
  const classes = useStyles();
  const [plans, setPlans] = useState([]);
  const [modalUser, setModalUser] = useState(false);
  const [firstUser, setFirstUser] = useState({});

  const [record, setRecord] = useState({
    name: "",
    email: "",
    phone: "",
    planId: "",
    status: true,
    password: "",
    document: "",
    paymentMethod: "",
    expiration_date: "",
    billing_cycle: "monthly",
    ...initialValue,
  });

  const { list: listPlans } = usePlans();

  useEffect(() => {
    async function fetchData() {
      const list = await listPlans();
      setPlans(list);
    }
    fetchData();
  }, []);

  useEffect(() => {
    setRecord((prev) => {
      return {
        ...prev,
        ...initialValue,
        expiration_date: companyBillingDate(initialValue),
      };
    });
  }, [initialValue]);

  const handleSubmit = async (data) => {
    onSubmit(companyBillingFormPayload(data));
    setRecord({ ...initialValue, expiration_date: "" });
  };

  const handleOpenModalUsers = async () => {
    try {
      const { data } = await api.get("/users/list", {
        params: {
          companyId: initialValue.id,
        },
      });
      if (isArray(data) && data.length) {
        setFirstUser(head(data));
      }
      setModalUser(true);
    } catch (e) {
      toast.error(e);
    }
  };

  const handleCloseModalUsers = () => {
    setFirstUser({});
    setModalUser(false);
  };


  return (
    <>
      <ModalUsers
        userId={firstUser.id}
        companyId={initialValue.id}
        open={modalUser}
        onClose={handleCloseModalUsers}
      />

      <Formik
        enableReinitialize
        className={classes.fullWidth}
        initialValues={record}
        validationSchema={CompanySchema}
        onSubmit={(values, { resetForm }) =>
          setTimeout(() => {
            handleSubmit(values);
            resetForm();
          }, 500)
        }
      >
        {({ values, errors, touched }) => (
          <Form className={classes.fullWidth}>
            <Grid container spacing={3} style={{ padding: "16px" }}>
              {/* Campo Nome */}
              <Grid item xs={12} sm={6} md={4}>
                <Field
                  as={TextField}
                  label={i18n.t("compaies.table.name")}
                  name="name"
                  variant="outlined"
                  margin="dense"
                  fullWidth
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <BusinessIcon className={classes.iconColor} />
                      </InputAdornment>
                    ),
                  }}
                  className={classes.whiteBackground}
                />
              </Grid>

              {/* Campo Email */}
              <Grid item xs={12} sm={6} md={4}>
                <Field
                  as={TextField}
                  label={i18n.t("compaies.table.email")}
                  name="email"
                  variant="outlined"
                  margin="dense"
                  fullWidth
                  required
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <EmailIcon className={classes.iconColor} />
                      </InputAdornment>
                    ),
                  }}
                  className={classes.whiteBackground}
                />
              </Grid>

              {/* Campo Senha */}
              <Grid item xs={12} sm={6} md={4}>
                <Field
                  as={TextField}
                  label={i18n.t("compaies.table.password")}
                  name="password"
                  variant="outlined"
                  margin="dense"
                  fullWidth
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <LockIcon className={classes.iconColor} />
                      </InputAdornment>
                    ),
                  }}
                  className={classes.whiteBackground}
                />
              </Grid>


              {/* Campo Plano */}
              <Grid item xs={12} sm={6} md={4}>
                <FormControl
                  margin="dense"
                  variant="outlined"
                  fullWidth
                  className={classes.whiteBackground}
                >
                  <InputLabel htmlFor="plan-selection">
                    {i18n.t("compaies.table.plan")}
                  </InputLabel>
                  <Field
                    as={Select}
                    id="plan-selection"
                    name="planId"
                    startAdornment={
                      <InputAdornment position="start">
                        <DescriptionIcon className={classes.iconColor} />
                      </InputAdornment>
                    }
                  >
                    {plans.map((plan, key) => (
                      <MenuItem key={key} value={plan.id}>
                        {plan.name}
                      </MenuItem>
                    ))}
                  </Field>
                </FormControl>
              </Grid>

              {/* Campo Ativo */}
              <Grid item xs={12} sm={6} md={4}>
                <FormControl
                  margin="dense"
                  variant="outlined"
                  fullWidth
                  className={classes.whiteBackground}
                >
                  <InputLabel htmlFor="status-selection">
                    {i18n.t("compaies.table.active")}
                  </InputLabel>
                  <Field
                    as={Select}
                    id="status-selection"
                    name="status"
                    startAdornment={
                      <InputAdornment position="start">
                        <CheckCircleIcon className={classes.iconColor} />
                      </InputAdornment>
                    }
                  >
                    <MenuItem value={true}>{i18n.t("compaies.table.yes")}</MenuItem>
                    <MenuItem value={false}>{i18n.t("compaies.table.no")}</MenuItem>
                  </Field>
                </FormControl>
              </Grid>

              {/* Campo Recorrência */}
              <Grid item xs={12} sm={6} md={4}>
                <FormControl
                  margin="dense"
                  variant="outlined"
                  fullWidth
                  className={classes.whiteBackground}
                >
                  <InputLabel htmlFor="billing-cycle-selection">
                    Recorrência
                  </InputLabel>
                  <Field
                    as={Select}
                    id="billing-cycle-selection"
                    name="billing_cycle"
                    startAdornment={
                      <InputAdornment position="start">
                        <DescriptionIcon className={classes.iconColor} />
                      </InputAdornment>
                    }
                  >
                    <MenuItem value="monthly">Mensal</MenuItem>
                    <MenuItem value="quarterly">Trimestral</MenuItem>
                    <MenuItem value="semiannual">Semestral</MenuItem>
                    <MenuItem value="annual">Anual</MenuItem>
                    <MenuItem value="unlimited">Ilimitado</MenuItem>
                  </Field>
                </FormControl>
              </Grid>

              {/* Campo Data de Vencimento */}
              <Grid item xs={12} sm={6} md={4}>
                <Field
                  as={TextField}
                  label="Data de Vencimento"
                  name="expiration_date"
                  type="date"
                  variant="outlined"
                  margin="dense"
                  fullWidth
                  InputLabelProps={{
                    shrink: true,
                  }}
                  disabled={values.billing_cycle === "unlimited"}
                  className={classes.whiteBackground}
                />
              </Grid>


              {/* Botões de Ação */}
              <Grid item xs={12}>
                <Grid container justifyContent="flex-end" spacing={2}>
                  <Grid item>
                    <ButtonWithSpinner
                      startIcon={<ClearIcon />}
                      style={{
                        color: "white",
                        backgroundColor: "#FFA500",
                        borderRadius: "5px",
                        boxShadow: "none",
                      }}
                      loading={loading}
                      onClick={onCancel}
                      variant="contained"
                    >
                      {i18n.t("compaies.table.clear")}
                    </ButtonWithSpinner>
                  </Grid>
                  {record.id !== undefined && (
                    <>
                      <Grid item>
                        <ButtonWithSpinner
                          startIcon={<DeleteIcon />}
                          style={{
                            color: "white",
                            backgroundColor: "#db6565",
                            borderRadius: "5px",
                            boxShadow: "none",
                          }}
                          loading={loading}
                          onClick={() => onDelete(record)}
                          variant="contained"
                        >
                          {i18n.t("compaies.table.delete")}
                        </ButtonWithSpinner>
                      </Grid>
                    </>
                  )}
                  <Grid item>
                    <ButtonWithSpinner
                      startIcon={<SaveIcon />}
                      style={{
                        color: "white",
                        backgroundColor: "#437db5",
                        borderRadius: "5px",
                        boxShadow: "none",
                      }}
                      loading={loading}
                      type="submit"
                      variant="contained"
                    >
                      {i18n.t("compaies.table.save")}
                    </ButtonWithSpinner>
                  </Grid>
                </Grid>
              </Grid>
            </Grid>
          </Form>
        )}
      </Formik>
    </>
  );
}

export function CompaniesManagerGrid(props) {
  const { records, onSelect, onToggleSuperAdmin, togglingCompanyId } = props;
  const classes = useStyles();
  const { dateToClient, datetimeToClient } = useDate();

  const renderStatus = (row) => {
    return row.status === false ? "Não" : "Sim";
  };

  const renderPlan = (row) => {
    return row.planId !== null ? row.plan.name : "-";
  };

  const renderPlanValue = (row) => {
    return row.planId !== null ? row.plan.amount ? row.plan.amount.toLocaleString('pt-br', { minimumFractionDigits: 2 }) : '00.00' : "-";
  };

  const rowStyle = (record) => {
    if (moment(record.dueDate).isValid()) {
      const now = moment();
      const dueDate = moment(record.dueDate);
      const diff = dueDate.diff(now, "days");
      if (diff >= 1 && diff <= 5) {
        return { backgroundColor: "#fffead" };
      }
      if (diff <= 0) {
        return { backgroundColor: "#fa8c8c" };
      }
    }
    return {};
  };

  return (
    <Grid container spacing={1}>
      {records.filter(row => row.id !== 1).map((row, key) => (
        <Grid item xs={12} sm={6} md={4} key={key}>
          <Card className={classes.card} style={rowStyle(row)}>
            <CardContent className={classes.cardContent}>
              <Grid container alignItems="center" spacing={1} style={{ justifyContent: "space-between" }}>
                <Grid item style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Avatar className={classes.avatar}>
                    <PersonIcon />
                  </Avatar>
                  <Typography variant="h6" component="h2" className={classes.companyName}>
                    {row.name || "-"}
                  </Typography>
                </Grid>
                <Grid item>
                  <span style={{
                    display: "inline-block",
                    backgroundColor: "#e8f0fe",
                    color: "#1565c0",
                    borderRadius: "6px",
                    padding: "2px 8px",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    letterSpacing: "0.5px",
                    border: "1px solid #bbdefb",
                  }}>
                    ID: {row.id}
                  </span>
                </Grid>
              </Grid>
              <Typography color="textSecondary" gutterBottom className={classes.smallText}>
                {row.email || "-"}
              </Typography>
              <Typography variant="body2" component="p" className={classes.smallText}>
                <strong>Telefone:</strong> {row.phone || "-"}
              </Typography>
              <Typography variant="body2" component="p" className={classes.smallText}>
                <strong>Plano:</strong> {renderPlan(row)}
              </Typography>
              <Typography variant="body2" component="p" className={classes.smallText}>
                <strong>Valor:</strong> {i18n.t("compaies.table.money")} {renderPlanValue(row)}
              </Typography>
              <Typography variant="body2" component="p" className={classes.smallText}>
                <strong>Ativo:</strong> {renderStatus(row)}
              </Typography>
              <Typography variant="body2" component="p" className={classes.smallText}>
                <strong>Criado em:</strong> {dateToClient(row.createdAt)}
              </Typography>
              <Typography variant="body2" component="p" className={classes.smallText}>
                <strong>Vencimento:</strong> {companyBillingDateLabel(row)} <br />
                <span>{row.billing_cycle === "monthly" ? "Mensal" : 
                       row.billing_cycle === "quarterly" ? "Trimestral" : 
                       row.billing_cycle === "semiannual" ? "Semestral" : 
                       row.billing_cycle === "annual" ? "Anual" : 
                       row.billing_cycle === "unlimited" ? "Ilimitado" : ""}</span>
              </Typography>
              <Typography variant="body2" component="p" className={classes.smallText}>
                <strong>Último Login:</strong> {datetimeToClient(row.lastLogin)}
              </Typography>
            </CardContent>
            <CardActions className={classes.cardActions} style={{ justifyContent: "center", gap: 12 }}>
              <FormControlLabel
                control={
                  <Switch
                    color="primary"
                    checked={Boolean(row.superAdminEnabled)}
                    disabled={togglingCompanyId === row.id}
                    onChange={event => onToggleSuperAdmin(row, event.target.checked)}
                    inputProps={{ "aria-label": `Tornar ${row.name} superadmin` }}
                  />
                }
                label="Superadmin"
              />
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
                onMouseEnter={(e) => (e.currentTarget.style.transform = "scale(1.1)")}
                onMouseLeave={(e) => (e.currentTarget.style.transform = "scale(1)")}
              >
                <EditIcon style={{ color: "#fff" }} />
              </IconButton>
            </CardActions>
          </Card>
        </Grid>
      ))}
    </Grid>
  );
}

// Modo LISTA: tabela compacta e paginada — pensada para centenas de empresas
// (os cards viram inviáveis com 500+ clientes).
export function CompaniesListTable(props) {
  const { records, onSelect, onToggleSuperAdmin, togglingCompanyId } = props;
  const { datetimeToClient } = useDate();
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(50);

  useEffect(() => {
    setPage(0);
  }, [records]);

  const rowStyle = (record) => {
    if (moment(record.dueDate).isValid()) {
      const now = moment();
      const dueDate = moment(record.dueDate);
      const diff = dueDate.diff(now, "days");
      if (diff >= 1 && diff <= 5) {
        return { backgroundColor: "#fffead" };
      }
      if (diff <= 0) {
        return { backgroundColor: "#ffd6d6" };
      }
    }
    return {};
  };

  const cycleLabel = {
    monthly: "Mensal",
    quarterly: "Trimestral",
    semiannual: "Semestral",
    annual: "Anual",
    unlimited: "Ilimitado",
  };

  const visibleRecords = records
    .filter((row) => row.id !== 1)
    .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  return (
    <Paper variant="outlined" style={{ borderRadius: 12, overflow: "hidden" }}>
      <Box style={{ overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>ID</TableCell>
              <TableCell>Empresa</TableCell>
              <TableCell>E-mail</TableCell>
              <TableCell>Plano</TableCell>
              <TableCell align="right">Valor</TableCell>
              <TableCell align="center">Ativo</TableCell>
              <TableCell align="center">Superadmin</TableCell>
              <TableCell>Vencimento</TableCell>
              <TableCell>Último login</TableCell>
              <TableCell align="center">Ações</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visibleRecords.map((row) => (
              <TableRow key={row.id} style={rowStyle(row)} hover>
                <TableCell>{row.id}</TableCell>
                <TableCell style={{ fontWeight: 600 }}>{row.name || "-"}</TableCell>
                <TableCell>{row.email || "-"}</TableCell>
                <TableCell>{row.planId !== null ? row.plan?.name : "-"}</TableCell>
                <TableCell align="right">
                  {row.planId !== null && row.plan?.amount
                    ? `R$ ${Number(row.plan.amount).toLocaleString("pt-br", { minimumFractionDigits: 2 })}`
                    : "-"}
                </TableCell>
                <TableCell align="center">
                  <Chip
                    size="small"
                    label={row.status === false ? "Não" : "Sim"}
                    style={
                      row.status === false
                        ? { backgroundColor: "#fee2e2", color: "#b91c1c" }
                        : { backgroundColor: "#dcfce7", color: "#166534" }
                    }
                  />
                </TableCell>
                <TableCell align="center">
                  <Tooltip title="Permitir que os administradores gerenciem empresas e configurações globais">
                    <span>
                      <Switch
                        size="small"
                        color="primary"
                        checked={Boolean(row.superAdminEnabled)}
                        disabled={togglingCompanyId === row.id}
                        onChange={event => onToggleSuperAdmin(row, event.target.checked)}
                        inputProps={{ "aria-label": `Tornar ${row.name} superadmin` }}
                      />
                    </span>
                  </Tooltip>
                </TableCell>
                <TableCell>
                  {row.billing_cycle === "unlimited"
                    ? "Ilimitado"
                    : companyBillingDateLabel(row)}{" "}
                  <Typography variant="caption" color="textSecondary" component="span">
                    ({cycleLabel[row.billing_cycle] || "-"})
                  </Typography>
                </TableCell>
                <TableCell>{datetimeToClient(row.lastLogin)}</TableCell>
                <TableCell align="center">
                  <Tooltip title="Editar empresa">
                    <IconButton size="small" onClick={() => onSelect(row)}>
                      <EditIcon fontSize="small" style={{ color: "#3DB8FF" }} />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      <TablePagination
        component="div"
        count={records.filter((row) => row.id !== 1).length}
        page={page}
        onPageChange={(event, newPage) => setPage(newPage)}
        rowsPerPage={rowsPerPage}
        onRowsPerPageChange={(event) => {
          setRowsPerPage(parseInt(event.target.value, 10));
          setPage(0);
        }}
        rowsPerPageOptions={[25, 50, 100]}
        labelRowsPerPage="Por página"
        labelDisplayedRows={({ from, to, count }) => `${from}-${to} de ${count}`}
      />
    </Paper>
  );
}

// Módulo "Usuários do Sistema": total geral + usuários por empresa com
// perfil (admin/usuário). Endpoint super-only /companies/users-overview.
export function SystemUsersView(props) {
  const { searchTerm } = props;
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get("/companies/users-overview");
        if (!cancelled) setOverview(data);
      } catch (err) {
        toast.error("Não foi possível carregar os usuários do sistema.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" padding={4}>
        <CircularProgress />
      </Box>
    );
  }

  if (!overview) return null;

  const profileLabel = (profile) =>
    profile === "super" ? "Superadmin" : profile === "admin" ? "Admin" : "Usuário";

  const filteredCompanies = (overview.companies || []).filter(
    (company) =>
      !searchTerm ||
      company.name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const summary = [
    { label: "Usuários no sistema", value: overview.totalUsers, color: "#2563eb" },
    { label: "Empresas", value: overview.totalCompanies, color: "#0f766e" },
    { label: "Administradores", value: overview.totalAdmins, color: "#7c3aed" },
    { label: "Online agora", value: overview.totalOnline, color: "#10b981" },
  ];

  return (
    <Box>
      <Grid container spacing={2} style={{ marginBottom: 16 }}>
        {summary.map((item) => (
          <Grid item xs={6} md={3} key={item.label}>
            <Paper variant="outlined" style={{ padding: 16, borderRadius: 12, textAlign: "center" }}>
              <Typography style={{ fontSize: "1.8rem", fontWeight: 800, color: item.color }}>
                {item.value}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {item.label}
              </Typography>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {filteredCompanies.map((company) => (
        <Accordion key={company.id} style={{ borderRadius: 8, marginBottom: 8 }}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Box
              display="flex"
              alignItems="center"
              justifyContent="space-between"
              style={{ width: "100%", gap: 12, flexWrap: "wrap" }}
            >
              <Typography style={{ fontWeight: 700 }}>
                {company.name}{" "}
                <Typography variant="caption" color="textSecondary" component="span">
                  (ID {company.id})
                </Typography>
              </Typography>
              <Box display="flex" style={{ gap: 8 }}>
                <Chip size="small" label={`${company.usersCount} usuário${company.usersCount === 1 ? "" : "s"}`} />
                <Chip
                  size="small"
                  label={`${company.adminsCount} admin${company.adminsCount === 1 ? "" : "s"}`}
                  style={{ backgroundColor: "#ede9fe", color: "#6d28d9" }}
                />
                {company.onlineCount > 0 && (
                  <Chip
                    size="small"
                    label={`${company.onlineCount} online`}
                    style={{ backgroundColor: "#dcfce7", color: "#166534" }}
                  />
                )}
              </Box>
            </Box>
          </AccordionSummary>
          <AccordionDetails style={{ display: "block", overflowX: "auto" }}>
            {company.users.length === 0 ? (
              <Typography variant="body2" color="textSecondary">
                Nenhum usuário cadastrado nesta empresa.
              </Typography>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Nome</TableCell>
                    <TableCell>E-mail</TableCell>
                    <TableCell align="center">Perfil</TableCell>
                    <TableCell align="center">Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {company.users.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>{user.name}</TableCell>
                      <TableCell>{user.email}</TableCell>
                      <TableCell align="center">
                        <Chip
                          size="small"
                          label={profileLabel(user.profile)}
                          style={
                            user.profile === "user"
                              ? undefined
                              : { backgroundColor: "#ede9fe", color: "#6d28d9", fontWeight: 700 }
                          }
                        />
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          size="small"
                          label={user.online ? "Online" : "Offline"}
                          style={
                            user.online
                              ? { backgroundColor: "#dcfce7", color: "#166534" }
                              : undefined
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
}

export default function CompaniesManager() {
  const classes = useStyles();
  const { list, save, update, remove } = useCompanies();

  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [loading, setLoading] = useState(false);
  const [togglingCompanyId, setTogglingCompanyId] = useState(null);
  const [records, setRecords] = useState([]);
  const [filteredRecords, setFilteredRecords] = useState([]);
  const [record, setRecord] = useState({
    name: "",
    email: "",
    phone: "",
    planId: "",
    status: true,
    password: "",
    document: "",
    paymentMethod: "",
    expiration_date: "",
    billing_cycle: "monthly"
  });

  const [searchTerm, setSearchTerm] = useState("");
  const [openEditDialog, setOpenEditDialog] = useState(false);
  // "cards" (padrão) | "list" (tabela p/ muitas empresas) | "users" (usuários do sistema)
  const [viewMode, setViewMode] = useState(
    () => localStorage.getItem("companies_view_mode") || "cards"
  );

  const handleChangeViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem("companies_view_mode", mode);
    } catch (_) {}
  };

  useEffect(() => {
    loadPlans();
  }, []);

  useEffect(() => {
    const filtered = records.filter(company =>
      company.name.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredRecords(filtered);
  }, [searchTerm, records]);

  const loadPlans = async () => {
    setLoading(true);
    try {
      const companyList = await list();
      setRecords(companyList);
      setFilteredRecords(companyList);
    } catch (e) {
      toast.error("Não foi possível carregar a lista de registros");
    }
    setLoading(false);
  };

  const handleSubmit = async (data) => {
    setLoading(true);


    // Verifica duplicidade de email (apenas para novos cadastros)
    if (!data.id) {
      const duplicateEmailCompany = records.find(company => {
        return company.email === data.email;
      });

      if (duplicateEmailCompany) {
        toast.error(`Email já cadastrado para a empresa "${duplicateEmailCompany.name}"`);
        setLoading(false);
        return;
      }
    }

    // Verifica duplicidade de nome (apenas para novos cadastros)
    if (!data.id) {
      const duplicateNameCompany = records.find(company => {
        return company.name === data.name;
      });

      if (duplicateNameCompany) {
        toast.error(`Nome já cadastrado para a empresa "${duplicateNameCompany.name}"`);
        setLoading(false);
        return;
      }
    }

    try {
      if (data.id !== undefined) {
        await update(data);
      } else {
        await save(data);
      }
      await loadPlans();
      handleCancel();
      toast.success("Operação realizada com sucesso!");
    } catch (e) {
      toast.error(
        "Não foi possível realizar a operação. Verifique se já existe uma empresa com o mesmo nome ou se os campos foram preenchidos corretamente"
      );
    }
    setLoading(false);
  };

  const handleDelete = async () => {
    setLoading(true);
    try {
      await remove(record.id);
      await loadPlans();
      handleCancel();
      toast.success("Operação realizada com sucesso!");
    } catch (e) {
      toast.error("Não foi possível realizar a operação");
    }
    setLoading(false);
  };

  const handleOpenDeleteDialog = () => {
    setShowConfirmDialog(true);
  };

  const handleCancel = () => {
    setRecord({
      name: "",
      email: "",
      phone: "",
      planId: "",
      status: true,
      password: "",
      document: "",
      paymentMethod: "",
      expiration_date: "",
      billing_cycle: "monthly"
    });
    setOpenEditDialog(false);
  };

  const handleSelect = (data) => {
    setRecord({
      id: data.id,
      name: data.name || "",
      phone: data.phone || "",
      email: data.email || "",
      planId: data.planId || "",
      status: data.status === false ? false : true,
      password: "",
      document: data.document || "",
      paymentMethod: data.paymentMethod || "",
      expiration_date: companyBillingDate(data),
      billing_cycle: data.billing_cycle || "monthly",
    });
    setOpenEditDialog(true);
  };

  const handleToggleSuperAdmin = async (company, enabled) => {
    setTogglingCompanyId(company.id);
    try {
      const { data } = await api.put(`/companies/${company.id}/superadmin`, { enabled });
      setRecords(previous => previous.map(item =>
        item.id === company.id ? { ...item, superAdminEnabled: data.superAdminEnabled } : item
      ));
      toast.success(enabled
        ? `${company.name} agora pode administrar outras empresas.`
        : `A permissão de superadmin foi removida de ${company.name}.`);
    } catch (error) {
      toast.error(error.response?.data?.message || "Não foi possível alterar a permissão de superadmin.");
    } finally {
      setTogglingCompanyId(null);
    }
  };

  return (
    <Paper className={classes.mainPaper} elevation={0}>
      <Grid spacing={2} container>
        <Grid xs={12} item>
          <Box display="flex" alignItems="center" style={{ gap: 8 }}>
            <TextField
              label="Buscar por nome"
              variant="outlined"
              margin="dense"
              fullWidth
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={classes.whiteBackground}
            />
            {[
              { mode: "cards", icon: <ViewModuleIcon />, title: "Modo cartões" },
              { mode: "list", icon: <ViewListIcon />, title: "Modo lista" },
              { mode: "users", icon: <PeopleIcon />, title: "Usuários do sistema" },
            ].map(({ mode, icon, title }) => (
              <Tooltip title={title} key={mode}>
                <IconButton
                  onClick={() => handleChangeViewMode(mode)}
                  style={
                    viewMode === mode
                      ? { backgroundColor: "#3f51b5", color: "#fff" }
                      : { color: "#64748b" }
                  }
                >
                  {icon}
                </IconButton>
              </Tooltip>
            ))}
          </Box>
        </Grid>
        <Grid xs={12} item>
          {viewMode === "cards" && (
            <CompaniesManagerGrid
              records={filteredRecords}
              onSelect={handleSelect}
              onToggleSuperAdmin={handleToggleSuperAdmin}
              togglingCompanyId={togglingCompanyId}
            />
          )}
          {viewMode === "list" && (
            <CompaniesListTable
              records={filteredRecords}
              onSelect={handleSelect}
              onToggleSuperAdmin={handleToggleSuperAdmin}
              togglingCompanyId={togglingCompanyId}
            />
          )}
          {viewMode === "users" && <SystemUsersView searchTerm={searchTerm} />}
        </Grid>
      </Grid>

      <Dialog
        open={openEditDialog}
        onClose={handleCancel}
        maxWidth="md"
        fullWidth
        PaperComponent={DraggablePaper}
        TransitionComponent={Transition} // Adicionando o efeito de transição
        disableBackdropClick
        disableEscapeKeyDown
      >
        <DialogTitle id="draggable-dialog-title" className={classes.dialogTitle}>
          Editar Empresa
        </DialogTitle>
        <DialogContent className={classes.dialogContent}>
          <CompanyForm
            initialValue={record}
            onDelete={handleOpenDeleteDialog}
            onSubmit={handleSubmit}
            onCancel={handleCancel}
            loading={loading}
          />
        </DialogContent>
        <DialogActions className={classes.dialogActions}>
          <Button
            onClick={handleCancel}
            style={{
              backgroundColor: "#e3a3a3",
              color: "white",
              borderRadius: "5px",
              boxShadow: "none",
            }}
          >
            Fechar
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmationModal
        title="Exclusão de Registro"
        open={showConfirmDialog}
        onClose={() => setShowConfirmDialog(false)}
        onConfirm={() => handleDelete()}
      >
        Deseja realmente excluir esse registro?
      </ConfirmationModal>
    </Paper>
  );
}
