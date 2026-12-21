import React, { useCallback, useEffect, useState } from "react";

import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid,
  TextField,
  Typography
} from "@mui/material";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import SaveIcon from "@mui/icons-material/Save";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// Formulário do perfil da empresa dentro de Configurações.
//
// Ele existe porque o perfil já era gravado pelo assistente de IA, mas não
// tinha onde ser visto: quem gerava a operação abria Configurações e encontrava
// só um botão, com a impressão de que nada tinha sido salvo. Perfil é dado de
// cadastro — precisa aparecer preenchido, e precisa poder ser corrigido sem
// passar pelo assistente de novo.
//
// É a MESMA fonte que o agente de IA, o Copiloto e a retomada de conversa leem.
// Editar aqui muda o que todos eles falam do negócio.

const CAMPOS_TEXTO = [
  {
    key: "displayName",
    label: "Nome da empresa",
    help: "Como a empresa é chamada pelo cliente, não a razão social.",
    md: 6
  },
  {
    key: "niche",
    label: "Ramo de atuação",
    help: "Ex.: clínica de estética, imobiliária, corretora de seguros.",
    md: 6
  },
  {
    key: "website",
    label: "Site da empresa",
    help: "Entra no agente de IA e nas respostas ao cliente.",
    md: 6
  },
  {
    key: "businessHours",
    label: "Horário de atendimento",
    help: "Ex.: seg a sex, 9h às 18h; sábado até 13h.",
    md: 6
  },
  {
    key: "description",
    label: "Sobre o negócio",
    help: "O que a empresa faz, em duas ou três frases.",
    rows: 3,
    md: 12
  },
  {
    key: "targetAudience",
    label: "Público atendido",
    help: "Quem compra: perfil, região, faixa de investimento.",
    rows: 2,
    md: 6
  },
  {
    key: "products",
    label: "Produtos e serviços",
    help: "Principais itens vendidos. É o que o agente usa para não inventar oferta.",
    rows: 2,
    md: 6
  },
  {
    key: "differentials",
    label: "Diferenciais",
    help: "Por que o cliente escolhe vocês e não o concorrente.",
    rows: 2,
    md: 6
  },
  {
    key: "toneOfVoice",
    label: "Tom de voz da marca",
    help: "Ex.: cordial e direto; técnico; descontraído.",
    rows: 2,
    md: 6
  }
];

const REDES = [
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "youtube", label: "YouTube" }
];

const VAZIO = {
  displayName: "",
  niche: "",
  segments: [],
  description: "",
  targetAudience: "",
  products: "",
  differentials: "",
  businessHours: "",
  website: "",
  socialLinks: {},
  toneOfVoice: ""
};

const CompanyProfileForm = ({ onOpenWizard, reloadToken }) => {
  const [perfil, setPerfil] = useState(VAZIO);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [segmentoNovo, setSegmentoNovo] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const { data } = await api.get("/company-profile");
      const salvo = data?.profile || {};
      setPerfil({
        ...VAZIO,
        ...Object.keys(VAZIO).reduce((acc, key) => {
          const valor = salvo[key];
          if (valor === null || typeof valor === "undefined") return acc;
          acc[key] = valor;
          return acc;
        }, {}),
        segments: Array.isArray(salvo.segments) ? salvo.segments : [],
        socialLinks: salvo.socialLinks || {}
      });
    } catch (err) {
      toastError(err);
    }
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar, reloadToken]);

  const alterar = (key, valor) => setPerfil(prev => ({ ...prev, [key]: valor }));

  const alterarRede = (rede, valor) =>
    setPerfil(prev => ({
      ...prev,
      socialLinks: { ...(prev.socialLinks || {}), [rede]: valor }
    }));

  const adicionarSegmento = () => {
    const limpo = segmentoNovo.trim();
    if (!limpo) return;
    if ((perfil.segments || []).some(item => item.toLowerCase() === limpo.toLowerCase())) {
      setSegmentoNovo("");
      return;
    }
    setPerfil(prev => ({ ...prev, segments: [...(prev.segments || []), limpo] }));
    setSegmentoNovo("");
  };

  const salvar = async () => {
    setSalvando(true);
    try {
      await api.put("/company-profile", perfil);
      toast.success("Perfil da empresa salvo. O agente de IA já usa estes dados.");
    } catch (err) {
      toastError(err);
    }
    setSalvando(false);
  };

  if (carregando) {
    return (
      <Box p={3} display="flex" justifyContent="center">
        <CircularProgress size={26} />
      </Box>
    );
  }

  return (
    <Box p={2} sx={{ width: "100%" }}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.6 }}>
        O que a sua empresa faz, para quem e como fala. Este perfil é lido por
        todos os agentes de IA, pelo Copiloto e pela retomada de conversa: é o
        que faz eles falarem do SEU negócio em vez de falar genericamente.
      </Typography>

      <Grid container spacing={2}>
        {CAMPOS_TEXTO.map(campo => (
          <Grid item xs={12} md={campo.md} key={campo.key}>
            <TextField
              fullWidth
              size="small"
              variant="outlined"
              label={campo.label}
              helperText={campo.help}
              multiline={Boolean(campo.rows)}
              rows={campo.rows}
              value={perfil[campo.key] || ""}
              onChange={e => alterar(campo.key, e.target.value)}
            />
          </Grid>
        ))}

        <Grid item xs={12}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            Setores atendidos
          </Typography>
          <Box display="flex" gap={1} flexWrap="wrap" sx={{ mb: 1 }}>
            {(perfil.segments || []).length === 0 && (
              <Typography variant="caption" color="text.secondary">
                Nenhum setor cadastrado ainda.
              </Typography>
            )}
            {(perfil.segments || []).map(segmento => (
              <Chip
                key={segmento}
                label={segmento}
                size="small"
                onDelete={() =>
                  setPerfil(prev => ({
                    ...prev,
                    segments: (prev.segments || []).filter(item => item !== segmento)
                  }))
                }
              />
            ))}
          </Box>
          <Box display="flex" gap={1}>
            <TextField
              size="small"
              variant="outlined"
              placeholder="Adicionar setor"
              value={segmentoNovo}
              onChange={e => setSegmentoNovo(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  adicionarSegmento();
                }
              }}
            />
            <Button size="small" onClick={adicionarSegmento}>
              Adicionar
            </Button>
          </Box>
        </Grid>

        {REDES.map(rede => (
          <Grid item xs={12} md={6} key={rede.key}>
            <TextField
              fullWidth
              size="small"
              variant="outlined"
              label={rede.label}
              placeholder="https://..."
              value={perfil.socialLinks?.[rede.key] || ""}
              onChange={e => alterarRede(rede.key, e.target.value)}
            />
          </Grid>
        ))}
      </Grid>

      <Box display="flex" gap={1} flexWrap="wrap" sx={{ mt: 3 }}>
        <Button
          variant="contained"
          color="primary"
          startIcon={salvando ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
          disabled={salvando}
          onClick={salvar}
        >
          Salvar perfil
        </Button>
        <Button
          variant="outlined"
          color="primary"
          startIcon={<AutoAwesomeIcon />}
          onClick={onOpenWizard}
        >
          Montar operação com IA
        </Button>
      </Box>

      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
        A partir deste perfil a IA monta as etiquetas, o funil de vendas e o
        agente de atendimento. Você revisa antes de qualquer coisa ser criada.
      </Typography>
    </Box>
  );
};

export default CompanyProfileForm;
