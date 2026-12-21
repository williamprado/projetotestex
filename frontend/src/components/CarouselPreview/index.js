import React, { useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import { Typography, Paper, Snackbar } from "@material-ui/core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faReply, faPhone, faExternalLink } from "@fortawesome/free-solid-svg-icons";
import { faCopy } from "@fortawesome/free-regular-svg-icons";
import ImageIcon from "@material-ui/icons/Image";
import api from "../../services/api";
import copy from "clipboard-copy";

const useStyles = makeStyles((theme) => ({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    width: "100%",
    maxWidth: "100%",
  },
  header: {
    fontSize: 12,
    fontWeight: 700,
    color: theme.mode === "light" ? "#54656f" : "#8696a0",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    paddingLeft: 4,
  },
  carouselContainer: {
    display: "flex",
    flexDirection: "row",
    gap: 10,
    overflowX: "auto",
    paddingBottom: 8,
    paddingTop: 2,
    paddingLeft: 2,
    paddingRight: 2,
    WebkitOverflowScrolling: "touch",
    "&::-webkit-scrollbar": {
      height: 6,
    },
    "&::-webkit-scrollbar-thumb": {
      backgroundColor: "rgba(0, 0, 0, 0.2)",
      borderRadius: 3,
    },
  },
  card: {
    width: 240,
    minWidth: 240,
    maxWidth: 260,
    flexShrink: 0,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: theme.mode === "light" ? "#ffffff" : "#202c33",
    border: "1px solid",
    borderColor: theme.mode === "light" ? "#e9edef" : "#2a3942",
    boxShadow: theme.mode === "light" ? "0 1px 3px rgba(0,0,0,0.08)" : "0 1px 3px rgba(0,0,0,0.3)",
    display: "flex",
    flexDirection: "column",
  },
  cardImage: {
    width: "100%",
    height: 135,
    objectFit: "cover",
    display: "block",
    backgroundColor: theme.mode === "light" ? "#f0f2f5" : "#111b21",
  },
  imagePlaceholder: {
    height: 110,
    background: theme.mode === "light" 
      ? "linear-gradient(135deg, #e7f8ef 0%, #f4fbf7 100%)" 
      : "linear-gradient(135deg, #18332b 0%, #202c33 100%)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    color: "#00a884",
    fontSize: 12,
    fontWeight: 600,
  },
  content: {
    padding: "10px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
    flexGrow: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: 700,
    color: theme.mode === "light" ? "#111b21" : "#e9edef",
    lineHeight: 1.3,
  },
  body: {
    fontSize: 13,
    color: theme.mode === "light" ? "#54656f" : "#aebac1",
    lineHeight: 1.35,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  footer: {
    fontSize: 11,
    color: theme.mode === "light" ? "#8696a0" : "#667781",
    marginTop: 4,
  },
  buttonsContainer: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    padding: "8px 10px 10px 10px",
    borderTop: "1px solid",
    borderColor: theme.mode === "light" ? "#f0f2f5" : "#2a3942",
    backgroundColor: theme.mode === "light" ? "rgba(0,0,0,0.01)" : "rgba(255,255,255,0.01)",
  },
  actionButton: {
    padding: "7px 10px",
    cursor: "pointer",
    width: "100%",
    borderRadius: 8,
    border: "1px solid #00a884",
    backgroundColor: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    transition: "all 0.2s ease",
    boxSizing: "border-box",
    "&:hover": {
      backgroundColor: "#e7f8ef",
    },
  },
  actionButtonText: {
    fontWeight: 600,
    fontSize: 12,
    color: "#00a884",
    textAlign: "center",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
}));

const CarouselPreview = ({ cards = [], ticketId }) => {
  const classes = useStyles();
  const [openToast, setOpenToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  if (!Array.isArray(cards) || cards.length === 0) {
    return null;
  }

  const handleButtonClick = async (button) => {
    const tipo = button.tipo || button.type || button.name;
    const texto = button.texto || button.displayText || button.text || "Ação";
    const conteudo = button.conteudo || button.url || button.phoneNumber || button.code || button.copy_code || button.id || "";

    switch (tipo) {
      case "quick_reply":
      case "reply":
        if (ticketId) {
          const message = {
            read: 1,
            fromMe: true,
            mediaUrl: "",
            body: texto,
          };
          try {
            await api.post(`/messages/${ticketId}`, message);
            setToastMessage(`Resposta enviada: "${texto}"`);
            setOpenToast(true);
          } catch (err) {
            console.error("Erro ao enviar resposta rápida do carrossel:", err);
          }
        } else {
          setToastMessage(`Ação: "${texto}"`);
          setOpenToast(true);
        }
        break;

      case "cta_copy":
      case "copy":
        if (conteudo) {
          copy(conteudo);
          setToastMessage("Código copiado!");
        } else {
          setToastMessage("Nenhum conteúdo para copiar.");
        }
        setOpenToast(true);
        break;

      case "cta_url":
      case "url":
        if (conteudo) {
          window.open(conteudo, "_blank");
        } else {
          setToastMessage("Nenhum link disponível.");
          setOpenToast(true);
        }
        break;

      case "cta_call":
      case "call":
        setToastMessage("Não é possível realizar chamadas pelo sistema, tente pelo celular.");
        setOpenToast(true);
        break;

      default:
        if (conteudo && (conteudo.startsWith("http://") || conteudo.startsWith("https://"))) {
          window.open(conteudo, "_blank");
        } else {
          setToastMessage(`Opção selecionada: "${texto}"`);
          setOpenToast(true);
        }
        break;
    }
  };

  const getIcon = (tipo) => {
    switch (tipo) {
      case "quick_reply":
      case "reply":
        return <FontAwesomeIcon icon={faReply} style={{ fontSize: "12px", color: "#00a884" }} />;
      case "cta_copy":
      case "copy":
        return <FontAwesomeIcon icon={faCopy} style={{ fontSize: "12px", color: "#00a884" }} />;
      case "cta_call":
      case "call":
        return <FontAwesomeIcon icon={faPhone} style={{ fontSize: "12px", color: "#00a884" }} />;
      case "cta_url":
      case "url":
        return <FontAwesomeIcon icon={faExternalLink} style={{ fontSize: "12px", color: "#00a884" }} />;
      default:
        return <FontAwesomeIcon icon={faReply} style={{ fontSize: "12px", color: "#00a884" }} />;
    }
  };

  return (
    <div className={classes.root}>
      <Typography className={classes.header}>
        Carrossel ({cards.length} card{cards.length > 1 ? "s" : ""})
      </Typography>

      <div className={classes.carouselContainer}>
        {cards.map((card, index) => {
          const imageUrl =
            card.imageUrl ||
            card.imagem ||
            card.header?.imageUrl ||
            (card.header?.imageMessage?.url ? card.header.imageMessage.url : null);

          const formattedImageSrc = imageUrl
            ? typeof imageUrl === "string" && (imageUrl.startsWith("http://") || imageUrl.startsWith("https://") || imageUrl.startsWith("data:"))
              ? imageUrl
              : `data:image/jpeg;base64,${imageUrl}`
            : null;

          const title = card.titulo || card.title || card.header?.title || `Card ${index + 1}`;
          const description = card.descricao || card.description || card.body || card.body?.text || "";
          const footer = card.rodape || card.footer || card.footer?.text || "";
          const botoes = card.botoes || card.buttons || [];

          return (
            <div key={`${title}-${index}`} className={classes.card}>
              {formattedImageSrc ? (
                <img
                  src={formattedImageSrc}
                  alt={title}
                  className={classes.cardImage}
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <div className={classes.imagePlaceholder}>
                  <ImageIcon style={{ fontSize: 28 }} />
                  <span>{card.temImagem ? "Carregando imagem..." : "Sem imagem"}</span>
                </div>
              )}

              <div className={classes.content}>
                <Typography className={classes.title}>{title}</Typography>

                {description ? (
                  <Typography className={classes.body}>{description}</Typography>
                ) : null}

                {footer ? (
                  <Typography className={classes.footer}>{footer}</Typography>
                ) : null}
              </div>

              {Array.isArray(botoes) && botoes.length > 0 ? (
                <div className={classes.buttonsContainer}>
                  {botoes.map((button, buttonIndex) => {
                    const label = button.texto || button.displayText || button.text || "Opção";
                    const tipo = button.tipo || button.type || button.name;

                    return (
                      <Paper
                        key={`${label}-${buttonIndex}`}
                        elevation={0}
                        className={classes.actionButton}
                        onClick={() => handleButtonClick(button)}
                      >
                        {getIcon(tipo)}
                        <span className={classes.actionButtonText}>{label}</span>
                      </Paper>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <Snackbar
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        open={openToast}
        autoHideDuration={2000}
        onClose={() => setOpenToast(false)}
        message={toastMessage}
      />
    </div>
  );
};

export default CarouselPreview;
