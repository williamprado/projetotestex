import React, { useEffect, useRef, useState } from "react";
import { getBackendUrl } from "../../config";
import { supportAccent } from "../../components/InternalSupport/supportTheme";
import "./support-widget.css";

export default function SupportWidget({ match }) {
  const publicId = match.params.publicId;
  const params = new URLSearchParams(window.location.search);
  const parentOrigin = params.get("origin") || window.location.origin;
  const internal = params.get("internal") === "1";
  const key = `wa-support:${publicId}:${parentOrigin}`;
  const [token, setToken] = useState(() => {
    try {
      return internal ? "" : sessionStorage.getItem(key) || "";
    } catch (_) {
      return "";
    }
  });
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [messages, setMessages] = useState([]);
  const [config, setConfig] = useState({
    name: "Suporte",
    welcomeMessage: "Como podemos ajudar?",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const pending = useRef(null);
  const [tab, setTab] = useState("home");
  const [retryVersion, setRetryVersion] = useState(0);
  const transcript = useRef(null);

  const base = `${String(getBackendUrl() || "").replace(
    /\/$/,
    ""
  )}/support-widget/${encodeURIComponent(publicId)}`;
  const request = async (path, options = {}, credential = token) => {
    if (!internal && window.parent !== window) {
      let actualOrigin = "";
      try {
        actualOrigin = new URL(document.referrer).origin;
      } catch (_) {}
      if (actualOrigin !== parentOrigin)
        throw new Error("Origem do widget não autorizada.");
    }
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    let response;
    try { response = await fetch(
      `${base}${path}?origin=${encodeURIComponent(parentOrigin)}`,
      {
        ...options,
        signal: controller.signal,
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
        },
      }
    ); } finally { clearTimeout(deadline); }
    if (!response.ok) {
      const err = new Error("Não foi possível concluir. Tente novamente.");
      err.status = response.status;
      throw err;
    }
    return response.json();
  };
  useEffect(() => {
    let active = true;
    if (!internal)
      request("/config", {}, "")
        .then((data) => active && setConfig(data))
        .catch(() => active && setError("Canal indisponível neste site."));
    const receive = (event) => {
      if (
        !internal ||
        event.source !== window.parent ||
        event.origin !== parentOrigin ||
        event.data?.type !== "wa-support-session" ||
        typeof event.data.token !== "string"
      )
        return;
      setToken(event.data.token);
      if (event.data.channel)
        setConfig({
          name: String(event.data.channel.name || "Suporte"),
          welcomeMessage: String(event.data.channel.welcomeMessage || ""),
          widgetConfig: event.data.channel.widgetConfig || {},
        });
      setError("");
    };
    window.addEventListener("message", receive);
    if (internal && window.parent !== window)
      window.parent.postMessage({ type: "wa-support-ready" }, parentOrigin);
    return () => {
      active = false;
      window.removeEventListener("message", receive);
    };
    // Public ID and embed origin define this isolated frame's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publicId, parentOrigin, internal, retryVersion]);
  useEffect(() => {
    if (!token) return undefined;
    let stopped = false,
      timer,
      delay = 2500;
    const poll = async () => {
      try {
        const data = await request("/messages");
        if (!stopped) {
          setMessages(data.messages || data);
          setError("");
          delay = 2500;
        }
      } catch (err) {
        if (!stopped) {
          setError("Conexão interrompida. Tentando reconectar…");
          delay = Math.min(delay * 2, 30000);
          if (err.status === 401 || err.status === 403 || err.status === 404) {
            setToken("");
            try {
              sessionStorage.removeItem(key);
            } catch (_) {}
            if (internal)
              window.parent.postMessage(
                { type: "wa-support-expired" },
                parentOrigin
              );
            return;
          }
        }
      }
      if (!stopped) timer = setTimeout(poll, delay);
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, publicId, parentOrigin, retryVersion]);
  useEffect(() => {
    if (transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages.length, tab]);
  const start = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await request(
        "/sessions",
        { method: "POST", body: JSON.stringify({ name }) },
        ""
      );
      setToken(data.token);
      try {
        sessionStorage.setItem(key, data.token);
      } catch (_) {}
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const send = async (e) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    if (!pending.current || pending.current.body !== body)
      pending.current = {
        body,
        clientId: window.crypto?.randomUUID
          ? window.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    try {
      const result = await request("/messages", {
        method: "POST",
        body: JSON.stringify(pending.current),
      });
      if (result.handoff)
        setStatus("Solicitação enviada. Aguarde um atendente.");
      pending.current = null;
      setBody("");
      const data = await request("/messages");
      setMessages(data.messages || data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const handoff = async () => {
    setBusy(true);
    try {
      await request("/handoff", { method: "POST", body: "{}" });
      setStatus("Solicitação enviada. Aguarde um atendente.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const widget = config.widgetConfig || {};
  const accentColor = supportAccent(widget.accentColor);
  const hasConfiguredAccent = typeof widget.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(widget.accentColor);
  useEffect(() => {
    if (hasConfiguredAccent && window.parent !== window)
      window.parent.postMessage({ type: "wa-support-theme", accentColor }, parentOrigin);
  }, [accentColor, hasConfiguredAccent, parentOrigin]);
  const safeLink = (value) => {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && !u.username && !u.password
        ? u.href
        : null;
    } catch (_) {
      return null;
    }
  };
  const actions =
    Array.isArray(widget.quickActions) && widget.quickActions.length
      ? widget.quickActions.slice(0, 3)
      : [
          {
            id: "question",
            label: "Faça uma pergunta",
            description: "Estamos aqui para ajudar.",
          },
          {
            id: "bug",
            label: "Reportar um problema",
            description: "Conte o que aconteceu para nossa equipe.",
          },
          {
            id: "feature",
            label: "Sugerir uma melhoria",
            description: "Compartilhe sua ideia com a gente.",
          },
        ];
  return (
    <section
      className="wa-support-widget"
      style={{
        "--support-accent": accentColor,
      }}
    >
      <header className="wa-support-header">
        <strong>{config.name || "Suporte"}</strong>
        {window.parent !== window && (
          <button
            type="button"
            aria-label="Fechar suporte"
            onClick={() =>
              window.parent.postMessage(
                { type: "wa-support-close" },
                parentOrigin
              )
            }
          >
            ×
          </button>
        )}
        <h1>{widget.title || "Olá! Como podemos ajudar?"}</h1>
        <p>{widget.subtitle || config.welcomeMessage}</p>
      </header>
      {error && (
        <p className="wa-support-notice" role="alert">
          {error}{" "}<button type="button" onClick={() => setRetryVersion(v => v + 1)}>Tentar novamente</button>
        </p>
      )}
      {status && (
        <p className="wa-support-notice" role="status">
          {status}
        </p>
      )}
      <div className="wa-support-content">
        {tab === "home" && (
          <div className="wa-support-home">
            {(widget.announcements || []).slice(0, 4).map((item, i) => (
              <article className="wa-support-card" key={i}>
                <strong>{item.title}</strong>
                <p>{item.text}</p>
                {safeLink(item.url) && (
                  <a
                    href={safeLink(item.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Saiba mais ↗
                  </a>
                )}
              </article>
            ))}
            {actions.map((action, i) => (
              <button
                type="button"
                className="wa-support-card wa-support-action"
                key={action.id}
                onClick={() => {
                  setBody(action.id === "question" ? "" : `${action.label}: `);
                  setTab("messages");
                }}
              >
                <span>
                  <strong>{action.label}</strong>
                  <span>{action.description}</span>
                </span>
                <span aria-hidden="true">{["↗", "⚑", "✧"][i]}</span>
              </button>
            ))}
            {safeLink(widget.helpUrl) && (
              <a
                href={safeLink(widget.helpUrl)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Acessar a central de ajuda ↗
              </a>
            )}
          </div>
        )}
        {tab === "help" && (
          <div className="wa-support-home">
            <h2>Central de ajuda</h2>
            <p>Encontre orientações ou converse com o suporte.</p>
            {safeLink(widget.helpUrl) && (
              <a
                className="wa-support-card"
                href={safeLink(widget.helpUrl)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Consultar artigos e tutoriais ↗
              </a>
            )}
            <button
              className="wa-support-primary"
              onClick={() => setTab("messages")}
            >
              Falar com o suporte
            </button>
          </div>
        )}
        {tab === "messages" &&
          (!token ? (
            internal ? (
              <div className="wa-support-home" role="status">
                Conectando ao suporte…
              </div>
            ) : (
              <form onSubmit={start} className="wa-support-home">
                <h2>Vamos conversar</h2>
                <p>Como podemos chamar você?</p>
                <label>
                  Seu nome
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                  />
                </label>
                <button className="wa-support-primary" disabled={busy}>
                  Iniciar conversa
                </button>
              </form>
            )
          ) : (
            <div className="wa-support-conversation">
              <div
                ref={transcript}
                className="wa-support-transcript"
                role="log"
                aria-live="polite"
              >
                {!messages.length && (
                  <p>Envie sua mensagem para iniciar o atendimento.</p>
                )}
                {messages.map((message) => (
                  <div
                    className={`wa-support-bubble ${
                      message.fromMe ? "is-team" : "is-visitor"
                    }`}
                    key={message.id}
                  >
                    <small>{message.fromMe ? "Suporte" : "Você"}</small>
                    <div>{message.body}</div>
                  </div>
                ))}
              </div>
              <button
                className="wa-support-human"
                disabled={busy}
                onClick={handoff}
              >
                Falar com um atendente
              </button>
              <form className="wa-support-composer" onSubmit={send}>
                <textarea
                  aria-label="Mensagem"
                  placeholder="Escreva sua mensagem…"
                  required
                  maxLength={4000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
                <button
                  className="wa-support-primary"
                  disabled={busy || !body.trim()}
                >
                  Enviar
                </button>
              </form>
            </div>
          ))}
      </div>
      <nav className="wa-support-tabs" aria-label="Navegação do suporte">
        {[
          ["home", "⌂", "Início"],
          ["messages", "☏", "Mensagens"],
          ["help", "?", "Ajuda"],
        ].map(([id, icon, label]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            <span aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
      </nav>
    </section>
  );
}
