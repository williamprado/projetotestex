import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useHistory } from "react-router-dom";
import { Box, Button, Card, CardActions, CardContent, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton, MenuItem, Paper, TextField, Typography } from "@material-ui/core";
import Alert from "@material-ui/lab/Alert";
import AddIcon from "@material-ui/icons/Add";
import EditIcon from "@material-ui/icons/Edit";
import DeleteIcon from "@material-ui/icons/Delete";
import { makeStyles } from "@material-ui/core/styles";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/Auth/AuthContext";
import TutorialVideoModal from "../../components/TutorialVideoModal";
import { createTutorialCategory, deleteTutorialCategory, deleteTutorialVideo, listTutorialCategories, listTutorialVideos, updateTutorialCategory } from "../../services/tutorialVideoService";
import { orderedGuideItems } from "../SetupGuide/guideHelpers";

const useStyles = makeStyles(theme => ({
  root: { height: "100%", overflowY: "auto", minHeight: 0, padding: 24, background: "#f5f8fc", [theme.breakpoints.down("xs")]: { padding: 12 } },
  row: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 20 },
  paper: { padding: 20, marginBottom: 24, borderRadius: 14, border: "1px solid #dfe8f1", boxShadow: "none" },
  card: { height: "100%", display: "flex", flexDirection: "column", borderRadius: 14, border: "1px solid #dfe8f1", boxShadow: "none" },
  body: { flex: 1 }, muted: { color: "#52677f" }, category: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, borderBottom: "1px solid #e8edf4", padding: "10px 0" }
}));
const emptyCategory = { name: "", description: "", sortOrder: 0 };
export default function TutorialVideos() {
  const classes = useStyles(), history = useHistory();
  const { user } = useContext(AuthContext);
  const identity = `${user?.companyId}:${user?.id}`;
  const identityRef = useRef(identity); identityRef.current = identity;
  const sequence = useRef(0);
  const [authorityIdentity, setAuthorityIdentity] = useState(null);
  const [canManage, setCanManage] = useState(null), [records, setRecords] = useState([]), [categories, setCategories] = useState([]);
  const authorized = authorityIdentity === identity && canManage === true;
  const [loading, setLoading] = useState(false), [error, setError] = useState(""), [search, setSearch] = useState(""), [active, setActive] = useState("all"), [page, setPage] = useState(1), [hasMore, setHasMore] = useState(false);
  const [editor, setEditor] = useState(false), [selected, setSelected] = useState(null), [categoryEditor, setCategoryEditor] = useState(null), [saving, setSaving] = useState(false), [remove, setRemove] = useState(null);
  const load = useCallback(async () => {
    const id = ++sequence.current; setLoading(true); setError("");
    try {
      const [categoryData, contentData] = await Promise.all([listTutorialCategories(), listTutorialVideos({ pageNumber: page, searchParam: search, isActive: active })]);
      if (id !== sequence.current || identityRef.current !== identity) return;
      setAuthorityIdentity(identity); setCanManage(contentData.data.canManage === true); setCategories(categoryData.data.categories || []); setRecords(contentData.data.tutorialVideos || []); setHasMore(contentData.data.hasMore === true);
    } catch (err) { if (id === sequence.current) { setError(err.response?.status === 403 ? "A gestão de conteúdos é exclusiva do Super Admin." : "Não foi possível carregar os conteúdos."); if (err.response?.status === 403) setCanManage(false); } }
    finally { if (id === sequence.current) setLoading(false); }
  }, [identity, page, search, active]);
  useEffect(() => { const timer = setTimeout(load, 250); return () => { clearTimeout(timer); sequence.current++; }; }, [load]);
  useEffect(() => { setAuthorityIdentity(null); setCanManage(null); setRecords([]); setCategories([]); setEditor(false); setCategoryEditor(null); setRemove(null); setSaving(false); }, [identity]);
  const saveCategory = async () => {
    if (!categoryEditor?.name.trim()) return;
    const origin = identity; setSaving(true);
    try {
      const data = { name: categoryEditor.name.trim(), description: categoryEditor.description.trim(), sortOrder: Number(categoryEditor.sortOrder) };
      if (categoryEditor.id) await updateTutorialCategory(categoryEditor.id, data); else await createTutorialCategory(data);
      if (identityRef.current !== origin) return;
      setCategoryEditor(null); toast.success("Categoria salva."); load();
    } catch (err) { if (identityRef.current === origin) toast.error(err.response?.data?.error || "Não foi possível salvar a categoria."); }
    finally { if (identityRef.current === origin) setSaving(false); }
  };
  const confirmRemove = async () => {
    const origin = identity; setSaving(true);
    try {
      if (remove.type === "category") await deleteTutorialCategory(remove.record.id); else await deleteTutorialVideo(remove.record.id, false);
      if (identityRef.current !== origin) return;
      setRemove(null); toast.success("Alteração salva."); load();
    } catch (err) { if (identityRef.current === origin) toast.error(err.response?.data?.error || "Não foi possível concluir a alteração."); }
    finally { if (identityRef.current === origin) setSaving(false); }
  };
  return <div className={classes.root}>
    <header className={classes.row}><div style={{ flex: 1 }}><Typography variant="h5" component="h1" style={{ fontWeight: 700 }}>Conteúdos do guia</Typography><Typography className={classes.muted}>Organize categorias, vídeos e orientações que aparecem no Guia de configuração de todas as empresas.</Typography></div><Button onClick={() => history.push("/guia-configuracao")}>Ver guia do usuário</Button>{authorized && <Button color="primary" variant="contained" startIcon={<AddIcon />} onClick={() => { setSelected(null); setEditor(true); }}>Novo conteúdo</Button>}</header>
    {error && <Alert severity="error" action={<Button color="inherit" onClick={load}>Tentar novamente</Button>} style={{ marginBottom: 20 }}>{error}</Alert>}
    {authorized && <Paper className={classes.paper}><div className={classes.row}><Typography variant="h6" style={{ flex: 1 }}>Categorias e módulos</Typography><Button startIcon={<AddIcon />} onClick={() => setCategoryEditor({ ...emptyCategory })}>Nova categoria</Button></div>{!categories.length && <Typography className={classes.muted}>Crie categorias para organizar os tutoriais. Conteúdos antigos continuam disponíveis em Primeiros passos.</Typography>}{orderedGuideItems(categories).map(category => <div className={classes.category} key={category.id}><Box flex={1}><Typography style={{ fontWeight: 600 }}>{category.name}</Typography><Typography variant="body2" className={classes.muted}>{category.description}</Typography></Box><Chip size="small" label={`Ordem ${category.sortOrder || 0}`} /><IconButton size="small" aria-label={`Editar categoria ${category.name}`} onClick={() => setCategoryEditor({ ...emptyCategory, ...category, description: category.description || "" })}><EditIcon /></IconButton><IconButton size="small" aria-label={`Excluir categoria ${category.name}`} onClick={() => setRemove({ type: "category", record: category })}><DeleteIcon /></IconButton></div>)}</Paper>}
    {authorized && <div className={classes.row}><TextField label="Buscar conteúdo" variant="outlined" size="small" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /><TextField select label="Publicação" variant="outlined" size="small" style={{ minWidth: 170 }} value={active} onChange={event => { setActive(event.target.value); setPage(1); }}><MenuItem value="all">Todos</MenuItem><MenuItem value="true">Publicados</MenuItem><MenuItem value="false">Desativados</MenuItem></TextField></div>}
    {loading ? <Box p={4} display="flex" justifyContent="center"><CircularProgress /></Box> : authorized && <><Grid container spacing={2}>{records.map(item => <Grid key={item.id} item xs={12} sm={6} md={4}><Card className={classes.card}><CardContent className={classes.body}><Chip size="small" label={item.isActive ? "Publicado" : "Desativado"} color={item.isActive ? "primary" : "default"} /><Typography variant="h6" style={{ marginTop: 12 }}>{item.title}</Typography><Typography className={classes.muted}>{item.description}</Typography><Typography variant="caption" component="p" style={{ marginTop: 16 }}>{categories.find(category => Number(category.id) === Number(item.categoryId))?.name || "Primeiros passos"} · Ordem {item.sortOrder || 0}</Typography><Typography variant="caption">{item.videoUrl ? "Vídeo" : "Orientação em texto"}{item.contentText && item.videoUrl ? " e texto" : ""}</Typography></CardContent><CardActions><Button size="small" startIcon={<EditIcon />} onClick={() => { setSelected(item); setEditor(true); }}>Editar</Button>{item.isActive && <Button size="small" onClick={() => setRemove({ type: "content", record: item })}>Desativar</Button>}</CardActions></Card></Grid>)}</Grid>{!records.length && <Paper className={classes.paper}><Typography>Nenhum conteúdo encontrado. Adicione uma orientação ou altere os filtros.</Typography></Paper>}<div className={classes.row} style={{ marginTop: 20 }}><Button disabled={page === 1} onClick={() => setPage(value => value - 1)}>Anterior</Button><Typography variant="body2">Página {page}</Typography><Button disabled={!hasMore} onClick={() => setPage(value => value + 1)}>Próxima</Button></div></>}
    <TutorialVideoModal key={identity} open={editor && authorized} onClose={() => setEditor(false)} tutorialVideo={selected} categories={categories} onSuccess={load} />
    <Dialog open={Boolean(categoryEditor) && authorized} onClose={() => { if (!saving) setCategoryEditor(null); }} fullWidth maxWidth="sm"><DialogTitle>{categoryEditor?.id ? "Editar categoria" : "Nova categoria"}</DialogTitle><DialogContent><TextField fullWidth label="Nome da categoria" value={categoryEditor?.name || ""} inputProps={{ maxLength: 120 }} onChange={event => setCategoryEditor(value => ({ ...value, name: event.target.value }))} disabled={saving} margin="normal" /><TextField fullWidth multiline rows={3} label="Descrição" value={categoryEditor?.description || ""} inputProps={{ maxLength: 500 }} onChange={event => setCategoryEditor(value => ({ ...value, description: event.target.value }))} disabled={saving} margin="normal" /><TextField type="number" label="Ordem de exibição" inputProps={{ min: 0, max: 100000 }} value={categoryEditor?.sortOrder ?? 0} onChange={event => setCategoryEditor(value => ({ ...value, sortOrder: event.target.value }))} disabled={saving} margin="normal" /></DialogContent><DialogActions><Button disabled={saving} onClick={() => setCategoryEditor(null)}>Cancelar</Button><Button disabled={saving || !categoryEditor?.name?.trim()} color="primary" variant="contained" onClick={saveCategory}>Salvar categoria</Button></DialogActions></Dialog>
    <Dialog open={Boolean(remove) && authorized} onClose={() => { if (!saving) setRemove(null); }}><DialogTitle>{remove?.type === "category" ? "Excluir categoria" : "Desativar conteúdo"}</DialogTitle><DialogContent><Typography>{remove?.record.title || remove?.record.name}</Typography><Typography className={classes.muted} style={{ marginTop: 12 }}>{remove?.type === "category" ? "Os conteúdos serão preservados em Primeiros passos. Deseja excluir esta categoria?" : "O conteúdo deixará de aparecer para os usuários. Você pode reativá-lo pelo editor."}</Typography></DialogContent><DialogActions><Button disabled={saving} onClick={() => setRemove(null)}>Cancelar</Button><Button color="secondary" disabled={saving} onClick={confirmRemove}>Confirmar</Button></DialogActions></Dialog>
  </div>;
}
