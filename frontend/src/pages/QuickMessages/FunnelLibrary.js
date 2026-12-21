import React, { useEffect, useMemo, useState } from "react";
import {
  Box,
  Paper,
  Typography,
  Button,
  TextField,
  MenuItem,
  Chip,
  Menu,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
} from "@material-ui/core";
import Add from "@material-ui/icons/Add";
import api from "../../services/api";
import { fetchQuickReplyLibrary } from "../../services/quickReplyLibrary";
import toastError from "../../errors/toastError";
import { toast } from "react-toastify";
import GroupModal from "./GroupModal";
import ReplyModal from "./ReplyModal";
import FunnelBoard from "./FunnelBoard";
import ClassificationFields, {
  LOOSE,
  classificationPayload,
  validClassification,
} from "./ClassificationFields";

export default function FunnelLibrary({ classes }) {
  const [data, setData] = useState({ groups: [], stages: [], replies: [] }),
    [selected, setSelected] = useState(LOOSE),
    [search, setSearch] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const [editor, setEditor] = useState(null),
    [replyEditor, setReplyEditor] = useState(null),
    [menu, setMenu] = useState(null),
    [move, setMove] = useState(null),
    [remove, setRemove] = useState(null),
    [dest, setDest] = useState({ groupId: "", stageId: "" });
  const load = async () => {
    setLoading(true);
    setError(false);
    try {
      const next = await fetchQuickReplyLibrary();
      setData(next);
      setSelected((current) =>
        current === LOOSE ||
        next.groups.some((g) => String(g.id) === String(current))
          ? current
          : LOOSE
      );
    } catch (e) {
      toastError(e);
      setError(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const active = data.groups.find((g) => String(g.id) === String(selected));
  const stages = useMemo(
    () =>
      data.stages
        .filter((s) => String(s.groupId) === String(selected))
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [data.stages, selected]
  );
  const columns =
    selected === LOOSE
      ? [
          {
            id: LOOSE,
            name: "Respostas avulsas",
            description:
              "Modelos sem funil. Use o menu do card para classificá-los.",
            virtual: true,
          },
        ]
      : stages;
  const allVisible = data.replies.filter((r) =>
    selected === LOOSE ? !r.groupId : String(r.groupId) === String(selected)
  );
  const term = search.trim().toLowerCase();
  const visible = allVisible.filter(
    (r) =>
      !term ||
      [r.shortcut, r.message, r.mediaName].some((v) =>
        String(v || "")
          .toLowerCase()
          .includes(term)
      )
  );
  const disabled = Boolean(term || loading || error);
  const mutate = async (action) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await load();
      return true;
    } catch (e) {
      toastError(e);
      await load();
      return false;
    } finally {
      setBusy(false);
    }
  };
  const orderStage = async (from, to) => {
    if (disabled || busy) return;
    const next = [...stages],
      [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    await mutate(() =>
      api.put("/quick-reply-stages/sort", {
        stages: next.map((s, i) => ({ id: s.id, sortOrder: i })),
      })
    );
  };
  const drag = async ({ source, destination, type, draggableId }) => {
    if (!destination || disabled || busy) return;
    if (
      source.droppableId === destination.droppableId &&
      source.index === destination.index
    )
      return;
    if (type === "STAGE") {
      await orderStage(source.index, destination.index);
      return;
    }
    const reply = data.replies.find(
      (r) => r.id === Number(draggableId.replace("reply-", ""))
    );
    const target =
      destination.droppableId === LOOSE
        ? { groupId: null, stageId: null }
        : {
            groupId: Number(selected),
            stageId: Number(destination.droppableId),
          };
    const ids = (stageId) =>
      data.replies
        .filter((r) => (r.stageId || null) === stageId)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
        .map((r) => r.id);
    await mutate(() =>
      api.put(`/quick-replies/${reply.id}/move`, {
        ...target,
        index: destination.index,
        expected: {
          sourceIds: ids(reply.stageId || null),
          targetIds: ids(target.stageId),
        },
      })
    );
  };
  const newReply = (column) =>
    setReplyEditor({
      reply: null,
      groupId: active?.id || "",
      stageId: column?.virtual ? "" : column?.id || stages[0]?.id || "",
    });
  return (
    <Box className={classes.root}>
      <Paper className={classes.hero} elevation={0}>
        <Box>
          <Typography
            component="h1"
            variant="h4"
            style={{ fontWeight: 800, marginBottom: 8 }}
          >
            Biblioteca de Respostas Rápidas
          </Typography>
          <Typography>
            Escolha um funil e organize seus modelos por etapa. Mover cards
            organiza a biblioteca; não envia mensagens.
          </Typography>
        </Box>
        <Box className={classes.heroStats}>
          <Chip
            label={`${data.groups.length} funis`}
            className={classes.heroChip}
          />
          <Chip
            label={`${data.replies.length} respostas`}
            className={classes.heroChip}
          />
        </Box>
      </Paper>
      <Box className={classes.toolbar}>
        <TextField
          select
          id="quick-reply-funnel-select"
          label="Funil de respostas"
          variant="outlined"
          size="small"
          value={selected}
          disabled={loading || busy}
          onChange={(e) => setSelected(e.target.value)}
          style={{ minWidth: 240, maxWidth: "100%" }}
        >
          <MenuItem value={LOOSE}>Respostas avulsas</MenuItem>
          {data.groups.map((g) => (
            <MenuItem key={g.id} value={g.id}>
              {g.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          id="quick-reply-search"
          label="Buscar atalho ou conteúdo"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          variant="outlined"
          size="small"
          style={{ minWidth: 220, maxWidth: "100%" }}
        />
        <Button
          startIcon={<Add />}
          variant="contained"
          color="primary"
          disabled={loading || busy || error}
          onClick={() => setEditor({ type: "group", record: null })}
        >
          Novo funil
        </Button>
        {active && (
          <>
            <Button
              disabled={busy || loading || error}
              onClick={() => setEditor({ type: "group", record: active })}
            >
              Editar funil
            </Button>
            <Button
              disabled={busy || loading || error}
              onClick={() => {
                setRemove({ type: "group", record: active });
                setDest({ groupId: "", stageId: "" });
              }}
            >
              Excluir funil
            </Button>
            <Button
              startIcon={<Add />}
              disabled={busy || loading || error}
              onClick={() => setEditor({ type: "stage", record: null })}
            >
              Nova etapa
            </Button>
          </>
        )}
        <Button
          variant="outlined"
          disabled={busy || loading || error || (active && !stages.length)}
          onClick={() => newReply()}
        >
          Nova resposta
        </Button>
      </Box>
      {active && (
        <Typography color="textSecondary">
          {active.description ||
            "Organize os modelos de cada momento do atendimento nas etapas abaixo."}
        </Typography>
      )}
      {term && (
        <Typography role="status" color="textSecondary">
          Arraste e ordenação pausados durante a busca. Limpe a busca para
          reordenar; o menu permite mover para outro destino.
        </Typography>
      )}
      {error ? (
        <Paper style={{ padding: 24 }}>
          <Typography role="alert">
            Não foi possível carregar a biblioteca.
          </Typography>
          <Button onClick={load}>Tentar novamente</Button>
        </Paper>
      ) : loading ? (
        <Box role="status">
          <CircularProgress size={24} /> Carregando biblioteca…
        </Box>
      ) : (
        <FunnelBoard
          classes={classes}
          columns={columns}
          replies={visible}
          disabled={disabled}
          busy={busy}
          onDragEnd={drag}
          onCreate={newReply}
          onEditStage={(record) => setEditor({ type: "stage", record })}
          onDeleteStage={(record) => {
            setRemove({ type: "stage", record });
            setDest({ groupId: "", stageId: "" });
          }}
          onOrderStage={orderStage}
          onMenu={(e, reply) => setMenu({ anchor: e.currentTarget, reply })}
        />
      )}
      {!loading && !error && active && !stages.length && (
        <Typography>
          Este funil não tem etapas. Crie uma etapa para adicionar respostas.
        </Typography>
      )}
      <Menu
        open={Boolean(menu)}
        anchorEl={menu?.anchor}
        onClose={() => setMenu(null)}
      >
        <MenuItem
          onClick={() => {
            setReplyEditor({
              reply: menu.reply,
              groupId: menu.reply.groupId || "",
              stageId: menu.reply.stageId || "",
            });
            setMenu(null);
          }}
        >
          Editar resposta
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMove(menu.reply);
            setDest({ groupId: "", stageId: "" });
            setMenu(null);
          }}
        >
          Mover para funil / etapa
        </MenuItem>
        {!term && (
          <MenuItem
            onClick={() => {
              const r = menu.reply;
              setMenu(null);
              mutate(() =>
                api.put(`/quick-replies/${r.id}/move`, {
                  groupId: r.groupId,
                  stageId: r.stageId,
                  index: 0,
                })
              );
            }}
          >
            Mover para o início
          </MenuItem>
        )}
        {!term && (
          <MenuItem
            onClick={() => {
              const r = menu.reply;
              setMenu(null);
              mutate(() =>
                api.put(`/quick-replies/${r.id}/move`, {
                  groupId: r.groupId,
                  stageId: r.stageId,
                })
              );
            }}
          >
            Mover para o final
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            const r = menu.reply;
            setMenu(null);
            if (window.confirm(`Excluir somente a resposta /${r.shortcut}?`))
              mutate(() => api.delete(`/quick-replies/${r.id}`));
          }}
        >
          Excluir resposta
        </MenuItem>
      </Menu>
      <Dialog
        open={Boolean(move || remove)}
        onClose={() => {
          if (!busy) {
            setMove(null);
            setRemove(null);
          }
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {move
            ? `Mover /${move.shortcut}`
            : `Excluir ${remove?.type === "group" ? "funil" : "etapa"}: ${
                remove?.record.name || ""
              }`}
        </DialogTitle>
        <DialogContent dividers>
          <Typography style={{ marginBottom: 16 }}>
            {move
              ? "Selecione o destino. A resposta será colocada no final da etapa, preservando texto, variáveis e mídia."
              : "As respostas serão transferidas para o destino escolhido antes da exclusão. Nenhuma mensagem será apagada."}
          </Typography>
          <ClassificationFields
            groups={data.groups}
            stages={data.stages}
            value={dest}
            onChange={setDest}
            disabled={busy}
            excludeGroup={
              remove?.type === "group" ? remove.record.id : undefined
            }
            excludeStage={
              remove?.type === "stage" ? remove.record.id : undefined
            }
          />
        </DialogContent>
        <DialogActions>
          <Button
            disabled={busy}
            onClick={() => {
              setMove(null);
              setRemove(null);
            }}
          >
            Cancelar
          </Button>
          <Button
            color="primary"
            variant="contained"
            disabled={busy || !validClassification(dest)}
            onClick={async () => {
              const target = classificationPayload(dest);
              const ok = await mutate(() =>
                move
                  ? api.put(`/quick-replies/${move.id}/move`, target)
                  : api.delete(
                      `/quick-reply-${
                        remove.type === "group" ? "groups" : "stages"
                      }/${remove.record.id}`,
                      { data: { destination: target } }
                    )
              );
              if (ok) {
                toast.success(
                  move
                    ? "Resposta movida."
                    : "Organização removida; respostas preservadas."
                );
                setMove(null);
                setRemove(null);
              }
            }}
          >
            {busy
              ? "Salvando…"
              : move
              ? "Mover resposta"
              : "Transferir e excluir"}
          </Button>
        </DialogActions>
      </Dialog>
      <GroupModal
        open={Boolean(editor)}
        group={editor?.record}
        type={editor?.type || "group"}
        groupId={active?.id}
        onClose={() => setEditor(null)}
        onSaved={async (saved) => {
          await load();
          if (editor?.type === "group") setSelected(saved.id);
        }}
      />
      <ReplyModal
        open={Boolean(replyEditor)}
        reply={replyEditor?.reply}
        groups={data.groups}
        stages={data.stages}
        defaultGroupId={replyEditor?.groupId || ""}
        defaultStageId={replyEditor?.stageId || ""}
        onClose={() => setReplyEditor(null)}
        onSaved={load}
      />
    </Box>
  );
}
