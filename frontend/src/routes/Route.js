import React, { useContext, useLayoutEffect, useRef } from "react";
import { Route as RouterRoute, Redirect } from "react-router-dom";
import { createTheme, ThemeProvider } from "@material-ui/core/styles";

import { AuthContext } from "../context/Auth/AuthContext";
import { usePlanPermissions } from "../context/PlanPermissionsContext";
import BackdropLoading from "../components/BackdropLoading";
import ColorModeContext from "../layout/themeContext";
import { applyCSSVariables } from "../styles/designTokens";

const publicTheme = createTheme({
  palette: {
    type: "light",
    primary: { main: "#065183" },
    background: { default: "#f9fafb", paper: "#ffffff" },
    text: { primary: "#111827", secondary: "#6b7280" },
  },
});

const PublicThemeScope = ({ children }) => {
  const context = useContext(ColorModeContext);
  const theme = context.colorMode || context;
  const themeRef = useRef(theme);
  themeRef.current = theme;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-public-theme-scope", "true");
    applyCSSVariables("light", "#065183", "#1E1F20");
    return () => {
      root.removeAttribute("data-public-theme-scope");
      const currentTheme = themeRef.current;
      const mode = currentTheme.mode || "light";
      const primary = mode === "dark" ? currentTheme.primaryColorDark : currentTheme.primaryColorLight;
      const button = mode === "dark" ? currentTheme.buttonColorDark : currentTheme.buttonColorLight;
      applyCSSVariables(mode, primary || (mode === "dark" ? "#39ACE7" : "#065183"), button || (mode === "dark" ? "#F3F4F6" : "#1E1F20"));
    };
  }, []);

  return <ThemeProvider theme={publicTheme}>{children}</ThemeProvider>;
};

const Route = ({ component: Component, isPrivate = false, isPublic = false, adminOnly = false, supportManagerOnly = false, featureKey = null, ...rest }) => {
  const { isAuth, loading, user } = useContext(AuthContext);
  const permissions = usePlanPermissions();

  // Rotas públicas (landing, login, cadastro, etc) - carrega instantaneamente sem loading
  if (isPublic) {
    // Se já está logado e tenta acessar landing/login/cadastro, redireciona para dashboard
    if (!loading && isAuth && (rest.path === "/login" || rest.path === "/cadastro")) {
      return <Redirect to={{ pathname: "/atendimentos", state: { from: rest.location } }} />;
    }
    return (
      <RouterRoute
        {...rest}
        render={routeProps => (
          <PublicThemeScope>
            <Component {...routeProps} />
          </PublicThemeScope>
        )}
      />
    );
  }

  // Mostra loading apenas para rotas privadas enquanto verifica autenticação
  if (loading) {
    return <BackdropLoading />;
  }

  // Usuário não logado tentando acessar rota privada -> vai para login
  if (!isAuth && isPrivate) {
    return <Redirect to={{ pathname: "/login", state: { from: rest.location } }} />;
  }

  // Usuário não logado em rota não marcada -> vai para login
  if (!isAuth && !isPrivate) {
    return <Redirect to={{ pathname: "/login", state: { from: rest.location } }} />;
  }

  if (supportManagerOnly && !user?.super) {
    return <Redirect to={{ pathname: "/atendimentos", state: { from: rest.location } }} />;
  }

  if (adminOnly && user?.profile !== "admin" && user?.profile !== "super") {
    return <Redirect to={{ pathname: "/atendimentos", state: { from: rest.location } }} />;
  }

  if (featureKey && user?.profile !== "super" && !user?.super) {
    if (permissions.loading) {
      return <BackdropLoading />;
    }
    if (!permissions.canAccess(featureKey)) {
      return <Redirect to={{ pathname: "/atendimentos", state: { from: rest.location } }} />;
    }
  }

  return <RouterRoute {...rest} component={Component} />;
};

export default Route;
