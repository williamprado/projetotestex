import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useLocation } from "react-router-dom";

const SupportWidgetContext = createContext({
  visible: true,
  register: () => () => {},
});
export function SupportWidgetProvider({ children }) {
  const { pathname } = useLocation();
  const [policy, setPolicy] = useState(null);
  const register = useCallback((entry) => {
    setPolicy(entry);
    return () => setPolicy((current) => (current === entry ? null : current));
  }, []);
  // Published pages decide after their content loads, preventing a flash of a
  // disabled widget. Other application routes show the configured support.
  const managed =
    pathname === "/" ||
    pathname.startsWith("/cadastro/") ||
    /^\/(vendas|vsl|suporte\/pt-br)(\/|$)/.test(pathname);
  const visible = policy?.pathname === pathname ? policy.enabled : !managed;
  const value = useMemo(() => ({ visible, register }), [visible, register]);
  return (
    <SupportWidgetContext.Provider value={value}>
      {children}
    </SupportWidgetContext.Provider>
  );
}
export function useSupportWidgetPage(enabled, preview = false) {
  const { pathname } = useLocation();
  const { register } = useContext(SupportWidgetContext);
  useEffect(() => {
    if (preview) return undefined;
    return register({ pathname, enabled: Boolean(enabled) });
  }, [register, pathname, enabled, preview]);
}
export function useSupportWidgetVisibility() {
  return useContext(SupportWidgetContext).visible;
}
