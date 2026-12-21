import React, { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import api from "../../services/api";
import { getBackendUrl } from "../../config";
import { useSupportWidgetVisibility } from "../../context/SupportWidgetContext";
import useSupportPosition from "./useSupportPosition";
import { launcherChannel, supportAccent, supportForeground } from "./supportTheme";
import "./support-launcher.css";
import { AuthContext } from "../../context/Auth/AuthContext";

// Kept outside the route switch so navigation preserves an ongoing conversation.
export default function InternalSupport() {
  const { loading, isAuth, user } = useContext(AuthContext);
  const { pathname } = useLocation();
  const pageEnabled = useSupportWidgetVisibility();
  const hidden = !pageEnabled || pathname.startsWith("/support-widget/");
  const authenticated = Boolean(isAuth && user?.id);
  const publicPage = pathname === "/" || /^\/(vendas|vsl|suporte|login|cadastro|mobile-login|bem-vindo|forgetpsw|solucoes|docs|termos-de-servico|politica-de-uso|politica-de-privacidade|checkout|public\/checkout|propostas\/public|hub-conectado|mcp\/authorize)(\/|$)/.test(pathname);
  const waitForAuth = loading && !publicPage;
  const scope = `${
    authenticated ? `${user.companyId}:${user.id}` : "public"
  }`;
  return (
    <SupportLauncher key={scope} {...{ loading: waitForAuth, authenticated, hidden, scope }} />
  );
}

function SupportLauncher({ loading, authenticated, hidden, scope = "public" }) {
  const [channels, setChannels] = useState([]);
  const [session, setSession] = useState(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const frame = useRef(null);
  const alive = useRef(true);
  const requestVersion = useRef(0);
  const renewals = useRef(0);
  const activeChannel = useMemo(() => launcherChannel(channels, session), [channels, session]);
  const accent = supportAccent(activeChannel.widgetConfig?.accentColor);
  const foreground = supportForeground(accent);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      requestVersion.current++;
    };
  }, []);
  useEffect(() => {
    if (loading || hidden) return undefined;
    let active = true;
    let pending = false;
    let refreshQueued = false;
    const refresh = async () => {
      if (!active) return;
      if (pending) {
        refreshQueued = true;
        return;
      }
      pending = true;
      const controller = new AbortController();
      const deadline = setTimeout(() => controller.abort(), 15000);
      try {
        let data;
        if (authenticated)
          ({ data } = await api.get("/support-channels/available", { timeout: 15000 }));
        else {
          const response = await fetch(
            `${String(getBackendUrl() || "").replace(
              /\/$/,
              ""
            )}/support-widget/default?origin=${encodeURIComponent(
              window.location.origin
            )}`,
            { credentials: "omit", signal: controller.signal }
          );
          if (!response.ok) throw new Error("Unavailable");
          data = await response.json();
        }
        if (active) { setChannels(Array.isArray(data) ? data : []); setError(""); }
      } catch (_) {
        if (active) setError("Não foi possível conectar ao suporte. Tente novamente.");
      } finally {
        clearTimeout(deadline);
        pending = false;
        if (active && refreshQueued) {
          refreshQueued = false;
          refresh();
        }
      }
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("wa-support-channels-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("wa-support-channels-changed", refresh);
    };
  }, [loading, authenticated, hidden]);
  useEffect(() => {
    if (session?.publicId && !channels.some(channel => channel.publicId === session.publicId)) {
      requestVersion.current++;
      renewals.current = 0;
      setSession(null);
      setOpen(false);
      setBusy(false);
    }
  }, [channels, session?.publicId]);
  useEffect(() => {
    if (session?.token && frame.current?.contentWindow) {
      frame.current.contentWindow.postMessage(
        {
          type: "wa-support-session",
          token: session.token,
          channel: activeChannel,
        },
        window.location.origin
      );
    }
  }, [session, activeChannel]);
  useEffect(() => {
    const receive = (event) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== frame.current?.contentWindow
      )
        return;
      if (event.data?.type === "wa-support-ready" && session?.token)
        frame.current.contentWindow.postMessage(
          {
            type: "wa-support-session",
            token: session.token,
            channel: activeChannel,
          },
          window.location.origin
        );
      if (event.data?.type === "wa-support-close") setOpen(false);
      if (event.data?.type === "wa-support-expired") {
        if (renewals.current < 2 && channels[0] && !busy) {
          renewals.current++;
          start(channels[0]);
        } else {
          setSession(null);
          setError("Sua sessão de suporte expirou. Reconecte para continuar.");
        }
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [session, channels, busy, activeChannel]);
  const start = async (channel) => {
    const version = ++requestVersion.current;
    setBusy(true);
    setError("");
    if (!session) setSession({ publicId: channel.publicId });
    try {
      const data = authenticated
        ? (await api.post(`/support-channels/${channel.id}/internal-session`, {}, { timeout: 15000 }))
            .data
        : { publicId: channel.publicId };
      if (alive.current && version === requestVersion.current) setSession(data);
    } catch (_) {
      if (alive.current && version === requestVersion.current) {
        setSession(null);
        setError("Não foi possível iniciar o suporte.");
      }
    } finally {
      if (alive.current && version === requestVersion.current) setBusy(false);
    }
  };

  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const resize = () => setViewport({ width: window.visualViewport?.width || window.innerWidth, height: window.visualViewport?.height || window.innerHeight });
    window.addEventListener("resize", resize); window.visualViewport?.addEventListener("resize", resize); resize();
    return () => { window.removeEventListener("resize", resize); window.visualViewport?.removeEventListener("resize", resize); };
  }, []);
  const isMobile = viewport.width <= 600;

  // Bolha do suporte: nasce no meio da altura da tela (no rodapé ela cobria a
  // barra do webphone e o chat do Kanban) e pode ser arrastada para cima ou para
  // baixo. A altura escolhida fica gravada por empresa/usuário.
  const BUBBLE_DEFAULT_RATIO = 0.45;
  const BUBBLE_HEIGHT = 48;
  const bubbleKey = `wa-support-bubble-top:${scope}`;
  const clampBubbleTop = (value) => {
    const max = Math.max(8, viewport.height - BUBBLE_HEIGHT - 8);
    return Math.max(8, Math.min(value, max));
  };
  const defaultBubbleTop = () =>
    clampBubbleTop(Math.round(viewport.height * BUBBLE_DEFAULT_RATIO));
  const [bubbleTop, setBubbleTop] = useState(() => {
    try {
      const raw = localStorage.getItem(bubbleKey);
      const saved = raw === null ? NaN : Number(raw);
      if (Number.isFinite(saved) && saved >= 0) return clampBubbleTop(saved);
    } catch (_) {}
    return defaultBubbleTop();
  });
  const persistBubbleTop = (value) => {
    try {
      localStorage.setItem(bubbleKey, String(value));
    } catch (_) {}
  };
  useEffect(() => {
    const keepInView = () =>
      setBubbleTop((top) =>
        Math.max(8, Math.min(top, Math.max(8, window.innerHeight - BUBBLE_HEIGHT - 8)))
      );
    window.addEventListener("resize", keepInView);
    return () => window.removeEventListener("resize", keepInView);
  }, []);
  // O arraste só captura o ponteiro depois de 5px de movimento; assim um clique
  // curto continua abrindo/recolhendo o suporte normalmente.
  const bubbleDrag = useRef(null);
  const bubbleHandlers = {
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      bubbleDrag.current = {
        id: event.pointerId,
        y: event.clientY,
        startTop: bubbleTop,
        captured: false,
      };
    },
    onPointerMove: (event) => {
      const drag = bubbleDrag.current;
      if (!drag || drag.id !== event.pointerId) return;
      const dy = event.clientY - drag.y;
      if (!drag.captured) {
        if (Math.abs(dy) < 5) return;
        drag.captured = true;
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
      drag.currentTop = clampBubbleTop(drag.startTop + dy);
      setBubbleTop(drag.currentTop);
    },
    onPointerUp: (event) => {
      const drag = bubbleDrag.current;
      if (!drag || drag.id !== event.pointerId) return;
      bubbleDrag.current = null;
      // Só grava ao soltar: durante o arraste o estado muda a cada movimento.
      if (drag.captured) persistBubbleTop(drag.currentTop ?? bubbleTop);
    },
    onPointerCancel: () => {
      bubbleDrag.current = null;
    },
  };
  const bubbleStyle = { right: 0, top: bubbleTop, bottom: "auto" };

  // Mobile retractable state
  const [retracted, setRetracted] = useState(() => {
    try {
      const saved = localStorage.getItem("wa-support-mobile-retracted");
      return saved !== null ? saved === "true" : true;
    } catch (_) {
      return true;
    }
  });

  // Web/Desktop retractable state (separate from mobile)
  const [webRetracted, setWebRetracted] = useState(() => {
    try {
      const saved = localStorage.getItem("wa-support-web-retracted");
      return saved !== null ? saved === "true" : true;
    } catch (_) {
      return true;
    }
  });

  const handleToggleRetract = (e) => {
    e?.stopPropagation?.();
    setRetracted(prev => {
      const next = !prev;
      try { localStorage.setItem("wa-support-mobile-retracted", String(next)); } catch (_) {}
      return next;
    });
  };

  const handleToggleWebRetract = (e) => {
    e?.stopPropagation?.();
    setWebRetracted(prev => {
      const next = !prev;
      try { localStorage.setItem("wa-support-web-retracted", String(next)); } catch (_) {}
      return next;
    });
  };

  const panelSize = { width: Math.max(1, Math.min(400, viewport.width - 16)), height: Math.max(1, Math.min(640, viewport.height - 24)) };
  const buttonSize = { width: Math.max(1, Math.min(120, viewport.width - 16)), height: Math.max(1, Math.min(48, viewport.height - 16)) };
  const buttonPosition = useSupportPosition(scope, "button", buttonSize);
  const panelPosition = useSupportPosition(scope, "panel", panelSize);
  const toggle = () => {
    if (!open && !session && channels.length) {
      renewals.current = 0;
      start(channels[0]);
    }
    setOpen((value) => !value);
  };
  if (hidden || loading || (!channels.length && !error)) return null;
  return (
    <div className="wa-support-launcher">
      {(open || session) && (
        <div
          role="region"
          aria-label="Atendimento de suporte"
          className="wa-support-panel"
          hidden={!open}
          style={
            isMobile
              ? {
                  position: "fixed",
                  left: "50%",
                  transform: "translateX(-50%)",
                  top: "calc(env(safe-area-inset-top, 0px) + 8px)",
                  display: open ? "flex" : "none",
                  flexDirection: "column",
                  width: "min(390px, calc(100vw - 16px))",
                  height: "calc(100dvh - 24px)",
                  maxHeight: "calc(100vh - 24px)",
                  background: "white",
                  color: "#111827",
                  boxShadow: "0 12px 40px rgba(0,0,0,0.35)",
                  borderRadius: 16,
                  overflow: "hidden",
                  zIndex: 1450,
                }
              : {
                  position: "fixed",
                  left: panelPosition.position.x,
                  top: panelPosition.position.y,
                  display: open ? "flex" : "none",
                  flexDirection: "column",
                  width: panelSize.width,
                  height: panelSize.height,
                  background: "white",
                  color: "#111827",
                  boxShadow: "0 8px 40px #0003",
                  borderRadius: 16,
                  overflow: "hidden",
                  marginBottom: 12,
                }
          }
        >
          <div className="wa-support-dragbar" style={{ background: accent, color: foreground }} {...panelPosition.handlers} tabIndex={0} role="toolbar" aria-label="Mover suporte com as setas">
            <span>Suporte · arraste para mover</span>
            <button data-no-drag type="button" style={{ color: foreground }} onClick={() => {
              panelPosition.reset();
              buttonPosition.reset();
              const nextTop = defaultBubbleTop();
              setBubbleTop(nextTop);
              persistBubbleTop(nextTop);
            }} aria-label="Restaurar posição do suporte">↺</button>
            <button data-no-drag type="button" style={{ color: foreground }} onClick={() => setOpen(false)} aria-label="Minimizar suporte">−</button>
          </div>
          {session ? (
            <iframe
              ref={frame}
              title="Suporte"
              style={{ width: "100%", flex: 1, minHeight: 0, border: 0 }}
              src={`/support-widget/${encodeURIComponent(session.publicId)}?${
                authenticated ? "internal=1&" : ""
              }origin=${encodeURIComponent(window.location.origin)}`}
            />
          ) : (
            <div style={{ padding: 20 }}>
              <h3>Como podemos ajudar?</h3>
              {error && <p role="alert">{error}</p>}
              {busy && <p role="status">Iniciando atendimento…</p>}
              {!busy && (
                <button
                  type="button"
                  onClick={() => {
                    renewals.current = 0;
                    if (channels[0]) start(channels[0]);
                    else window.dispatchEvent(new Event("wa-support-channels-changed"));
                  }}
                >
                  Reconectar ao suporte
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {isMobile ? (
        !open && (
          <div
            className={`wa-support-mobile-bubble ${retracted ? "retracted" : "expanded"}`}
            style={bubbleStyle}
            {...bubbleHandlers}
            title="Arraste para cima ou para baixo"
          >
            {retracted ? (
              <button
                type="button"
                className="wa-support-bubble-btn"
                style={{ background: accent, color: foreground }}
                onClick={handleToggleRetract}
                aria-label="Expandir suporte"
                title="Suporte"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
              </button>
            ) : (
              <div className="wa-support-expanded-pill" style={{ background: accent, color: foreground }}>
                <button
                  type="button"
                  className="wa-support-open-chat"
                  style={{ color: foreground }}
                  onClick={toggle}
                  aria-label="Abrir conversa de suporte"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                  </svg>
                  Suporte
                </button>
                <button
                  type="button"
                  className="wa-support-retract-btn"
                  style={{ color: foreground }}
                  onClick={handleToggleRetract}
                  aria-label="Retrair botão de suporte"
                  title="Retrair"
                >
                  ❯
                </button>
              </div>
            )}
          </div>
        )
      ) : (
        <>
          {!open && !webRetracted && (
            <div
              className="wa-support-web-bubble expanded"
              style={bubbleStyle}
              {...bubbleHandlers}
              title="Arraste para cima ou para baixo"
            >
              <div className="wa-support-expanded-pill" style={{ background: accent, color: foreground }}>
                <button
                  type="button"
                  className="wa-support-open-chat"
                  style={{ color: foreground }}
                  onClick={toggle}
                  aria-label="Abrir conversa de suporte"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                  </svg>
                  Suporte
                </button>
                <button
                  type="button"
                  className="wa-support-retract-btn"
                  style={{ color: foreground }}
                  onClick={handleToggleWebRetract}
                  aria-label="Retrair botão de suporte"
                  title="Retrair"
                >
                  ❯
                </button>
              </div>
            </div>
          )}
          {!open && webRetracted && (
            <div
              className="wa-support-web-bubble retracted"
              style={bubbleStyle}
              {...bubbleHandlers}
              title="Arraste para cima ou para baixo"
            >
              <button
                type="button"
                className="wa-support-bubble-btn"
                style={{ background: accent, color: foreground }}
                onClick={handleToggleWebRetract}
                aria-label="Expandir suporte"
                title="Suporte"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
