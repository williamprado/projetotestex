import React, { useState } from "react";
import { makeStyles } from "@material-ui/core/styles";
import { Typography, Divider, Snackbar, Dialog, DialogTitle, DialogContent, DialogActions, Button } from "@material-ui/core";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import RadioButtonUncheckedIcon from "@material-ui/icons/RadioButtonUnchecked";
import CheckBoxIcon from "@material-ui/icons/CheckBox";
import CheckBoxOutlineBlankIcon from "@material-ui/icons/CheckBoxOutlineBlank";
import api from "../../services/api";

const useStyles = makeStyles((theme) => ({
  root: {
    width: "100%",
    maxWidth: 380,
    minWidth: 260,
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: "6px 2px",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  },
  header: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    marginBottom: 4,
  },
  question: {
    fontSize: 15,
    fontWeight: 700,
    color: theme.mode === "light" ? "#111b21" : "#e9edef",
    lineHeight: 1.35,
  },
  subtitle: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    color: theme.mode === "light" ? "#667781" : "#8696a0",
    fontWeight: 500,
  },
  subtitleIcon: {
    fontSize: 14,
    color: "#00a884",
  },
  optionsList: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  optionItem: {
    display: "flex",
    flexDirection: "column",
    padding: "8px 10px",
    borderRadius: 8,
    cursor: "pointer",
    backgroundColor: theme.mode === "light" ? "rgba(0, 0, 0, 0.02)" : "rgba(255, 255, 255, 0.03)",
    border: "1px solid",
    borderColor: theme.mode === "light" ? "rgba(0, 0, 0, 0.05)" : "rgba(255, 255, 255, 0.05)",
    transition: "all 0.2s ease",
    "&:hover": {
      backgroundColor: theme.mode === "light" ? "rgba(0, 168, 132, 0.08)" : "rgba(0, 168, 132, 0.15)",
      borderColor: "rgba(0, 168, 132, 0.3)",
    },
  },
  optionItemSelected: {
    backgroundColor: theme.mode === "light" ? "rgba(0, 168, 132, 0.1)" : "rgba(0, 168, 132, 0.2) !important",
    borderColor: "#00a884 !important",
  },
  optionRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  optionLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexGrow: 1,
  },
  optionIconSelected: {
    fontSize: 20,
    color: "#00a884",
  },
  optionIconUnselected: {
    fontSize: 20,
    color: theme.mode === "light" ? "#8696a0" : "#aebac1",
  },
  optionText: {
    fontSize: 14,
    fontWeight: 500,
    color: theme.mode === "light" ? "#111b21" : "#e9edef",
    lineHeight: 1.3,
  },
  optionTextSelected: {
    fontWeight: 600,
    color: "#00a884",
  },
  voteCount: {
    fontSize: 13,
    fontWeight: 600,
    color: theme.mode === "light" ? "#667781" : "#8696a0",
    minWidth: 16,
    textAlign: "right",
  },
  progressBarContainer: {
    width: "100%",
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.mode === "light" ? "rgba(0, 0, 0, 0.06)" : "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
    marginTop: 6,
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: "#00a884",
    transition: "width 0.35s ease",
  },
  footer: {
    marginTop: 4,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  showVotesBtn: {
    fontSize: 13,
    fontWeight: 600,
    color: "#00a884",
    cursor: "pointer",
    padding: "6px 12px",
    borderRadius: 6,
    transition: "background-color 0.2s ease",
    "&:hover": {
      backgroundColor: "rgba(0, 168, 132, 0.08)",
    },
  },
  divider: {
    width: "100%",
    margin: "6px 0",
    backgroundColor: theme.mode === "light" ? "rgba(0, 0, 0, 0.08)" : "rgba(255, 255, 255, 0.1)",
  },
}));

export const parsePollFromMessage = (message) => {
  if (!message) return null;
  const body = message.body || "";

  // 1. Structured prefix [POLL] or [ENQUETE]
  if (body.startsWith("[POLL]") || body.startsWith("[ENQUETE]")) {
    try {
      const prefix = body.startsWith("[POLL]") ? "[POLL]" : "[ENQUETE]";
      const jsonStr = body.substring(prefix.length).trim();
      if (jsonStr) {
        const data = JSON.parse(jsonStr);
        if (data && (data.name || data.titulo)) {
          return {
            name: data.name || data.titulo,
            options: (data.options || data.opcoes || []).map((opt) =>
              typeof opt === "string"
                ? { name: opt, votes: 0 }
                : {
                    name: opt.name || opt.optionName || opt.texto || "",
                    votes: opt.votes || 0,
                  }
            ),
            selectableCount: data.selectableCount ?? 1,
          };
        }
      }
    } catch (e) {
      console.error("Erro ao parsear [POLL]:", e);
    }
  }

  // 2. dataJson parsing
  if (
    message.dataJson &&
    typeof message.dataJson === "string" &&
    message.dataJson.includes("pollCreationMessage")
  ) {
    try {
      const parsed = JSON.parse(message.dataJson);
      const pollMsg =
        parsed?.message?.pollCreationMessage ||
        parsed?.message?.pollCreationMessageV2 ||
        parsed?.message?.pollCreationMessageV3 ||
        parsed?.pollCreationMessage ||
        parsed?.pollCreationMessageV3;

      if (pollMsg && pollMsg.name) {
        return {
          name: pollMsg.name,
          options: (pollMsg.options || []).map((opt) => ({
            name: opt.optionName || opt.name || "",
            votes: 0,
          })),
          selectableCount: pollMsg.selectableOptionsCount || 1,
        };
      }
    } catch (e) {}
  }

  // 3. Plaintext legacy format: "Enquete\n..." or "*Enquete*\n..."
  const cleanBody = body.replace(/\r/g, "").trim();
  if (/^(\*?Enquete\*?)\n/i.test(cleanBody)) {
    try {
      const lines = cleanBody
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length >= 3) {
        const name = lines[1].replace(/^\*+|\*+$/g, "");
        const rawOptions = lines.slice(2);
        const options = rawOptions
          .filter((l) => !l.startsWith("•") || l.length > 1)
          .map((l) => l.replace(/^[•\-*]\s*/, "").trim())
          .filter(Boolean)
          .map((optName) => ({ name: optName, votes: 0 }));

        if (options.length > 0) {
          return {
            name,
            options,
            selectableCount: 1,
          };
        }
      }
    } catch (e) {}
  }

  return null;
};

export const isPollMessage = (message) => parsePollFromMessage(message) !== null;

const PollPreview = ({
  name = "Enquete",
  options = [],
  selectableCount = 1,
  ticketId,
}) => {
  const classes = useStyles();
  const isSingle = Number(selectableCount) === 1;

  const [selected, setSelected] = useState([]);
  const [localVotes, setLocalVotes] = useState(() => {
    const map = {};
    options.forEach((opt) => {
      const optName = typeof opt === "string" ? opt : opt.name || "";
      const votes = typeof opt === "object" ? opt.votes || 0 : 0;
      map[optName] = votes;
    });
    return map;
  });

  const [openToast, setOpenToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const totalVotes = Object.values(localVotes).reduce((acc, v) => acc + (v || 0), 0);

  const handleOptionClick = async (optName) => {
    let nextSelected = [];
    const isCurrentlySelected = selected.includes(optName);

    if (isSingle) {
      nextSelected = isCurrentlySelected ? [] : [optName];
    } else {
      if (isCurrentlySelected) {
        nextSelected = selected.filter((item) => item !== optName);
      } else {
        if (selectableCount > 0 && selected.length >= selectableCount) {
          setToastMessage(`Você pode selecionar no máximo ${selectableCount} opção(ões).`);
          setOpenToast(true);
          return;
        }
        nextSelected = [...selected, optName];
      }
    }

    setSelected(nextSelected);

    // Update vote count visually
    setLocalVotes((prev) => {
      const updated = { ...prev };
      if (isCurrentlySelected) {
        updated[optName] = Math.max(0, (updated[optName] || 1) - 1);
      } else {
        if (isSingle) {
          selected.forEach((old) => {
            updated[old] = Math.max(0, (updated[old] || 1) - 1);
          });
        }
        updated[optName] = (updated[optName] || 0) + 1;
      }
      return updated;
    });

    if (!isCurrentlySelected) {
      setToastMessage(`Voto registrado: "${optName}"`);
      setOpenToast(true);

      if (ticketId) {
        try {
          await api.post(`/messages/${ticketId}`, {
            read: 1,
            fromMe: true,
            mediaUrl: "",
            body: optName,
          });
        } catch (err) {
          console.error("Erro ao enviar voto:", err);
        }
      }
    }
  };

  const getSubtitleText = () => {
    if (isSingle) return "Selecione uma opção";
    if (selectableCount > 1) return `Selecione até ${selectableCount} opções`;
    return "Múltipla escolha";
  };

  return (
    <div className={classes.root}>
      <div className={classes.header}>
        <Typography className={classes.question}>{name}</Typography>
        <div className={classes.subtitle}>
          <CheckCircleIcon className={classes.subtitleIcon} />
          <span>{getSubtitleText()}</span>
        </div>
      </div>

      <div className={classes.optionsList}>
        {options.map((option, idx) => {
          const optName = typeof option === "string" ? option : option.name || `Opção ${idx + 1}`;
          const isSelected = selected.includes(optName);
          const count = localVotes[optName] || 0;
          const percentage = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

          return (
            <div
              key={`${optName}-${idx}`}
              className={`${classes.optionItem} ${isSelected ? classes.optionItemSelected : ""}`}
              onClick={() => handleOptionClick(optName)}
            >
              <div className={classes.optionRow}>
                <div className={classes.optionLeft}>
                  {isSingle ? (
                    isSelected ? (
                      <CheckCircleIcon className={classes.optionIconSelected} />
                    ) : (
                      <RadioButtonUncheckedIcon className={classes.optionIconUnselected} />
                    )
                  ) : (
                    isSelected ? (
                      <CheckBoxIcon className={classes.optionIconSelected} />
                    ) : (
                      <CheckBoxOutlineBlankIcon className={classes.optionIconUnselected} />
                    )
                  )}
                  <span
                    className={`${classes.optionText} ${isSelected ? classes.optionTextSelected : ""}`}
                  >
                    {optName}
                  </span>
                </div>
                <span className={classes.voteCount}>{count}</span>
              </div>

              <div className={classes.progressBarContainer}>
                <div
                  className={classes.progressBarFill}
                  style={{
                    width: `${percentage}%`,
                    backgroundColor: isSelected ? "#00a884" : "#25d366",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <Divider className={classes.divider} />

      <div className={classes.footer}>
        <div className={classes.showVotesBtn} onClick={() => setModalOpen(true)}>
          Mostrar votos ({totalVotes})
        </div>
      </div>

      {/* Modal de Detalhes dos Votos */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle style={{ fontWeight: 700, fontSize: 16 }}>
          Resultado da Enquete
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="subtitle1" style={{ fontWeight: 600, marginBottom: 12 }}>
            {name}
          </Typography>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {options.map((option, idx) => {
              const optName = typeof option === "string" ? option : option.name || `Opção ${idx + 1}`;
              const count = localVotes[optName] || 0;
              const percentage = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              return (
                <div key={idx} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                    <span style={{ fontWeight: 500 }}>{optName}</span>
                    <span style={{ fontWeight: 700, color: "#00a884" }}>
                      {count} voto{count === 1 ? "" : "s"} ({percentage}%)
                    </span>
                  </div>
                  <div className={classes.progressBarContainer} style={{ marginTop: 2 }}>
                    <div
                      className={classes.progressBarFill}
                      style={{ width: `${percentage}%`, backgroundColor: "#00a884" }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setModalOpen(false)} color="primary">
            Fechar
          </Button>
        </DialogActions>
      </Dialog>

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

export default PollPreview;
