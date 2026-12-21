import React, { useContext, useEffect, useState } from "react";
import { Button, CircularProgress, Paper, Typography } from "@material-ui/core";
import { AuthContext } from "../../context/Auth/AuthContext";
import api from "../../services/api";
import { MCP_SCOPE_LABELS } from "../../constants/mcpScopes";

export default function McpAuthorize() {
  const { isAuth, loading, user } = useContext(AuthContext);
  const id = new URLSearchParams(window.location.search).get("request") || "";
  const [request, setRequest] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let mounted = true;
    if (!isAuth || loading) return undefined;
    setBusy(true);
    api
      .get(`/company-mcp-authorizations/${id}`)
      .then(({ data }) => {
        if (mounted) setRequest(data);
      })
      .catch((err) => {
        if (mounted)
          setError(
            err.response?.data?.error ||
              "Não foi possível carregar esta autorização."
          );
      })
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
    };
  }, [isAuth, loading, id, user?.companyId]);
  const decide = async (approve) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/company-mcp-authorizations/${id}`, {
        approve,
      });
      window.location.assign(data.redirect);
    } catch (err) {
      setError(
        err.response?.data?.error || "Não foi possível concluir a autorização."
      );
      setBusy(false);
    }
  };
  return (
    <main
      style={{
        minHeight: "100vh",
        padding: 20,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Paper
        variant="outlined"
        style={{ padding: 28, maxWidth: 560, width: "100%" }}
      >
        <Typography variant="h5" component="h1">
          Autorizar IA externa
        </Typography>
        {(loading || busy) && (
          <CircularProgress
            aria-label="Carregando autorização"
            style={{ margin: 16 }}
          />
        )}
        {!loading && !isAuth && (
          <>
            <Typography style={{ margin: "16px 0" }}>
              Entre como administrador da empresa para revisar o acesso. O login
              abre em outra aba; depois volte a esta tela.
            </Typography>
            <Button
              component="a"
              href="/login"
              target="_blank"
              rel="noopener noreferrer"
              color="primary"
              variant="contained"
            >
              Entrar no WA Painel
            </Button>
            <Button onClick={() => window.location.reload()}>
              Já entrei · continuar
            </Button>
          </>
        )}
        {error && (
          <Typography color="error" role="alert" style={{ marginTop: 16 }}>
            {error}
          </Typography>
        )}
        {request && (
          <>
            <Typography style={{ marginTop: 16 }}>
              Empresa #{user.companyId} · Integração {request.name}
            </Typography>
            <Typography style={{ marginTop: 12 }}>
              Cliente: <strong>{request.client_name}</strong>
            </Typography>
            <Typography variant="body2" color="textSecondary">
              O nome é informado pelo cliente. Confira o destino antes de
              autorizar:
            </Typography>
            <Typography style={{ overflowWrap: "anywhere", margin: "12px 0" }}>
              {request.redirect_uri}
            </Typography>
            <Typography variant="subtitle2">Permissões solicitadas</Typography>
            <ul>
              {request.scopes.map((scope) => (
                <li key={scope}>
                  <span>{scope}</span> · {MCP_SCOPE_LABELS[scope] || scope}
                </li>
              ))}
            </ul>
            <Typography variant="body2">
              As operações serão atribuídas a você e limitadas à sua empresa,
              exceto consultas globais explicitamente autorizadas com
              superadmin.read. Não autorize solicitações que você não iniciou.
              Permissões de escrita permitem alterações e automações do CRM.
            </Typography>
            {request.scopes.includes("superadmin.read") && (
              <Typography color="error" role="alert">
                ACESSO GLOBAL DE LEITURA: este cliente poderá consultar
                empresas, assinaturas e métricas operacionais. Autorize somente
                se desejar essa visão global.
              </Typography>
            )}
            <div
              style={{
                display: "flex",
                gap: 12,
                flexWrap: "wrap",
                marginTop: 24,
              }}
            >
              <Button disabled={busy} onClick={() => decide(false)}>
                Recusar
              </Button>
              <Button
                disabled={
                  busy ||
                  !!error ||
                  (request.scopes.includes("superadmin.read") && !user.super)
                }
                color="primary"
                variant="contained"
                onClick={() => decide(true)}
              >
                Autorizar acesso
              </Button>
            </div>
          </>
        )}
      </Paper>
    </main>
  );
}
