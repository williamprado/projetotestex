import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  Box,
  Typography,
  Grid,
  Paper,
  Button,
  TextField,
  MenuItem,
  Tabs,
  Tab,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControlLabel,
  Switch,
  Checkbox,
  Chip,
  IconButton,
} from "@material-ui/core";
import Add from "@material-ui/icons/Add";
import Save from "@material-ui/icons/Save";
import Visibility from "@material-ui/icons/Visibility";
import FileCopy from "@material-ui/icons/FileCopyOutlined";
import ArrowUpward from "@material-ui/icons/ArrowUpward";
import ArrowDownward from "@material-ui/icons/ArrowDownward";
import Delete from "@material-ui/icons/DeleteOutline";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import { IconPicker, SiteIcon } from "../../components/PublicSite/SiteIcon";
import { defaults, clone, pagePath } from "../../components/PublicSite/siteUtils";
import { ConversionView } from "../ConversionPage";
import { HelpArticleView } from "../PublicHelp";
import ExternalWebhookEditor from "../../components/PublicSite/ExternalWebhookEditor";
import PricingEditor from "../../components/PublicSite/PricingEditor";
import PageDesignEditor from "../../components/PublicSite/PageDesignEditor";
import LegacyLandingEditor from "../../components/PublicSite/LegacyLandingEditor";
import LeadIntakeWebhookModal from "../../components/LeadIntakeWebhookModal";
import TrackingDiagnostics from "../../components/PublicSite/TrackingDiagnostics";

const kinds = {
  sales: "Página de Vendas",
  vsl: "Página de VSL",
  capture: "Página de Captura",
  category: "Categorias",
  article: "Artigos e tutoriais",
};
const errorText = (e) => e.response?.data?.error || "Não foi possível concluir. Tente novamente.";
let fieldSequence = 0;
const Field = (props) => {
  const id = useRef(`site-admin-${++fieldSequence}`);
  return <TextField id={id.current} fullWidth size="small" variant="outlined" {...props} />;
};
const Toggle = ({ label, value, onChange }) => (
  <FormControlLabel
    label={label}
    control={
      <Switch
        color="primary"
        checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
      />
    }
  />
);
const FileUpload = ({ params, onUploaded, label = "Enviar imagem ou ícone" }) => {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Box>
      <Button component="label" disabled={busy} variant="outlined">
        {busy ? "Enviando…" : label}
        <input
          type="file"
          hidden
          accept=".svg,.png,.webp"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 1024 * 1024) {
              setError("Arquivo deve ter até 1 MB.");
              return;
            }
            setBusy(true);
            setError("");
            const form = new FormData();
            form.append("asset", f);
            try {
              const { data } = await api.post("/site-admin/assets", form, {
                params,
              });
              onUploaded(data.url);
            } catch (err) {
              setError(errorText(err));
            } finally {
              setBusy(false);
            }
          }}
        />
      </Button>
      {error && (
        <Typography color="error" role="alert">
          {error}
        </Typography>
      )}
    </Box>
  );
};

export default function SiteAdmin({ support = false }) {
  const { user } = useContext(AuthContext);
  const [company, setCompany] = useState(user.companyId),
    [data, setData] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [kind, setKind] = useState(support ? "article" : "sales"),
    [doc, setDoc] = useState(null),
    [tab, setTab] = useState(0),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(false),
    [identityOpen, setIdentityOpen] = useState(false),
    [site, setSite] = useState(null),
    [versions, setVersions] = useState([]),
    [submissions, setSubmissions] = useState(null),
    [brief, setBrief] = useState(""),
    [source, setSource] = useState(""),
    [generated, setGenerated] = useState(null),
    [undo, setUndo] = useState(null),
    [intakeOpen, setIntakeOpen] = useState(false);
  const request = useRef(0),
    params = { companyId: company };
  const authorized = user.super || user.profile === "admin" || user.profile === "super";
  const load = useCallback(async () => {
    const token = ++request.current;
    setLoading(true);
    setError("");
    try {
      const { data: result } = await api.get("/site-admin", {
        params: { companyId: company },
      });
      if (request.current === token) {
        setData(result);
        setSite(result.site);
      }
    } catch (e) {
      if (request.current === token) setError(errorText(e));
    } finally {
      if (request.current === token) setLoading(false);
    }
  }, [company]);
  useEffect(() => {
    if (authorized) load();
    return () => {
      request.current++;
    };
  }, [load, authorized]);
  useEffect(() => {
    const before = (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);
  const canLeave = () => !dirty || window.confirm("Há alterações não salvas. Deseja descartá-las?");
  const select = (d) => {
    if (!canLeave()) return;
    setDoc(clone(d));
    setDirty(false);
    setVersions([]);
    setTab(0);
    setNotice("");
    setUndo(null);
  };
  const set = (path, value) => {
    setDoc((d) => {
      const next = clone(d);
      const keys = path.split(".");
      let node = next;
      for (const k of keys.slice(0, -1)) {
        if (!node[k]) node[k] = {};
        node = node[k];
      }
      node[keys[keys.length - 1]] = value;
      return next;
    });
    setDirty(true);
  };
  const field = (label, path, value, extra = {}) => (
    <Field
      label={label}
      value={value ?? ""}
      onChange={(e) => set(path, e.target.value)}
      {...extra}
    />
  );
  const save = async () => {
    if (!doc || busy) return null;
    setBusy(true);
    setError("");
    try {
      const { data: saved } = doc.id
        ? await api.put(`/site-admin/documents/${doc.id}`, doc, { params })
        : await api.post("/site-admin/documents", doc, { params });
      setDoc(saved);
      setDirty(false);
      setNotice("Rascunho salvo. A publicação exige uma ação separada.");
      setData((d) => ({
        ...d,
        documents: [saved, ...d.documents.filter((x) => x.id !== saved.id)],
      }));
      return saved;
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy(false);
    }
  };
  const publish = async (status) => {
    if (dirty || !doc.id) {
      setError("Salve o rascunho antes de alterar a publicação.");
      return;
    }
    if (
      !window.confirm(
        status === "published"
          ? "Publicar esta versão para visitantes?"
          : "Retirar esta página da publicação?"
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const { data: saved } = await api.post(
        `/site-admin/documents/${doc.id}/publish`,
        { revision: doc.revision, status },
        { params }
      );
      setDoc(saved);
      setData((d) => ({
        ...d,
        documents: [saved, ...d.documents.filter((x) => x.id !== saved.id)],
      }));
      setNotice(status === "published" ? "Versão publicada." : "Página retirada da publicação.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const duplicate = (d) => {
    if (!canLeave()) return;
    const copy = clone(d);
    delete copy.id;
    delete copy.revision;
    delete copy.status;
    copy.slug = `${copy.slug}-copia`.slice(0, 120);
    copy.title += " (cópia)";
    setDoc(copy);
    setTab(0);
    setVersions([]);
    setDirty(true);
  };
  const updateArray = (name, index, patch) => {
    const items = clone(doc.content[name] || []);
    items[index] = { ...items[index], ...patch };
    set(`content.${name}`, items);
  };
  const reorder = (path, items, i, delta) => {
    const next = clone(items),
      j = i + delta;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set(path, next);
  };
  if (!authorized)
    return (
      <Box p={3}>
        <Typography>Somente administradores podem editar sua marca.</Typography>
      </Box>
    );
  const c = doc?.content || {},
    list = data?.documents?.filter((d) => d.kind === kind) || [],
    brand = site?.identity || {};
  const url = doc
    ? `${
        site?.domain
          ? `https://${site.domain}`
          : company === 1
          ? window.location.origin
          : "(configure o domínio)"
      }${pagePath(doc)}`
    : "";
  return (
    <Box p={{ xs: 2, md: 3 }} style={{ maxWidth: 1500, margin: "auto" }}>
      <Box
        display="flex"
        flexWrap="wrap"
        alignItems="center"
        justifyContent="space-between"
        style={{ gap: 16, marginBottom: 24 }}
      >
        <Box>
          <Typography variant="h5" component="h1">
            {support ? "Página de Suporte" : "Páginas de Conversão"}
          </Typography>
          <Typography color="textSecondary">
            {support
              ? "Uma central independente, com categorias, artigos e tutoriais existentes."
              : "Vendas, VSL e captura: cada campanha tem seu próprio rascunho e endereço."}
          </Typography>
        </Box>
        <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}>
          <Button component={Link} to={support ? "/admin/pagina-vendas" : "/admin/pagina-suporte"}>
            {support ? "Páginas de conversão" : "Página de suporte"}
          </Button>
          <Button
            variant="outlined"
            disabled={!data || loading}
            onClick={() => setIdentityOpen(true)}
          >
            Marca, domínio e padrões
          </Button>
        </Box>
      </Box>
      {data && (
        <Paper
          elevation={0}
          style={{
            padding: 16,
            marginBottom: 20,
            border: "1px solid #dce4ef",
            borderRadius: 12,
          }}
        >
          <Box display="flex" alignItems="center" flexWrap="wrap" style={{ gap: 16 }}>
            {user.super && (
              <Field
                select
                label="Empresa / revendedor"
                value={company || ""}
                style={{ maxWidth: 320 }}
                onChange={(e) => {
                  if (!canLeave()) return;
                  setCompany(Number(e.target.value));
                  setDoc(null);
                  setDirty(false);
                  setData(null);
                }}
              >
                {data.companies.map((x) => (
                  <MenuItem key={x.id} value={x.id}>
                    {x.name} · #{x.id}
                  </MenuItem>
                ))}
              </Field>
            )}
            <Typography>
              {brand.name} · {site?.domain || "Domínio não configurado"}
            </Typography>
            <Chip size="small" label={`Empresa #${company}`} />
          </Box>
        </Paper>
      )}
      {error && (
        <Paper role="alert" style={{ padding: 16, background: "#fff0f0", marginBottom: 16 }}>
          <Typography color="error">{error}</Typography>
          {!data && <Button onClick={load}>Tentar novamente</Button>}
        </Paper>
      )}
      {notice && (
        <Typography role="status" style={{ marginBottom: 16 }}>
          {notice}
        </Typography>
      )}
      {loading ? (
        <CircularProgress aria-label="Carregando editor" />
      ) : (
        data && (
          <>
            <Tabs
              value={kind}
              onChange={(_, v) => {
                if (!canLeave()) return;
                setKind(v);
                setDoc(null);
                setDirty(false);
              }}
              variant="scrollable"
              scrollButtons="auto"
              style={{ marginBottom: 24 }}
            >
              {(support ? ["category", "article"] : ["sales", "vsl", "capture"]).map((k) => (
                <Tab
                  key={k}
                  value={k}
                  icon={
                    <SiteIcon
                      value={
                        k === "vsl"
                          ? "video"
                          : k === "capture"
                          ? "users"
                          : k === "category"
                          ? "book"
                          : "chart"
                      }
                      size={22}
                    />
                  }
                  label={kinds[k]}
                />
              ))}
            </Tabs>
            <Box display="flex" flexWrap="wrap" style={{ gap: 12, marginBottom: 24 }}>
              <Button
                variant="contained"
                color="primary"
                startIcon={<Add />}
                onClick={() => {
                  if (!canLeave()) return;
                  setDoc(defaults(kind));
                  setDirty(false);
                  setTab(0);
                }}
              >
                Criar {kind === "category" ? "categoria" : kind === "article" ? "artigo" : "página"}
              </Button>
              {!support && (
                <Button
                  onClick={async () => {
                    try {
                      setSubmissions((await api.get("/site-admin/submissions", { params })).data);
                    } catch (e) {
                      setError(errorText(e));
                    }
                  }}
                >
                  Cadastros e entregas
                </Button>
              )}
              {kind === "sales" && data.legacyAvailable && (
                <>
                  <Button component={Link} to="/admin/pagina-vendas-legado">
                    Editar página principal atual
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={async () => {
                      if (!canLeave()) return;
                      setBusy(true);
                      try {
                        const { data: imported } = await api.post(
                          "/site-admin/import-legacy",
                          { slug: "principal" },
                          { params }
                        );
                        setDoc(imported);
                        setDirty(false);
                        await load();
                        setNotice(
                          "Página atual importada como rascunho; a original permanece publicada até você publicar a nova versão."
                        );
                      } catch (e) {
                        setError(errorText(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Importar página atual
                  </Button>
                </>
              )}
              {support && (
                <Button
                  component="a"
                  href="/suporte/pt-br"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Abrir central pública
                </Button>
              )}
            </Box>
            <Grid container spacing={3}>
              <Grid item xs={12} md={doc ? 3 : 12}>
                {!list.length && (
                  <Paper style={{ padding: 24 }}>
                    <Typography>Ainda não há {kinds[kind].toLowerCase()} nesta empresa.</Typography>
                  </Paper>
                )}
                {list.map((d) => (
                  <Paper
                    key={d.id}
                    elevation={0}
                    style={{
                      padding: 20,
                      border: `1px solid ${doc?.id === d.id ? "#065183" : "#dce4ef"}`,
                      borderRadius: 12,
                      marginBottom: 12,
                    }}
                  >
                    <Typography variant="h6" component="h2">
                      {d.title}
                    </Typography>
                    <Typography variant="caption">/{d.slug}</Typography>
                    <Box mt={1}>
                      <Chip
                        size="small"
                        label={
                          {
                            draft: "Rascunho",
                            published: "Publicado",
                            archived: "Arquivado",
                          }[d.status]
                        }
                      />
                    </Box>
                    <Box mt={2} display="flex" style={{ gap: 8 }}>
                      <Button onClick={() => select(d)}>Editar</Button>
                      <IconButton aria-label={`Duplicar ${d.title}`} onClick={() => duplicate(d)}>
                        <FileCopy />
                      </IconButton>
                    </Box>
                  </Paper>
                ))}
              </Grid>
              {doc && (
                <Grid item xs={12} md={9}>
                  <Paper
                    elevation={0}
                    style={{
                      padding: 24,
                      border: "1px solid #dce4ef",
                      borderRadius: 16,
                    }}
                  >
                    <Box
                      display="flex"
                      flexWrap="wrap"
                      justifyContent="space-between"
                      style={{ gap: 12 }}
                    >
                      <Typography variant="h6" component="h2">
                        {doc.id ? "Editar" : "Criar"} {kinds[doc.kind]}
                      </Typography>
                      <Box display="flex" flexWrap="wrap" style={{ gap: 8 }}>
                        <Button startIcon={<Visibility />} onClick={() => setPreview(true)}>
                          Prévia
                        </Button>
                        <Button
                          startIcon={<Save />}
                          variant="contained"
                          color="primary"
                          disabled={busy || loading}
                          onClick={save}
                        >
                          {busy ? "Salvando…" : "Salvar rascunho"}
                        </Button>
                      </Box>
                    </Box>
                    <Typography variant="caption">
                      {url} · {dirty ? "Alterações não salvas" : `Versão ${doc.revision || 1}`}
                    </Typography>
                    {doc.id && (
                      <Box my={2} display="flex" flexWrap="wrap" style={{ gap: 8 }}>
                        <Button
                          variant="outlined"
                          disabled={busy || dirty}
                          onClick={() => publish("published")}
                        >
                          Publicar versão salva
                        </Button>
                        <Button disabled={busy || dirty} onClick={() => publish("archived")}>
                          Arquivar
                        </Button>
                        {doc.status === "published" && (
                          <Button
                            component="a"
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Abrir publicada
                          </Button>
                        )}
                      </Box>
                    )}
                    <Grid container spacing={2} style={{ marginTop: 16 }}>
                      <Grid item xs={12} sm={8}>
                        {field("Título", "title", doc.title, {
                          required: true,
                        })}
                      </Grid>
                      <Grid item xs={12} sm={4}>
                        {field("Slug / endereço", "slug", doc.slug, {
                          disabled: Boolean(doc.id),
                          helperText: doc.id
                            ? "Para outra URL, duplique a página."
                            : "Letras minúsculas, números e hífens.",
                        })}
                      </Grid>
                    </Grid>
                    <Tabs
                      value={tab}
                      onChange={(_, value) => {
                        setTab(value);
                        if (value === 5 && doc.id)
                          api
                            .get(`/site-admin/documents/${doc.id}/versions`, {
                              params,
                            })
                            .then((r) => setVersions(r.data))
                            .catch((e) => setError(errorText(e)));
                      }}
                      variant="scrollable"
                      scrollButtons="auto"
                      style={{ margin: "20px 0" }}
                    >
                      <Tab label="Conteúdo" />
                      <Tab label="Seções" disabled={support} />
                      <Tab label="Formulário / CRM" disabled={support} />
                      <Tab label="SEO / Rastreamento" />
                      <Tab label="Assistência de IA" />
                      <Tab label="Versões" />
                    </Tabs>
                    <Box
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 20,
                      }}
                    >
                      {tab === 0 && (
                        <>
                          <Toggle
                            label="Ativar widget de suporte nesta página"
                            value={c.supportWidgetEnabled !== false}
                            onChange={(v) => set("content.supportWidgetEnabled", v)}
                          />
                          {!support && (
                            <>
                              <Toggle
                                label="Substituir identidade nesta página"
                                value={Boolean(c.brand)}
                                onChange={(v) => set("content.brand", v ? clone(brand) : null)}
                              />
                              {c.brand && (
                                <Box style={{ display: "grid", gap: 16 }}>
                                  {field("Marca desta página", "content.brand.name", c.brand.name)}
                                  {field(
                                    "Logo desta página",
                                    "content.brand.logoUrl",
                                    c.brand.logoUrl
                                  )}
                                  {field(
                                    "Cor desta página",
                                    "content.brand.primaryColor",
                                    c.brand.primaryColor,
                                    { type: "color" }
                                  )}
                                </Box>
                              )}
                            </>
                          )}
                          {c.legacy && (
                            <LegacyLandingEditor
                              value={c.legacy}
                              onChange={(v) => set("content.legacy", v)}
                            />
                          )}
                          {field("Descrição / subtítulo", "content.subtitle", c.subtitle, {
                            multiline: true,
                            rows: 3,
                          })}
                          {!support && !c.legacy && (
                            <PricingEditor
                              value={c.pricing}
                              onChange={(v) => set("content.pricing", v)}
                            />
                          )}
                          {!support && !c.legacy && (
                            <PageDesignEditor
                              value={c.design}
                              onChange={(v) => set("content.design", v)}
                              upload={FileUpload}
                              params={params}
                            />
                          )}
                          <IconPicker value={c.icon} onChange={(v) => set("content.icon", v)} />
                          <FileUpload
                            params={params}
                            onUploaded={(asset) => set("content.icon", { ...c.icon, asset })}
                            label="Enviar ícone próprio"
                          />
                          {doc.kind === "category" &&
                            field("Ordem da categoria", "content.order", c.order || 0, {
                              type: "number",
                            })}
                          {doc.kind === "article" && (
                            <>
                              <Field
                                select
                                label="Categoria"
                                value={c.categoryId || ""}
                                onChange={(e) => set("content.categoryId", e.target.value)}
                              >
                                <MenuItem value="">Sem categoria</MenuItem>
                                {data.documents
                                  .filter((d) => d.kind === "category")
                                  .map((d) => (
                                    <MenuItem key={d.id} value={d.id}>
                                      {d.title}
                                    </MenuItem>
                                  ))}
                              </Field>
                              {field("Conteúdo do artigo (Markdown)", "content.body", c.body, {
                                multiline: true,
                                rows: 12,
                                helperText:
                                  "Use ## para títulos, listas, links e imagens. HTML e scripts não são executados.",
                              })}
                              {field("Tags de busca", "content.tags", c.tags)}
                              {field("Autor", "content.author", c.author)}
                              <Field
                                select
                                label="Tutorial existente"
                                value={c.tutorialId || ""}
                                onChange={(e) => set("content.tutorialId", e.target.value)}
                              >
                                <MenuItem value="">Nenhum</MenuItem>
                                {data.tutorials.map((t) => (
                                  <MenuItem key={t.id} value={t.id} disabled={!t.isActive}>
                                    {t.title}
                                    {!t.isActive && " (indisponível)"}
                                  </MenuItem>
                                ))}
                              </Field>
                              {c.tutorialId &&
                                !data.tutorials.some(
                                  (t) => t.id === Number(c.tutorialId) && t.isActive
                                ) && (
                                  <Typography color="error">
                                    Tutorial removido ou privado. Remova o vínculo ou selecione
                                    outro antes de salvar.
                                  </Typography>
                                )}
                            </>
                          )}
                          {doc.kind !== "category" && (
                            <>
                              <Field
                                select
                                label="Fonte do vídeo"
                                value={c.video?.type || "youtube"}
                                onChange={(e) => set("content.video.type", e.target.value)}
                              >
                                <MenuItem value="youtube">YouTube</MenuItem>
                                <MenuItem value="direct">URL direta (MP4/WebM)</MenuItem>
                                <MenuItem value="embed">
                                  Player em origem isolada autorizada
                                </MenuItem>
                              </Field>
                              {field("URL do vídeo / player", "content.video.url", c.video?.url, {
                                helperText:
                                  "Scripts de terceiros ficam na origem do player. Cole a URL HTTPS; código não executa no editor.",
                              })}
                              {field("Capa do vídeo", "content.video.cover", c.video?.cover)}
                              <FileUpload
                                params={params}
                                onUploaded={(url) => set("content.video.cover", url)}
                                label="Enviar capa"
                              />
                              {["direct", "youtube"].includes(c.video?.type) && (
                                <>
                                  {field(
                                    "Legendas VTT (URL)",
                                    "content.video.captions",
                                    c.video?.captions
                                  )}
                                  {field(
                                    "Liberar CTA após segundos reproduzidos",
                                    "content.video.delay",
                                    c.video?.delay || 0,
                                    {
                                      type: "number",
                                      helperText:
                                        "Conta reprodução efetiva; avançar o vídeo não libera o CTA.",
                                    }
                                  )}
                                </>
                              )}
                              {c.video?.type === "embed" && (
                                <Typography variant="caption">
                                  Sem retenção ou atraso automático: esse player não fornece eventos
                                  confiáveis. O Super Admin autoriza o domínio em Marca.
                                </Typography>
                              )}
                            </>
                          )}
                          {!support && (
                            <>
                              <Toggle
                                label="Ocultar menu principal"
                                value={c.menuHidden}
                                onChange={(v) => set("content.menuHidden", v)}
                              />
                              {field("Rótulo do CTA", "content.cta.label", c.cta?.label)}
                              <Field
                                select
                                label="Ação do CTA"
                                value={c.cta?.action || "url"}
                                onChange={(e) => set("content.cta.action", e.target.value)}
                              >
                                {[
                                  ["url", "Abrir URL"],
                                  ["whatsapp", "WhatsApp"],
                                  ["form", "Formulário desta página"],
                                  ["demo", "Demonstração (URL)"],
                                  ["signup", "Criar conta no produto"],
                                ].map(([value, label]) => (
                                  <MenuItem key={value} value={value}>
                                    {label}
                                  </MenuItem>
                                ))}
                              </Field>
                              {c.cta?.action === "whatsapp"
                                ? field("WhatsApp com país e DDD", "content.cta.phone", c.cta.phone)
                                : ["url", "demo"].includes(c.cta?.action) &&
                                  field("Destino do CTA", "content.cta.url", c.cta.url)}
                              <Typography variant="caption">
                                Formulário cadastra lead. Criação de conta e assinatura são fluxos
                                separados.
                              </Typography>
                              {c.legacy && (
                                <>
                                  <Typography>
                                    Esta página preserva o conteúdo importado. O editor original
                                    continua disponível para textos e seções existentes.
                                  </Typography>
                                  <Button component={Link} to="/admin/pagina-vendas-legado">
                                    Abrir editor original
                                  </Button>
                                </>
                              )}
                            </>
                          )}
                        </>
                      )}
                      {tab === 1 && (
                        <>
                          {(c.sections || []).map((s, i) => (
                            <Paper key={i} variant="outlined" style={{ padding: 20 }}>
                              <Box display="flex" alignItems="center">
                                <Typography>Seção {i + 1}</Typography>
                                <IconButton
                                  aria-label="Subir seção"
                                  disabled={!i}
                                  onClick={() => reorder("content.sections", c.sections, i, -1)}
                                >
                                  <ArrowUpward />
                                </IconButton>
                                <IconButton
                                  aria-label="Descer seção"
                                  disabled={i === c.sections.length - 1}
                                  onClick={() => reorder("content.sections", c.sections, i, 1)}
                                >
                                  <ArrowDownward />
                                </IconButton>
                                <IconButton
                                  aria-label="Excluir seção"
                                  onClick={() => {
                                    if (window.confirm("Remover esta seção do rascunho?"))
                                      set(
                                        "content.sections",
                                        c.sections.filter((_, index) => index !== i)
                                      );
                                  }}
                                >
                                  <Delete />
                                </IconButton>
                              </Box>
                              <Box style={{ display: "grid", gap: 16 }}>
                                <Toggle
                                  label="Seção visível"
                                  value={s.visible}
                                  onChange={(v) => updateArray("sections", i, { visible: v })}
                                />
                                <Field
                                  label="Título"
                                  value={s.title}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      title: e.target.value,
                                    })
                                  }
                                />
                                <Field
                                  label="Âncora"
                                  value={s.id}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      id: e.target.value,
                                    })
                                  }
                                />
                                <Field
                                  select
                                  label="Tipo de conteúdo"
                                  value={s.type || "text"}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      type: e.target.value,
                                    })
                                  }
                                >
                                  {[
                                    ["text", "Texto / benefícios"],
                                    ["example", "Exemplo ilustrativo"],
                                    ["case", "Depoimento / case real"],
                                    ["plan", "Plano e condições cadastradas"],
                                    ["faq", "Perguntas frequentes"],
                                    ["gallery", "Galeria do produto"],
                                  ].map(([value, label]) => (
                                    <MenuItem key={value} value={value}>
                                      {label}
                                    </MenuItem>
                                  ))}
                                </Field>
                                <Field
                                  label="Subtítulo do cartão"
                                  value={s.subtitle || ""}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      subtitle: e.target.value,
                                    })
                                  }
                                />
                                <Field
                                  select
                                  label="Fundo do cartão"
                                  value={s.tone || "plain"}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      tone: e.target.value,
                                    })
                                  }
                                >
                                  <MenuItem value="plain">Neutro</MenuItem>
                                  <MenuItem value="green">Verde suave</MenuItem>
                                  <MenuItem value="blue">Azul suave</MenuItem>
                                </Field>
                                <IconPicker
                                  value={s.icon}
                                  onChange={(icon) => updateArray("sections", i, { icon })}
                                />
                                <Field
                                  label="Conteúdo (Markdown)"
                                  multiline
                                  rows={5}
                                  value={s.body}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      body: e.target.value,
                                    })
                                  }
                                />
                                <Field
                                  label="Imagem"
                                  value={s.image || ""}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      image: e.target.value,
                                    })
                                  }
                                />
                                <FileUpload
                                  params={params}
                                  onUploaded={(image) => updateArray("sections", i, { image })}
                                />
                                <Field
                                  label="Texto alternativo da imagem"
                                  value={s.imageAlt || ""}
                                  onChange={(e) =>
                                    updateArray("sections", i, {
                                      imageAlt: e.target.value,
                                    })
                                  }
                                />
                                {s.image && (
                                  <Box>
                                    <img
                                      src={s.image}
                                      key={s.image}
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                      }}
                                      alt={s.imageAlt || "Prévia"}
                                      style={{
                                        maxHeight: 140,
                                        maxWidth: "100%",
                                        objectFit: "contain",
                                      }}
                                    />
                                    <Button
                                      onClick={() =>
                                        updateArray("sections", i, {
                                          image: "",
                                          imageAlt: "",
                                        })
                                      }
                                    >
                                      Remover imagem
                                    </Button>
                                  </Box>
                                )}
                                {s.type === "plan" && (
                                  <>
                                    <Field
                                      select
                                      label="Plano do catálogo (opcional)"
                                      value={s.planId || ""}
                                      onChange={(e) =>
                                        updateArray("sections", i, {
                                          planId: Number(e.target.value) || null,
                                          plan: data.plans.find(
                                            (p) => p.id === Number(e.target.value)
                                          ),
                                        })
                                      }
                                    >
                                      <MenuItem value="">
                                        Condições próprias, preencher manualmente
                                      </MenuItem>
                                      {data.plans.map((p) => (
                                        <MenuItem key={p.id} value={p.id}>
                                          {p.name} · R$ {p.amount}
                                        </MenuItem>
                                      ))}
                                    </Field>
                                    <Field
                                      label="Período do preço e custos adicionais"
                                      value={s.period || ""}
                                      helperText="O catálogo fornece preço e limites; cadastre período, teste e taxas aplicáveis no conteúdo."
                                      onChange={(e) =>
                                        updateArray("sections", i, {
                                          period: e.target.value,
                                        })
                                      }
                                    />
                                  </>
                                )}
                                {s.type === "case" &&
                                  ["source", "authorization", "period", "person"].map((key, j) => (
                                    <Field
                                      key={key}
                                      label={
                                        [
                                          "Fonte do resultado (URL)",
                                          "Autorização de uso",
                                          "Período medido",
                                          "Empresa, pessoa e cargo",
                                        ][j]
                                      }
                                      value={s[key] || ""}
                                      onChange={(e) =>
                                        updateArray("sections", i, {
                                          [key]: e.target.value,
                                        })
                                      }
                                    />
                                  ))}
                              </Box>
                            </Paper>
                          ))}
                          <Button
                            startIcon={<Add />}
                            onClick={() =>
                              set("content.sections", [
                                ...(c.sections || []),
                                {
                                  id: `secao-${(c.sections || []).length + 1}`,
                                  title: "",
                                  body: "",
                                  type: "text",
                                  visible: true,
                                  icon: { name: "check" },
                                },
                              ])
                            }
                          >
                            Adicionar seção
                          </Button>
                        </>
                      )}
                      {tab === 2 && (
                        <>
                          <Toggle
                            label="Ativar formulário reutilizável"
                            value={c.form?.enabled}
                            onChange={(v) => set("content.form.enabled", v)}
                          />
                          {field("Título do formulário", "content.form.title", c.form?.title)}
                          {field("Explicação", "content.form.description", c.form?.description, {
                            multiline: true,
                            rows: 2,
                          })}
                          {(c.form?.fields || []).map((f, i) => (
                            <Paper key={i} variant="outlined" style={{ padding: 16 }}>
                              <Box display="flex" alignItems="center">
                                <Typography>Campo {i + 1}</Typography>
                                <IconButton
                                  aria-label="Subir campo"
                                  disabled={!i}
                                  onClick={() =>
                                    reorder("content.form.fields", c.form.fields, i, -1)
                                  }
                                >
                                  <ArrowUpward />
                                </IconButton>
                                <IconButton
                                  aria-label="Descer campo"
                                  disabled={i === c.form.fields.length - 1}
                                  onClick={() =>
                                    reorder("content.form.fields", c.form.fields, i, 1)
                                  }
                                >
                                  <ArrowDownward />
                                </IconButton>
                                <IconButton
                                  aria-label="Excluir campo"
                                  onClick={() =>
                                    set(
                                      "content.form.fields",
                                      c.form.fields.filter((_, j) => j !== i)
                                    )
                                  }
                                >
                                  <Delete />
                                </IconButton>
                              </Box>
                              <Grid container spacing={2}>
                                <Grid item xs={12} sm={6}>
                                  {field("Label", `content.form.fields.${i}.label`, f.label)}
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                  {field("Identificador", `content.form.fields.${i}.key`, f.key)}
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                  <Field
                                    select
                                    label="Tipo"
                                    value={f.type}
                                    onChange={(e) =>
                                      set(`content.form.fields.${i}.type`, e.target.value)
                                    }
                                  >
                                    {[
                                      "name",
                                      "phone",
                                      "email",
                                      "company",
                                      "select",
                                      "text",
                                      "checkbox",
                                    ].map((t, j) => (
                                      <MenuItem key={t} value={t}>
                                        {
                                          [
                                            "Nome",
                                            "Telefone",
                                            "E-mail",
                                            "Empresa",
                                            "Seleção",
                                            "Texto",
                                            "Checkbox",
                                          ][j]
                                        }
                                      </MenuItem>
                                    ))}
                                  </Field>
                                </Grid>
                                <Grid item xs={12} sm={6}>
                                  <Field
                                    select
                                    label="Mapear no CRM"
                                    value={f.mapping || ""}
                                    onChange={(e) =>
                                      set(`content.form.fields.${i}.mapping`, e.target.value)
                                    }
                                  >
                                    <MenuItem value="">
                                      Campo customizado (preservado no cadastro)
                                    </MenuItem>
                                    {["name", "phone", "email", "companyName", "notes"].map((m) => (
                                      <MenuItem key={m} value={m}>
                                        {m}
                                      </MenuItem>
                                    ))}
                                    {(data.customFields || []).map((f) => (
                                      <MenuItem key={f.id} value={`custom:${f.id}`}>
                                        {f.label}
                                      </MenuItem>
                                    ))}
                                  </Field>
                                </Grid>
                                <Grid item xs={12}>
                                  {field("Ajuda", `content.form.fields.${i}.help`, f.help)}
                                </Grid>
                                {f.type === "select" && (
                                  <Grid item xs={12}>
                                    {field(
                                      "Opções (uma por linha)",
                                      `content.form.fields.${i}.options`,
                                      f.options,
                                      { multiline: true, rows: 3 }
                                    )}
                                  </Grid>
                                )}
                              </Grid>
                              <Toggle
                                label="Obrigatório"
                                value={f.required}
                                onChange={(v) => set(`content.form.fields.${i}.required`, v)}
                              />
                            </Paper>
                          ))}
                          <Button
                            startIcon={<Add />}
                            onClick={() =>
                              set("content.form.fields", [
                                ...(c.form?.fields || []),
                                {
                                  key: `campo_${(c.form?.fields || []).length + 1}`,
                                  type: "text",
                                  label: "",
                                  required: false,
                                  mapping: "",
                                },
                              ])
                            }
                          >
                            Adicionar campo
                          </Button>
                          {field("Texto do botão", "content.form.button", c.form?.button)}
                          {field(
                            "Aviso / aceite de privacidade",
                            "content.form.privacy",
                            c.form?.privacy,
                            { multiline: true, rows: 2 }
                          )}
                          {field(
                            "Opt-in opcional de marketing",
                            "content.form.marketing",
                            c.form?.marketing,
                            {
                              helperText: "Nunca vem pré-marcado. Deixe vazio para não solicitar.",
                            }
                          )}
                          {field("Mensagem de sucesso", "content.form.success", c.form?.success)}
                          {field(
                            "Página de obrigado (opcional)",
                            "content.form.redirect",
                            c.form?.redirect
                          )}
                          <Field
                            select
                            label="Destino do CRM (webhook existente)"
                            value={c.form?.destination?.webhookId || ""}
                            onChange={(e) =>
                              set("content.form.destination.webhookId", Number(e.target.value))
                            }
                          >
                            <MenuItem value="">Selecione um destino ativo</MenuItem>
                            {data.webhooks.map((w) => (
                              <MenuItem key={w.id} value={w.id}>
                                {w.name} · funil #{w.pipelineId}, etapa #{w.stageId}
                              </MenuItem>
                            ))}
                          </Field>
                          <Typography variant="caption">
                            Reutiliza funil, etapa e etiqueta configurados em Webhooks de cadastro
                            de leads no Kanban. Token e segredo nunca são enviados ao visitante.
                          </Typography>
                          {Number(company) === Number(user.companyId) ? (
                            <Button onClick={() => setIntakeOpen(true)}>
                              Configurar funil, etapa e etiqueta
                            </Button>
                          ) : (
                            <Typography variant="caption">
                              Cadastre o destino pelo Kanban na empresa selecionada e atualize esta
                              tela.
                            </Typography>
                          )}
                          <Field
                            select
                            label="Responsável"
                            value={c.form?.destination?.ownerUserId || ""}
                            onChange={(e) =>
                              set(
                                "content.form.destination.ownerUserId",
                                Number(e.target.value) || null
                              )
                            }
                          >
                            <MenuItem value="">Sem responsável</MenuItem>
                            {data.users.map((u) => (
                              <MenuItem key={u.id} value={u.id}>
                                {u.name}
                              </MenuItem>
                            ))}
                          </Field>
                          <Toggle
                            label="Criar nova oportunidade quando a anterior estiver encerrada"
                            value={c.form?.destination?.newOpportunity}
                            onChange={(v) => set("content.form.destination.newOpportunity", v)}
                          />
                          <Typography variant="caption">
                            Desativado: vincula ao card existente, inclusive encerrado. Ativado:
                            cria novo somente se não houver card aberto. O CRM permite um card
                            aberto por lead/funil; reenvio do mesmo protocolo nunca duplica.
                          </Typography>
                        </>
                      )}
                      {tab === 2 && (
                        <ExternalWebhookEditor
                          value={c.form?.destination?.external}
                          onChange={(v) => set("content.form.destination.external", v)}
                          documentId={doc.id}
                          params={params}
                          dirty={dirty}
                          busy={busy}
                          onNotice={setNotice}
                          onError={setError}
                        />
                      )}
                      {tab === 3 && (
                        <>
                          {field("Título SEO", "content.seo.title", c.seo?.title)}
                          {field(
                            "Canonical (caminho interno, opcional)",
                            "content.seo.canonical",
                            c.seo?.canonical
                          )}
                          {field("Descrição SEO", "content.seo.description", c.seo?.description, {
                            multiline: true,
                            rows: 3,
                          })}
                          {field("Imagem de compartilhamento", "content.seo.image", c.seo?.image)}
                          <FileUpload
                            params={params}
                            onUploaded={(url) => set("content.seo.image", url)}
                            label="Enviar imagem social"
                          />
                          <Toggle
                            label="Não indexar"
                            value={c.seo?.noindex}
                            onChange={(v) => set("content.seo.noindex", v)}
                          />
                          {!support && (
                            <>
                              {["meta", "ga4", "ads", "adsLabel", "gtm"].map((key, i) =>
                                field(
                                  [
                                    "Meta Pixel ID",
                                    "GA4 Measurement ID (G-...)",
                                    "Google Ads ID (AW-...)",
                                    "Rótulo da conversão Ads",
                                    "GTM Container ID (GTM-...)",
                                  ][i],
                                  `content.tracking.${key}`,
                                  c.tracking?.[key]
                                )
                              )}
                              <Typography variant="caption">
                                Campos vazios usam o padrão da marca. GTM e tags diretas são
                                alternativas. Lead é disparado somente após protocolo aceito, sem
                                dados pessoais. Tags dependem da escolha do visitante; GTM exige
                                analytics e marketing autorizados.
                              </Typography>
                              <TrackingDiagnostics
                                pageId={doc.id}
                                config={
                                  Object.values(c.tracking || {}).some(Boolean)
                                    ? c.tracking
                                    : brand.tracking
                                }
                              />
                            </>
                          )}
                        </>
                      )}
                      {tab === 4 && (
                        <>
                          <Typography>
                            A IA usa o provider/modelo padrão do Super Admin. O resultado é
                            rascunho; revise fatos e fontes antes de aplicar. Limite: 20
                            gerações/dia por empresa.
                          </Typography>
                          <Field
                            label="Brief: público, oferta, diferenciais reais, tom e condições aprovadas"
                            multiline
                            rows={6}
                            value={brief}
                            onChange={(e) => setBrief(e.target.value)}
                          />
                          <Field
                            label="Fontes / documentação para artigos"
                            multiline
                            rows={5}
                            value={source}
                            onChange={(e) => setSource(e.target.value)}
                          />
                          <Button
                            variant="outlined"
                            disabled={busy || !brief.trim()}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const { data: result } = await api.post(
                                  "/site-admin/generate",
                                  { brief, source, task: kinds[doc.kind] },
                                  { params }
                                );
                                setGenerated(result.draft);
                              } catch (e) {
                                setError(errorText(e));
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Gerar proposta para revisão
                          </Button>
                          {undo && (
                            <Button
                              onClick={() => {
                                setDoc(undo);
                                setUndo(null);
                                setDirty(true);
                              }}
                            >
                              Desfazer aplicação da IA
                            </Button>
                          )}
                        </>
                      )}
                      {tab === 5 && (
                        <>
                          {!doc.id && (
                            <Typography>Salve para iniciar o histórico de versões.</Typography>
                          )}
                          {versions.map((v) => (
                            <Paper key={v.revision} variant="outlined" style={{ padding: 16 }}>
                              <Typography>
                                Versão {v.revision} ·{" "}
                                {new Date(v.created_at).toLocaleString("pt-BR")}
                              </Typography>
                              <Button
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      "Restaurar esta versão como rascunho? A publicada não será alterada."
                                    )
                                  ) {
                                    setUndo(clone(doc));
                                    setDoc({ ...doc, ...clone(v.snapshot) });
                                    setDirty(true);
                                  }
                                }}
                              >
                                Restaurar no editor
                              </Button>
                            </Paper>
                          ))}
                        </>
                      )}
                    </Box>
                  </Paper>
                </Grid>
              )}
            </Grid>
          </>
        )
      )}
      <Dialog
        open={identityOpen}
        onClose={() => {
          if (!busy) setIdentityOpen(false);
        }}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Identidade e publicação · empresa #{company}</DialogTitle>
        <DialogContent>
          <Box style={{ display: "grid", gap: 20, paddingTop: 12 }}>
            {site && (
              <>
                <Field
                  label="Nome da marca"
                  value={brand.name || ""}
                  onChange={(e) =>
                    setSite((s) => ({
                      ...s,
                      identity: { ...s.identity, name: e.target.value },
                    }))
                  }
                />
                <Field
                  label="Domínio / subdomínio"
                  value={site.domain || ""}
                  disabled={!user.super}
                  helperText="Super Admin vincula o domínio. DNS, TLS, proxy e CORS precisam apontar para esta instalação."
                  onChange={(e) => setSite((s) => ({ ...s, domain: e.target.value }))}
                />
                {[
                  "logoUrl",
                  "faviconUrl",
                  "privacyUrl",
                  "termsUrl",
                  "loginUrl",
                  "phone",
                  "email",
                ].map((key, i) => (
                  <Field
                    key={key}
                    label={
                      [
                        "Logo (URL)",
                        "Favicon (URL)",
                        "Política de privacidade",
                        "Termos",
                        "Acesso ao sistema",
                        "WhatsApp com país e DDD",
                        "E-mail de contato",
                      ][i]
                    }
                    value={brand[key] || ""}
                    onChange={(e) =>
                      setSite((s) => ({
                        ...s,
                        identity: { ...s.identity, [key]: e.target.value },
                      }))
                    }
                  />
                ))}
                <FileUpload
                  params={params}
                  onUploaded={(logoUrl) =>
                    setSite((s) => ({
                      ...s,
                      identity: { ...s.identity, logoUrl },
                    }))
                  }
                  label="Enviar logo"
                />
                <FileUpload
                  params={params}
                  onUploaded={(faviconUrl) =>
                    setSite((s) => ({
                      ...s,
                      identity: { ...s.identity, faviconUrl },
                    }))
                  }
                  label="Enviar favicon"
                />
                {["primaryColor", "secondaryColor"].map((key) => (
                  <Field
                    key={key}
                    type="color"
                    label={key === "primaryColor" ? "Cor principal" : "Cor secundária"}
                    value={brand[key] || "#065183"}
                    onChange={(e) =>
                      setSite((s) => ({
                        ...s,
                        identity: { ...s.identity, [key]: e.target.value },
                      }))
                    }
                  />
                ))}
                <Field
                  select
                  label="Tipografia"
                  value={brand.font || "system"}
                  onChange={(e) =>
                    setSite((s) => ({
                      ...s,
                      identity: { ...s.identity, font: e.target.value },
                    }))
                  }
                >
                  <MenuItem value="system">Sistema / sem serifa</MenuItem>
                  <MenuItem value="serif">Serifa</MenuItem>
                </Field>
                {user.super && (
                  <Field
                    label="Domínios autorizados de players externos (um por linha)"
                    multiline
                    rows={3}
                    value={(brand.embedDomains || []).join("\n")}
                    helperText="Use origem exclusiva de mídia. Nunca autorize o domínio do sistema ou da API."
                    onChange={(e) =>
                      setSite((s) => ({
                        ...s,
                        identity: {
                          ...s.identity,
                          embedDomains: e.target.value.split("\n").filter(Boolean),
                        },
                      }))
                    }
                  />
                )}
                <Typography variant="h6">Central de Ajuda</Typography>
                <Toggle
                  label="Ativar widget de suporte na central de ajuda"
                  value={site.help.supportWidgetEnabled !== false}
                  onChange={(supportWidgetEnabled) =>
                    setSite((s) => ({
                      ...s,
                      help: { ...s.help, supportWidgetEnabled },
                    }))
                  }
                />
                <Toggle
                  label="Publicar central independente"
                  value={site.help.enabled}
                  onChange={(enabled) => setSite((s) => ({ ...s, help: { ...s.help, enabled } }))}
                />
                {["title", "subtitle", "contactUrl"].map((key, i) => (
                  <Field
                    key={key}
                    label={
                      ["Título da busca", "Descrição da central", "Contato do suporte (URL)"][i]
                    }
                    value={site.help[key] || ""}
                    onChange={(e) =>
                      setSite((s) => ({
                        ...s,
                        help: { ...s.help, [key]: e.target.value },
                      }))
                    }
                  />
                ))}
                <Typography variant="h6">Rastreamento padrão da marca</Typography>
                {["meta", "ga4", "ads", "adsLabel", "gtm"].map((key, i) => (
                  <Field
                    key={key}
                    label={
                      [
                        "Meta Pixel ID",
                        "GA4 Measurement ID",
                        "Google Ads ID",
                        "Rótulo da conversão Ads",
                        "GTM Container ID",
                      ][i]
                    }
                    value={brand.tracking?.[key] || ""}
                    onChange={(e) =>
                      setSite((s) => ({
                        ...s,
                        identity: {
                          ...s.identity,
                          tracking: {
                            ...s.identity.tracking,
                            [key]: e.target.value,
                          },
                        },
                      }))
                    }
                  />
                ))}
              </>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={busy}
            onClick={() => {
              setSite(data.site);
              setIdentityOpen(false);
            }}
          >
            Cancelar
          </Button>
          <Button
            color="primary"
            disabled={busy || loading || !data}
            onClick={async () => {
              setBusy(true);
              try {
                const { data: saved } = await api.put(
                  "/site-admin/identity",
                  { ...site, tracking: site.identity.tracking },
                  { params }
                );
                setSite(saved);
                setData((d) => ({ ...d, site: saved }));
                setIdentityOpen(false);
                setNotice("Identidade salva para esta empresa.");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Salvar identidade
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={preview} onClose={() => setPreview(false)} maxWidth="lg" fullWidth>
        <DialogTitle>Prévia do rascunho · nenhum evento ou cadastro é enviado</DialogTitle>
        <DialogContent style={{ padding: 0 }}>
          {doc &&
            (doc.kind === "article" ? (
              <HelpArticleView article={doc} identity={brand} preview />
            ) : doc.kind === "category" ? (
              <Box p={4}>
                <SiteIcon value={c.icon} />
                <Typography variant="h4">{doc.title}</Typography>
                <Typography>{c.subtitle}</Typography>
              </Box>
            ) : (
              <ConversionView
                page={{ ...doc, content: { ...c, title: doc.title } }}
                identity={brand}
                preview
              />
            ))}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreview(false)}>Fechar prévia</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(generated)} onClose={() => setGenerated(null)} maxWidth="md" fullWidth>
        <DialogTitle>Revisar proposta da IA</DialogTitle>
        <DialogContent>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <Typography variant="h6">Atual</Typography>
              <Typography>{doc?.title}</Typography>
              <Typography>{c.subtitle}</Typography>
              <Typography style={{ whiteSpace: "pre-wrap" }}>{c.body}</Typography>
            </Grid>
            <Grid item xs={12} sm={6}>
              <Typography variant="h6">Proposta em rascunho</Typography>
              {generated &&
                Object.entries(generated).map(([key, value]) => (
                  <Box key={key} mb={2}>
                    <Typography variant="caption">{key}</Typography>
                    <Typography style={{ whiteSpace: "pre-wrap" }}>{value}</Typography>
                    <Button
                      onClick={() => {
                        setUndo(clone(doc));
                        const targets = {
                          title: "title",
                          subtitle: "content.subtitle",
                          body: "content.body",
                          ctaLabel: "content.cta.label",
                          seoTitle: "content.seo.title",
                          seoDescription: "content.seo.description",
                        };
                        if (key === "body" && !support) {
                          set("content.sections", [
                            ...(c.sections || []),
                            {
                              id: `conteudo-ia-${Date.now()}`,
                              title: "Argumentos da oferta",
                              body: value,
                              type: "text",
                              visible: true,
                              icon: { name: "check" },
                            },
                          ]);
                        } else if (targets[key]) set(targets[key], value);
                      }}
                    >
                      Aplicar somente este campo
                    </Button>
                  </Box>
                ))}
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setGenerated(null)}>Descartar</Button>
          <Button
            onClick={() => {
              setUndo(clone(doc));
              setDoc((d) => ({
                ...d,
                title: generated.title || d.title,
                content: {
                  ...d.content,
                  subtitle: generated.subtitle || d.content.subtitle,
                  body: generated.body || d.content.body,
                  sections:
                    !support && generated.body
                      ? [
                          ...(d.content.sections || []),
                          {
                            id: `conteudo-ia-${Date.now()}`,
                            title: "Argumentos da oferta",
                            body: generated.body,
                            type: "text",
                            visible: true,
                            icon: { name: "check" },
                          },
                        ]
                      : d.content.sections,
                  cta: {
                    ...d.content.cta,
                    label: generated.ctaLabel || d.content.cta?.label,
                  },
                  seo: {
                    ...d.content.seo,
                    title: generated.seoTitle || d.content.seo?.title,
                    description: generated.seoDescription || d.content.seo?.description,
                  },
                },
              }));
              setDirty(true);
              setGenerated(null);
            }}
          >
            Aplicar no rascunho
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={Boolean(submissions)}
        onClose={() => setSubmissions(null)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Cadastros aceitos e entrega ao CRM</DialogTitle>
        <DialogContent>
          {!submissions?.length && <Typography>Nenhum cadastro recebido.</Typography>}
          {submissions?.map((s) => (
            <Paper key={s.id} variant="outlined" style={{ padding: 16, marginBottom: 12 }}>
              <Typography>
                {s.payload?.mapped?.name} · {s.status} · {s.attempts} tentativa(s)
              </Typography>
              <Typography variant="caption">
                Protocolo {s.id} · Lead {s.lead_id || "pendente"} · Card{" "}
                {s.opportunity_id || "pendente"}
              </Typography>
              <Typography>
                {s.error} · Entrega externa: {s.external_status} {s.external_code}
              </Typography>
              {(s.status === "failed" || s.external_status === "failed") && (
                <Button
                  onClick={async () => {
                    try {
                      await api.post(`/site-admin/submissions/${s.id}/retry`, {}, { params });
                      setSubmissions((await api.get("/site-admin/submissions", { params })).data);
                    } catch (e) {
                      setError(errorText(e));
                    }
                  }}
                >
                  Reprocessar
                </Button>
              )}
            </Paper>
          ))}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSubmissions(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>
      <LeadIntakeWebhookModal
        open={intakeOpen}
        onClose={() => {
          setIntakeOpen(false);
          load();
        }}
      />
    </Box>
  );
}
export function SupportAdmin() {
  return <SiteAdmin support />;
}
