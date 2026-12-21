import React, { useEffect, useState } from "react";
import {
  Box,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  Grid,
  Paper,
  Switch,
  Typography,
  makeStyles,
} from "@material-ui/core";
import api from "../../services/api";
import toastError from "../../errors/toastError";

// Seleção de habilidades e subagentes para UM agente interno (aba do editor)
// ou para o Copiloto (configurações). Lê a biblioteca da empresa (Agentes >
// Habilidades & Subagentes) e devolve { skillIds, subagentIds,
// languageGuard, factCheck, routingEnabled }.

const useStyles = makeStyles((theme) => ({
  block: { padding: theme.spacing(2), borderRadius: 12, marginBottom: theme.spacing(2) },
  title: { fontWeight: 700, marginBottom: 4 },
  item: {
    display: "flex",
    alignItems: "flex-start",
    gap: 4,
    padding: "6px 8px",
    borderRadius: 8,
    border: "1px solid rgba(0,0,0,0.06)",
    marginBottom: 6,
  },
}));

const TYPE_HINT = {
  scheduling: "Assume pedidos de horário e registra na agenda.",
  media: "Envia catálogos, tabelas, fotos e documentos cadastrados.",
  language: "Revisa o idioma da resposta antes do envio.",
  fact_check: "Confere a resposta contra o contexto e corrige invenções.",
  custom: "Especialista chamado quando o assunto for o dele.",
};

const AiOrchestrationTab = ({ scope = "agent", value = {}, onChange, disabled = false }) => {
  const classes = useStyles();
  const [loading, setLoading] = useState(true);
  const [skills, setSkills] = useState([]);
  const [subagents, setSubagents] = useState([]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoading(true);
      try {
        const [skillsRes, subagentsRes] = await Promise.all([
          api.get("/ai-skills", { params: { scope } }),
          api.get("/ai-subagents", { params: { scope } }),
        ]);
        if (!alive) return;
        setSkills((skillsRes.data.skills || []).filter((item) => item.active !== false));
        setSubagents((subagentsRes.data.subagents || []).filter((item) => item.active !== false));
      } catch (err) {
        toastError(err);
      } finally {
        if (alive) setLoading(false);
      }
    };
    load();
    return () => {
      alive = false;
    };
  }, [scope]);

  const skillIds = (value.skillIds || []).map(Number);
  const subagentIds = (value.subagentIds || []).map(Number);

  const toggle = (key, id) => {
    const current = new Set((value[key] || []).map(Number));
    if (current.has(id)) current.delete(id);
    else current.add(id);
    onChange({ ...value, [key]: Array.from(current) });
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" p={3}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  const hasLanguageSubagent = subagents.some((s) => subagentIds.includes(Number(s.id)) && s.type === "language");
  const hasFactSubagent = subagents.some((s) => subagentIds.includes(Number(s.id)) && s.type === "fact_check");

  return (
    <Box>
      <Paper className={classes.block} variant="outlined">
        <Typography className={classes.title}>Habilidades ativas neste {scope === "copilot" ? "Copiloto" : "agente"}</Typography>
        <Typography variant="body2" color="textSecondary" style={{ marginBottom: 8 }}>
          Instruções reutilizáveis que entram no prompt. Crie e edite em Agentes &gt; Habilidades &amp; Subagentes.
        </Typography>
        {skills.length === 0 ? (
          <Typography variant="body2" color="textSecondary">Nenhuma habilidade disponível para este escopo.</Typography>
        ) : (
          skills.map((skill) => (
            <Box key={skill.id} className={classes.item}>
              <Checkbox size="small" color="primary" disabled={disabled} checked={skillIds.includes(Number(skill.id))} onChange={() => toggle("skillIds", Number(skill.id))} />
              <Box>
                <Typography variant="body2" style={{ fontWeight: 600 }}>
                  {skill.name} <Chip size="small" label={skill.categoryLabel} style={{ marginLeft: 6 }} />
                </Typography>
                <Typography variant="caption" color="textSecondary">{skill.description}</Typography>
              </Box>
            </Box>
          ))
        )}
      </Paper>

      <Paper className={classes.block} variant="outlined">
        <Typography className={classes.title}>Subagentes</Typography>
        <Typography variant="body2" color="textSecondary" style={{ marginBottom: 8 }}>
          {scope === "copilot"
            ? "O Copiloto delega tarefas aos subagentes marcados (ferramenta delegate_to_subagent). Idioma e Anti-alucinação revisam as respostas."
            : "O orquestrador chama o especialista quando o assunto é dele (agendamento, mídia, personalizado). Idioma e Anti-alucinação revisam toda resposta antes do envio."}
        </Typography>
        {subagents.length === 0 ? (
          <Typography variant="body2" color="textSecondary">Nenhum subagente disponível para este escopo.</Typography>
        ) : (
          subagents.map((subagent) => (
            <Box key={subagent.id} className={classes.item}>
              <Checkbox size="small" color="primary" disabled={disabled} checked={subagentIds.includes(Number(subagent.id))} onChange={() => toggle("subagentIds", Number(subagent.id))} />
              <Box>
                <Typography variant="body2" style={{ fontWeight: 600 }}>
                  {subagent.name} <Chip size="small" label={subagent.typeLabel} style={{ marginLeft: 6 }} />
                </Typography>
                <Typography variant="caption" color="textSecondary">{subagent.description || TYPE_HINT[subagent.type]}</Typography>
              </Box>
            </Box>
          ))
        )}
      </Paper>

      <Paper className={classes.block} variant="outlined">
        <Typography className={classes.title}>Guardas rápidas (sem subagente dedicado)</Typography>
        <Grid container spacing={1}>
          {scope === "agent" && (
            <Grid item xs={12}>
              <FormControlLabel
                control={<Switch color="primary" disabled={disabled} checked={value.routingEnabled !== false} onChange={(e) => onChange({ ...value, routingEnabled: e.target.checked })} />}
                label="Orquestrador ativo: deixar os subagentes assumirem quando o assunto for deles"
              />
            </Grid>
          )}
          <Grid item xs={12} md={6}>
            <FormControlLabel
              control={<Switch color="primary" disabled={disabled || hasLanguageSubagent} checked={Boolean(value.languageGuard) || hasLanguageSubagent} onChange={(e) => onChange({ ...value, languageGuard: e.target.checked })} />}
              label={hasLanguageSubagent ? "Guarda de idioma (via subagente selecionado)" : "Guarda de idioma padrão (português do Brasil)"}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <FormControlLabel
              control={<Switch color="primary" disabled={disabled || hasFactSubagent} checked={Boolean(value.factCheck) || hasFactSubagent} onChange={(e) => onChange({ ...value, factCheck: e.target.checked })} />}
              label={hasFactSubagent ? "Anti-alucinação (via subagente selecionado)" : "Anti-alucinação padrão (rigor médio, corrige)"}
            />
          </Grid>
        </Grid>
        <Typography variant="caption" color="textSecondary">
          As guardas e o roteamento usam a mesma chave e provedor da resposta principal e não consomem créditos extras.
        </Typography>
      </Paper>
    </Box>
  );
};

export default AiOrchestrationTab;
