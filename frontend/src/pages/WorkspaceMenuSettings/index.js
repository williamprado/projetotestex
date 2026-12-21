import React, { useEffect, useMemo, useState } from "react";
import { Box, Button, Chip, Container, FormControlLabel, Grid, Paper, Switch, TextField, Tooltip, Typography } from "@material-ui/core";
import { makeStyles } from "@material-ui/core/styles";
import DragIndicatorIcon from "@material-ui/icons/DragIndicator";
import LockIcon from "@material-ui/icons/Lock";
import { DragDropContext, Draggable, Droppable } from "react-beautiful-dnd";
import { toast } from "react-toastify";
import { PROTECTED_MENU_KEYS, WORKSPACE_MENU_OPTIONS } from "../../constants/workspaceMenuOptions";
import { useWorkspacePreferences } from "../../context/WorkspacePreferencesContext";
import { AuthContext } from "../../context/Auth/AuthContext";
import { applySidebarDrag, cloneDefaultSidebarLayout, hydrateSidebarLayout, moveSidebarGroup, moveSidebarItem } from "../../utils/sidebarLayout";

const useStyles = makeStyles(theme => ({
  root: { paddingTop: theme.spacing(4), paddingBottom: theme.spacing(6) },
  header: { marginBottom: theme.spacing(3) }, title: { fontSize: 28, fontWeight: 800 },
  subtitle: { color: theme.palette.text.secondary, marginTop: theme.spacing(0.5) },
  actions: { display: "flex", gap: theme.spacing(1), marginBottom: theme.spacing(2), flexWrap: "wrap" },
  group: { borderRadius: 8, padding: theme.spacing(2), border: "1px solid #e5e7eb", boxShadow: "none", height: "100%" },
  groupHeader: { display: "flex", alignItems: "center", gap: theme.spacing(1), marginBottom: theme.spacing(1) },
  groupName: { flex: 1 }, dragHandle: { cursor: "grab", display: "inline-flex", padding: 6 },
  dropZone: { minHeight: 52, border: "1px dashed #cbd5e1", borderRadius: 6, padding: theme.spacing(1) },
  item: { display: "flex", alignItems: "center", gap: theme.spacing(1), borderTop: "1px solid #eef2f7", padding: theme.spacing(0.75, 0) },
  itemName: { flex: 1 }, protectedChip: { height: 20, fontSize: 10 },
  sidebarOrderCard: { padding: theme.spacing(2), border: "1px solid #e5e7eb", marginBottom: theme.spacing(2) }
}));

const WorkspaceMenuSettings = () => {
  const classes = useStyles();
  const { user } = React.useContext(AuthContext);
  const { preferences, menuOptions, savePreferences, sidebarOrder, saveSidebarOrder, resetSidebarOrder } = useWorkspacePreferences();
  const [draft, setDraft] = useState(preferences);
  const [layout, setLayout] = useState(cloneDefaultSidebarLayout);
  const [saving, setSaving] = useState(false);
  const [deleteTargets, setDeleteTargets] = useState({});

  const options = useMemo(() => (menuOptions?.length ? menuOptions : WORKSPACE_MENU_OPTIONS)
    .filter(option => !option.superOnly || user?.super)
    .map(option => ({
    ...option, key: option.menuKey || option.key, protected: Boolean(option.protected) || PROTECTED_MENU_KEYS.includes(option.menuKey || option.key)
  })), [menuOptions, user?.super]);
  const optionByKey = useMemo(() => new Map(options.map(option => [option.key, option])), [options]);

  useEffect(() => setDraft(preferences), [preferences]);
  useEffect(() => setLayout(hydrateSidebarLayout(sidebarOrder, options.map(option => option.key))), [sidebarOrder, options]);

  const toggle = key => {
    if (optionByKey.get(key)?.protected) return;
    setDraft(previous => ({ ...previous, [key]: previous[key] === false }));
  };
  const setAll = visible => setDraft(options.reduce((result, option) => ({ ...result, [option.key]: option.protected ? true : visible }), {}));
  const addGroup = () => setLayout(previous => ({ ...previous, groups: [...previous.groups, { id: `grupo-${Date.now()}`, title: "Novo grupo", items: [] }] }));
  const deleteGroup = id => setLayout(previous => {
    const group = previous.groups.find(item => item.id === id);
    const destinationId = deleteTargets[id];
    if (!group || previous.groups.length < 2 || (group.items.length && !destinationId)) return previous;
    return { ...previous, groups: previous.groups.filter(item => item.id !== id).map(item => item.id === destinationId ? { ...item, items: [...item.items, ...group.items] } : item) };
  });
  const save = async () => {
    setSaving(true);
    try {
      await savePreferences(draft);
      await saveSidebarOrder(layout);
      toast.success("Personalização salva.");
    } catch (error) {
      toast.error("Não foi possível salvar toda a personalização. Recarregue para conferir o estado persistido.");
    } finally { setSaving(false); }
  };
  const restore = async () => {
    setSaving(true);
    try {
      const defaults = cloneDefaultSidebarLayout();
      await resetSidebarOrder();
      setLayout(defaults);
      toast.success("Layout padrão restaurado. Use Salvar para aplicar também a visibilidade atual.");
    } catch (error) { toast.error("Não foi possível restaurar o layout padrão."); }
    finally { setSaving(false); }
  };

  return <Container maxWidth="lg" className={classes.root}>
    <Box className={classes.header}><Typography className={classes.title}>Personalização de menus</Typography><Typography className={classes.subtitle}>Visibilidade é compartilhada pela empresa; grupos e ordem são pessoais.</Typography></Box>
    <Box className={classes.actions}>
      <Button variant="outlined" onClick={() => setAll(true)}>Ativar todos</Button>
      <Button variant="outlined" onClick={() => setAll(false)}>Desativar todos</Button>
      <Button variant="outlined" onClick={restore} disabled={saving}>Restaurar padrão</Button>
      <Button variant="outlined" onClick={addGroup}>Adicionar grupo</Button>
      <Button color="primary" variant="contained" onClick={save} disabled={saving}>Salvar</Button>
    </Box>
    <Paper className={classes.sidebarOrderCard}><Typography variant="h6">Layout pessoal da barra lateral</Typography><Typography className={classes.subtitle}>Arraste pelos puxadores. Também é possível mover com os botões e seletores.</Typography></Paper>
    <DragDropContext onDragEnd={result => setLayout(previous => applySidebarDrag(previous, result))}>
      <Droppable droppableId="groups" type="GROUP" direction="horizontal">
        {provided => <Grid container spacing={2} ref={provided.innerRef} {...provided.droppableProps}>
          {layout.groups.map((group, groupIndex) => <Draggable draggableId={`group:${group.id}`} index={groupIndex} key={group.id}>
            {groupProvided => <Grid item xs={12} md={4} ref={groupProvided.innerRef} {...groupProvided.draggableProps}>
              <Paper className={classes.group}>
                <Box className={classes.groupHeader}>
                  <span className={classes.dragHandle} aria-label={`Arrastar grupo ${group.title}`} {...groupProvided.dragHandleProps}><DragIndicatorIcon /></span>
                  <TextField className={classes.groupName} value={group.title} inputProps={{ maxLength: 60, "aria-label": "Nome do grupo" }} onChange={event => setLayout(previous => ({ ...previous, groups: previous.groups.map(item => item.id === group.id ? { ...item, title: event.target.value } : item) }))} />
                  <Button disabled={!groupIndex} aria-label={`Mover ${group.title} para cima`} onClick={() => setLayout(previous => moveSidebarGroup(previous, groupIndex, groupIndex - 1))}>↑</Button>
                  <Button disabled={groupIndex === layout.groups.length - 1} aria-label={`Mover ${group.title} para baixo`} onClick={() => setLayout(previous => moveSidebarGroup(previous, groupIndex, groupIndex + 1))}>↓</Button>
                </Box>
                {group.items.length > 0 && layout.groups.length > 1 && <select aria-label={`Destino ao excluir ${group.title}`} value={deleteTargets[group.id] || ""} onChange={event => setDeleteTargets(previous => ({ ...previous, [group.id]: event.target.value }))}><option value="">Realocar itens para…</option>{layout.groups.filter(item => item.id !== group.id).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>}
                <Button disabled={layout.groups.length < 2 || (group.items.length > 0 && !deleteTargets[group.id])} onClick={() => deleteGroup(group.id)}>Excluir grupo</Button>
                <Droppable droppableId={`items:${group.id}`} type="ITEM">
                  {itemProvided => <Box className={classes.dropZone} ref={itemProvided.innerRef} {...itemProvided.droppableProps}>
                    {group.items.map((key, itemIndex) => { const option = optionByKey.get(key); if (!option) return null; return <Draggable draggableId={key} index={itemIndex} key={key}>
                      {dragProvided => <div className={classes.item} ref={dragProvided.innerRef} {...dragProvided.draggableProps}>
                        <span className={classes.dragHandle} aria-label={`Arrastar ${option.label}`} {...dragProvided.dragHandleProps}><DragIndicatorIcon fontSize="small" /></span>
                        <FormControlLabel className={classes.itemName} control={<Switch color="primary" checked={option.protected || draft[key] !== false} disabled={option.protected} onChange={() => toggle(key)} />} label={<Box>{option.label}{option.protected && <Tooltip title="Este item mantém acesso à personalização"><Chip size="small" icon={<LockIcon />} label="Obrigatório" className={classes.protectedChip} /></Tooltip>}</Box>} />
                        <select aria-label={`Mover ${option.label} para grupo`} value={group.id} onChange={event => setLayout(previous => moveSidebarItem(previous, key, event.target.value))}>{layout.groups.map(target => <option key={target.id} value={target.id}>{target.title}</option>)}</select>
                        <Button disabled={!itemIndex} aria-label={`Mover ${option.label} para cima`} onClick={() => setLayout(previous => moveSidebarItem(previous, key, group.id, itemIndex - 1))}>↑</Button>
                        <Button disabled={itemIndex === group.items.length - 1} aria-label={`Mover ${option.label} para baixo`} onClick={() => setLayout(previous => moveSidebarItem(previous, key, group.id, itemIndex + 1))}>↓</Button>
                      </div>}
                    </Draggable>})}
                    {!group.items.length && <Box p={2}>Solte itens aqui</Box>}{itemProvided.placeholder}
                  </Box>}
                </Droppable>
              </Paper>
            </Grid>}
          </Draggable>)}{provided.placeholder}
        </Grid>}
      </Droppable>
    </DragDropContext>
  </Container>;
};
export default WorkspaceMenuSettings;
