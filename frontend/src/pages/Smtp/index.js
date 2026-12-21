import React, { useState, useEffect } from "react";
import {
    Box,
    Button,
    Container,
    Grid,
    Paper,
    TextField,
    Typography,
    Switch,
    FormControlLabel,
    CircularProgress
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import { toast } from "react-toastify";
import MailOutlineIcon from "@mui/icons-material/MailOutline";

import api from "../../services/api";
import toastError from "../../errors/toastError";

const useStyles = makeStyles((theme) => ({
    root: {
        padding: theme.spacing(3),
    },
    paper: {
        padding: theme.spacing(4),
        borderRadius: theme.spacing(2),
    },
    header: {
        marginBottom: theme.spacing(3),
        display: "flex",
        alignItems: "center",
        gap: theme.spacing(2),
    },
    btnSave: {
        marginTop: theme.spacing(3),
        padding: theme.spacing(1.5, 4),
        borderRadius: 8,
        textTransform: "none",
        fontWeight: 600,
    }
}));

const Smtp = () => {
    const classes = useStyles();
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [testEmail, setTestEmail] = useState("");

    const [settings, setSettings] = useState({
        host: "",
        port: 587,
        user: "",
        password: "",
        passwordConfigured: false,
        source: "",
        secure: false,
        senderName: "",
        senderEmail: ""
    });

    useEffect(() => {
        fetchSmtp();
    }, []);

    const fetchSmtp = async () => {
        setLoading(true);
        try {
            const { data } = await api.get("/smtp");
            if (data) {
                setSettings({
                    host: "",
                    port: 587,
                    user: "",
                    secure: false,
                    senderName: "",
                    senderEmail: "",
                    ...data,
                    password: "" // Secrets are never returned by the API.
                });
            }
        } catch (err) {
            toastError(err);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
            const { data } = await api.post("/smtp", settings);
            toast.success("Configurações SMTP salvas com sucesso!");
            setSettings(prev => ({ ...prev, ...(data || {}), password: "" }));
        } catch (err) {
            toastError(err);
        } finally {
            setSaving(false);
        }
    };

    const handleChange = (e) => {
        const { name, value, checked, type } = e.target;
        setSettings(prev => ({
            ...prev,
            [name]: type === "checkbox" ? checked : name === "port" ? parseInt(value, 10) || 587 : value
        }));
    };

    const handleTestSmtp = async () => {
        if (!testEmail) {
            toast.warning("Informe um e-mail de destino para o teste.");
            return;
        }
        setTesting(true);
        try {
            await api.post("/smtp/test", { emailDestino: testEmail });
            toast.success("E-mail de teste enviado com sucesso!");
        } catch (err) {
            toastError(err);
        } finally {
            setTesting(false);
        }
    };

    if (loading) {
        return (
            <Box display="flex" justifyContent="center" alignItems="center" height="100vh">
                <CircularProgress />
            </Box>
        );
    }

    return (
        <Container maxWidth="md" className={classes.root}>
            <Paper className={classes.paper} elevation={2}>
                <div className={classes.header}>
                    <MailOutlineIcon color="primary" sx={{ fontSize: 32 }} />
                    <Typography variant="h5" style={{ fontWeight: 700 }}>Configuração SMTP</Typography>
                </div>

                <Typography variant="body2" color="textSecondary" style={{ marginBottom: 24 }}>
                    {settings.source === "whitelabel"
                        ? "Esta tela compartilha o mesmo SMTP global configurado no White Label. Alterações feitas em qualquer uma das telas ficam disponíveis para os e-mails do sistema."
                        : "Configure o servidor de e-mail da sua empresa para habilitar o envio de e-mails diretamente pelo painel do Lead. Compatível com Gmail, Outlook e outros provedores SMTP."}
                </Typography>

                <form onSubmit={handleSave}>
                    <Grid container spacing={3}>
                        <Grid item xs={12} sm={8}>
                            <TextField
                                fullWidth
                                label="Host do Servidor"
                                name="host"
                                placeholder="smtp.gmail.com"
                                variant="outlined"
                                value={settings.host}
                                onChange={handleChange}
                                required
                            />
                        </Grid>
                        <Grid item xs={12} sm={4}>
                            <TextField
                                fullWidth
                                label="Porta"
                                name="port"
                                type="number"
                                placeholder="587"
                                variant="outlined"
                                value={settings.port}
                                onChange={handleChange}
                                required
                            />
                        </Grid>

                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label="Usuário / E-mail de Login"
                                name="user"
                                variant="outlined"
                                value={settings.user}
                                onChange={handleChange}
                                required
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label="Senha"
                                name="password"
                                type="password"
                                placeholder={settings.passwordConfigured ? "Senha já configurada" : "Digite a senha"}
                                variant="outlined"
                                value={settings.password}
                                onChange={handleChange}
                                helperText="A senha fica protegida e nunca é exibida. Deixe em branco para manter a atual."
                            />
                        </Grid>

                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label="Nome do Remetente"
                                name="senderName"
                                placeholder="Time de Vendas"
                                variant="outlined"
                                value={settings.senderName}
                                onChange={handleChange}
                                required
                            />
                        </Grid>
                        <Grid item xs={12} sm={6}>
                            <TextField
                                fullWidth
                                label="E-mail do Remetente"
                                name="senderEmail"
                                placeholder="vendas@empresa.com"
                                variant="outlined"
                                value={settings.senderEmail}
                                onChange={handleChange}
                                required
                            />
                        </Grid>

                        <Grid item xs={12}>
                            <FormControlLabel
                                control={
                                    <Switch
                                        checked={settings.secure}
                                        onChange={handleChange}
                                        name="secure"
                                        color="primary"
                                    />
                                }
                                label="Usar SSL/TLS (Criptografia Segura)"
                            />
                        </Grid>
                    </Grid>

                    <Box display="flex" justifyContent="flex-end" style={{ marginTop: 24 }}>
                        <Button
                            className={classes.btnSave}
                            type="submit"
                            variant="contained"
                            color="primary"
                            disabled={saving || testing}
                        >
                            {saving ? <CircularProgress size={24} color="inherit" /> : "Salvar Configurações"}
                        </Button>
                    </Box>
                </form>

                <Box style={{ marginTop: 32, borderTop: "1px solid #e0e0e0", paddingTop: 24 }}>
                    <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 12 }}>
                        Testar Conexão SMTP
                    </Typography>
                    <Typography variant="body2" color="textSecondary" style={{ marginBottom: 16 }}>
                        Informe um e-mail de destino e clique em "Enviar Teste" para verificar se as configurações estão funcionando.
                    </Typography>
                    <Box display="flex" style={{ gap: 12, alignItems: "flex-start" }}>
                        <TextField
                            label="E-mail de destino"
                            type="email"
                            placeholder="seu@email.com"
                            variant="outlined"
                            size="small"
                            value={testEmail}
                            onChange={(e) => setTestEmail(e.target.value)}
                            style={{ flex: 1, maxWidth: 360 }}
                        />
                        <Button
                            variant="contained"
                            style={{ backgroundColor: "#00d4ff", color: "#fff", textTransform: "none", fontWeight: 600, whiteSpace: "nowrap" }}
                            onClick={handleTestSmtp}
                            disabled={saving || testing}
                        >
                            {testing ? <CircularProgress size={20} color="inherit" /> : "Enviar Teste"}
                        </Button>
                    </Box>
                </Box>
            </Paper>
        </Container>
    );
};

export default Smtp;
