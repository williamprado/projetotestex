import { useState, useEffect, useReducer, useContext, useRef } from "react";
import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import useSafeApi from "../useSafeApi";
import { useSocket } from "../../context/SocketContext";

const reducer = (state, action) => {
  if (action.type === "LOAD_WHATSAPPS") {
    return [...action.payload];
  }

  if (action.type === "UPDATE_WHATSAPPS") {
    const whatsApp = action.payload;
    const whatsAppIndex = state.findIndex((s) => s.id === whatsApp.id);

    if (whatsAppIndex !== -1) {
      state[whatsAppIndex] = whatsApp;
      return [...state];
    } else {
      return [whatsApp, ...state];
    }
  }

  if (action.type === "UPDATE_SESSION") {
    const whatsApp = action.payload;
    const whatsAppIndex = state.findIndex((s) => s.id === whatsApp.id);

    if (whatsAppIndex !== -1) {
      state[whatsAppIndex] = {
        ...state[whatsAppIndex],
        status: whatsApp.status,
        updatedAt: whatsApp.updatedAt,
        qrcode: whatsApp.qrcode,
        retries: whatsApp.retries
      };
      return [...state];
    }
    return state;
  }

  if (action.type === "SYNC_WACALLS_STATUS") {
    const byId = new Map((action.payload || []).map((connection) => [String(connection.id), connection]));
    return state.map((whatsApp) => {
      const connection = byId.get(String(whatsApp.id));
      if (!connection || whatsApp.channel !== "whatsapp_wacalls") return whatsApp;
      return {
        ...whatsApp,
        status: connection.status || whatsApp.status,
        number: connection.number || whatsApp.number,
        wacallsSessionId: connection.sessionId || whatsApp.wacallsSessionId,
      };
    });
  }

  if (action.type === "DELETE_WHATSAPPS") {
    const whatsAppId = action.payload;
    return state.filter((s) => s.id !== whatsAppId);
  }

  if (action.type === "RESET") {
    return [];
  }
  return state;
};

const useWhatsApps = () => {
  const [whatsApps, dispatch] = useReducer(reducer, []);
  const { user, loading: authLoading, isAuth } = useContext(AuthContext);
  const { isReady, on } = useSocket();
  const isMounted = useRef(true);
  const hasWacalls = whatsApps.some((connection) => connection.channel === "whatsapp_wacalls");

  const { loading, error, request: fetchWhatsApps } = useSafeApi("/whatsapp/?session=0", {
    manual: true
  });

  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  useEffect(() => {
    if (authLoading || !isAuth) return;
    let active = true, pending = false, queued = false;
    const load = async () => {
      if (!active) return;
      if (pending) { queued = true; return; }
      pending = true;
      try {
        const data = await fetchWhatsApps();
        if (data && active && isMounted.current) dispatch({ type: "LOAD_WHATSAPPS", payload: data });
      } finally {
        pending = false;
        if (active && queued) { queued = false; load(); }
      }
    };
    load();
    window.addEventListener("wa-support-channels-changed", load);
    window.addEventListener("focus", load);
    const changed = () => window.dispatchEvent(new Event("wa-support-channels-changed"));
    const unsubscribe = isReady && user?.companyId ? on(`company-${user.companyId}-support-channel`, changed) : () => {};
    return () => { active = false; window.removeEventListener("wa-support-channels-changed", load); window.removeEventListener("focus", load); unsubscribe(); };
  }, [fetchWhatsApps, authLoading, isAuth, isReady, user?.companyId, on]);

  // Wacalls connection state is owned by AstraCalls, not the WhatsApp
  // transport workers. Refresh it on a light cadence so QR -> connected is
  // reflected in the shared channels list and downstream selectors.
  useEffect(() => {
    if (authLoading || !isAuth || !hasWacalls) return undefined;
    let cancelled = false;
    const syncWacalls = async () => {
      try {
        const { data } = await api.get("/call-providers/wacalls/connections");
        if (!cancelled && Array.isArray(data)) {
          dispatch({ type: "SYNC_WACALLS_STATUS", payload: data });
        }
      } catch (_error) {
        // Wacalls is optional; its unavailability must not affect other channels.
      }
    };
    syncWacalls();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") syncWacalls();
    }, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [authLoading, isAuth, hasWacalls]);

  useEffect(() => {
    if (!isReady || !user.companyId) return;

    const companyId = user.companyId;

    const cleanupWhatsapp = on(`company-${companyId}-whatsapp`, (data) => {
      if (data.action === "update") {
        dispatch({ type: "UPDATE_WHATSAPPS", payload: data.whatsapp });
      }
      if (data.action === "delete") {
        dispatch({ type: "DELETE_WHATSAPPS", payload: data.whatsappId });
      }
    });

    const cleanupSession = on(`company-${companyId}-whatsappSession`, (data) => {
      if (data.action === "update") {
        dispatch({ type: "UPDATE_SESSION", payload: data.session });
      }
    });

    return () => {
      cleanupWhatsapp();
      cleanupSession();
    };
  }, [isReady, user.companyId, on]);

  return { whatsApps, loading, error };
};

export default useWhatsApps;
