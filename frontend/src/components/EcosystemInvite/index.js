import React, { useCallback, useContext, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";

import { Box, Button, IconButton, Paper, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";

import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";

// Convite para montar a operação com IA, no primeiro acesso.
//
// Ele existe porque quem assina um plano chega num painel vazio e não sabe por
// onde começar. Mas convite que atrapalha vira ruído que o usuário aprende a
// ignorar, então o desenho todo é sobre não ser invasivo:
//
// - Cartão no canto, não modal por cima da tela. Ninguém é interrompido.
// - Aparece uma vez, depois de alguns segundos. Nascer junto com a tela faz
//   parecer erro de carregamento.
// - Fechar é definitivo: o servidor grava "skipped" e ele não volta. Insistir
//   depois de um "agora não" é a forma mais rápida de ser ignorado para sempre.
// - Quem já configurou nunca vê.
//
// Depois de fechado, o assistente continua no Guia de configuração.

const ATRASO_MS = 4000;

const EcosystemInvite = () => {
  const history = useHistory();
  const { user } = useContext(AuthContext);
  const canConfigure = user?.super === true || ["admin", "super"].includes(user?.profile);
  const [visivel, setVisivel] = useState(false);

  const verificar = useCallback(async () => {
    try {
      const { data } = await api.get("/company-profile/status");
      if (data?.shouldInvite) setVisivel(true);
    } catch {
      // Falha aqui não merece aviso: é um convite, não uma função do painel.
      // Um toast de erro por causa dele seria pior do que ele não aparecer.
    }
  }, []);

  useEffect(() => {
    if (!canConfigure) return undefined;
    const timer = setTimeout(verificar, ATRASO_MS);
    return () => clearTimeout(timer);
  }, [verificar, canConfigure]);

  const dispensar = async () => {
    setVisivel(false);
    // Grava no servidor para não voltar no próximo login, em outro navegador
    // ou para outro usuário da mesma empresa.
    await api.post("/company-profile/dismiss").catch(() => undefined);
  };

  const abrir = () => {
    setVisivel(false);
    history.push("/guia-configuracao");
  };

  return (
    <>
      {visivel && canConfigure && (
        <Paper
          elevation={8}
          sx={{
            position: "fixed",
            right: { xs: 12, md: 24 },
            bottom: { xs: 12, md: 24 },
            zIndex: 1300,
            width: { xs: "calc(100% - 24px)", sm: 380 },
            p: 2,
            borderRadius: 3,
            border: "1px solid rgba(0,168,132,0.35)",
            background:
              "linear-gradient(135deg, rgba(11,107,82,0.06) 0%, rgba(0,168,132,0.10) 100%)",
          }}
        >
          <Box display="flex" alignItems="flex-start" gap={1.5}>
            <Box
              sx={{
                width: 38,
                height: 38,
                borderRadius: 2,
                flexShrink: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#fff",
                background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
              }}
            >
              <AutoAwesomeIcon fontSize="small" />
            </Box>

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="subtitle2" fontWeight={700}>
                Monte sua operação com IA
              </Typography>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.5, lineHeight: 1.5 }}
              >
                Descreva sua empresa e a IA cria as etiquetas, o funil de vendas
                e o agente de atendimento. Você aprova antes de tudo.
              </Typography>

              <Box sx={{ display: "flex", gap: 1, mt: 1.5 }}>
                <Button size="small" variant="contained" onClick={abrir}>
                  Começar
                </Button>
                <Button size="small" onClick={dispensar}>
                  Agora não
                </Button>
              </Box>
            </Box>

            <IconButton size="small" onClick={dispensar} sx={{ mt: -0.5, mr: -0.5 }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Box>
        </Paper>
      )}
    </>
  );
};

export default EcosystemInvite;
