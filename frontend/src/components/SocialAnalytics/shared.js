import React from "react";
import { CircularProgress, Typography } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import LockOutlinedIcon from "@material-ui/icons/LockOutlined";
import ErrorOutlineIcon from "@material-ui/icons/ErrorOutline";
import InsertChartOutlinedIcon from "@material-ui/icons/InsertChartOutlined";

// Peças visuais compartilhadas pelas duas análises (publicações e inbox).
// Mantidas aqui para os dois painéis terem exatamente o mesmo cartão, a mesma
// tipografia e o mesmo comportamento quando um bloco não tem dado.

export const useAnalyticsStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    filters: {
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 10,
      marginBottom: 16,
    },
    select: {
      minWidth: 150,
      background: dark ? theme.palette.background.paper : "#fff",
      borderRadius: 10,
    },
    grid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
      gap: 16,
      marginBottom: 16,
    },
    gridWide: {
      display: "grid",
      gridTemplateColumns: "1fr",
      gap: 16,
      marginBottom: 16,
    },
    kpiGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
      gap: 12,
      marginBottom: 16,
    },
    kpi: {
      background: dark ? theme.palette.background.paper : "#fff",
      border: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "#e7ecea"}`,
      borderRadius: 14,
      padding: "14px 16px",
    },
    kpiLabel: {
      fontSize: 12,
      fontWeight: 600,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      color: dark ? "rgba(255,255,255,0.6)" : "#667781",
      display: "flex",
      alignItems: "center",
      gap: 6,
    },
    kpiValue: {
      fontSize: 24,
      fontWeight: 800,
      lineHeight: 1.2,
      marginTop: 6,
      color: dark ? "#fff" : "#111b21",
    },
    kpiHint: {
      fontSize: 12,
      color: dark ? "rgba(255,255,255,0.5)" : "#8696a0",
      marginTop: 2,
    },
    card: {
      background: dark ? theme.palette.background.paper : "#fff",
      border: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "#e7ecea"}`,
      borderRadius: 16,
      padding: 18,
      display: "flex",
      flexDirection: "column",
      minWidth: 0,
    },
    cardHead: {
      display: "flex",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
      marginBottom: 12,
    },
    cardTitle: {
      fontSize: 15,
      fontWeight: 700,
      color: dark ? "#fff" : "#111b21",
    },
    cardSubtitle: {
      fontSize: 12.5,
      color: dark ? "rgba(255,255,255,0.55)" : "#8696a0",
      marginTop: 2,
    },
    cardHighlight: {
      textAlign: "right",
      fontSize: 19,
      fontWeight: 800,
      color: dark ? "#fff" : "#111b21",
      whiteSpace: "nowrap",
    },
    blockState: {
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      padding: "34px 12px",
      textAlign: "center",
      color: dark ? "rgba(255,255,255,0.55)" : "#8696a0",
    },
    blockStateText: {
      fontSize: 13,
      maxWidth: 340,
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      fontSize: 13,
    },
    th: {
      textAlign: "left",
      fontSize: 11.5,
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: 0.4,
      color: dark ? "rgba(255,255,255,0.5)" : "#8696a0",
      padding: "6px 8px",
      borderBottom: `1px solid ${dark ? "rgba(255,255,255,0.08)" : "#edf1f0"}`,
      whiteSpace: "nowrap",
    },
    td: {
      padding: "8px",
      borderBottom: `1px solid ${dark ? "rgba(255,255,255,0.05)" : "#f4f7f6"}`,
      color: dark ? "rgba(255,255,255,0.85)" : "#111b21",
    },
    tdNum: {
      padding: "8px",
      borderBottom: `1px solid ${dark ? "rgba(255,255,255,0.05)" : "#f4f7f6"}`,
      color: dark ? "rgba(255,255,255,0.85)" : "#111b21",
      textAlign: "right",
      fontVariantNumeric: "tabular-nums",
      whiteSpace: "nowrap",
    },
    tableScroll: {
      overflowX: "auto",
    },
    heatmap: {
      display: "grid",
      gridTemplateColumns: "34px repeat(24, minmax(9px, 1fr))",
      gap: 2,
      alignItems: "center",
    },
    heatLabel: {
      fontSize: 10.5,
      color: dark ? "rgba(255,255,255,0.5)" : "#8696a0",
      textAlign: "right",
      paddingRight: 4,
    },
    heatCell: {
      height: 16,
      borderRadius: 3,
    },
    heatAxis: {
      display: "grid",
      gridTemplateColumns: "34px repeat(24, minmax(9px, 1fr))",
      gap: 2,
      marginTop: 4,
      fontSize: 10,
      color: dark ? "rgba(255,255,255,0.45)" : "#8696a0",
    },
    legendRow: {
      display: "flex",
      alignItems: "center",
      gap: 10,
      flexWrap: "wrap",
      marginTop: 10,
      fontSize: 12,
      color: dark ? "rgba(255,255,255,0.6)" : "#667781",
    },
    legendDot: {
      width: 10,
      height: 10,
      borderRadius: "50%",
      display: "inline-block",
      marginRight: 6,
    },
  };
});

export const formatNumber = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toLocaleString("pt-BR");
};

export const formatCompact = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return "0";
  if (Math.abs(number) >= 1000000)
    return `${(number / 1000000).toFixed(1).replace(".0", "")}M`;
  if (Math.abs(number) >= 1000)
    return `${(number / 1000).toFixed(1).replace(".0", "")}K`;
  return String(number);
};

export const formatPercent = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return `${number.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
};

// Tempo de resposta em linguagem de gente: 45s, 12min, 3h 20min, 2d 4h.
export const formatDuration = (seconds) => {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return "—";
  if (total < 60) return `${Math.round(total)}s`;
  if (total < 3600) return `${Math.round(total / 60)}min`;
  if (total < 86400) {
    const hours = Math.floor(total / 3600);
    const minutes = Math.round((total % 3600) / 60);
    return minutes ? `${hours}h ${minutes}min` : `${hours}h`;
  }
  const days = Math.floor(total / 86400);
  const hours = Math.round((total % 86400) / 3600);
  return hours ? `${days}d ${hours}h` : `${days}d`;
};

export const DAY_LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

// Cartão padrão da análise, com título, subtítulo e um número em destaque.
export const AnalyticsCard = ({ title, subtitle, highlight, children }) => {
  const classes = useAnalyticsStyles();
  return (
    <div className={classes.card}>
      <div className={classes.cardHead}>
        <div style={{ minWidth: 0 }}>
          <Typography className={classes.cardTitle}>{title}</Typography>
          {subtitle ? (
            <Typography className={classes.cardSubtitle}>{subtitle}</Typography>
          ) : null}
        </div>
        {highlight ? (
          <div className={classes.cardHighlight}>{highlight}</div>
        ) : null}
      </div>
      {children}
    </div>
  );
};

export const KpiCard = ({ label, value, hint, icon }) => {
  const classes = useAnalyticsStyles();
  return (
    <div className={classes.kpi}>
      <div className={classes.kpiLabel}>
        {icon}
        {label}
      </div>
      <div className={classes.kpiValue}>{value}</div>
      {hint ? <div className={classes.kpiHint}>{hint}</div> : null}
    </div>
  );
};

// Estado de um bloco quando ele não tem gráfico para mostrar. Separa três
// situações que pedem respostas diferentes do usuário: carregando, recurso
// não contratado no hub, e simplesmente sem dado no período.
export const BlockState = ({ loading, block, emptyText }) => {
  const classes = useAnalyticsStyles();

  if (loading) {
    return (
      <div className={classes.blockState}>
        <CircularProgress size={22} />
      </div>
    );
  }

  if (block && block.ok === false && block.requiresAddon) {
    return (
      <div className={classes.blockState}>
        <LockOutlinedIcon style={{ fontSize: 26, opacity: 0.6 }} />
        <Typography className={classes.blockStateText}>
          Esta métrica não está liberada no plano de canais da sua empresa.
          Fale com o suporte para habilitar o pacote de análise.
        </Typography>
      </div>
    );
  }

  if (block && block.ok === false) {
    return (
      <div className={classes.blockState}>
        <ErrorOutlineIcon style={{ fontSize: 26, opacity: 0.6 }} />
        <Typography className={classes.blockStateText}>
          Não foi possível carregar esta métrica agora.
          {block.error ? ` (${block.error})` : ""}
        </Typography>
      </div>
    );
  }

  return (
    <div className={classes.blockState}>
      <InsertChartOutlinedIcon style={{ fontSize: 26, opacity: 0.6 }} />
      <Typography className={classes.blockStateText}>
        {emptyText || "Sem dados neste período."}
      </Typography>
    </div>
  );
};

// Tooltip dos gráficos com o visual do restante da tela (o padrão do recharts
// ignora o tema escuro).
export const ChartTooltip = ({ active, payload, label, formatter }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <div
      style={{
        background: "rgba(17,27,33,0.94)",
        color: "#fff",
        borderRadius: 10,
        padding: "8px 10px",
        fontSize: 12.5,
        boxShadow: "0 8px 22px rgba(0,0,0,0.25)",
      }}
    >
      {label ? (
        <div style={{ fontWeight: 700, marginBottom: 4 }}>{label}</div>
      ) : null}
      {payload.map((item) => (
        <div key={item.dataKey || item.name} style={{ display: "flex", gap: 8 }}>
          <span style={{ color: item.color || "#fff" }}>●</span>
          <span style={{ flex: 1 }}>{item.name}</span>
          <strong>
            {formatter ? formatter(item.value) : formatNumber(item.value)}
          </strong>
        </div>
      ))}
    </div>
  );
};
