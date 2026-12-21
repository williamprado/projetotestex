import React, { useCallback, useContext, useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  Paper,
  TextField,
  Typography,
} from "@material-ui/core";
import { Add, FileCopy, SettingsEthernet } from "@material-ui/icons";
import { toast } from "react-toastify";
import api from "../../services/api";
import { getBackendUrl } from "../../config";
import { AuthContext } from "../../context/Auth/AuthContext";
import { MCP_SCOPE_LABELS as labels } from "../../constants/mcpScopes";

const empty = () => ({
  name: "",
  scopes: ["crm.read", "tasks.read"],
  origins: [],
  active: true,
});
const endpoint = (id) =>
  `${(getBackendUrl() || "").replace(/\/$/, "")}/mcp/${id}`;
const fail = (err) =>
  toast.error(
    err.response?.data?.error || "Não foi possível concluir a operação MCP."
  );
const copy = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copiado.");
  } catch {
    toast.info("Selecione e copie o texto do campo.");
  }
};

export default function CompanyMcpSettings() {
  const { user } = useContext(AuthContext);
  const [connections, setConnections] = useState([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null),
    [credential, setCredential] = useState(null),
    [confirm, setConfirm] = useState(null),
    [history, setHistory] = useState(null),
    [clients, setClients] = useState(null),
    [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/company-mcp");
      setConnections(data.connections);
    } catch (err) {
      setError(
        err.response?.data?.error || "Falha ao carregar integrações MCP."
      );
    } finally {
      setLoading(false);
    }
  }, [user.companyId]);
  useEffect(() => {
    load();
  }, [load]);
  const save = async () => {
    setBusy(true);
    const body = {
      name: draft.name,
      scopes: draft.scopes,
      origins: draft.origins.map((o) => o.trim()).filter(Boolean),
      active: draft.active,
    };
    try {
      if (draft.id) await api.put(`/company-mcp/${draft.id}`, body);
      else {
        const { data } = await api.post("/company-mcp", body);
        setCredential({ ...data, endpoint: endpoint(data.id) });
      }
      setDraft(null);
      await load();
      toast.success("Integração salva.");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const action = async () => {
    setBusy(true);
    try {
      if (confirm.type === "rotate") {
        const { data } = await api.post(`/company-mcp/${confirm.id}/rotate`);
        setCredential({ ...data, endpoint: endpoint(confirm.id) });
      } else if (confirm.type === "delete") {
        await api.delete(`/company-mcp/${confirm.id}/permanent`);
      } else await api.delete(`/company-mcp/${confirm.id}`);
      toast.success(
        confirm.type === "delete" ? "Integração excluída." : "Acesso anterior revogado."
      );
      setConfirm(null);
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const showHistory = async (c) => {
    setBusy(true);
    try {
      const { data } = await api.get(`/company-mcp/${c.id}/calls`);
      setHistory({ name: c.name, calls: data });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const showClients = async (c) => {
    setBusy(true);
    try {
      const { data } = await api.get(`/company-mcp/${c.id}/clients`);
      setClients({ id: c.id, name: c.name, items: data });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  const revokeClient = async (id) => {
    setBusy(true);
    try {
      await api.delete(`/company-mcp/${clients.id}/clients/${id}`);
      setClients((previous) => ({
        ...previous,
        items: previous.items.filter((item) => item.id !== id),
      }));
      toast.success("Cliente OAuth revogado.");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <Paper variant="outlined" style={{ padding: 24, marginBottom: 20 }}>
        <Typography variant="h6">
          <SettingsEthernet
            style={{ verticalAlign: "middle", marginRight: 8 }}
          />
          MCP · IA externa
        </Typography>
        <Typography color="textSecondary" style={{ margin: "8px 0 16px" }}>
          Conecte uma IA aos módulos da empresa #{user.companyId}. Cada
          integração tem permissões próprias. A visão global exige o escopo
          exclusivo de Superadmin.
        </Typography>
        <Typography variant="body2" style={{ marginBottom: 16 }}>
          Para ChatGPT e clientes OAuth, informe a URL MCP e aprove o acesso no
          WA Painel. Clientes com cabeçalhos personalizados também podem usar o
          token Bearer. As alterações podem acionar as automações já
          configuradas no CRM.
        </Typography>
        <Button
          variant="contained"
          color="primary"
          startIcon={<Add />}
          disabled={loading || busy || !!error}
          onClick={() => setDraft(empty())}
        >
          Nova integração MCP
        </Button>
      </Paper>
      {loading && <CircularProgress aria-label="Carregando integrações" />}
      {error && (
        <Paper style={{ padding: 20 }}>
          <Typography color="error">{error}</Typography>
          <Button onClick={load}>Tentar novamente</Button>
        </Paper>
      )}
      {!loading && !error && !connections.length && (
        <Paper variant="outlined" style={{ padding: 24 }}>
          <Typography>Nenhuma IA externa conectada.</Typography>
          <Typography color="textSecondary">
            Crie uma integração com permissões de consulta e amplie o acesso
            quando necessário.
          </Typography>
        </Paper>
      )}
      <Grid container spacing={2}>
        {!loading &&
          !error &&
          connections.map((c) => (
            <Grid item xs={12} key={c.id}>
              <Paper variant="outlined" style={{ padding: 20 }}>
                <Typography variant="h6">
                  {c.name}{" "}
                  <Chip
                    size="small"
                    label={c.active ? "Habilitada" : "Desabilitada"}
                    color={c.active ? "primary" : "default"}
                  />
                </Typography>
                <Typography
                  variant="body2"
                  color="textSecondary"
                  style={{ margin: "8px 0" }}
                >
                  {c.scopes.map((s) => labels[s]).join(" · ") ||
                    "Sem permissões"}
                </Typography>
                <TextField
                  id={`mcp-url-${c.id}`}
                  fullWidth
                  size="small"
                  variant="outlined"
                  label="URL MCP desta integração"
                  value={endpoint(c.id)}
                  InputProps={{ readOnly: true }}
                />
                <Typography
                  variant="caption"
                  component="p"
                  style={{ marginTop: 8 }}
                >
                  Último uso:{" "}
                  {c.last_used_at
                    ? new Date(c.last_used_at).toLocaleString("pt-BR")
                    : "Nunca"}
                  . Credencial mais recente:{" "}
                  {c.expires_at
                    ? `expira em ${new Date(c.expires_at).toLocaleDateString(
                        "pt-BR"
                      )}`
                    : "revogada"}
                  .
                </Typography>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: 12,
                  }}
                >
                  <Button
                    size="small"
                    startIcon={<FileCopy />}
                    onClick={() => copy(endpoint(c.id))}
                  >
                    Copiar URL
                  </Button>
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => setDraft({ ...c })}
                  >
                    Permissões e estado
                  </Button>
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => showHistory(c)}
                  >
                    Execuções
                  </Button>
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => showClients(c)}
                  >
                    Clientes OAuth
                  </Button>
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => setConfirm({ id: c.id, type: "rotate" })}
                  >
                    Gerar novo token
                  </Button>
                  <Button
                    size="small"
                    color="secondary"
                    disabled={busy}
                    onClick={() => setConfirm({ id: c.id, type: "revoke" })}
                  >
                    Revogar acesso
                  </Button>
                  <Button
                    size="small"
                    color="secondary"
                    disabled={busy || (c.scopes.includes("superadmin.read") && !user.super)}
                    onClick={() => setConfirm({ id: c.id, name: c.name, type: "delete" })}
                  >
                    Excluir integração
                  </Button>
                </div>
              </Paper>
            </Grid>
          ))}
      </Grid>
      <Dialog
        open={!!draft}
        onClose={() => !busy && setDraft(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {draft?.id ? "Configurar integração MCP" : "Nova integração MCP"}
        </DialogTitle>
        <DialogContent>
          {draft && (
            <>
              <Typography variant="body2" color="textSecondary">
                Empresa #{user.companyId} · Operações atribuídas ao
                administrador que criou a integração; OAuth usa o administrador
                que aprova o acesso.
              </Typography>
              <TextField
                id="mcp-connection-name"
                autoFocus
                margin="normal"
                fullWidth
                label="Nome da integração"
                value={draft.name}
                inputProps={{ maxLength: 100 }}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
              <Typography variant="subtitle2">
                Permissões concedidas à IA
              </Typography>
              <Button
                size="small"
                onClick={() =>
                  setDraft({
                    ...draft,
                    scopes: Object.keys(labels).filter(
                      (s) => s !== "superadmin.read"
                    ),
                  })
                }
              >
                Liberar todas as ferramentas da empresa
              </Button>
              <Button
                size="small"
                onClick={() =>
                  setDraft({ ...draft, scopes: ["crm.read", "tasks.read"] })
                }
              >
                Somente consultas básicas
              </Button>
              <Typography variant="body2" color="textSecondary">
                Novas permissões exigem gerar novo token ou reconectar e
                autorizar novamente o cliente OAuth. A liberação completa não
                inclui consultas globais do Superadmin.
              </Typography>
              {Object.entries(labels)
                .filter(([scope]) => scope !== "superadmin.read" || user.super)
                .map(([scope, label]) => (
                  <FormControlLabel
                    key={scope}
                    style={{ display: "flex" }}
                    control={
                      <Checkbox
                        checked={draft.scopes.includes(scope)}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            scopes: e.target.checked
                              ? [...draft.scopes, scope]
                              : draft.scopes.filter((s) => s !== scope),
                          })
                        }
                      />
                    }
                    label={label}
                  />
                ))}
              {draft.scopes.includes("superadmin.read") && (
                <Typography color="error" role="alert">
                  Esta permissão permite CONSULTAS GLOBAIS a empresas,
                  assinaturas e métricas. Somente um Superadmin verificado pode
                  conceder e usar esse acesso.
                </Typography>
              )}
              {draft.scopes.some((s) => s.endsWith(".write")) && (
                <Typography variant="body2" color="error">
                  A IA poderá alterar registros. Configure o cliente externo
                  para pedir confirmação antes das alterações.
                </Typography>
              )}
              <TextField
                id="mcp-allowed-origins"
                margin="normal"
                fullWidth
                multiline
                minRows={3}
                label="Origens autorizadas (navegador e OAuth)"
                helperText="Uma origem HTTPS por linha, sem caminho. Os callbacks oficiais do ChatGPT já são aceitos. Outros clientes OAuth precisam ter sua origem cadastrada."
                value={draft.origins.join("\n")}
                onChange={(e) =>
                  setDraft({ ...draft, origins: e.target.value.split("\n") })
                }
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={draft.active}
                    onChange={(e) =>
                      setDraft({ ...draft, active: e.target.checked })
                    }
                  />
                }
                label="Integração habilitada"
              />
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setDraft(null)}>
            Cancelar
          </Button>
          <Button
            color="primary"
            variant="contained"
            disabled={busy || !draft?.name.trim() || !draft?.scopes.length}
            onClick={save}
          >
            {busy ? "Salvando…" : "Salvar"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!credential}
        onClose={() => setCredential(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Credencial criada · copie agora</DialogTitle>
        <DialogContent>
          {credential && (
            <>
              <Typography variant="body2">
                O token aparece somente nesta tela. Ele não será exibido
                novamente. Validade:{" "}
                {new Date(credential.expiresAt).toLocaleDateString("pt-BR")}.
              </Typography>
              <TextField
                id="mcp-new-url"
                margin="normal"
                fullWidth
                label="URL MCP"
                value={credential.endpoint}
                InputProps={{ readOnly: true }}
              />
              <TextField
                id="mcp-new-credential"
                margin="normal"
                fullWidth
                label="Authorization (cliente com cabeçalhos)"
                value={`Bearer ${credential.token}`}
                InputProps={{ readOnly: true }}
              />
              <Button
                startIcon={<FileCopy />}
                onClick={() => copy(`Bearer ${credential.token}`)}
              >
                Copiar credencial
              </Button>
              <Typography
                variant="body2"
                color="textSecondary"
                style={{ marginTop: 12 }}
              >
                Transporte: Streamable HTTP. No ChatGPT, selecione OAuth; a
                autorização ocorrerá com seu login, sem colar este token.
              </Typography>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCredential(null)}>
            Já copiei · fechar
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!confirm} onClose={() => !busy && setConfirm(null)}>
        <DialogTitle>
          {confirm?.type === "delete" ? "Excluir integração MCP?" : "Revogar as credenciais anteriores?"}
        </DialogTitle>
        <DialogContent>
          <Typography>
            {confirm?.type === "delete" ? (
              <>
                A integração “{confirm.name}” será excluída definitivamente, incluindo
                tokens, clientes OAuth, autorizações e histórico de execuções.
                Os dados do CRM e as mensagens serão preservados. Para conectar
                novamente, crie outra integração e autorize a nova URL.
              </>
            ) : (
              <>
                Todos os tokens e acessos OAuth desta integração serão invalidados.{" "}
                {confirm?.type === "rotate"
                  ? "Você receberá um novo token; clientes OAuth precisarão autorizar novamente."
                  : "A integração será desabilitada."}
              </>
            )}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setConfirm(null)}>
            Cancelar
          </Button>
          <Button color="secondary" disabled={busy} onClick={action}>
            {confirm?.type === "delete" ? "Excluir definitivamente" : "Confirmar revogação"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!history}
        onClose={() => setHistory(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Execuções · {history?.name}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="textSecondary">
            Últimas 50 execuções. Argumentos, conteúdos e segredos não são
            exibidos. Falhas de escrita exigem conferir o registro antes de
            repetir.
          </Typography>
          {!history?.calls.length && (
            <Typography style={{ marginTop: 16 }}>
              Nenhuma execução registrada.
            </Typography>
          )}
          {history?.calls.map((c) => (
            <Paper
              key={c.id}
              variant="outlined"
              style={{ padding: 12, marginTop: 10 }}
            >
              <Typography>
                {c.tool} · {c.status}
              </Typography>
              <Typography variant="caption">
                {new Date(c.created_at).toLocaleString("pt-BR")}
                {c.actor_id ? ` · Administrador #${c.actor_id}` : ""}
                {c.request_key ? ` · Operação ${c.request_key}` : ""}
              </Typography>
            </Paper>
          ))}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setHistory(null)}>Fechar</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!clients}
        onClose={() => !busy && setClients(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Clientes OAuth · {clients?.name}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            Revogar remove o registro do cliente e seus tokens. Para conectar
            novamente, registre o cliente no aplicativo externo.
          </Typography>
          {!clients?.items.length && (
            <Typography>Nenhum cliente registrado.</Typography>
          )}
          {clients?.items.map((c) => (
            <Paper
              key={c.id}
              variant="outlined"
              style={{ padding: 12, marginTop: 10 }}
            >
              <Typography>{c.name}</Typography>
              {c.redirects.map((url) => (
                <Typography
                  key={url}
                  variant="caption"
                  component="p"
                  style={{ overflowWrap: "anywhere" }}
                >
                  {url}
                </Typography>
              ))}
              <Button
                disabled={busy}
                color="secondary"
                onClick={() => revokeClient(c.id)}
              >
                Revogar cliente e tokens
              </Button>
            </Paper>
          ))}
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setClients(null)}>
            Fechar
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
