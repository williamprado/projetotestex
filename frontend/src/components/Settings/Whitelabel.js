import React, { useEffect, useState, useContext, useRef } from "react";

import Grid from "@material-ui/core/Grid";
import FormControl from "@material-ui/core/FormControl";
import TextField from "@material-ui/core/TextField";
import useSettings from "../../hooks/useSettings";
import { toast } from 'react-toastify';
import { makeStyles } from "@material-ui/core/styles";
import { grey, blue } from "@material-ui/core/colors";
import OnlyForSuperUser from "../OnlyForSuperUser";
import useAuth from "../../hooks/useAuth.js/index.js";

import {
  IconButton,
  InputAdornment,
  Typography,
  Button,
  Box,
  Select,
  MenuItem,
  Switch,
  FormControlLabel,
} from "@material-ui/core";

import { Colorize, AttachFile, Delete, Visibility, VisibilityOff, Edit } from "@material-ui/icons";
import ColorPicker from "../ColorPicker";
import ColorModeContext from "../../layout/themeContext";
import api from "../../services/api";
import { getBackendUrl } from "../../config";

import BrandLogo from "../BrandLogo";
import defaultLogoFavicon from "../../assets/favicon.ico";
import {
  BUTTON_COLOR_DARK_DEFAULT,
  BUTTON_COLOR_LIGHT_DEFAULT,
  SIDEBAR_GROUP_COLOR_DARK_DEFAULT,
  SIDEBAR_GROUP_COLOR_LIGHT_DEFAULT,
  SIDEBAR_BACKGROUND_COLOR_DARK_DEFAULT,
  SIDEBAR_BACKGROUND_COLOR_LIGHT_DEFAULT,
  SIDEBAR_SUBMENU_COLOR_DARK_DEFAULT,
  SIDEBAR_SUBMENU_COLOR_LIGHT_DEFAULT,
} from "../../utils/sidebarColors";
import ColorBoxModal from "../ColorBoxModal/index.js";

const DEFAULT_WELCOME_EMAIL_TEXT = "Olá {nome},\n\nA conta da empresa {empresa} foi criada no {sistema}.\nE-mail de acesso: {email}\nPlano: {plano}\nPeríodo de teste: {diasTeste} dias (até {dataVencimento}).\n\nAcesse sua conta: {link}\n\nEm caso de dúvidas, fale com nosso suporte pelo WhatsApp.";
const DEFAULT_WELCOME_WHATSAPP_TEXT = "Olá {nome}! A conta da empresa {empresa} foi criada no {sistema}. Seu plano é {plano}, com {diasTeste} dias de teste. Acesse: {link}";
const DEFAULT_RECOVERY_WHATSAPP_TEXT = "Olá {nome}. Seu código de recuperação do {sistema} é: {codigo}. Ele expira em 15 minutos. Se você não solicitou, ignore esta mensagem.";

const useStyles = makeStyles((theme) => ({
  container: {
    paddingTop: theme.spacing(4),
    paddingBottom: theme.spacing(4),
  },
  fixedHeightPaper: {
    padding: theme.spacing(2),
    display: "flex",
    overflow: "auto",
    flexDirection: "column",
    height: 240,
  },
  tab: {
    borderRadius: 4,
    width: "100%",
    "& .MuiTab-wrapper": {
      color: "#128c7e"
    },
    "& .MuiTabs-flexContainer": {
      justifyContent: "center"
    }
  },
  paper: {
    padding: theme.spacing(2),
    display: "flex",
    alignItems: "center",
    marginBottom: 12,
    width: "100%",
  },
  cardAvatar: {
    fontSize: "55px",
    color: grey[500],
    backgroundColor: "#ffffff",
    width: theme.spacing(7),
    height: theme.spacing(7),
  },
  cardTitle: {
    fontSize: "18px",
    color: blue[700],
  },
  cardSubtitle: {
    color: grey[600],
    fontSize: "14px",
  },
  alignRight: {
    textAlign: "right",
  },
  fullWidth: {
    width: "100%",
  },
  selectContainer: {
    width: "100%",
    textAlign: "left",
  },
  colorAdorment: {
    width: 20,
    height: 20,
  },
  uploadInput: {
    display: "none",
  },
  appLogoLightPreviewDiv: {
    backgroundColor: "white",
    padding: "10px",
    borderStyle: "solid",
    borderWidth: "1px",
    borderColor: "#424242",
    textAlign: "center",
  },
  appLogoDarkPreviewDiv: {
    backgroundColor: "#424242",
    padding: "10px",
    borderStyle: "solid",
    borderWidth: "1px",
    borderColor: "white",
    textAlign: "center",
  },
  appLogoFaviconPreviewDiv: {
    padding: "10px",
    borderStyle: "solid",
    borderWidth: "1px",
    borderColor: "black",
    textAlign: "center",
  },
  appLogoLightPreviewImg: {
    width: "100%",
    maxHeight: 72,
  },
  appLogoDarkPreviewImg: {
    width: "100%",
    maxHeight: 72,
  },
  appLogoFaviconPreviewImg: {
    width: "100%",
    maxHeight: 72,
    content: "url(" + ((theme.appLogoFavicon) ? theme.appLogoFavicon : "") + ")"
  },
  dashboardImagePreviewDiv: {
    backgroundColor: "white",
    padding: "10px",
    borderStyle: "solid",
    borderWidth: "1px",
    borderColor: "#424242",
    textAlign: "center",
  },
  dashboardImagePreviewImg: {
    width: "100%",
    maxHeight: 72,
  }
}));

export default function Whitelabel(props) {
  const { settings } = props;
  const classes = useStyles();
  const [settingsLoaded, setSettingsLoaded] = useState({});

  const { getCurrentUserInfo } = useAuth();
  const [currentUser, setCurrentUser] = useState({});

  const colorModeContext = useContext(ColorModeContext);
  const colorMode = colorModeContext.colorMode || colorModeContext;
  const [activeColorSetting, setActiveColorSetting] = useState(null);
  const [loginHeroCardColorModalOpen, setLoginHeroCardColorModalOpen] = useState(false);
  const [loginHeroIconColorModalOpen, setLoginHeroIconColorModalOpen] = useState(false);
  const [loginHeroTextColorModalOpen, setLoginHeroTextColorModalOpen] = useState(false);

  const logoLightInput = useRef(null);
  const logoDarkInput = useRef(null);
  const logoFaviconInput = useRef(null);
  const appNameInput = useRef(null);
  const termsImageInput = useRef(null);
  const loadingImageInput = useRef(null);
  const [appName, setAppName] = useState(settingsLoaded.appName || "");
  // URL pública da API, usada para montar webhooks de entrada (Copiloto).
  // Vazio = BACKEND_URL da instalação.
  const [publicApiUrl, setPublicApiUrl] = useState(settingsLoaded.publicApiUrl || "");
  const [termsText, setTermsText] = useState(settingsLoaded.termsText || "");
  const [loginHeroTitle, setLoginHeroTitle] = useState(settingsLoaded.loginHeroTitle || "");
  const [loginHeroSubtitle, setLoginHeroSubtitle] = useState(settingsLoaded.loginHeroSubtitle || "");
  const [loginWelcomeTitle, setLoginWelcomeTitle] = useState(settingsLoaded.loginWelcomeTitle || "");
  const [loginWelcomeSubtitle, setLoginWelcomeSubtitle] = useState(settingsLoaded.loginWelcomeSubtitle || "");
  const [loginCopyrightName, setLoginCopyrightName] = useState(settingsLoaded.loginCopyrightName || "");
  const [trialDays, setTrialDays] = useState(settingsLoaded.trialDays || "14");
  const [welcomeEmailText, setWelcomeEmailText] = useState(settingsLoaded.welcomeEmailText || "");
  const [welcomeWhatsappText, setWelcomeWhatsappText] = useState(settingsLoaded.welcomeWhatsappText || "");
  const [recoveryWhatsappText, setRecoveryWhatsappText] = useState(settingsLoaded.passwordRecoveryWhatsappText || DEFAULT_RECOVERY_WHATSAPP_TEXT);
  const [welcomeWhatsappId, setWelcomeWhatsappId] = useState(settingsLoaded.welcomeWhatsappId || "");
  const [supportWhatsappNumber, setSupportWhatsappNumber] = useState(settingsLoaded.supportWhatsappNumber || "");
  const [availableWelcomeWhatsapps, setAvailableWelcomeWhatsapps] = useState([]);
  const [smtpHost, setSmtpHost] = useState(settingsLoaded.smtpHost || "");
  const [smtpPort, setSmtpPort] = useState(settingsLoaded.smtpPort || "587");
  const [smtpUser, setSmtpUser] = useState(settingsLoaded.smtpUser || "");
  const [smtpPass, setSmtpPass] = useState(settingsLoaded.smtpPass || "");
  const [smtpFrom, setSmtpFrom] = useState(settingsLoaded.smtpFrom || "");
  const [smtpFromName, setSmtpFromName] = useState(settingsLoaded.smtpFromName || "");
  const [smtpSecure, setSmtpSecure] = useState(settingsLoaded.smtpSecure === "true" || settingsLoaded.smtpSecure === true);
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [smtpTestEmail, setSmtpTestEmail] = useState("");
  const [smtpTesting, setSmtpTesting] = useState(false);

  // Testa o SMTP do superadmin (esta configuração do Whitelabel ou a página
  // SMTP da empresa 1): é por ele que saem os e-mails de cadastro,
  // boas-vindas e recuperação de senha.
  const handleTestSmtp = async () => {
    const target = String(smtpTestEmail || "").trim();
    if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      toast.warning("Informe um e-mail de destino válido para o teste.");
      return;
    }
    setSmtpTesting(true);
    try {
      await api.post("/smtp/test", { emailDestino: target });
      toast.success(`E-mail de teste enviado para ${target}. Confira a caixa de entrada (e o spam).`);
    } catch (err) {
      const message = err?.response?.data?.error || err?.response?.data?.message || "Falha ao testar o SMTP.";
      toast.error(message);
    } finally {
      setSmtpTesting(false);
    }
  };
  
  // API Keys para IA
  const [openaiApiKey, setOpenaiApiKey] = useState(settingsLoaded.openaiApiKey || "");
  const [geminiApiKey, setGeminiApiKey] = useState(settingsLoaded.geminiApiKey || "");
  const [aiProvider, setAiProvider] = useState(settingsLoaded.aiProvider || "openai");
  const [crmAiSystemPrompt, setCrmAiSystemPrompt] = useState(settingsLoaded.crmAiSystemPrompt || "");
  const [showOpenaiKey, setShowOpenaiKey] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  
  // Configurações de Integrações
  const [verifyToken, setVerifyToken] = useState(settingsLoaded.verifyToken || "");
  const [facebookAppId, setFacebookAppId] = useState(settingsLoaded.facebookAppId || "");
  const [facebookAppSecret, setFacebookAppSecret] = useState(settingsLoaded.facebookAppSecret || "");
  const [googleClientId, setGoogleClientId] = useState(settingsLoaded.googleClientId || "");
  const [googleClientSecret, setGoogleClientSecret] = useState(settingsLoaded.googleClientSecret || "");
  const [googleRedirectUri, setGoogleRedirectUri] = useState(settingsLoaded.googleRedirectUri || "");
  const [showFacebookSecret, setShowFacebookSecret] = useState(false);
  const [showGoogleSecret, setShowGoogleSecret] = useState(false);

  const { update } = useSettings();

  function updateSettingsLoaded(key, value) {
    console.log("|=========== updateSettingsLoaded ==========|")
    console.log(key, value)
    console.log("|===========================================|")
    if (key === 'primaryColorLight' || key === 'primaryColorDark' || key === 'appName' ||
        key === 'buttonColorLight' || key === 'buttonColorDark') {
      localStorage.setItem(key, value);
    };
    const newSettings = { ...settingsLoaded };
    newSettings[key] = value;
    setSettingsLoaded(newSettings);
  }

  useEffect(() => {
    getCurrentUserInfo().then(
      (u) => {
        setCurrentUser(u);
      }
    );

    if (Array.isArray(settings) && settings.length) {
      const primaryColorLight = settings.find((s) => s.key === "primaryColorLight")?.value;
      const primaryColorDark = settings.find((s) => s.key === "primaryColorDark")?.value;
      const appLogoLight = settings.find((s) => s.key === "appLogoLight")?.value;
      const appLogoDark = settings.find((s) => s.key === "appLogoDark")?.value;
      const appLogoFavicon = settings.find((s) => s.key === "appLogoFavicon")?.value;
      const appLogoLoading = settings.find((s) => s.key === "appLogoLoading")?.value;
      const appName = settings.find((s) => s.key === "appName")?.value;
      const publicApiUrl = settings.find((s) => s.key === "publicApiUrl")?.value;
      setPublicApiUrl(publicApiUrl || "");
      const termsImage = settings.find((s) => s.key === "termsImage")?.value;
      const termsText = settings.find((s) => s.key === "termsText")?.value;
      const loginHeroPreset = settings.find((s) => s.key === "loginHeroPreset")?.value;
      const loginHeroTitle = settings.find((s) => s.key === "loginHeroTitle")?.value;
      const loginHeroSubtitle = settings.find((s) => s.key === "loginHeroSubtitle")?.value;
      const loginHeroCardColor = settings.find((s) => s.key === "loginHeroCardColor")?.value;
      const loginHeroIconColor = settings.find((s) => s.key === "loginHeroIconColor")?.value;
      const loginHeroTextColor = settings.find((s) => s.key === "loginHeroTextColor")?.value;
      const loginHeroIconSet = settings.find((s) => s.key === "loginHeroIconSet")?.value;
      const loginWelcomeTitle = settings.find((s) => s.key === "loginWelcomeTitle")?.value;
      const loginWelcomeSubtitle = settings.find((s) => s.key === "loginWelcomeSubtitle")?.value;
      const loginCopyrightName = settings.find((s) => s.key === "loginCopyrightName")?.value;
      const trialDays = settings.find((s) => s.key === "trialDays")?.value;
      const welcomeEmailText = settings.find((s) => s.key === "welcomeEmailText")?.value;
      const welcomeWhatsappText = settings.find((s) => s.key === "welcomeWhatsappText")?.value;
      const passwordRecoveryWhatsappText = settings.find((s) => s.key === "passwordRecoveryWhatsappText")?.value;
      const welcomeWhatsappId = settings.find((s) => s.key === "welcomeWhatsappId")?.value;
      const supportWhatsappNumber = settings.find((s) => s.key === "supportWhatsappNumber")?.value;
      const smtpHost = settings.find((s) => s.key === "smtpHost")?.value;
      const smtpPort = settings.find((s) => s.key === "smtpPort")?.value;
      const smtpUser = settings.find((s) => s.key === "smtpUser")?.value;
      const smtpPass = settings.find((s) => s.key === "smtpPass")?.value;
      const smtpFrom = settings.find((s) => s.key === "smtpFrom")?.value;
      const smtpFromName = settings.find((s) => s.key === "smtpFromName")?.value;
      const smtpSecure = settings.find((s) => s.key === "smtpSecure")?.value;
      const openaiApiKey = settings.find((s) => s.key === "openaiApiKey")?.value;
      const geminiApiKey = settings.find((s) => s.key === "geminiApiKey")?.value;
      const aiProvider = settings.find((s) => s.key === "aiProvider")?.value;
      const crmAiSystemPrompt = settings.find((s) => s.key === "crmAiSystemPrompt")?.value;
      const verifyToken = settings.find((s) => s.key === "verifyToken")?.value;
      const facebookAppId = settings.find((s) => s.key === "facebookAppId")?.value;
      const facebookAppSecret = settings.find((s) => s.key === "facebookAppSecret")?.value;
      const googleClientId = settings.find((s) => s.key === "googleClientId")?.value;
      const googleClientSecret = settings.find((s) => s.key === "googleClientSecret")?.value;
      const googleRedirectUri = settings.find((s) => s.key === "googleRedirectUri")?.value;
      const buttonColorLight = settings.find((s) => s.key === "buttonColorLight")?.value;
      const buttonColorDark = settings.find((s) => s.key === "buttonColorDark")?.value;
      const legacyGroupColor = settings.find((s) => s.key === "sidebarGroupBackgroundColor")?.value;
      const legacySubmenuColor = settings.find((s) => s.key === "sidebarSubmenuBackgroundColor")?.value;
      const sidebarGroupBackgroundColorLight = settings.find((s) => s.key === "sidebarGroupBackgroundColorLight")?.value || SIDEBAR_GROUP_COLOR_LIGHT_DEFAULT;
      const sidebarGroupBackgroundColorDark = settings.find((s) => s.key === "sidebarGroupBackgroundColorDark")?.value || legacyGroupColor || SIDEBAR_GROUP_COLOR_DARK_DEFAULT;
      const sidebarSubmenuBackgroundColorLight = settings.find((s) => s.key === "sidebarSubmenuBackgroundColorLight")?.value || legacySubmenuColor || SIDEBAR_SUBMENU_COLOR_LIGHT_DEFAULT;
      const sidebarSubmenuBackgroundColorDark = settings.find((s) => s.key === "sidebarSubmenuBackgroundColorDark")?.value || SIDEBAR_SUBMENU_COLOR_DARK_DEFAULT;
      const sidebarBackgroundColorLight = settings.find((s) => s.key === "sidebarBackgroundColorLight")?.value || SIDEBAR_BACKGROUND_COLOR_LIGHT_DEFAULT;
      const sidebarBackgroundColorDark = settings.find((s) => s.key === "sidebarBackgroundColorDark")?.value || SIDEBAR_BACKGROUND_COLOR_DARK_DEFAULT;

      setAppName(appName || "");
      setTermsText(termsText || "");
      setLoginHeroTitle(loginHeroTitle || "");
      setLoginHeroSubtitle(loginHeroSubtitle || "");
      setLoginWelcomeTitle(loginWelcomeTitle || "");
      setLoginWelcomeSubtitle(loginWelcomeSubtitle || "");
      setLoginCopyrightName(loginCopyrightName || "");
      setTrialDays(trialDays || "14");
      setWelcomeEmailText(welcomeEmailText || DEFAULT_WELCOME_EMAIL_TEXT);
      setWelcomeWhatsappText(welcomeWhatsappText || DEFAULT_WELCOME_WHATSAPP_TEXT);
      setRecoveryWhatsappText(passwordRecoveryWhatsappText || DEFAULT_RECOVERY_WHATSAPP_TEXT);
      setWelcomeWhatsappId(welcomeWhatsappId || "");
      setSupportWhatsappNumber(supportWhatsappNumber || "");
      setSmtpHost(smtpHost || "");
      setSmtpPort(smtpPort || "587");
      setSmtpUser(smtpUser || "");
      setSmtpPass(smtpPass || "");
      setSmtpFrom(smtpFrom || "");
      setSmtpFromName(smtpFromName || "");
      setSmtpSecure(smtpSecure === "true" || smtpSecure === true || Number(smtpPort) === 465);
      setOpenaiApiKey(openaiApiKey || "");
      setGeminiApiKey(geminiApiKey || "");
      setAiProvider(aiProvider || "openai");
      setCrmAiSystemPrompt(crmAiSystemPrompt || "");
      setVerifyToken(verifyToken || "");
      setFacebookAppId(facebookAppId || "");
      setFacebookAppSecret(facebookAppSecret || "");
      setGoogleClientId(googleClientId || "");
      setGoogleClientSecret(googleClientSecret || "");
      setGoogleRedirectUri(googleRedirectUri || "");
      setSettingsLoaded({ ...settingsLoaded, primaryColorLight: primaryColorLight || "#065183", primaryColorDark: primaryColorDark || "#39ACE7", buttonColorLight: buttonColorLight || BUTTON_COLOR_LIGHT_DEFAULT, buttonColorDark: buttonColorDark || BUTTON_COLOR_DARK_DEFAULT, sidebarBackgroundColorLight, sidebarBackgroundColorDark, sidebarGroupBackgroundColorLight, sidebarGroupBackgroundColorDark, sidebarSubmenuBackgroundColorLight, sidebarSubmenuBackgroundColorDark, appLogoLight, appLogoDark, appLogoFavicon, appLogoLoading, appName, publicApiUrl, termsImage, termsText, loginHeroPreset, loginHeroTitle, loginHeroSubtitle, loginHeroCardColor, loginHeroIconColor, loginHeroTextColor, loginHeroIconSet, loginWelcomeTitle, loginWelcomeSubtitle, loginCopyrightName, trialDays, welcomeEmailText: welcomeEmailText || DEFAULT_WELCOME_EMAIL_TEXT, welcomeWhatsappText: welcomeWhatsappText || DEFAULT_WELCOME_WHATSAPP_TEXT, passwordRecoveryWhatsappText: passwordRecoveryWhatsappText || DEFAULT_RECOVERY_WHATSAPP_TEXT, welcomeWhatsappId, supportWhatsappNumber, smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom, smtpFromName, smtpSecure, openaiApiKey, geminiApiKey, aiProvider, crmAiSystemPrompt, verifyToken, facebookAppId, facebookAppSecret, googleClientId, googleClientSecret, googleRedirectUri });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  useEffect(() => {
    if (!currentUser?.super) return;
    api.get("/whatsapp?session=0")
      .then(({ data }) => setAvailableWelcomeWhatsapps((Array.isArray(data) ? data : []).filter(channel => channel.status === "CONNECTED")))
      .catch(() => setAvailableWelcomeWhatsapps([]));
  }, [currentUser?.super]);

  async function handleSaveSetting(key, value) {
    if (key === "smtpPass" && typeof value === "string" && value.includes("****")) return;
    const saved = await update({
      key,
      value,
    });
    const safeValue = key === "smtpPass" ? (saved?.value || "") : value;
    updateSettingsLoaded(key, safeValue);
    colorMode.setThemeColor?.(key, safeValue);
    if (key === "smtpPass") setSmtpPass(safeValue);
    toast.success("Operação atualizada com sucesso.");
  }

  const renderThemeColorSetting = (key, label, defaultColor) => {
    const value = settingsLoaded[key] || defaultColor;
    return (
      <Grid xs={12} sm={6} md={4} item key={key}>
        <FormControl className={classes.selectContainer}>
          <TextField
            id={`${key}-field`}
            label={label}
            variant="standard"
            value={value}
            onClick={() => setActiveColorSetting(key)}
            InputProps={{
              readOnly: true,
              startAdornment: <InputAdornment position="start"><div className={classes.colorAdorment} style={{ backgroundColor: value }} /></InputAdornment>,
              endAdornment: <InputAdornment position="end">
                <IconButton aria-label={`Escolher ${label}`} onClick={() => setActiveColorSetting(key)}><Colorize /></IconButton>
                <IconButton aria-label={`Restaurar ${label}`} onClick={event => { event.stopPropagation(); handleSaveSetting(key, defaultColor); }}><Delete /></IconButton>
              </InputAdornment>,
            }}
          />
        </FormControl>
        <ColorBoxModal
          open={activeColorSetting === key}
          handleClose={() => setActiveColorSetting(null)}
          onChange={color => handleSaveSetting(key, `#${color.hex}`)}
          currentColor={value}
        />
      </Grid>
    );
  };

  async function handleApplyLoginPreset(preset) {
    const presets = {
      default: {
        loginHeroPreset: "default",
        loginHeroTitle: "Melhore o Desempenho do Seu Negócio",
        loginHeroSubtitle: "Soluções completas para atendimento ao cliente",
        loginHeroCardColor: "",
        loginHeroIconColor: "",
        loginHeroTextColor: "#ffffff",
        loginHeroIconSet: "social",
        loginWelcomeTitle: "Olá, Seja Bem-vindo! 👋",
        loginWelcomeSubtitle: "Digite seu e-mail, telefone ou usuário para acessar",
        loginCopyrightName: "CopyRight Todos os direitos reservados",
      },
      clean: {
        loginHeroPreset: "clean",
        loginHeroTitle: "Atendimento em um só lugar",
        loginHeroSubtitle: "Organize conversas, equipe e resultados com mais clareza.",
        loginHeroCardColor: "rgba(15, 23, 42, 0.72)",
        loginHeroIconColor: "#111827",
        loginHeroTextColor: "#ffffff",
        loginHeroIconSet: "whatsapp",
        loginWelcomeTitle: "Acesse sua central",
        loginWelcomeSubtitle: "Entre com e-mail, telefone ou usuário.",
        loginCopyrightName: "CopyRight Todos os direitos reservados",
      },
      minimal: {
        loginHeroPreset: "minimal",
        loginHeroTitle: "Bem-vindo",
        loginHeroSubtitle: "Acesse o painel para continuar.",
        loginHeroCardColor: "rgba(255, 255, 255, 0.16)",
        loginHeroIconColor: "#0f172a",
        loginHeroTextColor: "#ffffff",
        loginHeroIconSet: "none",
        loginWelcomeTitle: "Entrar",
        loginWelcomeSubtitle: "Informe seus dados de acesso.",
        loginCopyrightName: "CopyRight Todos os direitos reservados",
      }
    };

    const next = presets[preset] || presets.default;
    await Promise.all(Object.entries(next).map(([key, value]) => update({ key, value })));
    setLoginHeroTitle(next.loginHeroTitle);
    setLoginHeroSubtitle(next.loginHeroSubtitle);
    setLoginWelcomeTitle(next.loginWelcomeTitle);
    setLoginWelcomeSubtitle(next.loginWelcomeSubtitle);
    setLoginCopyrightName(next.loginCopyrightName);
    setSettingsLoaded({ ...settingsLoaded, ...next });
    toast.success("Padrão da página de login aplicado com sucesso.");
  }

  const uploadLogo = async (e, mode) => {
    if (!e.target.files) {
      return;
    }

    const file = e.target.files[0];
    const formData = new FormData();

    formData.append("typeArch", "logo");
    formData.append("mode", mode);
    formData.append("file", file);

    await api.post("/settings-whitelabel/logo", formData, {
      onUploadProgress: (event) => {
        let progress = Math.round(
          (event.loaded * 100) / event.total
        );
        console.log(
          `A imagem está ${progress}% carregada... `
        );
      },
    }).then((response) => {
      updateSettingsLoaded(`appLogo${mode}`, response.data);
      if (mode === "Loading") {
        toast.success("Imagem de loading atualizada com sucesso!");
      } else {
        colorMode[`setAppLogo${mode}`](getBackendUrl() + "/public/" + response.data);
      }
    }).catch((err) => {
      console.error(
        `Houve um problema ao realizar o upload da imagem.`
      );
      console.log(err);
      toast.error("Erro ao fazer upload da imagem.");
    });
  };

  const uploadTermsImage = async (e) => {
    if (!e.target.files) {
      return;
    }

    const file = e.target.files[0];
    const formData = new FormData();

    formData.append("typeArch", "terms");
    formData.append("mode", "Image");
    formData.append("file", file);

    await api.post("/settings-whitelabel/logo", formData, {
      onUploadProgress: (event) => {
        let progress = Math.round(
          (event.loaded * 100) / event.total
        );
        console.log(
          `Progresso do upload da imagem de termos: ${progress}%`
        );
      },
    }).then((response) => {
      updateSettingsLoaded("termsImage", response.data);
      toast.success("Imagem de termos atualizada com sucesso.");
    }).catch((err) => {
      console.error(
        `Houve um problema ao realizar o upload da imagem.`
      );
      console.log(err);
      toast.error("Erro ao fazer upload da imagem.");
    });
  };


  return (
    <>
      <Grid spacing={3} container>
        <OnlyForSuperUser
          user={currentUser}
          yes={() => (
            <>
                            <Grid xs={12} item>
                <Typography variant="h6">Tema do sistema</Typography>
                <Typography variant="body2" color="textSecondary">
                  As cores abaixo são aplicadas somente às telas internas após o login. Páginas públicas mantêm o tema claro próprio.
                </Typography>
              </Grid>
              <Grid xs={12} item><Typography variant="subtitle1">Modo claro</Typography></Grid>
              {renderThemeColorSetting("primaryColorLight", "Cor do sistema — modo claro", "#065183")}
              {renderThemeColorSetting("buttonColorLight", "Cor dos botões — modo claro", BUTTON_COLOR_LIGHT_DEFAULT)}
              {renderThemeColorSetting("sidebarBackgroundColorLight", "Fundo da barra lateral — modo claro", SIDEBAR_BACKGROUND_COLOR_LIGHT_DEFAULT)}
              {renderThemeColorSetting("sidebarGroupBackgroundColorLight", "Grupos do menu — modo claro", SIDEBAR_GROUP_COLOR_LIGHT_DEFAULT)}
              {renderThemeColorSetting("sidebarSubmenuBackgroundColorLight", "Submenus — modo claro", SIDEBAR_SUBMENU_COLOR_LIGHT_DEFAULT)}
              <Grid xs={12} item><Typography variant="subtitle1">Modo escuro</Typography></Grid>
              {renderThemeColorSetting("primaryColorDark", "Cor do sistema — modo escuro", "#39ACE7")}
              {renderThemeColorSetting("buttonColorDark", "Cor dos botões — modo escuro", BUTTON_COLOR_DARK_DEFAULT)}
              {renderThemeColorSetting("sidebarBackgroundColorDark", "Fundo da barra lateral — modo escuro", SIDEBAR_BACKGROUND_COLOR_DARK_DEFAULT)}
              {renderThemeColorSetting("sidebarGroupBackgroundColorDark", "Grupos do menu — modo escuro", SIDEBAR_GROUP_COLOR_DARK_DEFAULT)}
              {renderThemeColorSetting("sidebarSubmenuBackgroundColorDark", "Submenus — modo escuro", SIDEBAR_SUBMENU_COLOR_DARK_DEFAULT)}
              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="appname-field"
                    label="Nome do sistema"
                    variant="standard"
                    name="appName"
                    value={appName}
                    inputRef={appNameInput}
                    onChange={(e) => {
                      setAppName(e.target.value);
                    }}
                    onBlur={async (_) => {
                      await handleSaveSetting("appName", appName);
                      colorMode.setAppName(appName || "KMENU");
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                        borderRadius: "0px",
                      },
                    }}
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="public-api-url-field"
                    label="URL pública da API (opcional)"
                    variant="standard"
                    name="publicApiUrl"
                    value={publicApiUrl}
                    onChange={(e) => setPublicApiUrl(e.target.value)}
                    onBlur={async () => {
                      const value = publicApiUrl.trim().replace(/\/+$/, "");
                      if (value && !/^https?:\/\//i.test(value)) {
                        toast.error("Informe a URL completa, começando com https://");
                        return;
                      }
                      if (value !== (settingsLoaded.publicApiUrl || "")) {
                        setPublicApiUrl(value);
                        await handleSaveSetting("publicApiUrl", value);
                      }
                    }}
                    placeholder="https://api.seudominio.com.br"
                    helperText="Base das URLs de webhook do Copiloto. Vazio usa a URL da API configurada na instalação."
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                        borderRadius: "0px",
                      },
                    }}
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="logo-light-upload-field"
                    label="Logotipo claro"
                    variant="standard"
                    value={settingsLoaded.appLogoLight || ""}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                        borderRadius: "0px",
                      },
                      endAdornment: (
                        <>
                          {settingsLoaded.appLogoLight &&
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                handleSaveSetting("appLogoLight", "");
                                colorMode.setAppLogoLight(null);
                              }}
                            >
                              <Delete />
                            </IconButton>
                          }
                          <input
                            type="file"
                            id="upload-logo-light-button"
                            ref={logoLightInput}
                            className={classes.uploadInput}
                            onChange={(e) => uploadLogo(e, "Light")}
                          />
                          <label htmlFor="upload-logo-light-button">
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                logoLightInput.current.click();
                              }}
                            >
                              <AttachFile />
                            </IconButton>
                          </label>
                        </>
                      ),
                    }}
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="logo-favicon-upload-field"
                    label="Favicon"
                    variant="standard"
                    value={settingsLoaded.appLogoFavicon || ""}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                        borderRadius: "0px",
                      },
                      endAdornment: (
                        <>
                          {settingsLoaded.appLogoFavicon &&
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                handleSaveSetting("appLogoFavicon", "");
                                colorMode.setAppLogoFavicon(defaultLogoFavicon);
                              }}
                            >
                              <Delete />
                            </IconButton>
                          }
                          <input
                            type="file"
                            id="upload-logo-favicon-button"
                            ref={logoFaviconInput}
                            className={classes.uploadInput}
                            onChange={(e) => uploadLogo(e, "Favicon")}
                          />
                          <label htmlFor="upload-logo-favicon-button">
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                logoFaviconInput.current.click();
                              }}
                            >
                              <AttachFile />
                            </IconButton>
                          </label>
                        </>
                      ),
                    }}
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <div className={classes.appLogoLightPreviewDiv}>
                  <BrandLogo variant="light" className={classes.appLogoLightPreviewImg} alt="light-logo-preview" />
                </div>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <div className={classes.appLogoFaviconPreviewDiv}>
                  <img className={classes.appLogoFaviconPreviewImg} alt="favicon-preview" />
                </div>
              </Grid>

              {/* Animação de Loading Customizada */}
              <Grid xs={12} item style={{ marginTop: 24 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Animação de Carregamento
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Personalize a animação de loading do sistema. Formatos aceitos: GIF, PNG, JPG, WEBP (máx 5MB).
                </Typography>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="loading-image-upload-field"
                    label="Imagem de Loading"
                    variant="standard"
                    value={settingsLoaded.appLogoLoading || ""}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                        borderRadius: "0px",
                      },
                      endAdornment: (
                        <>
                          {settingsLoaded.appLogoLoading &&
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                handleSaveSetting("appLogoLoading", "");
                              }}
                            >
                              <Delete />
                            </IconButton>
                          }
                          <input
                            type="file"
                            id="upload-loading-image-button"
                            ref={loadingImageInput}
                            className={classes.uploadInput}
                            onChange={(e) => uploadLogo(e, "Loading")}
                            accept="image/jpeg,image/png,image/gif,image/webp"
                          />
                          <label htmlFor="upload-loading-image-button">
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                loadingImageInput.current.click();
                              }}
                            >
                              <AttachFile />
                            </IconButton>
                          </label>
                        </>
                      ),
                    }}
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                {settingsLoaded.appLogoLoading && (
                  <div style={{ padding: 10, border: "1px solid #e0e0e0", borderRadius: 8, textAlign: "center", backgroundColor: "#f5f5f5" }}>
                    <img 
                      src={`${getBackendUrl()}/public/${settingsLoaded.appLogoLoading}`}
                      alt="loading-preview"
                      style={{ width: "100%", maxHeight: 72, objectFit: "contain" }}
                    />
                  </div>
                )}
              </Grid>

              {/* Imagem de Fundo - Login e Cadastro */}
              <Grid xs={12} item style={{ marginTop: 24 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Imagem de Fundo (Login e Cadastro)
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Esta imagem será exibida como fundo nas telas de login e cadastro do sistema.
                </Typography>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="terms-image-upload-field"
                    label="Imagem de Fundo"
                    variant="standard"
                    value={settingsLoaded.termsImage || ""}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                        borderRadius: "0px",
                      },
                      endAdornment: (
                        <>
                          {settingsLoaded.termsImage &&
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                handleSaveSetting("termsImage", "");
                              }}
                            >
                              <Delete />
                            </IconButton>
                          }
                          <input
                            type="file"
                            id="upload-terms-image-button"
                            ref={termsImageInput}
                            className={classes.uploadInput}
                            onChange={uploadTermsImage}
                            accept="image/*"
                          />
                          <label htmlFor="upload-terms-image-button">
                            <IconButton
                              size="small"
                              color="default"
                              onClick={() => {
                                termsImageInput.current.click();
                              }}
                            >
                              <AttachFile />
                            </IconButton>
                          </label>
                        </>
                      ),
                    }}
                  />
                </FormControl>
              </Grid>

              {/* Preview da Imagem de Termos */}
              <Grid xs={12} sm={6} md={4} item>
                {settingsLoaded.termsImage && (
                  <div className={classes.appLogoLightPreviewDiv}>
                    <img 
                      src={getBackendUrl() + "/public/" + settingsLoaded.termsImage} 
                      alt="terms-image-preview" 
                      style={{ width: "100%", maxHeight: 150, objectFit: "contain" }}
                    />
                  </div>
                )}
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
              </Grid>

              {/* Personalização da Página de Login */}
              <Grid xs={12} item style={{ marginTop: 24 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Página de Login
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Ajuste textos, cores e ícones do card lateral sem alterar a estrutura segura do login.
                </Typography>
                <Box display="flex" flexWrap="wrap" style={{ gap: 8, marginBottom: 16 }}>
                  <Button variant="outlined" size="small" onClick={() => handleApplyLoginPreset("default")}>
                    Padrão atual
                  </Button>
                  <Button variant="outlined" size="small" onClick={() => handleApplyLoginPreset("clean")}>
                    Consultivo
                  </Button>
                  <Button variant="outlined" size="small" onClick={() => handleApplyLoginPreset("minimal")}>
                    Minimalista
                  </Button>
                </Box>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Título do card"
                    variant="standard"
                    value={loginHeroTitle}
                    onChange={(e) => setLoginHeroTitle(e.target.value)}
                    onBlur={() => {
                      if (loginHeroTitle !== settingsLoaded.loginHeroTitle) {
                        handleSaveSetting("loginHeroTitle", loginHeroTitle);
                      }
                    }}
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                  />
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Subtítulo do card"
                    variant="standard"
                    value={loginHeroSubtitle}
                    onChange={(e) => setLoginHeroSubtitle(e.target.value)}
                    onBlur={() => {
                      if (loginHeroSubtitle !== settingsLoaded.loginHeroSubtitle) {
                        handleSaveSetting("loginHeroSubtitle", loginHeroSubtitle);
                      }
                    }}
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                  />
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Ícones do card"
                    variant="standard"
                    select
                    value={settingsLoaded.loginHeroIconSet || "social"}
                    onChange={(e) => handleSaveSetting("loginHeroIconSet", e.target.value)}
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                  >
                    <MenuItem value="social">WhatsApp, Facebook e Instagram</MenuItem>
                    <MenuItem value="whatsapp">Somente WhatsApp</MenuItem>
                    <MenuItem value="none">Sem ícones</MenuItem>
                  </TextField>
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Título do login"
                    variant="standard"
                    value={loginWelcomeTitle}
                    onChange={(e) => setLoginWelcomeTitle(e.target.value)}
                    onBlur={() => {
                      if (loginWelcomeTitle !== settingsLoaded.loginWelcomeTitle) {
                        handleSaveSetting("loginWelcomeTitle", loginWelcomeTitle);
                      }
                    }}
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                  />
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Subtítulo do login"
                    variant="standard"
                    value={loginWelcomeSubtitle}
                    onChange={(e) => setLoginWelcomeSubtitle(e.target.value)}
                    onBlur={() => {
                      if (loginWelcomeSubtitle !== settingsLoaded.loginWelcomeSubtitle) {
                        handleSaveSetting("loginWelcomeSubtitle", loginWelcomeSubtitle);
                      }
                    }}
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                  />
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Nome no copyright"
                    variant="standard"
                    value={loginCopyrightName}
                    onChange={(e) => setLoginCopyrightName(e.target.value)}
                    onBlur={() => {
                      if (loginCopyrightName !== settingsLoaded.loginCopyrightName) {
                        handleSaveSetting("loginCopyrightName", loginCopyrightName);
                      }
                    }}
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                    placeholder="Nome da empresa"
                  />
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Cor do card"
                    variant="standard"
                    value={settingsLoaded.loginHeroCardColor || ""}
                    onClick={() => setLoginHeroCardColorModalOpen(true)}
                    InputProps={{
                      style: { backgroundColor: "#ffffff" },
                      startAdornment: (
                        <InputAdornment position="start">
                          <div style={{ backgroundColor: settingsLoaded.loginHeroCardColor || "rgba(255,255,255,0.1)" }} className={classes.colorAdorment}></div>
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <IconButton size="small" color="default" onClick={() => setLoginHeroCardColorModalOpen(true)}>
                          <Colorize />
                        </IconButton>
                      ),
                    }}
                  />
                </FormControl>
                <ColorBoxModal
                  open={loginHeroCardColorModalOpen}
                  handleClose={() => setLoginHeroCardColorModalOpen(false)}
                  onChange={(color) => handleSaveSetting("loginHeroCardColor", `#${color.hex}`)}
                  currentColor={settingsLoaded.loginHeroCardColor?.startsWith("#") ? settingsLoaded.loginHeroCardColor : "#1f2937"}
                />
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Cor dos ícones"
                    variant="standard"
                    value={settingsLoaded.loginHeroIconColor || ""}
                    onClick={() => setLoginHeroIconColorModalOpen(true)}
                    InputProps={{
                      style: { backgroundColor: "#ffffff" },
                      startAdornment: (
                        <InputAdornment position="start">
                          <div style={{ backgroundColor: settingsLoaded.loginHeroIconColor || settingsLoaded.primaryColorLight }} className={classes.colorAdorment}></div>
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <IconButton size="small" color="default" onClick={() => setLoginHeroIconColorModalOpen(true)}>
                          <Colorize />
                        </IconButton>
                      ),
                    }}
                  />
                </FormControl>
                <ColorBoxModal
                  open={loginHeroIconColorModalOpen}
                  handleClose={() => setLoginHeroIconColorModalOpen(false)}
                  onChange={(color) => handleSaveSetting("loginHeroIconColor", `#${color.hex}`)}
                  currentColor={settingsLoaded.loginHeroIconColor || settingsLoaded.primaryColorLight}
                />
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Cor do texto do card"
                    variant="standard"
                    value={settingsLoaded.loginHeroTextColor || ""}
                    onClick={() => setLoginHeroTextColorModalOpen(true)}
                    InputProps={{
                      style: { backgroundColor: "#ffffff" },
                      startAdornment: (
                        <InputAdornment position="start">
                          <div style={{ backgroundColor: settingsLoaded.loginHeroTextColor || "#ffffff" }} className={classes.colorAdorment}></div>
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <IconButton size="small" color="default" onClick={() => setLoginHeroTextColorModalOpen(true)}>
                          <Colorize />
                        </IconButton>
                      ),
                    }}
                  />
                </FormControl>
                <ColorBoxModal
                  open={loginHeroTextColorModalOpen}
                  handleClose={() => setLoginHeroTextColorModalOpen(false)}
                  onChange={(color) => handleSaveSetting("loginHeroTextColor", `#${color.hex}`)}
                  currentColor={settingsLoaded.loginHeroTextColor || "#ffffff"}
                />
              </Grid>

              {/* Texto de Termos */}
              <Grid xs={12} item style={{ marginTop: 24 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Termos de Uso
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Este texto será exibido no modal de termos durante o cadastro de novos usuários.
                </Typography>
              </Grid>
              <Grid xs={12} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="terms-text-field"
                    label="Texto de Termos de Uso"
                    variant="outlined"
                    multiline
                    rows={6}
                    value={termsText}
                    onChange={(e) => setTermsText(e.target.value)}
                    onBlur={() => {
                      if (termsText !== settingsLoaded.termsText) {
                        handleSaveSetting("termsText", termsText);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="Digite aqui os termos de uso do sistema..."
                  />
                </FormControl>
              </Grid>

              {/* Configurações de Teste */}
              <Grid xs={12} item style={{ marginTop: 24 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Período de Teste
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Defina quantos dias de teste as novas empresas terão ao se cadastrar.
                </Typography>
              </Grid>
              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="trial-days-field"
                    label="Dias de Teste"
                    variant="standard"
                    type="number"
                    value={trialDays}
                    onChange={(e) => setTrialDays(e.target.value)}
                    onBlur={() => {
                      if (trialDays !== settingsLoaded.trialDays) {
                        handleSaveSetting("trialDays", trialDays);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                      inputProps: { min: 1, max: 365 }
                    }}
                  />
                </FormControl>
              </Grid>

              {/* Mensagens de Boas-vindas */}
              <Grid xs={12} item style={{ marginTop: 24 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Mensagens de Boas-vindas
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Configure as mensagens enviadas quando uma nova empresa se cadastra. 
                  Variáveis disponíveis: {"{nome}"}, {"{email}"}, {"{empresa}"}, {"{telefone}"}, {"{plano}"}, {"{senha}"}, {"{diasTeste}"}, {"{dataVencimento}"}, {"{link}"}, {"{sistema}"}, {"{suporte}"}
                </Typography>
              </Grid>
              <Grid xs={12} sm={6} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="welcome-email-text-field"
                    label="Texto do E-mail de Boas-vindas"
                    variant="outlined"
                    multiline
                    rows={6}
                    value={welcomeEmailText}
                    onChange={(e) => setWelcomeEmailText(e.target.value)}
                    onBlur={() => {
                      if (welcomeEmailText !== settingsLoaded.welcomeEmailText) {
                        handleSaveSetting("welcomeEmailText", welcomeEmailText);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="Olá {nome}, seja bem-vindo ao {empresa}! Seu acesso foi criado com sucesso..."
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} item>
                <FormControl className={classes.selectContainer}>
                  <Select
                    value={welcomeWhatsappId}
                    displayEmpty
                    onChange={(e) => {
                      const value = e.target.value;
                      setWelcomeWhatsappId(value);
                      handleSaveSetting("welcomeWhatsappId", value);
                    }}
                    style={{ backgroundColor: "#ffffff" }}
                  >
                    <MenuItem value="">Usar canal padrão para boas-vindas (recuperação via WhatsApp desativada)</MenuItem>
                    {welcomeWhatsappId && !availableWelcomeWhatsapps.some(channel => String(channel.id) === String(welcomeWhatsappId)) && (
                      <MenuItem value={String(welcomeWhatsappId)} disabled>
                        Canal {welcomeWhatsappId} (desconectado ou indisponível)
                      </MenuItem>
                    )}
                    {availableWelcomeWhatsapps.map((channel) => (
                      <MenuItem key={channel.id} value={String(channel.id)}>
                        {channel.name || channel.number || `WhatsApp ${channel.id}`}
                      </MenuItem>
                    ))}
                  </Select>
                  <Typography variant="caption" color="textSecondary">
                    Canal usado para boas-vindas e recuperação por WhatsApp. Somente canais conectados aparecem.
                  </Typography>
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Mensagem de recuperação por WhatsApp"
                    variant="outlined"
                    multiline
                    rows={4}
                    value={recoveryWhatsappText}
                    onChange={(e) => setRecoveryWhatsappText(e.target.value)}
                    onBlur={() => {
                      if (recoveryWhatsappText !== settingsLoaded.passwordRecoveryWhatsappText) {
                        handleSaveSetting("passwordRecoveryWhatsappText", recoveryWhatsappText);
                      }
                    }}
                    helperText="Variáveis: {nome}, {codigo}, {empresa}, {sistema}. O código expira em 15 minutos."
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="WhatsApp de suporte"
                    variant="outlined"
                    type="tel"
                    value={supportWhatsappNumber}
                    onChange={(e) => setSupportWhatsappNumber(e.target.value)}
                    onBlur={() => {
                      if (supportWhatsappNumber !== settingsLoaded.supportWhatsappNumber) {
                        handleSaveSetting("supportWhatsappNumber", supportWhatsappNumber);
                      }
                    }}
                    helperText="Inclua o código do país e DDD. Este contato aparecerá como link nos e-mails do sistema e pode ser usado como {suporte} nos modelos."
                    placeholder="5511999999999"
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                  />
                </FormControl>
              </Grid>
              <Grid xs={12} sm={6} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="welcome-whatsapp-text-field"
                    label="Texto do WhatsApp de Boas-vindas"
                    variant="outlined"
                    multiline
                    rows={6}
                    value={welcomeWhatsappText}
                    onChange={(e) => setWelcomeWhatsappText(e.target.value)}
                    onBlur={() => {
                      if (welcomeWhatsappText !== settingsLoaded.welcomeWhatsappText) {
                        handleSaveSetting("welcomeWhatsappText", welcomeWhatsappText);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="Olá {nome}! 🎉 Bem-vindo ao {empresa}! Seu acesso foi criado..."
                  />
                </FormControl>
              </Grid>

              {/* Configurações SMTP */}
              <Grid xs={12} item style={{ marginTop: 24 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Configurações de E-mail (SMTP)
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Configure o servidor SMTP para envio de e-mails de recuperação de senha e boas-vindas.
                  Essas informações são fornecidas pelo seu provedor de e-mail (Gmail, Outlook, etc).
                </Typography>
              </Grid>

              {/* Host SMTP */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Host do Servidor
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Ex: smtp.gmail.com, smtp.office365.com
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="smtp-host-field"
                    label="Servidor SMTP"
                    variant="standard"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    onBlur={() => {
                      if (smtpHost !== settingsLoaded.smtpHost) {
                        handleSaveSetting("smtpHost", smtpHost);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="smtp.gmail.com"
                  />
                </FormControl>
              </Grid>

              {/* Porta SMTP */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Porta do Servidor
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Geralmente 587 (TLS) ou 465 (SSL)
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="smtp-port-field"
                    label="Porta"
                    variant="standard"
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    onBlur={() => {
                      if (smtpPort !== settingsLoaded.smtpPort) {
                        handleSaveSetting("smtpPort", smtpPort);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="587"
                  />
                </FormControl>
              </Grid>

              {/* E-mail Remetente */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  E-mail Remetente
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  E-mail que aparecerá como remetente
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="smtp-from-field"
                    label="E-mail From"
                    variant="standard"
                    value={smtpFrom}
                    onChange={(e) => setSmtpFrom(e.target.value)}
                    onBlur={() => {
                      if (smtpFrom !== settingsLoaded.smtpFrom) {
                        handleSaveSetting("smtpFrom", smtpFrom);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="noreply@suaempresa.com"
                  />
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    label="Nome do Remetente"
                    variant="standard"
                    value={smtpFromName}
                    onChange={(e) => setSmtpFromName(e.target.value)}
                    onBlur={() => smtpFromName !== settingsLoaded.smtpFromName && handleSaveSetting("smtpFromName", smtpFromName)}
                    InputProps={{ style: { backgroundColor: "#ffffff" } }}
                    placeholder="Nome do sistema"
                  />
                </FormControl>
              </Grid>

              {/* Usuário SMTP */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Usuário de Autenticação
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Geralmente seu e-mail completo
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="smtp-user-field"
                    label="Usuário"
                    variant="standard"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    onBlur={() => {
                      if (smtpUser !== settingsLoaded.smtpUser) {
                        handleSaveSetting("smtpUser", smtpUser);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="seuemail@gmail.com"
                  />
                </FormControl>
              </Grid>

              {/* Senha SMTP */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Senha de Aplicativo
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Use senha de app (Gmail: Senhas de app)
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="smtp-pass-field"
                    label="Senha"
                    variant="standard"
                    type={showSmtpPass ? "text" : "password"}
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    onBlur={() => {
                      if (smtpPass !== settingsLoaded.smtpPass) {
                        handleSaveSetting("smtpPass", smtpPass);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            onClick={() => setShowSmtpPass(!showSmtpPass)}
                            edge="end"
                          >
                            {showSmtpPass ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                    placeholder={settingsLoaded.smtpPass ? "Senha já configurada" : "Senha de aplicativo SMTP"}
                    helperText="Segredo protegido. Deixe em branco para manter a senha atual."
                  />
                </FormControl>
              </Grid>

              <Grid xs={12} sm={6} md={4} item>
                <FormControlLabel
                  control={
                    <Switch
                      checked={smtpSecure}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSmtpSecure(checked);
                        handleSaveSetting("smtpSecure", String(checked));
                      }}
                      color="primary"
                    />
                  }
                  label="Usar SSL/TLS (porta 465)"
                />
              </Grid>

              {/* Teste do SMTP: envia um e-mail real com a configuracao salva */}
              <Grid xs={12} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Testar envio
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Salve os campos acima (eles gravam ao sair do campo) e envie um e-mail de teste. É por este SMTP que saem os e-mails de cadastro, boas-vindas e recuperação de senha.
                </Typography>
                <Grid container spacing={2} alignItems="center">
                  <Grid xs={12} sm={6} md={4} item>
                    <FormControl className={classes.selectContainer}>
                      <TextField
                        id="smtp-test-email-field"
                        label="E-mail de destino do teste"
                        variant="standard"
                        type="email"
                        value={smtpTestEmail}
                        onChange={(e) => setSmtpTestEmail(e.target.value)}
                        InputProps={{ style: { backgroundColor: "#ffffff" } }}
                        placeholder="voce@suaempresa.com"
                      />
                    </FormControl>
                  </Grid>
                  <Grid xs={12} sm={6} md={4} item>
                    <Button
                      variant="contained"
                      color="primary"
                      onClick={handleTestSmtp}
                      disabled={smtpTesting || !smtpHost || !smtpUser || !smtpPass}
                    >
                      {smtpTesting ? "Enviando..." : "Enviar e-mail de teste"}
                    </Button>
                  </Grid>
                </Grid>
              </Grid>

              {false && (
              <>
              {/* Configurações de API Keys para IA */}
              <Grid xs={12} item style={{ marginTop: 32 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Configurações de IA (API Keys)
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Configure as chaves de API para usar os recursos de Inteligência Artificial (OpenAI e Google Gemini).
                  As chaves são usadas para processamento de linguagem natural e geração de respostas.
                </Typography>
              </Grid>

              {/* Provedor de IA padrão */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Provedor de IA padrão
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Qual LLM será usada pelo Assistente CRM IA e demais recursos de IA
                </Typography>
                <FormControl variant="standard" fullWidth>
                  <Select
                    value={aiProvider}
                    onChange={(e) => {
                      setAiProvider(e.target.value);
                      handleSaveSetting("aiProvider", e.target.value);
                    }}
                    style={{ backgroundColor: "#ffffff" }}
                  >
                    <MenuItem value="openai">OpenAI (GPT-4o mini)</MenuItem>
                    <MenuItem value="gemini">Google Gemini (gemini-2.5-flash)</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              {/* API Key OpenAI */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  API Key OpenAI
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Chave da API da OpenAI (GPT-4, GPT-3.5, etc)
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="openai-api-key-field"
                    label="OpenAI API Key"
                    variant="standard"
                    type={showOpenaiKey ? "text" : "password"}
                    value={openaiApiKey}
                    onChange={(e) => setOpenaiApiKey(e.target.value)}
                    onBlur={() => {
                      if (openaiApiKey !== settingsLoaded.openaiApiKey) {
                        handleSaveSetting("openaiApiKey", openaiApiKey);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            onClick={() => setShowOpenaiKey(!showOpenaiKey)}
                            edge="end"
                          >
                            {showOpenaiKey ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                    placeholder="sk-..."
                  />
                </FormControl>
              </Grid>

              {/* API Key Gemini */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  API Key Google Gemini
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Chave da API do Google Gemini (Gemini Pro, etc)
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="gemini-api-key-field"
                    label="Gemini API Key"
                    variant="standard"
                    type={showGeminiKey ? "text" : "password"}
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    onBlur={() => {
                      if (geminiApiKey !== settingsLoaded.geminiApiKey) {
                        handleSaveSetting("geminiApiKey", geminiApiKey);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            onClick={() => setShowGeminiKey(!showGeminiKey)}
                            edge="end"
                          >
                            {showGeminiKey ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                    placeholder="AIza..."
                  />
                </FormControl>
              </Grid>

              {/* Prompt personalizado do Assistente CRM IA */}
              <Grid xs={12} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Prompt Personalizado — Assistente CRM IA
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Instruções base enviadas ao assistente em toda conversa. Use para definir o nome do sistema, tom de voz e regras de resposta.
                  Deixe em branco para usar o prompt padrão genérico.
                </Typography>
                <FormControl fullWidth>
                  <TextField
                    id="crm-ai-system-prompt-field"
                    variant="standard"
                    multiline
                    minRows={4}
                    maxRows={10}
                    value={crmAiSystemPrompt}
                    onChange={(e) => setCrmAiSystemPrompt(e.target.value)}
                    onBlur={() => {
                      if (crmAiSystemPrompt !== settingsLoaded.crmAiSystemPrompt) {
                        handleSaveSetting("crmAiSystemPrompt", crmAiSystemPrompt);
                      }
                    }}
                    placeholder={`Exemplo: Você é o Assistente IA da MinhaEmpresa, especialista em vendas e gestão de pipeline.\nResponda de forma objetiva e em português brasileiro.\nUse os dados do CRM abaixo para contextualizar suas respostas.`}
                    InputProps={{ style: { backgroundColor: "#ffffff", fontFamily: "monospace", fontSize: 13 } }}
                  />
                </FormControl>
              </Grid>

              </>
              )}

              {/* Configurações de Integrações */}
              <Grid xs={12} item style={{ marginTop: 32 }}>
                <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 8 }}>
                  Configurações de Integrações
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Configure as chaves e URLs de integração com serviços externos (Facebook, Google, etc).
                  Estas configurações substituem as variáveis de ambiente do .env.
                </Typography>
              </Grid>

              {/* Integração Facebook */}
              <Grid xs={12} item style={{ marginTop: 24, marginBottom: 16 }}>
                <Typography variant="h6" style={{ fontWeight: 600, marginBottom: 8, color: "#1877f2" }}>
                  📘 Facebook / Meta
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Configure as credenciais do Facebook Developers para integração com Messenger e Instagram.
                </Typography>
              </Grid>

              {/* Verify Token Facebook */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Verify Token
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Token para validar webhook do Facebook
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="verify-token-field"
                    label="Verify Token"
                    variant="standard"
                    value={verifyToken}
                    onChange={(e) => setVerifyToken(e.target.value)}
                    onBlur={() => {
                      if (verifyToken !== settingsLoaded.verifyToken) {
                        handleSaveSetting("verifyToken", verifyToken);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="whaticket"
                  />
                </FormControl>
              </Grid>

              {/* Facebook App ID */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  App ID
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  ID do aplicativo no Facebook Developers
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="facebook-app-id-field"
                    label="Facebook App ID"
                    variant="standard"
                    value={facebookAppId}
                    onChange={(e) => setFacebookAppId(e.target.value)}
                    onBlur={() => {
                      if (facebookAppId !== settingsLoaded.facebookAppId) {
                        handleSaveSetting("facebookAppId", facebookAppId);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="776874187723945"
                  />
                </FormControl>
              </Grid>

              {/* Facebook App Secret */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  App Secret
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Chave secreta do aplicativo Facebook
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="facebook-app-secret-field"
                    label="Facebook App Secret"
                    variant="standard"
                    type={showFacebookSecret ? "text" : "password"}
                    value={facebookAppSecret}
                    onChange={(e) => setFacebookAppSecret(e.target.value)}
                    onBlur={() => {
                      if (facebookAppSecret !== settingsLoaded.facebookAppSecret) {
                        handleSaveSetting("facebookAppSecret", facebookAppSecret);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            onClick={() => setShowFacebookSecret(!showFacebookSecret)}
                            edge="end"
                          >
                            {showFacebookSecret ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                    placeholder="••••••••••••••••"
                  />
                </FormControl>
              </Grid>

              {/* Integração Google */}
              <Grid xs={12} item style={{ marginTop: 32, marginBottom: 16 }}>
                <Typography variant="h6" style={{ fontWeight: 600, marginBottom: 8, color: "#4285f4" }}>
                  🔍 Google
                </Typography>
                <Typography variant="body2" style={{ color: "#666", marginBottom: 16 }}>
                  Configure as credenciais do Google para integração com Google Calendar e outras APIs.
                </Typography>
              </Grid>

              {/* Google Client ID */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Client ID
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  ID do cliente Google OAuth 2.0
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="google-client-id-field"
                    label="Google Client ID"
                    variant="standard"
                    value={googleClientId}
                    onChange={(e) => setGoogleClientId(e.target.value)}
                    onBlur={() => {
                      if (googleClientId !== settingsLoaded.googleClientId) {
                        handleSaveSetting("googleClientId", googleClientId);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="604305494657-..."
                  />
                </FormControl>
              </Grid>

              {/* Google Client Secret */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Client Secret
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  Chave secreta do cliente Google OAuth
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="google-client-secret-field"
                    label="Google Client Secret"
                    variant="standard"
                    type={showGoogleSecret ? "text" : "password"}
                    value={googleClientSecret}
                    onChange={(e) => setGoogleClientSecret(e.target.value)}
                    onBlur={() => {
                      if (googleClientSecret !== settingsLoaded.googleClientSecret) {
                        handleSaveSetting("googleClientSecret", googleClientSecret);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small"
                            onClick={() => setShowGoogleSecret(!showGoogleSecret)}
                            edge="end"
                          >
                            {showGoogleSecret ? <VisibilityOff /> : <Visibility />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                    placeholder="••••••••••••••••"
                  />
                </FormControl>
              </Grid>

              {/* Google Redirect URI */}
              <Grid xs={12} sm={6} md={4} item>
                <Typography variant="caption" style={{ color: "#333", fontWeight: 500 }}>
                  Redirect URI
                </Typography>
                <Typography variant="caption" display="block" style={{ color: "#888", marginBottom: 4 }}>
                  URL de redirecionamento OAuth
                </Typography>
                <FormControl className={classes.selectContainer}>
                  <TextField
                    id="google-redirect-uri-field"
                    label="Google Redirect URI"
                    variant="standard"
                    value={googleRedirectUri}
                    onChange={(e) => setGoogleRedirectUri(e.target.value)}
                    onBlur={() => {
                      if (googleRedirectUri !== settingsLoaded.googleRedirectUri) {
                        handleSaveSetting("googleRedirectUri", googleRedirectUri);
                      }
                    }}
                    InputProps={{
                      style: {
                        backgroundColor: "#ffffff",
                      },
                    }}
                    placeholder="https://api.seudominio.com.br/google-calendar/oauth/callback"
                  />
                </FormControl>
              </Grid>
            </>
          )}
        />
      </Grid>
    </>
  );
}
