import { useEffect, useRef } from "react";
import { useSocket } from "../context/SocketContext";

// Initial loading belongs to the consumer. This hook only invalidates its own
// DTO on administrative changes, returning to the page or socket recovery.
export default function useSubscriptionRefresh({ companyId, onRefresh }) {
  const { isConnected, on } = useSocket();
  const connection = useRef({ companyId, connected: isConnected });
  useEffect(() => {
    const previous = connection.current;
    if (previous.companyId !== companyId) connection.current = { companyId, connected: isConnected };
    else {
      if (companyId && isConnected && !previous.connected) onRefresh();
      previous.connected = isConnected;
    }
    if (!companyId) return undefined;
    const focus = () => onRefresh();
    const visible = () => { if (document.visibilityState === "visible") onRefresh(); };
    const changed = data => {
      if (data?.companyId != null && Number(data.companyId) !== Number(companyId)) return;
      onRefresh();
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", visible);
    const off = isConnected && typeof on === "function" ? on(`company-${companyId}-subscription`, changed) : null;
    return () => {
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", visible);
      if (typeof off === "function") off();
    };
  }, [companyId, isConnected, on, onRefresh]);
}
