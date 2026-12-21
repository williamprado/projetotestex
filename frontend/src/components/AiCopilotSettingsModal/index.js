import React, { useCallback, useEffect, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ArrowBackIcon from "@material-ui/icons/ArrowBack";
import ArrowForwardIcon from "@material-ui/icons/ArrowForward";
import CheckIcon from "@material-ui/icons/Check";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import AiOrchestrationTab from "../AiOrchestrationTab";

// Configuração da identidade do Copiloto.
//
// Duas formas de chegar no mesmo lugar: o formulário completo, para quem já
// sabe o que quer mudar, e o passo a passo, uma pergunta por tela, que termina
// com a IA escrevendo a persona. O passo a passo existe porque "descreva a
// personalidade do seu assistente" num campo de texto livre costuma ficar em
// branco.

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    intro: {
      fontSize: 13,
      lineHeight: 1.55,
      color: dark ? "rgba(255,255,255,0.7)" : "#54656f",
      marginBottom: theme.spacing(2),
    },
    form: {
      display: "flex",
      flexDirection: "column",
      gap: theme.spacing(2),
      paddingTop: theme.spacing(1),
    },
    row: {
      display: "flex",
      gap: theme.spacing(2),
      flexWrap: "wrap",
      "& > *": { flex: "1 1 220px" },
    },
    preview: {
      padding: "12px 14px",
      borderRadius: 12,
      fontSize: 13.5,
      lineHeight: 1.5,
      background: dark ? "rgba(0,168,132,0.12)" : "#e8f7f1",
      border: `1px solid ${dark ? "rgba(0,168,132,0.3)" : "#bfe8d8"}`,
      color: dark ? "#d8f3e8" : "#0b6b52",
    },
    previewLabel: {
      fontSize: 11,
      fontWeight: 800,
      letterSpacing: 0.6,
      textTransform: "uppercase",
      marginBottom: 4,
      opacity: 0.8,
    },
    stepCounter: {
      fontSize: 11,
      fontWeight: 800,
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: theme.palette.primary.main,
    },
    stepTitle: {
      fontSize: 19,
      fontWeight: 800,
      marginTop: 4,
      marginBottom: 4,
    },
    stepHint: {
      fontSize: 13,
      lineHeight: 1.5,
      color: dark ? "rgba(255,255,255,0.6)" : "#667781",
      marginBottom: theme.spacing(2),
    },
    stepBody: { minHeight: 190, paddingTop: theme.spacing(1) },
    toneOption: {
      padding: "10px 14px",
      borderRadius: 12,
      marginBottom: 8,
      cursor: "pointer",
      border: `1px solid ${dark ? "rgba(255,255,255,0.1)" : "#e5e7eb"}`,
      transition: "all .16s ease",
      "&:hover": { borderColor: theme.palette.primary.main },
    },
    toneOptionActive: {
      borderColor: "transparent",
      color: "#fff",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
    },
    aviso: {
      padding: "10px 13px",
      borderRadius: 10,
      fontSize: 12.5,
      lineHeight: 1.45,
      marginBottom: theme.spacing(1),
      background: dark ? "rgba(245,166,35,0.14)" : "#fff8e1",
      border: `1px solid ${dark ? "rgba(245,166,35,0.35)" : "#ffe0a3"}`,
      color: dark ? "#ffd48a" : "#8a6100",
    },
    toneLabel: { fontSize: 13.5, fontWeight: 700 },
    toneDescription: { fontSize: 12, opacity: 0.85 },
  };
});

// As listas vivem aqui, e não só no servidor. São constantes de interface: se
// a chamada falhar, os seletores de idioma e tom não podem ficar vazios, porque
// aí não há como configurar nada. O servidor ainda manda as dele e sobrescreve,
// mas nunca esvazia.
const IDIOMAS_PADRAO = [
  { code: "pt-BR", label: "Português (Brasil)" },
  { code: "en-US", label: "English (US)" },
  { code: "es-ES", label: "Español" },
];

const TONS_PADRAO = [
  {
    key: "proximo",
    label: "Próximo",
    description: "Cordial e pessoal, como um braço direito de confiança.",
  },
  {
    key: "formal",
    label: "Formal",
    description: "Tratamento respeitoso e linguagem corporativa.",
  },
  {
    key: "direto",
    label: "Direto",
    description: "Sem rodeios: número, leitura e próxima ação.",
  },
  {
    key: "consultivo",
    label: "Consultivo",
    description: "Explica o porquê de cada número e questiona premissas.",
  },
];

const EMPTY = {
  assistantName: "Jarvis",
  companyDisplayName: "",
  ownerTitle: "senhor",
  tone: "proximo",
  personaNotes: "",
  language: "pt-BR",
  timezone: "America/Sao_Paulo",
  greetingEnabled: true,
  onboardingDone: false,
  skillIds: [],
  subagentIds: [],
  languageGuard: false,
  factCheck: false,
};

const AiCopilotSettingsModal = ({ open, onClose, onSaved }) => {
  const classes = useStyles();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [tab, setTab] = useState(0);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY);
  const [greeting, setGreeting] = useState("");
  const [languages, setLanguages] = useState(IDIOMAS_PADRAO);
  const [tones, setTones] = useState(TONS_PADRAO);
  const [aviso, setAviso] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/ai-copilot/settings");
      setForm({ ...EMPTY, ...(data?.setting || {}) });
      setGreeting(data?.greeting || "");

      // Lista vazia vinda do servidor não substitui a local: seletor sem opção
      // deixa a tela sem serventia.
      if (Array.isArray(data?.languages) && data.languages.length) {
        setLanguages(data.languages);
      }
      if (Array.isArray(data?.tones) && data.tones.length) {
        setTones(data.tones);
      }

      // Sem configuração salva, o formulário mostra os padrões. Sem este aviso
      // o gestor ajustaria tudo achando que estava gravado.
      setAviso(data?.unavailable ? data?.reason || "" : "");
    } catch (err) {
      setAviso(
        "Não foi possível carregar a configuração do Copiloto. O que aparece abaixo são os valores padrão."
      );
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setTab(0);
    setStep(0);
    load();
  }, [open, load]);

  const setField = (field, value) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const save = async (extra = {}) => {
    setSaving(true);
    try {
      const { data } = await api.put("/ai-copilot/settings", {
        ...form,
        ...extra,
      });
      setGreeting(data?.greeting || "");
      toast.success("Configuração salva.");
      if (onSaved) onSaved(data?.setting);
      return true;
    } catch (err) {
      toastError(err);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const generatePersona = async () => {
    setGenerating(true);
    try {
      const { data } = await api.post("/ai-copilot/settings/persona", {
        assistantName: form.assistantName,
        companyDisplayName: form.companyDisplayName,
        ownerTitle: form.ownerTitle,
        tone: form.tone,
        language: form.language,
        extra: form.personaNotes,
      });
      if (data?.persona) {
        setField("personaNotes", data.persona);
        toast.success("Persona escrita pela IA. Ajuste o texto se quiser.");
      }
    } catch (err) {
      toastError(err);
    } finally {
      setGenerating(false);
    }
  };

  // Prévia montada aqui com a saudação que veio do servidor: o horário que vale
  // é o do fuso configurado, não o do navegador de quem está mexendo na tela.
  const previewText = `Oi ${form.ownerTitle || "senhor"}, ${greeting || "bom dia"}! Sou o ${
    form.assistantName || "Jarvis"
  }, seu assistente de gestão${
    form.companyDisplayName ? ` da ${form.companyDisplayName}` : ""
  }.`;

  const renderPreview = () => (
    <div className={classes.preview}>
      <div className={classes.previewLabel}>Como ele vai te cumprimentar agora</div>
      {previewText}
    </div>
  );

  const nameField = (
    <TextField
      label="Nome do assistente"
      variant="outlined"
      size="small"
      fullWidth
      value={form.assistantName}
      onChange={(e) => setField("assistantName", e.target.value)}
      helperText="É por este nome que ele se apresenta. O padrão da casa é Jarvis."
    />
  );

  const companyField = (
    <TextField
      label="Nome da empresa"
      variant="outlined"
      size="small"
      fullWidth
      value={form.companyDisplayName || ""}
      onChange={(e) => setField("companyDisplayName", e.target.value)}
      helperText="Como ele fala o nome da empresa em voz alta, sem LTDA nem razão social."
    />
  );

  const titleField = (
    <TextField
      label="Como ele te chama"
      variant="outlined"
      size="small"
      fullWidth
      value={form.ownerTitle}
      onChange={(e) => setField("ownerTitle", e.target.value)}
      helperText='Exemplos: "senhor", "você", ou o seu primeiro nome.'
    />
  );

  const languageField = (
    <TextField
      select
      label="Idioma"
      variant="outlined"
      size="small"
      fullWidth
      value={form.language}
      onChange={(e) => setField("language", e.target.value)}
      helperText="Ele responde neste idioma mesmo se a pergunta vier em outro."
    >
      {languages.map((item) => (
        <MenuItem key={item.code} value={item.code}>
          {item.label}
        </MenuItem>
      ))}
    </TextField>
  );

  const toneList = (
    <div>
      {tones.map((item) => (
        <div
          key={item.key}
          className={`${classes.toneOption} ${
            form.tone === item.key ? classes.toneOptionActive : ""
          }`}
          onClick={() => setField("tone", item.key)}
        >
          <div className={classes.toneLabel}>{item.label}</div>
          <div className={classes.toneDescription}>{item.description}</div>
        </div>
      ))}
    </div>
  );

  const STEPS = [
    {
      title: "Qual o nome do seu assistente?",
      hint: "É assim que ele vai se apresentar para você e para a sua equipe.",
      body: nameField,
    },
    {
      title: "E o nome da empresa?",
      hint: "Ele usa esse nome ao falar da operação que administra com você.",
      body: companyField,
    },
    {
      title: "Como ele deve te chamar?",
      hint: "Isso define o quanto a conversa soa pessoal.",
      body: titleField,
    },
    {
      title: "Qual o tom da conversa?",
      hint: "Escolha o jeito dele responder no dia a dia.",
      body: toneList,
    },
    {
      title: "Em que idioma ele responde?",
      hint: "Dá para trocar depois, a qualquer momento.",
      body: languageField,
    },
    {
      title: "Pronto para escrever a personalidade",
      hint: "A IA escreve a persona a partir das suas respostas. Consome 1 crédito, e você pode editar o texto depois.",
      body: (
        <Box display="flex" flexDirection="column" style={{ gap: 12 }}>
          {renderPreview()}
          <Button
            variant="outlined"
            color="primary"
            startIcon={
              generating ? <CircularProgress size={14} /> : <AutoAwesomeIcon />
            }
            disabled={generating}
            onClick={generatePersona}
            style={{ textTransform: "none", alignSelf: "flex-start" }}
          >
            {form.personaNotes ? "Escrever de novo" : "Escrever com IA"}
          </Button>
          <TextField
            label="Personalidade"
            variant="outlined"
            size="small"
            fullWidth
            multiline
            minRows={4}
            value={form.personaNotes || ""}
            onChange={(e) => setField("personaNotes", e.target.value)}
            helperText="Pode escrever à mão também. Este texto entra no prompt dele."
          />
        </Box>
      ),
    },
  ];

  const isLastStep = step === STEPS.length - 1;

  const finishWizard = async () => {
    const ok = await save({ onboardingDone: true });
    if (ok) {
      setForm((prev) => ({ ...prev, onboardingDone: true }));
      setTab(0);
      setStep(0);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Configuração do Copiloto</DialogTitle>
      <DialogContent dividers>
        {loading ? (
          <Box display="flex" justifyContent="center" py={4}>
            <CircularProgress size={26} />
          </Box>
        ) : (
          <>
            <Tabs
              value={tab}
              onChange={(_e, value) => setTab(value)}
              indicatorColor="primary"
              textColor="primary"
              variant="fullWidth"
            >
              <Tab label="Identidade" style={{ textTransform: "none" }} />
              <Tab label="Passo a passo" style={{ textTransform: "none" }} />
              <Tab label="Habilidades & Subagentes" style={{ textTransform: "none" }} />
            </Tabs>

            {aviso ? <div className={classes.aviso}>{aviso}</div> : null}

            {tab === 2 ? (
              <Box className={classes.form}>
                <Typography className={classes.intro}>
                  Habilidades entram no prompt do Copiloto; subagentes marcados podem receber tarefas delegadas. Crie e edite em Agentes &gt; Habilidades &amp; Subagentes.
                </Typography>
                <AiOrchestrationTab
                  scope="copilot"
                  value={{
                    skillIds: form.skillIds || [],
                    subagentIds: form.subagentIds || [],
                    languageGuard: Boolean(form.languageGuard),
                    factCheck: Boolean(form.factCheck),
                  }}
                  onChange={(next) =>
                    setForm((prev) => ({
                      ...prev,
                      skillIds: next.skillIds || [],
                      subagentIds: next.subagentIds || [],
                      languageGuard: Boolean(next.languageGuard),
                      factCheck: Boolean(next.factCheck),
                    }))
                  }
                />
              </Box>
            ) : tab === 0 ? (
              <Box className={classes.form}>
                <Typography className={classes.intro}>
                  Cada empresa batiza o próprio assistente. O que você definir
                  aqui vale para a conversa na plataforma e também para o canal
                  conectado (WhatsApp, Instagram, Facebook).
                </Typography>

                {renderPreview()}

                <Box className={classes.row}>
                  {nameField}
                  {companyField}
                </Box>
                <Box className={classes.row}>
                  {titleField}
                  {languageField}
                </Box>

                <TextField
                  select
                  label="Tom"
                  variant="outlined"
                  size="small"
                  value={form.tone}
                  onChange={(e) => setField("tone", e.target.value)}
                >
                  {tones.map((item) => (
                    <MenuItem key={item.key} value={item.key}>
                      {item.label} — {item.description}
                    </MenuItem>
                  ))}
                </TextField>

                <TextField
                  label="Personalidade (opcional)"
                  variant="outlined"
                  size="small"
                  multiline
                  minRows={3}
                  value={form.personaNotes || ""}
                  onChange={(e) => setField("personaNotes", e.target.value)}
                  helperText="Entra no prompt dele. Use o passo a passo se quiser que a IA escreva."
                />

                <Box display="flex" alignItems="center" style={{ gap: 4 }}>
                  <Switch
                    size="small"
                    color="primary"
                    checked={Boolean(form.greetingEnabled)}
                    onChange={(e) => setField("greetingEnabled", e.target.checked)}
                  />
                  <Typography style={{ fontSize: 13 }}>
                    Cumprimentar conforme o horário (bom dia, boa tarde, boa
                    noite, madrugada)
                  </Typography>
                </Box>

                <TextField
                  label="Fuso horário"
                  variant="outlined"
                  size="small"
                  value={form.timezone}
                  onChange={(e) => setField("timezone", e.target.value)}
                  helperText="É por ele que a saudação sabe se é manhã ou noite. Padrão: America/Sao_Paulo."
                />
              </Box>
            ) : (
              <Box className={classes.form}>
                <div>
                  <div className={classes.stepCounter}>
                    Passo {step + 1} de {STEPS.length}
                  </div>
                  <div className={classes.stepTitle}>{STEPS[step].title}</div>
                  <div className={classes.stepHint}>{STEPS[step].hint}</div>
                </div>

                <div className={classes.stepBody}>{STEPS[step].body}</div>

                <Box display="flex" justifyContent="space-between">
                  <Button
                    startIcon={<ArrowBackIcon />}
                    disabled={step === 0}
                    onClick={() => setStep((prev) => prev - 1)}
                    style={{ textTransform: "none" }}
                  >
                    Voltar
                  </Button>
                  {isLastStep ? (
                    <Button
                      variant="contained"
                      color="primary"
                      startIcon={
                        saving ? <CircularProgress size={14} /> : <CheckIcon />
                      }
                      disabled={saving}
                      onClick={finishWizard}
                      style={{ textTransform: "none" }}
                    >
                      Concluir
                    </Button>
                  ) : (
                    <Button
                      variant="contained"
                      color="primary"
                      endIcon={<ArrowForwardIcon />}
                      disabled={step === 0 && !String(form.assistantName || "").trim()}
                      onClick={() => setStep((prev) => prev + 1)}
                      style={{ textTransform: "none" }}
                    >
                      Avançar
                    </Button>
                  )}
                </Box>
              </Box>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} style={{ textTransform: "none" }}>
          Fechar
        </Button>
        {tab !== 1 && !loading ? (
          <Button
            variant="contained"
            color="primary"
            disabled={saving}
            onClick={() => save()}
            startIcon={saving ? <CircularProgress size={14} /> : null}
            style={{ textTransform: "none" }}
          >
            Salvar
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
};

export default AiCopilotSettingsModal;
