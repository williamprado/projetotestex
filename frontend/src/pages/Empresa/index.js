import React, { useState } from "react";
import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import {
    IconButton,
    InputAdornment,
    TextField,
    Button,
    Typography,
    Container,
    CssBaseline,
    Grid,
    Paper,
    Box,
    CircularProgress,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Tooltip,
    Divider,
} from "@material-ui/core";
import Visibility from "@material-ui/icons/Visibility";
import VisibilityOff from "@material-ui/icons/VisibilityOff";
import AutorenewIcon from "@material-ui/icons/Autorenew";
import FileCopyIcon from "@material-ui/icons/FileCopy";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import MailOutlineIcon from "@material-ui/icons/MailOutline";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import ErrorOutlineIcon from "@material-ui/icons/ErrorOutline";
import PhoneIcon from "@material-ui/icons/Phone";
import SaveIcon from '@mui/icons-material/Save';
import BusinessIcon from '@mui/icons-material/Business';
import EmailIcon from '@mui/icons-material/Email';
import LockIcon from '@mui/icons-material/Lock';
import { makeStyles } from "@material-ui/core/styles";
import { toast } from "react-toastify";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { strongPasswordRegex, passwordPolicyMessage } from "../../utils/passwordPolicy";

// Cadastro de empresa pelo superadmin (Sistema > Configurações > Cadastro).
// Gera senha forte com um clique, cria a empresa (o backend calcula o teste
// pelos dias configurados e envia o e-mail de acesso pelo SMTP do
// superadmin) e mostra os dados compilados para copiar ou mandar por
// WhatsApp, com reenvio do e-mail se precisar.

const customStyle2 = {
    borderRadius: "5px",
    margin: 1,
    boxShadow: "none",
    backgroundColor: "#0f65ab",
    color: "white",
    fontSize: "12px",
};

const useStyles = makeStyles((theme) => ({
    root: {
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        minHeight: "100vh",
        backgroundColor: "#f5f5f5",
        padding: theme.spacing(3),
    },
    paperContainer: {
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        width: "100%",
        maxWidth: "1200px",
    },
    paper: {
        padding: theme.spacing(4),
        borderRadius: theme.shape.borderRadius * 2,
        width: "100%",
        maxWidth: "520px",
    },
    formContainer: {
        width: "100%",
        padding: theme.spacing(2),
        backgroundColor: "#ffffff",
        borderRadius: theme.shape.borderRadius,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
    },
    form: { width: "100%" },
    textField: {
        marginTop: theme.spacing(1),
        marginBottom: theme.spacing(1),
        "& .MuiOutlinedInput-root": {
            height: "48px",
            backgroundColor: "#ffffff",
        },
    },
    submitButton: {
        width: "100%",
        marginTop: theme.spacing(2),
        backgroundColor: "#0f65ab",
        color: "#ffffff",
        "&:hover": { backgroundColor: "#0d47a1" },
        height: "48px",
        fontSize: "0.875rem",
    },
    modal: { display: 'flex', alignItems: 'center', justifyContent: 'center' },
    icon: { color: "#0f65ab" },
    title: { marginBottom: theme.spacing(3), color: "#0f65ab", fontWeight: "bold" },
    progressContainer: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: theme.spacing(4),
        backgroundColor: '#ffffff',
        borderRadius: theme.shape.borderRadius,
    },
    progressText: { marginTop: theme.spacing(2), color: '#0f65ab', fontWeight: 'bold' },
    helper: { fontSize: 12, color: theme.palette.text.secondary, marginTop: -4, marginBottom: 4 },
    dataGrid: {
        display: "grid",
        gridTemplateColumns: "140px 1fr",
        rowGap: 6,
        columnGap: 12,
        fontSize: 14,
        marginTop: theme.spacing(1),
    },
    dataLabel: { color: theme.palette.text.secondary },
    dataValue: { fontWeight: 600, wordBreak: "break-all" },
    passwordChip: {
        fontFamily: "monospace",
        background: "#f1f5f9",
        padding: "2px 8px",
        borderRadius: 6,
        display: "inline-block",
    },
    messageBox: {
        marginTop: theme.spacing(2),
        "& textarea": { fontFamily: "inherit", fontSize: 13, lineHeight: 1.5 },
    },
    statusBox: {
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        padding: 12,
        borderRadius: 8,
        marginTop: theme.spacing(2),
        fontSize: 13,
        lineHeight: 1.5,
    },
    statusOk: { border: "1px solid rgba(16,185,129,0.4)", background: "rgba(16,185,129,0.08)", color: "#047857" },
    statusWarn: { border: "1px solid rgba(245,158,11,0.45)", background: "rgba(245,158,11,0.1)", color: "#92400e" },
    actions: { display: "flex", flexWrap: "wrap", gap: 8, padding: theme.spacing(2) },
}));

const UserSchema = Yup.object().shape({
    companyName: Yup.string()
        .min(2, "Nome muito curto!")
        .required("Nome da empresa é obrigatório"),
    email: Yup.string()
        .email("Email inválido")
        .required("Email é obrigatório"),
    phone: Yup.string().nullable(),
    password: Yup.string()
        .matches(strongPasswordRegex, { message: passwordPolicyMessage })
        .required("Senha é obrigatória"),
});

// Senha forte de 12 caracteres, sem caracteres ambíguos (0/O, 1/l/I), com
// pelo menos uma maiúscula, uma minúscula, um número e um símbolo.
const generatePassword = () => {
    const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const lower = "abcdefghijkmnopqrstuvwxyz";
    const digits = "23456789";
    const symbols = "@#$%&*!?";
    const all = upper + lower + digits + symbols;
    const pick = (set) => {
        const buf = new Uint32Array(1);
        window.crypto.getRandomValues(buf);
        return set[buf[0] % set.length];
    };
    const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
    while (chars.length < 12) chars.push(pick(all));
    for (let i = chars.length - 1; i > 0; i -= 1) {
        const buf = new Uint32Array(1);
        window.crypto.getRandomValues(buf);
        const j = buf[0] % (i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join("");
};

const copyText = async (text, label = "Texto") => {
    try {
        await navigator.clipboard.writeText(text);
        toast.success(`${label} copiado.`);
    } catch (err) {
        window.prompt(`Copie ${label.toLowerCase()}:`, text);
    }
};

const buildAccessMessage = (data) => {
    const lines = [
        `Olá! Seguem os dados de acesso da *${data.companyName}* ao ${data.appName || "sistema"}:`,
        "",
        `🔗 Acesso: ${data.loginUrl || window.location.origin + "/login"}`,
        `📧 E-mail (login): ${data.email}`,
        `🔑 Senha: ${data.password}`,
    ];
    if (data.planName) lines.push(`📦 Plano: ${data.planName}`);
    if (data.trialDays && data.dueDateLabel) lines.push(`🗓️ Teste gratuito: ${data.trialDays} dias, válido até ${data.dueDateLabel}`);
    lines.push("", "Recomendamos trocar a senha no primeiro acesso, em Perfil › Alterar senha.", "Qualquer dúvida, é só chamar por aqui!");
    return lines.join("\n");
};

const SignUp = () => {
    const [showPassword, setShowPassword] = useState(false);
    const classes = useStyles();
    const [showProgress, setShowProgress] = useState(false);
    const [result, setResult] = useState(null);
    const [resending, setResending] = useState(false);

    const initialState = { companyName: "", email: "", phone: "", password: "" };

    const handleSignUp = async (values, actions) => {
        setShowProgress(true);
        const payload = {
            name: values.companyName.trim(),
            email: values.email.trim().toLowerCase(),
            phone: values.phone ? values.phone.replace(/\D/g, "") : undefined,
            password: values.password,
            recurrence: "MENSAL",
            status: true,
            campaignsEnabled: true,
            sendCredentialsEmail: true,
        };
        try {
            const { data } = await api.post("/companies", payload);
            const access = data?.access || {};
            setResult({
                companyId: data?.id,
                companyName: payload.name,
                email: access.email || payload.email,
                phone: payload.phone || "",
                password: values.password,
                appName: access.appName || "",
                loginUrl: access.loginUrl || `${window.location.origin}/login`,
                planName: access.planName || "",
                trialDays: access.trialDays || null,
                dueDateLabel: access.dueDateLabel || "",
                emailSent: Boolean(access.emailSent),
                emailError: access.emailError || "",
            });
            actions.resetForm();
        } catch (err) {
            toastError(err);
        } finally {
            setShowProgress(false);
        }
    };

    const handleResendEmail = async () => {
        if (!result?.companyId) return;
        setResending(true);
        try {
            const { data } = await api.post(`/companies/${result.companyId}/credentials-email`, {
                password: result.password,
                email: result.email,
            });
            setResult((prev) => ({ ...prev, emailSent: Boolean(data?.emailSent), emailError: data?.emailError || "" }));
            if (data?.emailSent) toast.success(`E-mail enviado para ${result.email}.`);
            else toast.error(data?.emailError || "Não foi possível enviar o e-mail.");
        } catch (err) {
            toastError(err);
        } finally {
            setResending(false);
        }
    };

    const message = result ? buildAccessMessage(result) : "";

    const openWhatsApp = () => {
        const digits = (result?.phone || "").replace(/\D/g, "");
        const withCountry = digits ? (digits.length <= 11 ? `55${digits}` : digits) : "";
        const url = withCountry
            ? `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`
            : `https://wa.me/?text=${encodeURIComponent(message)}`;
        window.open(url, "_blank", "noopener,noreferrer");
    };

    return (
        <div className={classes.root}>
            <Grid container className={classes.paperContainer}>
                <Paper className={classes.paper} elevation={3}>
                    <Container component="main" className={classes.formContainer}>
                        <CssBaseline />
                        <Typography component="h1" variant="h4" align="center" className={classes.title}>
                            Cadastro de Empresa
                        </Typography>

                        <Formik
                            initialValues={initialState}
                            validationSchema={UserSchema}
                            onSubmit={handleSignUp}
                        >
                            {({ touched, errors, isSubmitting, values, setFieldValue }) => (
                                <Form className={classes.form}>
                                    <Field
                                        as={TextField}
                                        variant="outlined"
                                        fullWidth
                                        id="companyName"
                                        name="companyName"
                                        placeholder="Nome da Empresa"
                                        error={touched.companyName && Boolean(errors.companyName)}
                                        helperText={touched.companyName && errors.companyName}
                                        autoFocus
                                        className={classes.textField}
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <BusinessIcon className={classes.icon} />
                                                </InputAdornment>
                                            ),
                                        }}
                                    />

                                    <Field
                                        as={TextField}
                                        variant="outlined"
                                        fullWidth
                                        id="email"
                                        name="email"
                                        placeholder="E-mail do responsável (será o login)"
                                        error={touched.email && Boolean(errors.email)}
                                        helperText={touched.email && errors.email}
                                        autoComplete="off"
                                        className={classes.textField}
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <EmailIcon className={classes.icon} />
                                                </InputAdornment>
                                            ),
                                        }}
                                    />

                                    <Field
                                        as={TextField}
                                        variant="outlined"
                                        fullWidth
                                        id="phone"
                                        name="phone"
                                        placeholder="WhatsApp do responsável (opcional, com DDD)"
                                        className={classes.textField}
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <PhoneIcon className={classes.icon} />
                                                </InputAdornment>
                                            ),
                                        }}
                                    />
                                    <Typography className={classes.helper}>
                                        Com o WhatsApp preenchido, o botão "Enviar pelo WhatsApp" já abre a conversa com a mensagem pronta.
                                    </Typography>

                                    <Field
                                        as={TextField}
                                        variant="outlined"
                                        fullWidth
                                        name="password"
                                        placeholder="Senha de acesso"
                                        error={touched.password && Boolean(errors.password)}
                                        helperText={touched.password && errors.password}
                                        type={showPassword ? "text" : "password"}
                                        id="password"
                                        autoComplete="new-password"
                                        className={classes.textField}
                                        InputProps={{
                                            startAdornment: (
                                                <InputAdornment position="start">
                                                    <LockIcon className={classes.icon} />
                                                </InputAdornment>
                                            ),
                                            endAdornment: (
                                                <InputAdornment position="end">
                                                    <Tooltip title="Gerar senha forte">
                                                        <IconButton
                                                            size="small"
                                                            onClick={() => {
                                                                const generated = generatePassword();
                                                                setFieldValue("password", generated);
                                                                setShowPassword(true);
                                                                copyText(generated, "Senha");
                                                            }}
                                                        >
                                                            <AutorenewIcon className={classes.icon} />
                                                        </IconButton>
                                                    </Tooltip>
                                                    <Tooltip title="Copiar senha">
                                                        <span>
                                                            <IconButton size="small" disabled={!values.password} onClick={() => copyText(values.password, "Senha")}>
                                                                <FileCopyIcon fontSize="small" />
                                                            </IconButton>
                                                        </span>
                                                    </Tooltip>
                                                    <IconButton size="small" onClick={() => setShowPassword(!showPassword)}>
                                                        {showPassword ? <Visibility /> : <VisibilityOff />}
                                                    </IconButton>
                                                </InputAdornment>
                                            ),
                                        }}
                                    />
                                    <Typography className={classes.helper}>
                                        Clique no ícone de gerar para criar uma senha forte (12 caracteres) e já copiá-la. Mínimo: 8 caracteres com maiúscula, minúscula, número e símbolo.
                                    </Typography>

                                    <Box mt={2}>
                                        <Button
                                            type="submit"
                                            fullWidth
                                            variant="contained"
                                            startIcon={<SaveIcon />}
                                            className={classes.submitButton}
                                            disabled={isSubmitting || showProgress}
                                            style={customStyle2}
                                        >
                                            Cadastrar Empresa
                                        </Button>
                                    </Box>
                                    <Typography className={classes.helper} style={{ marginTop: 8, textAlign: "center" }}>
                                        Ao cadastrar, os dados de acesso são enviados por e-mail (SMTP do superadmin) e aparecem aqui para copiar.
                                    </Typography>
                                </Form>
                            )}
                        </Formik>
                    </Container>
                </Paper>
            </Grid>

            {/* Progress Modal */}
            <Dialog open={showProgress} aria-labelledby="progress-dialog-title" className={classes.modal}>
                <div className={classes.progressContainer}>
                    <CircularProgress size={60} thickness={5} style={{ color: '#0f65ab' }} />
                    <Typography variant="h6" className={classes.progressText}>
                        Realizando Cadastro...
                    </Typography>
                    <Typography variant="body1" style={{ color: '#0f65ab', marginTop: '10px' }}>
                        Criando a empresa e enviando os dados de acesso.
                    </Typography>
                </div>
            </Dialog>

            {/* Success Modal: dados de acesso compilados */}
            <Dialog
                open={Boolean(result)}
                onClose={() => setResult(null)}
                aria-labelledby="modal-title"
                className={classes.modal}
                maxWidth="sm"
                fullWidth
            >
                <DialogTitle id="modal-title" style={{ backgroundColor: "#0f65ab", color: "#ffffff" }}>
                    Empresa cadastrada
                </DialogTitle>
                {result && (
                    <DialogContent style={{ backgroundColor: "#ffffff" }}>
                        <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Dados de acesso</Typography>
                        <div className={classes.dataGrid}>
                            <span className={classes.dataLabel}>Empresa</span>
                            <span className={classes.dataValue}>{result.companyName}</span>
                            <span className={classes.dataLabel}>Link de acesso</span>
                            <span className={classes.dataValue}>{result.loginUrl}</span>
                            <span className={classes.dataLabel}>E-mail (login)</span>
                            <span className={classes.dataValue}>{result.email}</span>
                            <span className={classes.dataLabel}>Senha</span>
                            <span className={classes.dataValue}><span className={classes.passwordChip}>{result.password}</span></span>
                            {result.planName && (<><span className={classes.dataLabel}>Plano</span><span className={classes.dataValue}>{result.planName}</span></>)}
                            {result.trialDays && result.dueDateLabel && (<><span className={classes.dataLabel}>Teste gratuito</span><span className={classes.dataValue}>{result.trialDays} dias, até {result.dueDateLabel}</span></>)}
                        </div>

                        <div className={`${classes.statusBox} ${result.emailSent ? classes.statusOk : classes.statusWarn}`}>
                            {result.emailSent ? <CheckCircleIcon fontSize="small" /> : <ErrorOutlineIcon fontSize="small" />}
                            <span>
                                {result.emailSent
                                    ? <>E-mail com os dados de acesso enviado para <b>{result.email}</b>.</>
                                    : <>O e-mail não foi enviado{result.emailError ? ` (${result.emailError})` : ""}. Confira o SMTP em Whitelabel e use "Reenviar e-mail", ou mande os dados pelo WhatsApp.</>}
                            </span>
                        </div>

                        <Divider style={{ margin: "16px 0 8px" }} />
                        <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Mensagem pronta para o cliente</Typography>
                        <TextField
                            className={classes.messageBox}
                            variant="outlined"
                            fullWidth
                            multiline
                            minRows={8}
                            value={message}
                            InputProps={{ readOnly: true }}
                        />
                    </DialogContent>
                )}
                <DialogActions className={classes.actions} style={{ backgroundColor: "#ffffff" }}>
                    <Button variant="outlined" startIcon={<FileCopyIcon />} onClick={() => copyText(message, "Mensagem")}>
                        Copiar dados
                    </Button>
                    <Button variant="outlined" startIcon={<WhatsAppIcon />} onClick={openWhatsApp} style={{ color: "#128c7e", borderColor: "#128c7e" }}>
                        Enviar pelo WhatsApp
                    </Button>
                    <Button variant="outlined" startIcon={<MailOutlineIcon />} onClick={handleResendEmail} disabled={resending}>
                        {resending ? "Enviando..." : "Reenviar e-mail"}
                    </Button>
                    <Box flex={1} />
                    <Button onClick={() => setResult(null)} style={{ color: "#0f65ab" }}>
                        Fechar
                    </Button>
                </DialogActions>
            </Dialog>
        </div>
    );
};

export default SignUp;
