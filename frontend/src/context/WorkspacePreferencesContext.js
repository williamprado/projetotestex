import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import api from "../services/api";
import { AuthContext } from "./Auth/AuthContext";

// Cache local da ordem pessoal do menu lateral, por usuário: evita o menu
// "pular" da ordem padrão para a personalizada enquanto a API responde.
const SIDEBAR_ORDER_CACHE_PREFIX = "sidebarMenuOrder:";

const sanitizeSidebarOrder = (value) =>
  Array.isArray(value)
    ? value.filter((key) => typeof key === "string" && key.trim())
    : value && value.version === 2 && Array.isArray(value.groups)
      ? { version: 2, groups: value.groups }
      : [];

const readCachedSidebarOrder = (userId) => {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${SIDEBAR_ORDER_CACHE_PREFIX}${userId}`);
    return raw ? sanitizeSidebarOrder(JSON.parse(raw)) : [];
  } catch (err) {
    return [];
  }
};

const writeCachedSidebarOrder = (userId, order) => {
  if (!userId) return;
  try {
    const key = `${SIDEBAR_ORDER_CACHE_PREFIX}${userId}`;
    if ((Array.isArray(order) && order.length) || order?.version === 2) {
      localStorage.setItem(key, JSON.stringify(order));
    } else {
      localStorage.removeItem(key);
    }
  } catch (err) {
    // localStorage indisponível (modo privado, cota): a ordem continua em memória
  }
};

const WorkspacePreferencesContext = createContext({
  preferences: {},
  menuOptions: [],
  loading: false,
  isMenuVisible: () => true,
  savePreferences: async () => {},
  sidebarOrder: [],
  saveSidebarOrder: async () => [],
  resetSidebarOrder: async () => [],
});

export const WorkspacePreferencesProvider = ({ children }) => {
  const { isAuth, user } = useContext(AuthContext);
  const userId = user?.id;
  const [preferences, setPreferences] = useState({});
  const [menuOptions, setMenuOptions] = useState([]);
  const [sidebarOrder, setSidebarOrder] = useState([]);
  const [loading, setLoading] = useState(false);
  const sidebarOrderRef = useRef([]);
  sidebarOrderRef.current = sidebarOrder;
  // Ref para o id do usuário: evita recriar loadPreferences (e disparar um
  // segundo GET) quando o usuário termina de carregar logo após o isAuth.
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const loadPreferences = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await api.get("/workspace/menu-preferences");
      setPreferences(data?.menus || {});
      setMenuOptions(Array.isArray(data?.options) ? data.options : []);
      // Backend antigo (sem sidebarOrder) mantém o que estiver em cache
      if (Array.isArray(data?.sidebarOrder) || data?.sidebarOrder?.version === 2) {
        const order = sanitizeSidebarOrder(data.sidebarOrder);
        setSidebarOrder(order);
        writeCachedSidebarOrder(userIdRef.current, order);
      }
    } catch (err) {
      setPreferences({});
      setMenuOptions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Semeia a ordem do menu com o cache local assim que o usuário é conhecido
  useEffect(() => {
    if (!userId) return;
    const cached = readCachedSidebarOrder(userId);
    const hasCachedLayout = (Array.isArray(cached) && cached.length > 0) || cached?.version === 2;
    if (hasCachedLayout) {
      setSidebarOrder((prev) => ((Array.isArray(prev) && prev.length > 0) || prev?.version === 2 ? prev : cached));
    }
  }, [userId]);

  useEffect(() => {
    if (isAuth) {
      loadPreferences();
    } else {
      setPreferences({});
      setMenuOptions([]);
      setSidebarOrder([]);
    }
  }, [isAuth, loadPreferences]);

  const isMenuVisible = useCallback(
    (key) => {
      if (!key) return true;
      return preferences[key] !== false;
    },
    [preferences]
  );

  const savePreferences = useCallback(async (menus) => {
    setPreferences(menus || {});
    const { data } = await api.put("/workspace/menu-preferences", { menus });
    setPreferences(data?.menus || {});
    setMenuOptions(Array.isArray(data?.options) ? data.options : []);
    return data?.menus || {};
  }, []);

  // Salva a ordem pessoal do menu lateral de forma otimista: aplica na hora,
  // persiste na API e reverte (com erro propagado) se o servidor falhar.
  // Lista vazia restaura a ordem padrão.
  const saveSidebarOrder = useCallback(
    async (order) => {
      const previous = sidebarOrderRef.current;
      const next = sanitizeSidebarOrder(order);
      setSidebarOrder(next);
      writeCachedSidebarOrder(userIdRef.current, next);
      try {
        const { data } = await api.put("/workspace/sidebar-order", { order: next });
        const saved = data?.sidebarOrder ? sanitizeSidebarOrder(data.sidebarOrder) : next;
        setSidebarOrder(saved);
        writeCachedSidebarOrder(userIdRef.current, saved);
        return saved;
      } catch (err) {
        setSidebarOrder(previous);
        writeCachedSidebarOrder(userIdRef.current, previous);
        throw err;
      }
    },
    []
  );

  const resetSidebarOrder = useCallback(() => saveSidebarOrder([]), [saveSidebarOrder]);

  const value = useMemo(
    () => ({
      preferences,
      menuOptions,
      loading,
      isMenuVisible,
      savePreferences,
      reloadPreferences: loadPreferences,
      sidebarOrder,
      saveSidebarOrder,
      resetSidebarOrder,
    }),
    [preferences, menuOptions, loading, isMenuVisible, savePreferences, loadPreferences, sidebarOrder, saveSidebarOrder, resetSidebarOrder]
  );

  return (
    <WorkspacePreferencesContext.Provider value={value}>
      {children}
    </WorkspacePreferencesContext.Provider>
  );
};

export const useWorkspacePreferences = () => useContext(WorkspacePreferencesContext);
