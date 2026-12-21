import { useState, useEffect, useCallback, useRef } from "react";
import { useHistory } from "react-router-dom";
import { has, isArray } from "lodash";

import { toast } from "react-toastify";

import { i18n } from "../../translate/i18n";
import api from "../../services/api";
import toastError from "../../errors/toastError";
// import { useDate } from "../../hooks/useDate";
import moment from "moment";
import { sessionChanged, userIdentity, tokenIdentity } from "../../utils/authSessionIdentity";

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

const useAuth = () => {
  const history = useHistory();
  const [isAuth, setIsAuth] = useState(false);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState({});
  const userRef = useRef(user);
  userRef.current = user;
  const reloading = useRef(false);
  const reloadSession = useCallback(() => {
    if (reloading.current) return;
    reloading.current = true;
    // Dispose tenant-scoped caches and sockets before adopting another login.
    window.location.reload();
  }, []);
  const [loginOrigin, setLoginOrigin] = useState(
    () => localStorage.getItem("loginOrigin") || "default"
  );

  const clearAuthSession = useCallback(() => {
    if (sessionChanged(userRef.current, localStorage.getItem("token"))) {
      reloadSession();
      return;
    }
    localStorage.removeItem("token");
    localStorage.removeItem("userId");
    localStorage.removeItem("companyId");
    api.defaults.headers.Authorization = undefined;
    setIsAuth(false);
    setUser({});

    if (!["/login", "/", "/cadastro", "/forgetpsw"].includes(window.location.pathname)) {
      history.replace("/login");
    }
  }, [history, reloadSession]);

  useEffect(() => {
    const onStorage = event => {
      if (event.key !== "token" && event.key !== null) return;
      if (sessionChanged(userRef.current, localStorage.getItem("token"))) reloadSession();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [reloadSession]);

  useEffect(() => {
    const requestInterceptor = api.interceptors.request.use(
      (config) => {
        const token = localStorage.getItem("token");
        config._sessionToken = token;
        if (sessionChanged(userRef.current, token)) {
          reloadSession();
          return Promise.reject(new Error("A sessão foi alterada em outra aba. Atualizando."));
        }
        if (token) {
          try {
            // Tenta fazer parse se for string JSON
            const parsedToken = token.startsWith('"') ? JSON.parse(token) : token;
            config.headers["Authorization"] = `Bearer ${parsedToken}`;
          } catch (e) {
            // Se falhar, usa o token direto
            config.headers["Authorization"] = `Bearer ${token}`;
          }
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    const responseInterceptor = api.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config || {};
        const currentToken = localStorage.getItem("token");
        if (error?.response?.status === 401 && originalRequest._sessionToken !== undefined &&
            tokenIdentity(originalRequest._sessionToken) !== tokenIdentity(currentToken)) {
          reloadSession();
          return Promise.reject(error);
        }

        if (error?.response?.status === 401 && !originalRequest._retry) {
          // Se for erro na própria rota de refresh_token, desloga imediatamente para evitar loop infinito
          if (originalRequest.url?.includes("/auth/refresh_token")) {
            clearAuthSession();
            return Promise.reject(error);
          }

          if (isRefreshing) {
            return new Promise((resolve, reject) => {
              failedQueue.push({ resolve, reject });
            })
              .then((token) => {
                if (!originalRequest.headers) {
                  originalRequest.headers = {};
                }
                originalRequest.headers["Authorization"] = `Bearer ${token}`;
                return api(originalRequest);
              })
              .catch((err) => {
                return Promise.reject(err);
              });
          }

          originalRequest._retry = true;
          isRefreshing = true;

          return new Promise((resolve, reject) => {
            api
              .post("/auth/refresh_token")
              .then(({ data }) => {
                if (!userIdentity(data?.user) || tokenIdentity(data?.token) !== userIdentity(data.user)) {
                  throw new Error("Resposta de renovação de sessão inválida.");
                }
                if (data) {
                  if ((userIdentity(userRef.current) && userIdentity(userRef.current) !== userIdentity(data.user)) || sessionChanged(data.user, localStorage.getItem("token"))) {
                    // The shared refresh cookie belongs to a newer login.
                    reloadSession();
                    const changed = new Error("A sessão foi alterada. Atualizando.");
                    processQueue(changed);
                    reject(changed);
                    return;
                  }
                  localStorage.setItem("token", data.token);
                  localStorage.setItem("userId", data.user.id);
                  localStorage.setItem("companyId", data.user.companyId);
                  setUser(data.user);
                  api.defaults.headers.Authorization = `Bearer ${data.token}`;
                  if (!originalRequest.headers) {
                    originalRequest.headers = {};
                  }
                  originalRequest.headers["Authorization"] = `Bearer ${data.token}`;
                  processQueue(null, data.token);
                  resolve(api(originalRequest));
                }
              })
              .catch((err) => {
                processQueue(err, null);
                if (!reloading.current) clearAuthSession();
                reject(err);
              })
              .finally(() => {
                isRefreshing = false;
              });
          });
        }

        if (error?.response?.status === 401) {
          clearAuthSession();
        }

        return Promise.reject(error);
      }
    );

    return () => {
      api.interceptors.request.eject(requestInterceptor);
      api.interceptors.response.eject(responseInterceptor);
    };
  }, [clearAuthSession, reloadSession]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    (async () => {
      if (token) {
        try {
          isRefreshing = true;
          const { data } = await api.post("/auth/refresh_token");
          if (!userIdentity(data?.user) || tokenIdentity(data?.token) !== userIdentity(data.user)) throw new Error("Resposta de renovação de sessão inválida.");
          if (localStorage.getItem("token") !== token && sessionChanged(data.user, localStorage.getItem("token"))) {
            reloadSession();
            return;
          }
          localStorage.setItem("token", data.token);
          api.defaults.headers.Authorization = `Bearer ${data.token}`;
          setIsAuth(true);
          setUser(data.user);
          localStorage.setItem("userId", data.user.id);
          localStorage.setItem("companyId", data.user.company.id);
          processQueue(null, data.token);
        } catch (err) {
          processQueue(err, null);
          if (err?.response?.status === 401) {
            clearAuthSession();
          } else {
            toastError(err);
          }
        } finally {
          isRefreshing = false;
        }
      }
      setLoading(false);
    })();
  }, [clearAuthSession, reloadSession]);
  useEffect(() => {
    // Socket removido para SocketProvider dedicado
  }, [user]);

  const handleLogin = async (userData) => {
    setLoading(true);

    try {
      const { data } = await api.post("/auth/login", userData);
      const {
        user: { company },
      } = data;

      if (
        has(company, "companieSettings") &&
        isArray(company.companieSettings[0])
      ) {
        const setting = company.companieSettings[0].find(
          (s) => s.key === "campaignsEnabled"
        );
        if (setting && setting.value === "true") {
          localStorage.setItem("cshow", null); //regra pra exibir campanhas
        }
      }

      if (
        has(company, "companieSettings") &&
        isArray(company.companieSettings[0])
      ) {
        const setting = company.companieSettings[0].find(
          (s) => s.key === "sendSignMessage"
        );

        const signEnable = setting.value === "enable";

        if (setting && setting.value === "enabled") {
          localStorage.setItem("sendSignMessage", signEnable); //regra pra exibir campanhas
        }
      }
      localStorage.setItem("profileImage", data.user.profileImage); //regra pra exibir imagem contato

      moment.locale("pt-br");
      let dueDate;
      if (data.user.company.id === 1) {
        dueDate = "2999-12-31T00:00:00.000Z";
      } else {
        dueDate = data.user.company.expiration_date || data.user.company.dueDate;
      }
      const hoje = moment(moment()).format("DD/MM/yyyy");
      const vencimento = moment(dueDate).format("DD/MM/yyyy");

      var diff = moment(dueDate).diff(moment(moment()).format());

      var before = moment(moment().format()).isBefore(dueDate);
      var dias = moment.duration(diff).asDays();

      // Plano ilimitado: sempre permite login
      const isUnlimited = data.user.company?.billing_cycle === "unlimited" || data.user.company?.recurrence === "Ilimitado";
      // Se a empresa estiver ativa, permite login mesmo com fatura vencida
      const companyStatus = data.user.company?.status;
      const allowLogin = isUnlimited || companyStatus ? true : before;

      if (allowLogin) {
        localStorage.setItem("token", data.token);
        // localStorage.setItem("public-token", JSON.stringify(data.user.token));
        // localStorage.setItem("companyId", companyId);
        // localStorage.setItem("userId", id);
        localStorage.setItem("companyDueDate", vencimento);
        api.defaults.headers.Authorization = `Bearer ${data.token}`;
        setUser(data.user);
        setIsAuth(true);
        localStorage.setItem("userId", data.user.id);
        localStorage.setItem("companyId", data.user.company.id);
        const origin = localStorage.getItem("loginOrigin") || "default";
        setLoginOrigin(origin);
        toast.success(i18n.t("auth.toasts.success"));
        if (Math.round(dias) < 5) {
          toast.warn(
            `Sua assinatura vence em ${Math.round(dias)} ${Math.round(dias) === 1 ? "dia" : "dias"
            } `
          );
        }

        // // Atraso para garantir que o cache foi limpo
        // setTimeout(() => {
        //   window.location.reload(true); // Recarregar a página
        // }, 1000);

        history.push("/atendimentos");
        setLoading(false);

        // Se for login mobile, autenticar no WebView
        if (origin === "mobile") {
          try {
            await api.post("/mobile/auth/webview", { token: data.token });
          } catch (err) {
            console.error("Erro ao autenticar WebView mobile:", err);
          }
        }
      } else {
        localStorage.setItem("token", data.token);
        localStorage.setItem("userId", data.user.id);
        localStorage.setItem("companyId", data.user.companyId);
        // localStorage.setItem("companyId", companyId);
        api.defaults.headers.Authorization = `Bearer ${data.token}`;
        setUser(data.user);
        setIsAuth(true);
        const origin = localStorage.getItem("loginOrigin") || "default";
        setLoginOrigin(origin);
        toastError(`Opss! Sua assinatura venceu ${vencimento}.
Entre em contato com o Suporte para mais informações! `);
        history.push("/financeiro");
        setLoading(false);
      }
    } catch (err) {
      toastError(err);
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    const origin = localStorage.getItem("loginOrigin") || "default";

    try {
      // socket.disconnect();
      await api.delete("/auth/logout");
      if (sessionChanged(userRef.current, localStorage.getItem("token"))) {
        reloadSession();
        setLoading(false);
        return;
      }
      setIsAuth(false);
      setUser({});
      localStorage.removeItem("token");
      localStorage.removeItem("cshow");
      localStorage.removeItem("userId");
      localStorage.removeItem("companyId");
      // localStorage.removeItem("public-token");
      localStorage.removeItem("loginOrigin");
      api.defaults.headers.Authorization = undefined;
      setLoading(false);
      setLoginOrigin("default");
      if (origin === "mobile") {
        history.push("/mobile-login");
      } else {
        history.push("/login");
      }
    } catch (err) {
      toastError(err);
      setLoading(false);
    }
  };

  const handleSetLoginOrigin = (origin = "default") => {
    localStorage.setItem("loginOrigin", origin);
    setLoginOrigin(origin);
  };

  const getCurrentUserInfo = async () => {
    try {
      const { data } = await api.get("/auth/me");
      console.log(data);
      return data;
    } catch (_) {
      return null;
    }
  };

  return {
    isAuth,
    user,
    loading,
    handleLogin,
    handleLogout,
    handleSetLoginOrigin,
    isMobileSession: loginOrigin === "mobile",
    getCurrentUserInfo,
    socket: null, // Mantido null para evitar quebra de props mas forçar refatoração
  };
};

export default useAuth;
