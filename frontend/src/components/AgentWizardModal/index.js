import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";

import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  IconButton,
  LinearProgress,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// Assistente de configuração do agente, uma pergunta por tela.
//
// O formulário antigo pedia doze campos em branco de uma vez, e o gestor tinha
// de saber de antemão o que escrever em "regras de handoff". Na prática ele
// preenchia três, deixava o resto no padrão, e o agente saía genérico.
//
// Aqui cada tela faz uma pergunta em português comum, mostra um exemplo e tem
// um botão que escreve a resposta olhando os funis, estágios e produtos que a
// empresa realmente tem. O gestor corrige em vez de inventar do zero, que é
// uma tarefa muito mais fácil.

const AgentWizardModal = ({ open, onClose, onGenerated }) => {
  const [loading, setLoading] = useState(true);
  const [steps, setSteps] = useState([]);
  const [snapshot, setSnapshot] = useState(null);
  const [credits, setCredits] = useState(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [suggesting, setSuggesting] = useState(false);
  const [building, setBuilding] = useState(false);
  const [prompt, setPrompt] = useState("");

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/prompt/agent-wizard/steps");
      setSteps(Array.isArray(data?.steps) ? data.steps : []);
      setSnapshot(data?.snapshot || null);
      setCredits(data?.credits || null);
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setAnswers({});
    setPrompt("");
    carregar();
  }, [open, carregar]);

  const step = steps[index];
  const naRevisao = index >= steps.length;
  const total = steps.length + 1;
  const progresso = Math.round(((index + 1) / total) * 100);

  const sugerir = async () => {
    if (!step) return;
    setSuggesting(true);
    try {
      const { data } = await api.post("/prompt/agent-wizard/suggest", {
        stepId: step.id,
        answers,
      });
      if (data?.suggestion) {
        setAnswers((prev) => ({ ...prev, [step.field]: data.suggestion }));
      } else {
        toast.warn("A IA não devolveu sugestão para esta pergunta.");
      }
    } catch (err) {
      toastError(err);
    } finally {
      setSuggesting(false);
    }
  };

  const gerar = async () => {
    setBuilding(true);
    try {
      const { data } = await api.post("/prompt/agent-wizard/build", {
        answers,
      });
      setPrompt(data?.prompt || "");
      setIndex(steps.length);
    } catch (err) {
      toastError(err);
    } finally {
      setBuilding(false);
    }
  };

  const avancar = () => {
    if (index === steps.length - 1) {
      gerar();
      return;
    }
    setIndex((prev) => prev + 1);
  };

  const usar = () => {
    // O prompt não é salvo aqui. Ele volta para a tela do agente, onde o gestor
    // ainda escolhe nome, fila, modelo e ferramentas: gravar por conta própria
    // criaria um agente pela metade, no ar, sem ele saber.
    onGenerated?.(prompt, answers);
    onClose?.();
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success("Prompt copiado.");
    } catch {
      toast.warn("Não consegui copiar. Selecione o texto e copie manualmente.");
    }
  };

  return (
    <Dialog open={open} onClose={building ? undefined : onClose} maxWidth="md" fullWidth>
      <Box
        sx={{
          background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
          color: "#fff",
          p: 2.5,
          position: "relative",
        }}
      >
        <Typography variant="h6" fontWeight={700}>
          Montar o agente com a IA
        </Typography>
        <Typography variant="body2" sx={{ opacity: 0.9 }}>
          Uma pergunta por vez. Responda com suas palavras, ou deixe a IA
          escrever e você corrige.
        </Typography>
        <IconButton
          onClick={onClose}
          disabled={building}
          sx={{ position: "absolute", top: 10, right: 10, color: "#fff" }}
        >
          <CloseIcon />
        </IconButton>
      </Box>

      <LinearProgress
        variant="determinate"
        value={naRevisao ? 100 : progresso}
        sx={{ height: 4 }}
      />

      <DialogContent sx={{ minHeight: 360, p: 3 }}>
        {loading ? (
          <Box display="flex" justifyContent="center" p={6}>
            <CircularProgress size={28} />
          </Box>
        ) : steps.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            O assistente não está disponível agora. Você pode configurar o agente
            pelo formulário normal.
          </Typography>
        ) : naRevisao ? (
          <Box>
            <Box display="flex" alignItems="center" gap={1} mb={1}>
              <CheckCircleIcon sx={{ color: "#00a884" }} />
              <Typography variant="subtitle1" fontWeight={700}>
                Prompt pronto
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Leia antes de usar. Tudo aqui saiu das suas respostas e dos dados
              da sua empresa, mas quem responde ao cliente é este texto: vale um
              minuto de leitura.
            </Typography>
            <TextField
              multiline
              fullWidth
              minRows={14}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              variant="outlined"
            />
          </Box>
        ) : (
          <Box>
            <Box display="flex" alignItems="center" gap={1} mb={0.5}>
              <Chip
                size="small"
                label={`${index + 1} de ${steps.length}`}
                sx={{ fontWeight: 700 }}
              />
              <Typography variant="overline" color="text.secondary">
                {step.title}
              </Typography>
            </Box>

            <Typography variant="h6" fontWeight={700} sx={{ mb: 0.5 }}>
              {step.question}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {step.hint}
            </Typography>

            <TextField
              fullWidth
              multiline={step.multiline}
              minRows={step.multiline ? 5 : 1}
              placeholder={step.placeholder}
              value={answers[step.field] || ""}
              onChange={(e) =>
                setAnswers((prev) => ({ ...prev, [step.field]: e.target.value }))
              }
              variant="outlined"
            />

            <Box display="flex" alignItems="center" gap={1.5} mt={1.5}>
              <Button
                size="small"
                variant="outlined"
                onClick={sugerir}
                disabled={suggesting}
                startIcon={
                  suggesting ? (
                    <CircularProgress size={14} />
                  ) : (
                    <AutoAwesomeIcon fontSize="small" />
                  )
                }
              >
                {answers[step.field] ? "Reescrever com IA" : "Escrever com IA"}
              </Button>
              {credits && credits.allowed > 0 && (
                <Tooltip title="Cada sugestão consome créditos de IA da sua empresa.">
                  <Typography variant="caption" color="text.secondary">
                    {credits.remaining} crédito(s) disponíveis
                  </Typography>
                </Tooltip>
              )}
            </Box>

            {/* O funil real aparece na tela da pergunta de funil: é o que
                impede o gestor de escrever uma regra citando um estágio que
                não existe. */}
            {step.id === "funil" && snapshot?.pipelines?.length > 0 && (
              <Box
                sx={{
                  mt: 2,
                  p: 1.5,
                  borderRadius: 2,
                  bgcolor: "action.hover",
                }}
              >
                <Typography variant="caption" fontWeight={700}>
                  Seus funis hoje
                </Typography>
                {snapshot.pipelines.map((pipeline) => (
                  <Typography
                    key={pipeline.id}
                    variant="body2"
                    color="text.secondary"
                  >
                    {pipeline.name}: {pipeline.stages.join(" → ") || "sem estágios"}
                  </Typography>
                ))}
              </Box>
            )}
          </Box>
        )}
      </DialogContent>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          p: 2,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Button
          startIcon={<ArrowBackIcon />}
          disabled={index === 0 || building}
          onClick={() => setIndex((prev) => prev - 1)}
        >
          Voltar
        </Button>

        <Box sx={{ ml: "auto", display: "flex", gap: 1 }}>
          {naRevisao ? (
            <>
              <Button startIcon={<ContentCopyIcon />} onClick={copiar}>
                Copiar
              </Button>
              <Button
                variant="contained"
                onClick={usar}
                disabled={!prompt.trim()}
              >
                Usar este prompt
              </Button>
            </>
          ) : (
            <Button
              variant="contained"
              endIcon={
                building ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <ArrowForwardIcon />
                )
              }
              onClick={avancar}
              disabled={building || loading || steps.length === 0}
            >
              {index === steps.length - 1 ? "Gerar o prompt" : "Continuar"}
            </Button>
          )}
        </Box>
      </Box>
    </Dialog>
  );
};

export default AgentWizardModal;
