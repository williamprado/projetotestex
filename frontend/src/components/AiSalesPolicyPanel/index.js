import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";

import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  MenuItem,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import SaveIcon from "@mui/icons-material/Save";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// Painel de vendas do agente: até onde ele pode mexer no funil e se ele tem
// permissão para retomar sozinho quem sumiu.
//
// As duas políticas moram aqui juntas de propósito. São a mesma decisão vista
// de dois ângulos — "quanto de autonomia comercial este agente tem" —, e
// separá-las em telas distintas faria o gestor ligar a retomada sem perceber
// que o agente também mexe no card, ou o contrário.

const CRM_KEY = "aiCrmAgentPolicy";
const RECOVERY_KEY = "aiRecoveryPolicy";

// Espelha o padrão do backend. Está repetido aqui porque a tela precisa mostrar
// algo antes da primeira resposta do servidor, e um formulário em branco faria
// o gestor achar que a configuração se perdeu.
const CRM_PADRAO = {
  pipelineIds: null,
  blockedStageIds: [],
  allowWin: true,
  allowLoss: true,
};

const RECUPERACAO_PADRAO = {
  enabled: false,
  silenceMinutes: 120,
  maxAttempts: 2,
  minHoursBetweenAttempts: 24,
  startHour: 9,
  endHour: 18,
  onlyWithOpportunity: true,
};

const lerJson = (valor, padrao) => {
  if (!valor) return padrao;
  try {
    const parsed = typeof valor === "string" ? JSON.parse(valor) : valor;
    return { ...padrao, ...(parsed || {}) };
  } catch {
    return padrao;
  }
};

const HORAS = Array.from({ length: 25 }, (_, hour) => hour);

const AiSalesPolicyPanel = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pipelines, setPipelines] = useState([]);
  const [crm, setCrm] = useState(CRM_PADRAO);
  const [recuperacao, setRecuperacao] = useState(RECUPERACAO_PADRAO);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      // Cada chamada falha por conta própria: funil indisponível não pode
      // esconder a política de recuperação, e vice-versa.
      const [funis, politicaCrm, politicaRecuperacao] = await Promise.all([
        api.get("/pipelines").catch(() => ({ data: [] })),
        api.get(`/settings/${CRM_KEY}`).catch(() => ({ data: null })),
        api.get(`/settings/${RECOVERY_KEY}`).catch(() => ({ data: null })),
      ]);

      const lista = Array.isArray(funis.data)
        ? funis.data
        : funis.data?.pipelines || [];
      setPipelines(lista);

      const valorCrm = Array.isArray(politicaCrm.data)
        ? politicaCrm.data[0]?.value
        : politicaCrm.data?.value;
      const valorRecuperacao = Array.isArray(politicaRecuperacao.data)
        ? politicaRecuperacao.data[0]?.value
        : politicaRecuperacao.data?.value;

      setCrm(lerJson(valorCrm, CRM_PADRAO));
      setRecuperacao(lerJson(valorRecuperacao, RECUPERACAO_PADRAO));
    } catch (err) {
      toastError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const salvar = async () => {
    if (recuperacao.endHour <= recuperacao.startHour) {
      toast.warn("O horário final precisa ser maior que o inicial.");
      return;
    }

    setSaving(true);
    try {
      await api.put(`/settings/${CRM_KEY}`, { value: JSON.stringify(crm) });
      await api.put(`/settings/${RECOVERY_KEY}`, {
        value: JSON.stringify(recuperacao),
      });
      toast.success("Política de vendas do agente salva.");
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const alternarFunil = (id) => {
    setCrm((prev) => {
      // null significa "todos os funis". Ao desmarcar o primeiro, a lista passa
      // a existir com todos menos ele: sem isso, o primeiro clique liberaria
      // tudo em vez de restringir, que é o oposto do que o gestor pediu.
      const atual =
        prev.pipelineIds === null
          ? pipelines.map((pipeline) => pipeline.id)
          : prev.pipelineIds;

      const proximo = atual.includes(id)
        ? atual.filter((item) => item !== id)
        : [...atual, id];

      return {
        ...prev,
        pipelineIds:
          proximo.length === pipelines.length && pipelines.length > 0
            ? null
            : proximo,
      };
    });
  };

  const funilMarcado = (id) =>
    crm.pipelineIds === null || crm.pipelineIds.includes(id);

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" p={5}>
        <CircularProgress size={26} />
      </Box>
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 3, p: 1 }}>
      {/* ── Autonomia no funil ─────────────────────────────────────────── */}
      <Box>
        <Typography variant="subtitle1" fontWeight={700}>
          Até onde o agente mexe no funil
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Vale apenas para as ferramentas de funil que você tiver ligado no
          agente. Aqui você estreita o que já foi liberado lá.
        </Typography>

        <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
          Funis em que o agente pode escrever
        </Typography>
        {pipelines.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Nenhum funil cadastrado. O agente não terá onde mover card.
          </Typography>
        ) : (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {pipelines.map((pipeline) => (
              <Chip
                key={pipeline.id}
                label={pipeline.name}
                clickable
                color={funilMarcado(pipeline.id) ? "primary" : "default"}
                variant={funilMarcado(pipeline.id) ? "filled" : "outlined"}
                onClick={() => alternarFunil(pipeline.id)}
              />
            ))}
          </Box>
        )}
        {crm.pipelineIds !== null && crm.pipelineIds.length === 0 && (
          <Typography variant="body2" sx={{ mt: 1, color: "#b45309" }}>
            Nenhum funil marcado: o agente vai conseguir ler o funil, mas não vai
            mover nenhum card.
          </Typography>
        )}

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 3, mt: 2 }}>
          <FormControlLabel
            control={
              <Switch
                checked={crm.allowWin}
                onChange={(e) =>
                  setCrm((prev) => ({ ...prev, allowWin: e.target.checked }))
                }
              />
            }
            label="Pode marcar venda fechada"
          />
          <FormControlLabel
            control={
              <Switch
                checked={crm.allowLoss}
                onChange={(e) =>
                  setCrm((prev) => ({ ...prev, allowLoss: e.target.checked }))
                }
              />
            }
            label="Pode marcar negócio perdido"
          />
        </Box>
      </Box>

      <Divider />

      {/* ── Recuperação de conversa ────────────────────────────────────── */}
      <Box>
        <Typography variant="subtitle1" fontWeight={700}>
          Recuperar quem sumiu no meio da conversa
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          A cada 10 minutos o sistema procura conversas que pararam depois de uma
          mensagem sua, sem resposta do cliente. A retomada é escrita na hora, a
          partir do que já foi conversado: não é texto pronto.
        </Typography>

        <FormControlLabel
          control={
            <Switch
              checked={recuperacao.enabled}
              onChange={(e) =>
                setRecuperacao((prev) => ({
                  ...prev,
                  enabled: e.target.checked,
                }))
              }
            />
          }
          label={
            <Box display="flex" alignItems="center" gap={1}>
              <span>Ligar a recuperação automática</span>
              <Tooltip title="Enquanto estiver desligado, nenhuma mensagem de retomada é enviada.">
                <InfoOutlinedIcon sx={{ fontSize: 16, opacity: 0.6 }} />
              </Tooltip>
            </Box>
          }
        />

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 2,
            mt: 2,
            // Campos apagados quando está desligado: eles não têm efeito
            // nenhum, e deixá-los ativos sugere que têm.
            opacity: recuperacao.enabled ? 1 : 0.5,
            pointerEvents: recuperacao.enabled ? "auto" : "none",
          }}
        >
          <TextField
            type="number"
            size="small"
            label="Silêncio antes de retomar (minutos)"
            helperText="Mínimo 30. Abaixo disso é gente ainda digitando."
            value={recuperacao.silenceMinutes}
            onChange={(e) =>
              setRecuperacao((prev) => ({
                ...prev,
                silenceMinutes: Number(e.target.value),
              }))
            }
          />
          <TextField
            type="number"
            size="small"
            label="Tentativas por conversa"
            helperText="No máximo 5. O contador zera quando a pessoa responde."
            value={recuperacao.maxAttempts}
            onChange={(e) =>
              setRecuperacao((prev) => ({
                ...prev,
                maxAttempts: Number(e.target.value),
              }))
            }
          />
          <TextField
            type="number"
            size="small"
            label="Horas entre uma tentativa e outra"
            value={recuperacao.minHoursBetweenAttempts}
            onChange={(e) =>
              setRecuperacao((prev) => ({
                ...prev,
                minHoursBetweenAttempts: Number(e.target.value),
              }))
            }
          />
          <Box sx={{ display: "flex", gap: 2 }}>
            <TextField
              select
              size="small"
              label="A partir das"
              fullWidth
              value={recuperacao.startHour}
              onChange={(e) =>
                setRecuperacao((prev) => ({
                  ...prev,
                  startHour: Number(e.target.value),
                }))
              }
            >
              {HORAS.slice(0, 24).map((hour) => (
                <MenuItem key={hour} value={hour}>
                  {String(hour).padStart(2, "0")}:00
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Até as"
              fullWidth
              value={recuperacao.endHour}
              onChange={(e) =>
                setRecuperacao((prev) => ({
                  ...prev,
                  endHour: Number(e.target.value),
                }))
              }
            >
              {HORAS.slice(1).map((hour) => (
                <MenuItem key={hour} value={hour}>
                  {String(hour).padStart(2, "0")}:00
                </MenuItem>
              ))}
            </TextField>
          </Box>
        </Box>

        <FormControlLabel
          sx={{
            mt: 1,
            opacity: recuperacao.enabled ? 1 : 0.5,
            pointerEvents: recuperacao.enabled ? "auto" : "none",
          }}
          control={
            <Switch
              checked={recuperacao.onlyWithOpportunity}
              onChange={(e) =>
                setRecuperacao((prev) => ({
                  ...prev,
                  onlyWithOpportunity: e.target.checked,
                }))
              }
            />
          }
          label="Só retomar quem tem negócio aberto no funil"
        />

        <Typography
          variant="body2"
          sx={{ mt: 2, color: "text.secondary", lineHeight: 1.6 }}
        >
          Nunca é enviada retomada para: contato com a IA pausada, conversa que
          já passou para um atendente, ticket encerrado, grupo, ou conversa em
          que a última palavra foi do cliente (nesse caso quem deve resposta é a
          empresa).
        </Typography>
      </Box>

      <Box display="flex" justifyContent="flex-end">
        <Button
          variant="contained"
          startIcon={
            saving ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />
          }
          disabled={saving}
          onClick={salvar}
        >
          Salvar política
        </Button>
      </Box>
    </Box>
  );
};

export default AiSalesPolicyPanel;
