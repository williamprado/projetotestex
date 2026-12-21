import React, { useEffect, useMemo, useState } from "react";
import { useHistory, useLocation } from "react-router-dom";
import {
  Button,
  Card,
  CardContent,
  CssBaseline,
  Typography,
  useMediaQuery,
} from "@material-ui/core";
import { makeStyles, useTheme } from "@material-ui/core/styles";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import MailOutlineIcon from "@material-ui/icons/MailOutline";
import ErrorOutlineIcon from "@material-ui/icons/ErrorOutline";
import EventAvailableIcon from "@material-ui/icons/EventAvailable";
import ArrowForwardIcon from "@material-ui/icons/ArrowForward";
import WhatsAppIcon from "@material-ui/icons/WhatsApp";
import GroupAddIcon from "@material-ui/icons/GroupAdd";
import ForumIcon from "@material-ui/icons/Forum";
import { getBackendUrl } from "../../config";
import wallfundo from "../../assets/f002.png";

// Página de boas-vindas do cadastro público. Recebe os dados da conta
// recém-criada pelo estado de navegação (nunca pela URL): nome, e-mail,
// dias de teste, vencimento e se o e-mail de confirmação saiu. Acesso
// direto sem estado volta para o login.

const useStyles = makeStyles((theme) => ({
  root: {
    minHeight: "100vh",
    display: "flex",
    backgroundColor: theme.palette.type === "dark" ? "#0f172a" : "#f1f5f9",
  },
  leftPanel: {
    flex: 1,
    backgroundSize: "cover",
    backgroundPosition: "center",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing(4),
  },
  leftCard: {
    maxWidth: 480,
    color: "#fff",
    padding: theme.spacing(4),
    borderRadius: 24,
    background: "rgba(255,255,255,0.06)",
    border: "1px solid rgba(255,255,255,0.12)",
    backdropFilter: "blur(8px)",
  },
  leftTitle: { fontSize: 40, fontWeight: 800, lineHeight: 1.15, marginBottom: theme.spacing(2) },
  leftSubtitle: { fontSize: 17, opacity: 0.9, marginBottom: theme.spacing(3) },
  leftList: { listStyle: "none", padding: 0, margin: 0 },
  leftItem: { display: "flex", alignItems: "center", gap: 10, fontSize: 16, marginBottom: theme.spacing(1.5) },
  rightPanel: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: theme.spacing(3),
  },
  card: {
    width: "100%",
    maxWidth: 560,
    borderRadius: 20,
    boxShadow: "0 20px 50px rgba(15, 23, 42, 0.12)",
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    margin: "0 auto",
    background: "rgba(16, 185, 129, 0.12)",
    color: "#059669",
    marginBottom: theme.spacing(2),
  },
  title: { fontWeight: 800, textAlign: "center", marginBottom: theme.spacing(0.5) },
  subtitle: { textAlign: "center", color: theme.palette.text.secondary, marginBottom: theme.spacing(3) },
  trialBox: {
    display: "flex",
    alignItems: "center",
    gap: theme.spacing(1.5),
    padding: theme.spacing(2),
    borderRadius: 14,
    background: "linear-gradient(135deg, #0b6b52, #10b981)",
    color: "#fff",
    marginBottom: theme.spacing(2),
  },
  trialDays: { fontSize: 34, fontWeight: 800, lineHeight: 1 },
  infoBox: {
    display: "flex",
    alignItems: "flex-start",
    gap: theme.spacing(1.5),
    padding: theme.spacing(1.75),
    borderRadius: 12,
    marginBottom: theme.spacing(2),
    fontSize: 14,
    lineHeight: 1.5,
  },
  infoOk: {
    border: "1px solid rgba(59, 130, 246, 0.35)",
    background: "rgba(59, 130, 246, 0.08)",
    color: theme.palette.type === "dark" ? "#bfdbfe" : "#1e3a8a",
  },
  infoWarn: {
    border: "1px solid rgba(245, 158, 11, 0.45)",
    background: "rgba(245, 158, 11, 0.1)",
    color: theme.palette.type === "dark" ? "#fde68a" : "#92400e",
  },
  steps: { listStyle: "none", padding: 0, margin: `${theme.spacing(1)}px 0 ${theme.spacing(3)}px` },
  step: { display: "flex", alignItems: "center", gap: 10, fontSize: 14, marginBottom: theme.spacing(1) },
  stepIcon: { color: "#0b6b52" },
  cta: {
    padding: "14px 0",
    borderRadius: 12,
    fontWeight: 700,
    textTransform: "none",
    fontSize: 16,
    background: "#111827",
    color: "#fff",
    "&:hover": { background: "#0b6b52" },
  },
  small: { display: "block", textAlign: "center", marginTop: theme.spacing(1.5), color: theme.palette.text.secondary, fontSize: 12 },
}));

const BemVindo = () => {
  const classes = useStyles();
  const theme = useTheme();
  const history = useHistory();
  const location = useLocation();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [backgroundImage, setBackgroundImage] = useState(wallfundo);
  const [appName, setAppName] = useState("");

  const state = useMemo(() => location.state || {}, [location.state]);
  const hasSignupData = Boolean(state.fromSignup && state.email);

  useEffect(() => {
    if (!hasSignupData) {
      history.replace("/login");
    }
  }, [hasSignupData, history]);

  useEffect(() => {
    const backendUrl = getBackendUrl();
    fetch(`${backendUrl}/public-settings/termsImage?token=wtV`)
      .then((res) => res.json())
      .then((data) => {
        if (data) setBackgroundImage(`${backendUrl}/public/${data}`);
      })
      .catch(() => undefined);
    fetch(`${backendUrl}/public-settings/appName?token=wtV`)
      .then((res) => res.json())
      .then((data) => {
        if (data) setAppName(String(data));
      })
      .catch(() => undefined);
  }, []);

  if (!hasSignupData) return null;

  const firstName = String(state.name || "").trim().split(" ")[0] || "";
  const trialDays = Number(state.trialDays) || 14;

  const goToLogin = () => {
    history.push("/login", { email: state.email, fromSignup: true });
  };

  return (
    <>
      <CssBaseline />
      <div className={classes.root}>
        {!isMobile && (
          <div
            className={classes.leftPanel}
            style={{ backgroundImage: `linear-gradient(135deg, rgba(0,0,0,0.75), rgba(0,0,0,0.85)), url(${backgroundImage})` }}
          >
            <div className={classes.leftCard}>
              <Typography className={classes.leftTitle}>Sua conta está pronta</Typography>
              <Typography className={classes.leftSubtitle}>
                Bem-vindo{firstName ? `, ${firstName}` : ""}! A partir de agora você tem {trialDays} dias para testar tudo{appName ? ` no ${appName}` : ""}, sem custo.
              </Typography>
              <ul className={classes.leftList}>
                {["Conecte o WhatsApp da empresa", "Cadastre sua equipe e filas", "Ative a IA no atendimento"].map((item) => (
                  <li key={item} className={classes.leftItem}>
                    <CheckCircleIcon style={{ color: "#10b981" }} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className={classes.rightPanel}>
          <Card className={classes.card}>
            <CardContent style={{ padding: 32 }}>
              <div className={classes.badge}>
                <CheckCircleIcon style={{ fontSize: 40 }} />
              </div>
              <Typography variant="h4" className={classes.title}>
                Cadastro concluído{firstName ? `, ${firstName}` : ""}!
              </Typography>
              <Typography className={classes.subtitle}>
                {state.companyName ? `A conta da ${state.companyName} foi criada.` : "Sua conta foi criada."}
              </Typography>

              <div className={classes.trialBox}>
                <EventAvailableIcon style={{ fontSize: 40 }} />
                <div>
                  <div className={classes.trialDays}>{trialDays} dias</div>
                  <div style={{ fontSize: 14, opacity: 0.95 }}>
                    de teste gratuito{state.dueDateLabel ? `, válidos até ${state.dueDateLabel}` : ""}. Você não paga nada nesse período.
                  </div>
                </div>
              </div>

              {state.emailSent ? (
                <div className={`${classes.infoBox} ${classes.infoOk}`}>
                  <MailOutlineIcon />
                  <span>
                    Enviamos um e-mail de confirmação para <b>{state.email}</b> com os dados da sua conta. Se não encontrar, confira a caixa de spam.
                  </span>
                </div>
              ) : (
                <div className={`${classes.infoBox} ${classes.infoWarn}`}>
                  <ErrorOutlineIcon />
                  <span>
                    Não conseguimos enviar o e-mail de confirmação para <b>{state.email}</b> agora. Sua conta está criada normalmente: guarde seu e-mail e a senha que você definiu para entrar.
                  </span>
                </div>
              )}

              <Typography variant="subtitle2" style={{ fontWeight: 700 }}>Seus próximos passos</Typography>
              <ul className={classes.steps}>
                <li className={classes.step}><WhatsAppIcon className={classes.stepIcon} /> Conectar o WhatsApp em Conexões</li>
                <li className={classes.step}><GroupAddIcon className={classes.stepIcon} /> Cadastrar usuários e filas de atendimento</li>
                <li className={classes.step}><ForumIcon className={classes.stepIcon} /> Começar a atender e ativar a IA</li>
              </ul>

              <Button fullWidth className={classes.cta} onClick={goToLogin} endIcon={<ArrowForwardIcon />}>
                Acessar o sistema
              </Button>
              <span className={classes.small}>Entre com o e-mail {state.email} e a senha que você criou.</span>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
};

export default BemVindo;
