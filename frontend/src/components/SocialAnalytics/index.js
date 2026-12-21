import React, { useCallback, useEffect, useMemo, useState } from "react";
import moment from "moment";
import { toast } from "react-toastify";
import {
  Button,
  CircularProgress,
  IconButton,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import RefreshIcon from "@material-ui/icons/Refresh";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import TrendingUpIcon from "@material-ui/icons/TrendingUp";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import CheckCircleOutlineIcon from "@material-ui/icons/CheckCircleOutline";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { getPlatformInfo } from "../../utils/socialPlatforms";
import PostingAnalytics from "./PostingAnalytics";
import InboxAnalytics from "./InboxAnalytics";
import { useAnalyticsStyles } from "./shared";

// Módulo "Análise" dentro de Postagens. Duas leituras do mesmo período:
// desempenho das publicações e desempenho do inbox. Em cima das duas, os
// insights da IA do sistema (mesma IA configurada pelo superadmin, que debita
// 1 crédito da empresa por análise).

const PERIODS = [
  { value: 7, label: "Últimos 7 dias" },
  { value: 30, label: "Últimos 30 dias" },
  { value: 90, label: "Últimos 90 dias" },
  { value: 180, label: "Últimos 180 dias" },
];

const TABS = [
  { value: "posting", label: "Análise de posts" },
  { value: "inbox", label: "Análise de inbox" },
];

const INSIGHT_STYLES = {
  ponto_forte: { color: "#00a884", icon: <TrendingUpIcon style={{ fontSize: 18 }} />, label: "Ponto forte" },
  alerta: { color: "#e53935", icon: <WarningAmberIcon style={{ fontSize: 18 }} />, label: "Atenção" },
  oportunidade: { color: "#0a66c2", icon: <LightbulbOutlinedIcon style={{ fontSize: 18 }} />, label: "Oportunidade" },
};

const useLocalStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    tabs: {
      display: "inline-flex",
      background: dark ? "rgba(255,255,255,0.06)" : "#eef3f1",
      borderRadius: 12,
      padding: 4,
      gap: 4,
      marginBottom: 14,
    },
    tab: {
      display: "flex",
      alignItems: "center",
      gap: 6,
      padding: "7px 16px",
      borderRadius: 9,
      fontSize: 13.5,
      fontWeight: 600,
      cursor: "pointer",
      userSelect: "none",
      color: dark ? "rgba(255,255,255,0.7)" : "#667781",
      transition: "all .18s ease",
    },
    tabActive: {
      background: dark ? theme.palette.background.paper : "#fff",
      color: dark ? "#fff" : "#0b6b52",
      boxShadow: "0 2px 8px rgba(11,107,82,0.12)",
    },
    aiCard: {
      borderRadius: 16,
      padding: 18,
      marginBottom: 16,
      border: `1px solid ${dark ? "rgba(124,77,255,0.35)" : "#e5dbff"}`,
      background: dark
        ? "linear-gradient(120deg, rgba(94,53,177,0.18) 0%, rgba(38,50,56,0.5) 100%)"
        : "linear-gradient(120deg, #f6f2ff 0%, #ffffff 65%)",
    },
    aiHead: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      flexWrap: "wrap",
    },
    aiTitle: {
      fontSize: 15,
      fontWeight: 700,
      display: "flex",
      alignItems: "center",
      gap: 8,
      color: dark ? "#fff" : "#111b21",
    },
    aiSubtitle: {
      fontSize: 12.5,
      color: dark ? "rgba(255,255,255,0.6)" : "#8696a0",
      marginTop: 2,
    },
    aiButton: {
      textTransform: "none",
      fontWeight: 700,
      borderRadius: 10,
      padding: "8px 18px",
      color: "#fff",
      background: "linear-gradient(120deg, #7c4dff 0%, #b388ff 100%)",
      boxShadow: "0 6px 16px rgba(124,77,255,0.3)",
      "&:hover": {
        background: "linear-gradient(120deg, #6c3fff 0%, #a374ff 100%)",
      },
    },
    aiResumo: {
      marginTop: 14,
      fontSize: 14,
      lineHeight: 1.55,
      color: dark ? "rgba(255,255,255,0.88)" : "#111b21",
    },
    insightGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
      gap: 12,
      marginTop: 14,
    },
    insight: {
      background: dark ? "rgba(0,0,0,0.22)" : "#fff",
      borderRadius: 12,
      padding: "12px 14px",
      borderLeft: "3px solid",
    },
    insightTitle: {
      fontSize: 13.5,
      fontWeight: 700,
      display: "flex",
      alignItems: "center",
      gap: 6,
      marginBottom: 4,
    },
    insightText: {
      fontSize: 13,
      lineHeight: 1.5,
      color: dark ? "rgba(255,255,255,0.75)" : "#546e7a",
    },
    recoList: {
      marginTop: 14,
      display: "flex",
      flexDirection: "column",
      gap: 8,
    },
    reco: {
      display: "flex",
      alignItems: "flex-start",
      gap: 8,
      fontSize: 13.5,
      lineHeight: 1.5,
      color: dark ? "rgba(255,255,255,0.85)" : "#111b21",
    },
  };
});

const SocialAnalytics = () => {
  const classes = useAnalyticsStyles();
  const local = useLocalStyles();

  const [tab, setTab] = useState("posting");
  const [days, setDays] = useState(30);
  const [platform, setPlatform] = useState("all");
  const [accountId, setAccountId] = useState("all");

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({ posting: null, inbox: null });

  const [insights, setInsights] = useState({ posting: null, inbox: null });
  const [insightLoading, setInsightLoading] = useState(false);
  const [credits, setCredits] = useState(null);

  const range = useMemo(() => {
    const to = moment().format("YYYY-MM-DD");
    const from = moment()
      .subtract(days - 1, "days")
      .format("YYYY-MM-DD");
    return { from, to };
  }, [days]);

  const fetchAnalytics = useCallback(
    async (scope) => {
      setLoading(true);
      try {
        const { data: payload } = await api.get(`/social-analytics/${scope}`, {
          params: {
            from: range.from,
            to: range.to,
            platform,
            accountId,
          },
        });
        setData((prev) => ({ ...prev, [scope]: payload }));
      } catch (err) {
        toastError(err);
      } finally {
        setLoading(false);
      }
    },
    [range, platform, accountId]
  );

  useEffect(() => {
    fetchAnalytics(tab);
    // Filtro novo invalida a análise anterior da IA: ela foi feita em cima de
    // outro recorte e não vale mais para o que está na tela.
    setInsights({ posting: null, inbox: null });
  }, [fetchAnalytics, tab]);

  useEffect(() => {
    api
      .get("/social-analytics/credits")
      .then(({ data: payload }) => setCredits(payload?.creditInfo || null))
      .catch(() => setCredits(null));
  }, []);

  const current = data[tab];

  // As contas do filtro vêm do próprio hub; o filtro de rede segue as
  // plataformas que a empresa realmente tem conectadas.
  const accountOptions = useMemo(() => current?.accounts || [], [current]);
  const platformOptions = useMemo(() => {
    const unique = new Set(accountOptions.map((account) => account.platform));
    return Array.from(unique).filter(Boolean);
  }, [accountOptions]);

  const visibleAccounts = useMemo(
    () =>
      platform === "all"
        ? accountOptions
        : accountOptions.filter((account) => account.platform === platform),
    [accountOptions, platform]
  );

  const handleGenerateInsights = async () => {
    setInsightLoading(true);
    try {
      const { data: payload } = await api.post("/social-analytics/insights", {
        scope: tab,
        from: range.from,
        to: range.to,
        platform,
        accountId,
      });
      setInsights((prev) => ({ ...prev, [tab]: payload }));
      if (payload?.creditInfo) setCredits(payload.creditInfo);
      toast.success("Análise gerada pela IA.");
    } catch (err) {
      const status = err?.response?.status;
      const backendMessage =
        err?.response?.data?.error || err?.response?.data?.message;

      if (status === 402) {
        toast.error(
          "Sua empresa está sem créditos de IA. Fale com o suporte para liberar mais."
        );
      } else if (!err?.response || !backendMessage) {
        // Sem corpo de resposta: a requisição não chegou a ser respondida pelo
        // sistema (tempo esgotado no caminho, queda de rede, proxy). O
        // toastError padrão mostraria só "ocorreu um erro", que não diz nada
        // ao usuário nem ajuda o suporte.
        toast.error(
          "A análise demorou mais do que o limite da conexão e foi interrompida. " +
            "Tente de novo em instantes; se persistir, o provedor de IA configurado " +
            "pode estar fora do ar."
        );
      } else {
        toastError(err);
      }
    } finally {
      setInsightLoading(false);
    }
  };

  const activeInsight = insights[tab];

  // allowed === 0 significa plano com IA ilimitada; nesse caso não faz sentido
  // mostrar saldo, só avisar que a ação usa a IA da conta.
  const creditLabel = useMemo(() => {
    if (!credits) return " Consome 1 crédito de IA da sua conta.";
    if (credits.allowed === 0) return " Consome a IA da sua conta (plano sem limite diário).";
    return ` Consome 1 crédito · ${credits.remaining} disponível(is).`;
  }, [credits]);

  return (
    <>
      <div className={local.tabs}>
        {TABS.map((item) => (
          <div
            key={item.value}
            className={`${local.tab} ${tab === item.value ? local.tabActive : ""}`}
            onClick={() => setTab(item.value)}
          >
            {item.label}
          </div>
        ))}
      </div>

      <div className={classes.filters}>
        <TextField
          select
          size="small"
          variant="outlined"
          label="Período"
          className={classes.select}
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
        >
          {PERIODS.map((period) => (
            <MenuItem key={period.value} value={period.value}>
              {period.label}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          size="small"
          variant="outlined"
          label="Rede"
          className={classes.select}
          value={platform}
          onChange={(e) => {
            setPlatform(e.target.value);
            setAccountId("all");
          }}
        >
          <MenuItem value="all">Todas as redes</MenuItem>
          {platformOptions.map((item) => (
            <MenuItem key={item} value={item}>
              {getPlatformInfo(item).label}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          size="small"
          variant="outlined"
          label="Conta"
          className={classes.select}
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
        >
          <MenuItem value="all">Todas as contas</MenuItem>
          {visibleAccounts.map((account) => (
            <MenuItem key={account.id} value={account.id}>
              {account.username || getPlatformInfo(account.platform).label}
            </MenuItem>
          ))}
        </TextField>

        <Tooltip title="Atualizar métricas">
          <span>
            <IconButton onClick={() => fetchAnalytics(tab)} disabled={loading}>
              {loading ? <CircularProgress size={20} /> : <RefreshIcon />}
            </IconButton>
          </span>
        </Tooltip>

        {current?.periodLabel ? (
          <Typography className={classes.cardSubtitle}>
            {current.periodLabel}
          </Typography>
        ) : null}
      </div>

      <div className={local.aiCard}>
        <div className={local.aiHead}>
          <div>
            <Typography className={local.aiTitle}>
              <AutoAwesomeIcon style={{ fontSize: 19, color: "#7c4dff" }} />
              Insights da inteligência artificial
            </Typography>
            <Typography className={local.aiSubtitle}>
              A IA lê os números deste período e aponta o que está funcionando, o
              que precisa de atenção e o que fazer em seguida.
              {creditLabel}
            </Typography>
          </div>
          <Button
            className={local.aiButton}
            startIcon={
              insightLoading ? (
                <CircularProgress size={15} style={{ color: "#fff" }} />
              ) : (
                <AutoAwesomeIcon />
              )
            }
            onClick={handleGenerateInsights}
            disabled={insightLoading || loading || !current}
          >
            {activeInsight ? "Analisar de novo" : "Gerar análise com IA"}
          </Button>
        </div>

        {activeInsight ? (
          <>
            {activeInsight.resumo ? (
              <Typography className={local.aiResumo}>
                {activeInsight.resumo}
              </Typography>
            ) : null}

            {activeInsight.insights?.length ? (
              <div className={local.insightGrid}>
                {activeInsight.insights.map((item, index) => {
                  const style =
                    INSIGHT_STYLES[item.tipo] || INSIGHT_STYLES.oportunidade;
                  return (
                    <div
                      key={`${item.titulo}-${index}`}
                      className={local.insight}
                      style={{ borderLeftColor: style.color }}
                    >
                      <div
                        className={local.insightTitle}
                        style={{ color: style.color }}
                      >
                        {style.icon}
                        {item.titulo || style.label}
                      </div>
                      <div className={local.insightText}>{item.descricao}</div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {activeInsight.recomendacoes?.length ? (
              <div className={local.recoList}>
                {activeInsight.recomendacoes.map((reco, index) => (
                  <div key={`${reco}-${index}`} className={local.reco}>
                    <CheckCircleOutlineIcon
                      style={{ fontSize: 18, color: "#00a884", marginTop: 1 }}
                    />
                    <span>{reco}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {tab === "posting" ? (
        <PostingAnalytics loading={loading && !current} data={current} />
      ) : (
        <InboxAnalytics loading={loading && !current} data={current} />
      )}
    </>
  );
};

export default SocialAnalytics;
