import React from "react";
import {
  Box,
  Button,
  FormControl,
  Grid,
  IconButton,
  MenuItem,
  Select,
  TextField,
  Typography,
} from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import AddIcon from "@material-ui/icons/Add";
import DeleteOutlineIcon from "@material-ui/icons/DeleteOutline";

const useStyles = makeStyles(() => ({
  root: {
    marginTop: 12,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 14,
    border: "1px solid #e2e8f0",
    boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
    marginBottom: 12,
  },
  label: {
    fontSize: 11,
    fontWeight: 700,
    color: "#667781",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    marginBottom: 8,
  },
  note: {
    borderRadius: 10,
    padding: "8px 12px",
    border: "1px solid #fde68a",
    backgroundColor: "#fffbeb",
    marginBottom: 10,
    fontSize: 11,
    color: "#92400e",
  },
  okNote: {
    borderColor: "#bbf7d0",
    backgroundColor: "#f0fdf4",
    color: "#15803d",
  },
  row: {
    display: "flex",
    gap: 8,
    alignItems: "flex-start",
    marginTop: 8,
    padding: 10,
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    border: "1px solid #e2e8f0",
  },
  index: {
    width: 22,
    height: 22,
    borderRadius: "50%",
    backgroundColor: "#075E54",
    color: "#fff",
    fontSize: 11,
    fontWeight: 700,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    marginTop: 8,
  },
  addBtn: {
    marginTop: 10,
    borderRadius: 10,
    textTransform: "none",
    borderColor: "#075E54",
    color: "#075E54",
    fontSize: 12,
  },
  sectionCard: {
    padding: 12,
    border: "1px solid #e2e8f0",
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    marginTop: 10,
  },
  sectionHead: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
}));

export const BUTTON_TYPES = [
  { value: "quick_reply", label: "↩ Resposta rápida" },
  { value: "cta_url", label: "🔗 Abrir URL" },
  { value: "cta_call", label: "📞 Ligar" },
  { value: "cta_copy", label: "📋 Copiar código" },
];

export const mapButtonPayload = (btn) => {
  const displayText = String(btn?.displayText || "").trim();
  const rawVal = String(btn?.value || btn?.url || btn?.phoneNumber || btn?.code || btn?.id || "").trim();
  const type = btn?.type || "quick_reply";

  const result = {
    type,
    displayText,
    value: rawVal,
  };

  if (type === "cta_url") {
    result.url = rawVal;
  } else if (type === "cta_call") {
    result.phoneNumber = rawVal;
  } else if (type === "cta_copy") {
    result.code = rawVal;
  } else if (type === "quick_reply") {
    result.id = rawVal || displayText;
  }

  return result;
};

export const normalizeCardHeader = (card) => {
  const title = String(card?.headerTitle || card?.header?.title || "").trim();
  const imageUrl = String(card?.imageUrl || card?.header?.imageUrl || "").trim();
  const subtitle = String(card?.header?.subtitle || "").trim();

  return {
    ...card,
    headerTitle: title,
    imageUrl,
    header: {
      title,
      imageUrl,
      subtitle,
    },
    buttons: (card?.buttons || []).map(mapButtonPayload),
  };
};

export const DEFAULT_TEMPLATES = {
  buttons: {
    text: "Escolha uma das opções abaixo para continuar:",
    footer: "Atendimento automático",
    buttons: [
      { displayText: "Sim, quero!", type: "quick_reply", value: "btn_sim", id: "btn_sim" },
      { displayText: "Não, obrigado", type: "quick_reply", value: "btn_nao", id: "btn_nao" },
      { displayText: "Ver site", type: "cta_url", value: "https://seusite.com.br", url: "https://seusite.com.br" },
      { displayText: "Ligar agora", type: "cta_call", value: "5511999998888", phoneNumber: "5511999998888" },
    ],
  },
  list: {
    title: "",
    text: "Selecione uma das opções abaixo:",
    buttonText: "Ver opções",
    footer: "Escolha um departamento",
    sections: [
      {
        title: "Atendimento",
        rows: [
          { title: "Suporte técnico", rowId: "suporte", description: "Ajuda com produto ou serviço" },
          { title: "Financeiro", rowId: "financeiro", description: "Pagamentos e boletos" },
          { title: "Comercial", rowId: "comercial", description: "Orçamentos e propostas" },
        ],
      },
    ],
  },
  carousel: {
    cards: [
      {
        headerTitle: "Oferta Especial",
        imageUrl: "https://www.w3schools.com/w3css/img_lights.jpg",
        header: {
          title: "Oferta Especial",
          imageUrl: "https://www.w3schools.com/w3css/img_lights.jpg",
          subtitle: "",
        },
        body: "Aproveite nossas melhores ofertas com desconto exclusivo.",
        footer: "Válido por tempo limitado",
        buttons: [
          { displayText: "Ver oferta", type: "cta_url", value: "https://seusite.com.br/oferta", url: "https://seusite.com.br/oferta" },
          { displayText: "Tenho interesse", type: "quick_reply", value: "interesse_oferta", id: "interesse_oferta" },
        ],
      },
      {
        headerTitle: "Novo Produto",
        imageUrl: "https://www.w3schools.com/w3css/img_forest.jpg",
        header: {
          title: "Novo Produto",
          imageUrl: "https://www.w3schools.com/w3css/img_forest.jpg",
          subtitle: "",
        },
        body: "Conheça nossa nova linha de produtos premium.",
        footer: "Frete grátis",
        buttons: [
          { displayText: "Saber mais", type: "quick_reply", value: "btn_info", id: "btn_info" },
          { displayText: "Ligar", type: "cta_call", value: "5511999998888", phoneNumber: "5511999998888" },
        ],
      },
    ],
  },
  poll: {
    name: "Qual horário você prefere para atendimento?",
    options: ["Manhã (8h–12h)", "Tarde (13h–17h)", "Noite (18h–22h)"],
    selectableCount: 1,
  },
};

const getValueLabel = (type) =>
  type === "cta_url"
    ? "URL"
    : type === "cta_call"
    ? "Número"
    : type === "cta_copy"
    ? "Código"
    : "ID (opcional)";

const getValuePlaceholder = (type) =>
  type === "cta_url"
    ? "https://seusite.com.br"
    : type === "cta_call"
    ? "5511999998888"
    : type === "cta_copy"
    ? "CODIGO123"
    : "btn_sim";

export default function InteractiveConfigEditor({
  interactiveType,
  interactiveConfig,
  onChange,
}) {
  const classes = useStyles();

  if (interactiveType === "text" || !interactiveType) {
    return null;
  }

  // ── Botões ─────────────────────────────────────────────────────────
  if (interactiveType === "buttons") {
    const config = interactiveConfig || DEFAULT_TEMPLATES.buttons;
    const buttons = Array.isArray(config.buttons) ? config.buttons : [];

    const handleTextChange = (val) => onChange({ ...config, text: val });
    const handleFooterChange = (val) => onChange({ ...config, footer: val });

    const handleUpdateButton = (index, field, val) => {
      const nextButtons = buttons.map((b, i) => {
        if (i !== index) return b;
        const updated = { ...b, [field]: val };
        return mapButtonPayload(updated);
      });
      onChange({ ...config, buttons: nextButtons });
    };

    const handleAddButton = () => {
      if (buttons.length >= 4) return;
      onChange({
        ...config,
        buttons: [...buttons, mapButtonPayload({ displayText: "", type: "quick_reply", value: "" })],
      });
    };

    const handleRemoveButton = (index) => {
      const next = buttons.filter((_, i) => i !== index);
      onChange({
        ...config,
        buttons: next.length ? next : [mapButtonPayload({ displayText: "", type: "quick_reply", value: "" })],
      });
    };

    return (
      <Box className={classes.card}>
        <Typography className={classes.label}>💬 Configuração de Botões ({buttons.length}/4)</Typography>
        <Box className={`${classes.note} ${classes.okNote}`}>
          💡 Modelo pré-preenchido. O cliente final não precisa editar código JSON: preencha o texto e os botões abaixo.
        </Box>

        <TextField
          fullWidth
          variant="outlined"
          size="small"
          label="Texto da mensagem (acima dos botões) *"
          placeholder="Ex: Escolha uma das opções abaixo:"
          value={config.text || ""}
          onChange={(e) => handleTextChange(e.target.value)}
          multiline
          minRows={2}
          InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
          style={{ marginBottom: 10 }}
        />

        <TextField
          fullWidth
          variant="outlined"
          size="small"
          label="Rodapé (opcional)"
          placeholder="Ex: Atendimento automático"
          value={config.footer || ""}
          onChange={(e) => handleFooterChange(e.target.value)}
          InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
          style={{ marginBottom: 12 }}
        />

        <Typography className={classes.label}>🔘 Botões Interativos</Typography>
        {buttons.map((btn, index) => {
          const buttonValue = btn.value || btn.url || btn.phoneNumber || btn.code || btn.id || "";
          return (
            <Box key={`btn-${index}`} className={classes.row}>
              <Box className={classes.index}>{index + 1}</Box>
              <Box flex={1} display="flex" flexDirection="column" style={{ gap: 6 }}>
                <TextField
                  fullWidth
                  variant="outlined"
                  size="small"
                  label="Texto do botão *"
                  placeholder="Ex: Sim, quero!"
                  value={btn.displayText || ""}
                  onChange={(e) => handleUpdateButton(index, "displayText", e.target.value)}
                  inputProps={{ maxLength: 25 }}
                  helperText={`${(btn.displayText || "").length}/25`}
                  InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                />
                <Grid container spacing={1}>
                  <Grid item xs={12} sm={5}>
                    <FormControl variant="outlined" size="small" fullWidth>
                      <Select
                        value={btn.type || "quick_reply"}
                        onChange={(e) => handleUpdateButton(index, "type", e.target.value)}
                        style={{ borderRadius: 8, fontSize: 13 }}
                      >
                        {BUTTON_TYPES.map((t) => (
                          <MenuItem key={t.value} value={t.value}>
                            {t.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} sm={7}>
                    <TextField
                      fullWidth
                      variant="outlined"
                      size="small"
                      label={getValueLabel(btn.type)}
                      placeholder={getValuePlaceholder(btn.type)}
                      value={buttonValue}
                      onChange={(e) => handleUpdateButton(index, "value", e.target.value)}
                      InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                    />
                  </Grid>
                </Grid>
              </Box>
              <IconButton
                size="small"
                onClick={() => handleRemoveButton(index)}
                disabled={buttons.length <= 1}
                style={{ color: "#ef4444", marginTop: 4 }}
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Box>
          );
        })}

        {buttons.length < 4 && (
          <Button
            variant="outlined"
            size="small"
            className={classes.addBtn}
            startIcon={<AddIcon />}
            onClick={handleAddButton}
          >
            Adicionar botão
          </Button>
        )}
      </Box>
    );
  }

  // ── Lista ──────────────────────────────────────────────────────────
  if (interactiveType === "list") {
    const config = interactiveConfig || DEFAULT_TEMPLATES.list;
    const sections = Array.isArray(config.sections) ? config.sections : [];
    const totalRows = sections.reduce((acc, s) => acc + (s.rows || []).length, 0);

    const handleUpdate = (field, val) => onChange({ ...config, [field]: val });

    const handleUpdateSectionTitle = (si, val) => {
      const nextSections = sections.map((s, idx) => (idx === si ? { ...s, title: val } : s));
      onChange({ ...config, sections: nextSections });
    };

    const handleAddSection = () => {
      if (sections.length >= 10 || totalRows >= 10) return;
      onChange({
        ...config,
        sections: [
          ...sections,
          { title: "Nova seção", rows: [{ title: "", rowId: `row_${Date.now()}`, description: "" }] },
        ],
      });
    };

    const handleRemoveSection = (si) => {
      if (sections.length <= 1) return;
      onChange({
        ...config,
        sections: sections.filter((_, idx) => idx !== si),
      });
    };

    const handleAddRow = (si) => {
      if (totalRows >= 10) return;
      const nextSections = sections.map((s, idx) => {
        if (idx !== si) return s;
        return {
          ...s,
          rows: [...(s.rows || []), { title: "", rowId: `row_${Date.now()}`, description: "" }],
        };
      });
      onChange({ ...config, sections: nextSections });
    };

    const handleRemoveRow = (si, ri) => {
      const nextSections = sections.map((s, idx) => {
        if (idx !== si) return s;
        const nextRows = (s.rows || []).filter((_, rowIdx) => rowIdx !== ri);
        return {
          ...s,
          rows: nextRows.length ? nextRows : [{ title: "", rowId: `row_${Date.now()}`, description: "" }],
        };
      });
      onChange({ ...config, sections: nextSections });
    };

    const handleUpdateRow = (si, ri, field, val) => {
      const nextSections = sections.map((s, idx) => {
        if (idx !== si) return s;
        const nextRows = (s.rows || []).map((row, rowIdx) =>
          rowIdx === ri ? { ...row, [field]: val } : row
        );
        return { ...s, rows: nextRows };
      });
      onChange({ ...config, sections: nextSections });
    };

    return (
      <Box className={classes.card}>
        <Typography className={classes.label}>📋 Configuração de Lista Interativa</Typography>
        <Box className={`${classes.note} ${classes.okNote}`}>
          💡 Exemplo válido pré-preenchido. Edite o texto, o botão principal e as opções do menu.
        </Box>

        <TextField
          fullWidth
          variant="outlined"
          size="small"
          label="Texto da mensagem da lista *"
          placeholder="Ex: Selecione uma das opções abaixo:"
          value={config.text || ""}
          onChange={(e) => handleUpdate("text", e.target.value)}
          multiline
          minRows={2}
          InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
          style={{ marginBottom: 10 }}
        />

        <Grid container spacing={1} style={{ marginBottom: 10 }}>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              variant="outlined"
              size="small"
              label="Texto do botão *"
              placeholder="Ex: Ver opções"
              value={config.buttonText || ""}
              onChange={(e) => handleUpdate("buttonText", e.target.value)}
              inputProps={{ maxLength: 30 }}
              InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              variant="outlined"
              size="small"
              label="Rodapé (opcional)"
              placeholder="Ex: Escolha um departamento"
              value={config.footer || ""}
              onChange={(e) => handleUpdate("footer", e.target.value)}
              inputProps={{ maxLength: 60 }}
              InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
            />
          </Grid>
        </Grid>

        <Typography className={classes.label}>
          🧾 Seções e Itens ({totalRows}/10)
        </Typography>

        {sections.map((section, si) => (
          <Box key={`sec-${si}`} className={classes.sectionCard}>
            <Box className={classes.sectionHead}>
              <Typography style={{ fontWeight: 700, fontSize: 13, color: "#075E54" }}>
                Seção {si + 1}
              </Typography>
              {sections.length > 1 && (
                <IconButton
                  size="small"
                  onClick={() => handleRemoveSection(si)}
                  style={{ color: "#ef4444" }}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              )}
            </Box>

            <TextField
              fullWidth
              variant="outlined"
              size="small"
              label="Título da seção (opcional)"
              placeholder="Ex: Atendimento"
              value={section.title || ""}
              onChange={(e) => handleUpdateSectionTitle(si, e.target.value)}
              InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
              style={{ marginBottom: 10 }}
            />

            {(section.rows || []).map((row, ri) => (
              <Box key={`row-${si}-${ri}`} className={classes.row}>
                <Box className={classes.index}>{ri + 1}</Box>
                <Box flex={1} display="flex" flexDirection="column" style={{ gap: 6 }}>
                  <TextField
                    fullWidth
                    variant="outlined"
                    size="small"
                    label="Título do item *"
                    placeholder="Ex: Suporte técnico"
                    value={row.title || ""}
                    onChange={(e) => handleUpdateRow(si, ri, "title", e.target.value)}
                    inputProps={{ maxLength: 24 }}
                    InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                  />
                  <Grid container spacing={1}>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        variant="outlined"
                        size="small"
                        label="ID do item *"
                        placeholder="Ex: suporte"
                        value={row.rowId || ""}
                        onChange={(e) => handleUpdateRow(si, ri, "rowId", e.target.value)}
                        InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        variant="outlined"
                        size="small"
                        label="Descrição (opcional)"
                        placeholder="Ex: Dúvidas e problemas"
                        value={row.description || ""}
                        onChange={(e) => handleUpdateRow(si, ri, "description", e.target.value)}
                        inputProps={{ maxLength: 72 }}
                        InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                      />
                    </Grid>
                  </Grid>
                </Box>
                <IconButton
                  size="small"
                  onClick={() => handleRemoveRow(si, ri)}
                  disabled={(section.rows || []).length <= 1}
                  style={{ color: "#ef4444", marginTop: 4 }}
                >
                  <DeleteOutlineIcon fontSize="small" />
                </IconButton>
              </Box>
            ))}

            {totalRows < 10 && (
              <Button
                variant="outlined"
                size="small"
                className={classes.addBtn}
                startIcon={<AddIcon />}
                onClick={() => handleAddRow(si)}
              >
                Adicionar item
              </Button>
            )}
          </Box>
        ))}

        {totalRows < 10 && (
          <Button
            variant="outlined"
            size="small"
            className={classes.addBtn}
            startIcon={<AddIcon />}
            onClick={handleAddSection}
          >
            Adicionar seção
          </Button>
        )}
      </Box>
    );
  }

  // ── Carrossel ──────────────────────────────────────────────────────
  if (interactiveType === "carousel") {
    const config = interactiveConfig || DEFAULT_TEMPLATES.carousel;
    const cards = Array.isArray(config.cards) ? config.cards : [];

    const handleUpdateCard = (ci, field, val) => {
      const nextCards = cards.map((c, idx) => {
        if (idx !== ci) return c;
        const updated = { ...c, [field]: val };
        return normalizeCardHeader(updated);
      });
      onChange({ ...config, cards: nextCards });
    };

    const handleAddCard = () => {
      if (cards.length >= 10) return;
      onChange({
        ...config,
        cards: [
          ...cards,
          normalizeCardHeader({
            headerTitle: "",
            imageUrl: "",
            body: "",
            footer: "",
            buttons: [mapButtonPayload({ displayText: "", type: "quick_reply", value: "" })],
          }),
        ],
      });
    };

    const handleRemoveCard = (ci) => {
      if (cards.length <= 1) return;
      onChange({
        ...config,
        cards: cards.filter((_, idx) => idx !== ci),
      });
    };

    const handleAddCardButton = (ci) => {
      const nextCards = cards.map((c, idx) => {
        if (idx !== ci || (c.buttons || []).length >= 3) return c;
        const nextButtons = [
          ...(c.buttons || []),
          mapButtonPayload({ displayText: "", type: "quick_reply", value: "" }),
        ];
        return normalizeCardHeader({ ...c, buttons: nextButtons });
      });
      onChange({ ...config, cards: nextCards });
    };

    const handleRemoveCardButton = (ci, bi) => {
      const nextCards = cards.map((c, idx) => {
        if (idx !== ci) return c;
        const nextBtns = (c.buttons || []).filter((_, bIdx) => bIdx !== bi);
        return normalizeCardHeader({
          ...c,
          buttons: nextBtns.length ? nextBtns : [mapButtonPayload({ displayText: "", type: "quick_reply", value: "" })],
        });
      });
      onChange({ ...config, cards: nextCards });
    };

    const handleUpdateCardButton = (ci, bi, field, val) => {
      const nextCards = cards.map((c, idx) => {
        if (idx !== ci) return c;
        const nextBtns = (c.buttons || []).map((b, bIdx) => {
          if (bIdx !== bi) return b;
          return mapButtonPayload({ ...b, [field]: val });
        });
        return normalizeCardHeader({ ...c, buttons: nextBtns });
      });
      onChange({ ...config, cards: nextCards });
    };

    return (
      <Box className={classes.card}>
        <Typography className={classes.label}>🎠 Cards do Carrossel ({cards.length}/10)</Typography>
        <Box className={`${classes.note} ${classes.okNote}`}>
          💡 Edite os dados visuais de cada card (título, imagem, mensagem e botões).
        </Box>

        {cards.map((card, ci) => {
          const cardTitle = card.headerTitle || card.header?.title || "";
          const cardImg = card.imageUrl || card.header?.imageUrl || "";

          return (
            <Box key={`card-${ci}`} className={classes.sectionCard}>
              <Box className={classes.sectionHead}>
                <Typography style={{ fontWeight: 700, fontSize: 13, color: "#075E54" }}>
                  Card {ci + 1}
                </Typography>
                {cards.length > 1 && (
                  <IconButton
                    size="small"
                    onClick={() => handleRemoveCard(ci)}
                    style={{ color: "#ef4444" }}
                  >
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                )}
              </Box>

              <Box display="flex" flexDirection="column" style={{ gap: 8 }}>
                <TextField
                  fullWidth
                  variant="outlined"
                  size="small"
                  label="Título do cabeçalho"
                  placeholder="Ex: Oferta Especial"
                  value={cardTitle}
                  onChange={(e) => handleUpdateCard(ci, "headerTitle", e.target.value)}
                  InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                />

                <TextField
                  fullWidth
                  variant="outlined"
                  size="small"
                  label="URL da Imagem"
                  placeholder="https://..."
                  value={cardImg}
                  onChange={(e) => handleUpdateCard(ci, "imageUrl", e.target.value)}
                  InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                />

                <TextField
                  fullWidth
                  variant="outlined"
                  size="small"
                  label="Corpo da mensagem *"
                  placeholder="Descrição do produto ou oferta"
                  multiline
                  rows={2}
                  value={card.body || ""}
                  onChange={(e) => handleUpdateCard(ci, "body", e.target.value)}
                  InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                />

                <TextField
                  fullWidth
                  variant="outlined"
                  size="small"
                  label="Rodapé (opcional)"
                  placeholder="Ex: Válido por tempo limitado"
                  value={card.footer || ""}
                  onChange={(e) => handleUpdateCard(ci, "footer", e.target.value)}
                  InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
                />

                <Typography style={{ fontSize: 11, color: "#667781", fontWeight: 700, marginTop: 4 }}>
                  Botões do card ({(card.buttons || []).length}/3)
                </Typography>

                {(card.buttons || []).map((btn, bi) => {
                  const buttonValue = btn.value || btn.url || btn.phoneNumber || btn.code || btn.id || "";
                  return (
                    <Box key={`cbtn-${ci}-${bi}`} display="flex" alignItems="center" style={{ gap: 6 }}>
                      <TextField
                        variant="outlined"
                        size="small"
                        label="Texto *"
                        placeholder="Ex: Ver oferta"
                        value={btn.displayText || ""}
                        onChange={(e) => handleUpdateCardButton(ci, bi, "displayText", e.target.value)}
                        inputProps={{ maxLength: 25 }}
                        InputProps={{ style: { borderRadius: 8, fontSize: 12 } }}
                        style={{ flex: 1 }}
                      />
                      <FormControl variant="outlined" size="small" style={{ minWidth: 140 }}>
                        <Select
                          value={btn.type || "quick_reply"}
                          onChange={(e) => handleUpdateCardButton(ci, bi, "type", e.target.value)}
                          style={{ borderRadius: 8, fontSize: 12 }}
                        >
                          {BUTTON_TYPES.map((t) => (
                            <MenuItem key={t.value} value={t.value}>
                              {t.label}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      <TextField
                        variant="outlined"
                        size="small"
                        label={getValueLabel(btn.type)}
                        placeholder={getValuePlaceholder(btn.type)}
                        value={buttonValue}
                        onChange={(e) => handleUpdateCardButton(ci, bi, "value", e.target.value)}
                        InputProps={{ style: { borderRadius: 8, fontSize: 12 } }}
                        style={{ flex: 1 }}
                      />
                      <IconButton
                        size="small"
                        onClick={() => handleRemoveCardButton(ci, bi)}
                        disabled={(card.buttons || []).length <= 1}
                        style={{ color: "#ef4444" }}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Box>
                  );
                })}

                {(card.buttons || []).length < 3 && (
                  <Button
                    variant="outlined"
                    size="small"
                    className={classes.addBtn}
                    startIcon={<AddIcon />}
                    onClick={() => handleAddCardButton(ci)}
                    style={{ alignSelf: "flex-start" }}
                  >
                    Adicionar botão
                  </Button>
                )}
              </Box>
            </Box>
          );
        })}

        {cards.length < 10 && (
          <Button
            variant="outlined"
            size="small"
            className={classes.addBtn}
            startIcon={<AddIcon />}
            onClick={handleAddCard}
          >
            Adicionar card
          </Button>
        )}
      </Box>
    );
  }

  // ── Enquete ────────────────────────────────────────────────────────
  if (interactiveType === "poll") {
    const config = interactiveConfig || DEFAULT_TEMPLATES.poll;
    const options = Array.isArray(config.options) ? config.options : [];

    const handleUpdateName = (val) => onChange({ ...config, name: val });
    const handleUpdateSelectableCount = (val) =>
      onChange({ ...config, selectableCount: Number(val) || 1 });

    const handleUpdateOption = (index, val) => {
      const nextOptions = options.map((opt, i) => (i === index ? val : opt));
      onChange({ ...config, options: nextOptions });
    };

    const handleAddOption = () => {
      if (options.length >= 12) return;
      onChange({ ...config, options: [...options, ""] });
    };

    const handleRemoveOption = (index) => {
      if (options.length <= 2) return;
      onChange({ ...config, options: options.filter((_, i) => i !== index) });
    };

    return (
      <Box className={classes.card}>
        <Typography className={classes.label}>📊 Configuração de Enquete</Typography>
        <Box className={`${classes.note} ${classes.okNote}`}>
          💡 Edite a pergunta e as opções da enquete. A enquete é enviada diretamente no chat.
        </Box>

        <TextField
          fullWidth
          variant="outlined"
          size="small"
          label="Pergunta da enquete *"
          placeholder="Ex: Qual horário você prefere?"
          value={config.name || ""}
          onChange={(e) => handleUpdateName(e.target.value)}
          inputProps={{ maxLength: 255 }}
          helperText={`${(config.name || "").length}/255`}
          InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
          style={{ marginBottom: 12 }}
        />

        <Box display="flex" justifyContent="space-between" alignItems="center" mb={1}>
          <Typography className={classes.label} style={{ marginBottom: 0 }}>
            Opções ({options.length}/12) — mín. 2
          </Typography>
          <FormControl variant="outlined" size="small" style={{ minWidth: 170 }}>
            <Select
              value={config.selectableCount ?? 1}
              onChange={(e) => handleUpdateSelectableCount(e.target.value)}
              style={{ borderRadius: 8, fontSize: 12 }}
            >
              <MenuItem value={1}>Escolha única (1)</MenuItem>
              <MenuItem value={0}>Múltipla escolha</MenuItem>
            </Select>
          </FormControl>
        </Box>

        {options.map((option, index) => (
          <Box key={`opt-${index}`} className={classes.row}>
            <Box className={classes.index}>{index + 1}</Box>
            <Box flex={1}>
              <TextField
                fullWidth
                variant="outlined"
                size="small"
                label={`Opção ${index + 1} *`}
                placeholder={`Opção ${index + 1}`}
                value={option || ""}
                onChange={(e) => handleUpdateOption(index, e.target.value)}
                InputProps={{ style: { borderRadius: 8, fontSize: 13 } }}
              />
            </Box>
            <IconButton
              size="small"
              onClick={() => handleRemoveOption(index)}
              disabled={options.length <= 2}
              style={{ color: "#ef4444", marginTop: 4 }}
            >
              <DeleteOutlineIcon fontSize="small" />
            </IconButton>
          </Box>
        ))}

        {options.length < 12 && (
          <Button
            variant="outlined"
            size="small"
            className={classes.addBtn}
            startIcon={<AddIcon />}
            onClick={handleAddOption}
          >
            Adicionar opção
          </Button>
        )}
      </Box>
    );
  }

  return null;
}
