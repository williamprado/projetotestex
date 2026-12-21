import React, { useEffect, useRef, useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import CloseIcon from "@material-ui/icons/Close";
import IconButton from "@material-ui/core/IconButton";

import api from "../../services/api";

// Cartão de pré-visualização de link no chat.
//
// O cache aqui é de processo, não de componente: a mesma conversa costuma
// repetir o mesmo endereço em várias mensagens, e sem isso cada balão faria a
// própria requisição. A promessa também entra no mapa, então dois balões que
// montam ao mesmo tempo compartilham uma busca só.
const cache = new Map();

const fetchPreview = (url) => {
  if (cache.has(url)) return cache.get(url);

  const request = api
    .get("/link-preview", { params: { url } })
    .then(({ data }) => data?.preview || null)
    .catch(() => null);

  cache.set(url, request);
  return request;
};

const useStyles = makeStyles((theme) => {
  const dark = theme.palette.type === "dark";
  return {
    card: {
      display: "flex",
      gap: 10,
      marginBottom: 6,
      borderRadius: 10,
      overflow: "hidden",
      cursor: "pointer",
      textDecoration: "none",
      color: "inherit",
      background: dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
      borderLeft: `3px solid ${theme.palette.primary.main}`,
      transition: "background .16s ease",
      "&:hover": {
        background: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.07)",
      },
    },
    compositorCard: {
      position: "relative",
      maxWidth: 420,
      marginBottom: 8,
    },
    thumb: {
      width: 74,
      minWidth: 74,
      objectFit: "cover",
      alignSelf: "stretch",
    },
    texts: {
      padding: "7px 10px",
      minWidth: 0,
      display: "flex",
      flexDirection: "column",
      justifyContent: "center",
      gap: 2,
    },
    site: {
      fontSize: 10.5,
      fontWeight: 700,
      letterSpacing: 0.3,
      textTransform: "uppercase",
      color: theme.palette.primary.main,
    },
    title: {
      fontSize: 12.5,
      fontWeight: 600,
      lineHeight: 1.3,
      // Duas linhas: título de notícia passa fácil de uma, e deixar quebrar à
      // vontade faria o cartão ficar maior que a própria mensagem.
      display: "-webkit-box",
      WebkitLineClamp: 2,
      WebkitBoxOrient: "vertical",
      overflow: "hidden",
      wordBreak: "break-word",
    },
    description: {
      fontSize: 11.5,
      lineHeight: 1.35,
      color: dark ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.6)",
      display: "-webkit-box",
      WebkitLineClamp: 2,
      WebkitBoxOrient: "vertical",
      overflow: "hidden",
      wordBreak: "break-word",
    },
    close: {
      position: "absolute",
      top: 2,
      right: 2,
      padding: 3,
      background: dark ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.85)",
      "&:hover": {
        background: dark ? "rgba(0,0,0,0.6)" : "#fff",
      },
    },
  };
});

const LinkPreviewCard = ({ url, variant = "message", onDismiss }) => {
  const classes = useStyles();
  const [preview, setPreview] = useState(null);
  // No compositor o cartão já nasce à vista; na conversa ele espera chegar
  // perto da tela. Sem isso, abrir uma conversa antiga com dezenas de links
  // dispararia todas as buscas de uma vez, para cartões que ninguém vai ver.
  const [visible, setVisible] = useState(variant === "compositor");
  const anchorRef = useRef(null);

  useEffect(() => {
    if (visible || !anchorRef.current) return undefined;

    // Navegador sem suporte busca direto: melhor a requisição extra do que a
    // funcionalidade sumir.
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" }
    );
    observer.observe(anchorRef.current);

    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    let active = true;
    if (!url || !visible) {
      setPreview(null);
      return undefined;
    }

    setPreview(null);
    fetchPreview(url).then((data) => {
      if (active) setPreview(data);
    });

    return () => {
      active = false;
    };
  }, [url, visible]);

  // Endereço sem meta tags é caso normal, não erro: o link segue como texto e
  // nenhum espaço é ocupado à toa. A âncora fica no lugar do cartão até haver
  // o que mostrar, porque é ela que avisa quando a mensagem chega à tela.
  if (!preview) return <span ref={anchorRef} />;

  const isCompositor = variant === "compositor";

  return (
    <div className={isCompositor ? classes.compositorCard : undefined}>
      <a
        href={preview.url || url}
        target="_blank"
        rel="noopener noreferrer"
        className={classes.card}
      >
        {preview.imageUrl ? (
          <img
            src={preview.imageUrl}
            alt=""
            className={classes.thumb}
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        ) : null}
        <div className={classes.texts}>
          {preview.siteName ? (
            <span className={classes.site}>{preview.siteName}</span>
          ) : null}
          {preview.title ? (
            <span className={classes.title}>{preview.title}</span>
          ) : null}
          {preview.description ? (
            <span className={classes.description}>{preview.description}</span>
          ) : null}
        </div>
      </a>
      {isCompositor && onDismiss ? (
        <IconButton
          size="small"
          className={classes.close}
          onClick={onDismiss}
          title="Não enviar com pré-visualização"
        >
          <CloseIcon style={{ fontSize: 14 }} />
        </IconButton>
      ) : null}
    </div>
  );
};

export default LinkPreviewCard;
