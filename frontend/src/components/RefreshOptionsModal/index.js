import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  Typography,
  IconButton,
  CircularProgress,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import CloseIcon from "@material-ui/icons/Close";
import CachedIcon from "@material-ui/icons/Cached";
import DeleteSweepIcon from "@material-ui/icons/DeleteSweep";
import ChevronRightIcon from "@material-ui/icons/ChevronRight";

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    paper: {
      borderRadius: 18,
      overflow: "hidden",
      backgroundImage: "none",
      background: dark ? "#141b20" : "#ffffff",
    },
    header: {
      position: "relative",
      padding: "20px 24px",
      color: "#fff",
      overflow: "hidden",
      background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)",
    },
    headerGlow: {
      position: "absolute",
      top: -60,
      right: -30,
      width: 180,
      height: 180,
      borderRadius: "50%",
      background: "rgba(255,255,255,0.16)",
      pointerEvents: "none",
    },
    title: { fontSize: 18, fontWeight: 700, lineHeight: 1.2 },
    subtitle: { fontSize: 13, opacity: 0.9, marginTop: 2 },
    close: { position: "absolute", top: 10, right: 10, color: "#fff" },
    body: { padding: 20, display: "flex", flexDirection: "column", gap: 12 },
    option: {
      display: "flex",
      alignItems: "center",
      gap: 14,
      padding: "14px 16px",
      borderRadius: 14,
      cursor: "pointer",
      textAlign: "left",
      width: "100%",
      border: `1px solid ${dark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.09)"}`,
      background: dark ? "rgba(255,255,255,0.03)" : "#fff",
      transition: "all .18s ease",
      "&:hover": {
        transform: "translateY(-2px)",
        borderColor: "#00a884",
        boxShadow: "0 8px 20px rgba(0,168,132,0.18)",
      },
      "&:disabled": { opacity: 0.6, cursor: "default", transform: "none" },
    },
    optionIcon: {
      width: 44,
      height: 44,
      minWidth: 44,
      borderRadius: 12,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "#fff",
    },
    iconSimple: { background: "linear-gradient(120deg, #0b6b52 0%, #00a884 100%)" },
    iconHard: { background: "linear-gradient(120deg, #b45309 0%, #f59e0b 100%)" },
    optionTitle: {
      fontSize: 15,
      fontWeight: 700,
      color: dark ? "#e9edef" : "#111b21",
      lineHeight: 1.25,
    },
    optionText: {
      fontSize: 12.5,
      lineHeight: 1.4,
      marginTop: 2,
      color: dark ? "#8696a0" : "#667781",
    },
    shortcut: {
      display: "inline-block",
      marginTop: 6,
      padding: "2px 8px",
      borderRadius: 6,
      fontSize: 11,
      fontWeight: 700,
      color: dark ? "#e9edef" : "#3f4a52",
      border: `1px solid ${dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)"}`,
      background: dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.03)",
    },
    chevron: { marginLeft: "auto", color: dark ? "#8696a0" : "#b0b8bd" },
  };
});

/**
 * Limpeza equivalente ao Ctrl + F5: o navegador não expõe a tecla para o
 * JavaScript, então fazemos o que ela faz — descartar o cache de arquivos e
 * buscar tudo do servidor de novo.
 *
 * O que é apagado: Cache Storage (arquivos guardados pelo service worker) e os
 * próprios service workers registrados. O login e as preferências ficam no
 * localStorage e NÃO são tocados — o Ctrl + F5 também não mexe neles.
 */
const clearBrowserCaches = async () => {
  if (typeof window === "undefined") return;

  if (window.caches?.keys) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    } catch (err) {
      console.warn("Falha ao limpar o Cache Storage:", err);
    }
  }

  if (navigator.serviceWorker?.getRegistrations) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    } catch (err) {
      console.warn("Falha ao remover service workers:", err);
    }
  }

  // Revalida o documento no cache HTTP do navegador. É o passo que o
  // location.reload() sozinho não faz: sem ele o index.html pode voltar do
  // cache e continuar apontando para os arquivos da versão antiga.
  try {
    await fetch(window.location.href, { cache: "reload", credentials: "same-origin" });
  } catch (err) {
    console.warn("Falha ao revalidar a página:", err);
  }
};

const RefreshOptionsModal = ({ open, onClose }) => {
  const classes = useStyles();
  const [clearing, setClearing] = useState(false);

  const handleSimpleRefresh = () => {
    window.location.reload();
  };

  const handleHardRefresh = async () => {
    setClearing(true);
    try {
      await clearBrowserCaches();
    } finally {
      window.location.reload();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={clearing ? undefined : onClose}
      maxWidth="xs"
      fullWidth
      classes={{ paper: classes.paper }}
    >
      <div className={classes.header}>
        <div className={classes.headerGlow} />
        <Typography className={classes.title}>Atualizar sistema</Typography>
        <Typography className={classes.subtitle}>
          Escolha como você quer recarregar a página
        </Typography>
        <IconButton
          size="small"
          className={classes.close}
          onClick={onClose}
          disabled={clearing}
        >
          <CloseIcon />
        </IconButton>
      </div>

      <DialogContent className={classes.body} dividers={false}>
        <button
          type="button"
          className={classes.option}
          onClick={handleSimpleRefresh}
          disabled={clearing}
        >
          <span className={`${classes.optionIcon} ${classes.iconSimple}`}>
            <CachedIcon />
          </span>
          <span>
            <span className={classes.optionTitle} style={{ display: "block" }}>
              Atualizar
            </span>
            <span className={classes.optionText} style={{ display: "block" }}>
              Recarrega a página para trazer as informações mais recentes.
              Rápido, sem mexer no cache.
            </span>
          </span>
          <ChevronRightIcon className={classes.chevron} />
        </button>

        <button
          type="button"
          className={classes.option}
          onClick={handleHardRefresh}
          disabled={clearing}
        >
          <span className={`${classes.optionIcon} ${classes.iconHard}`}>
            {clearing ? (
              <CircularProgress size={20} style={{ color: "#fff" }} />
            ) : (
              <DeleteSweepIcon />
            )}
          </span>
          <span>
            <span className={classes.optionTitle} style={{ display: "block" }}>
              {clearing ? "Limpando cache..." : "Atualizar e limpar cache"}
            </span>
            <span className={classes.optionText} style={{ display: "block" }}>
              Descarta os arquivos guardados no navegador e baixa tudo de novo
              do servidor. Use quando uma novidade do sistema não aparecer.
              Seu login é mantido.
            </span>
            <span className={classes.shortcut}>equivale a Ctrl + F5</span>
          </span>
          <ChevronRightIcon className={classes.chevron} />
        </button>
      </DialogContent>
    </Dialog>
  );
};

export default RefreshOptionsModal;
