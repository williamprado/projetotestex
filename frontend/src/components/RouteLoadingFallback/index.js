import React from "react";
import { makeStyles } from "@material-ui/core/styles";

// Placeholder exibido enquanto um módulo carrega. Fica DENTRO do layout (menu e
// cabeçalho continuam na tela) e imita a estrutura de uma página, para a troca
// de módulo não parecer que o sistema travou.
const useStyles = makeStyles((theme) => ({
  root: {
    flex: 1,
    minHeight: 0,
    height: "100%",
    width: "100%",
    padding: theme.spacing(3),
    backgroundColor: theme.palette.background.default || "#f7f8fa",
    boxSizing: "border-box",
    overflow: "hidden",
  },
  topBar: {
    height: 6,
    width: "100%",
    borderRadius: 3,
    marginBottom: theme.spacing(3),
    backgroundImage:
      "linear-gradient(90deg, rgba(148,163,184,0.10) 0%, rgba(148,163,184,0.28) 50%, rgba(148,163,184,0.10) 100%)",
    backgroundSize: "200% 100%",
    animation: "$shimmer 1.3s ease-in-out infinite",
  },
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: theme.spacing(2),
    marginBottom: theme.spacing(3),
  },
  card: {
    height: 92,
    borderRadius: 12,
    backgroundColor: "rgba(148, 163, 184, 0.12)",
    animation: "$pulse 1.4s ease-in-out infinite",
  },
  block: {
    height: 300,
    borderRadius: 12,
    backgroundColor: "rgba(148, 163, 184, 0.10)",
    animation: "$pulse 1.4s ease-in-out infinite",
  },
  "@keyframes pulse": {
    "0%, 100%": { opacity: 0.55 },
    "50%": { opacity: 1 },
  },
  "@keyframes shimmer": {
    "0%": { backgroundPosition: "200% 0" },
    "100%": { backgroundPosition: "-200% 0" },
  },
}));

const RouteLoadingFallback = () => {
  const classes = useStyles();

  return (
    <div className={classes.root} role="status" aria-live="polite" aria-label="Carregando módulo">
      <div className={classes.topBar} />
      <div className={classes.cards}>
        <div className={classes.card} />
        <div className={classes.card} />
        <div className={classes.card} />
      </div>
      <div className={classes.block} />
    </div>
  );
};

export default RouteLoadingFallback;
