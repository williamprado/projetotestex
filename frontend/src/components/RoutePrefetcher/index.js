import { useContext, useEffect } from "react";
import { AuthContext } from "../../context/Auth/AuthContext";
import {
  prefetchPriorityRouteModules,
  prefetchRouteModules,
} from "../../routes/preloadRegistry";

// Economia de dados/rede lenta: nesses casos o download antecipado custaria mais
// do que ajuda, então os módulos seguem carregando só quando abertos.
const canPrefetch = () => {
  if (typeof window === "undefined") return false;
  const connection =
    navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (connection?.saveData) return false;
  if (["slow-2g", "2g"].includes(connection?.effectiveType)) return false;
  return true;
};

// Aquece os chunks das rotas em segundo plano logo depois do login. O layout
// vem primeiro (é a moldura de todas as telas); os módulos entram em tempo
// ocioso, para o clique abrir na hora e o sistema não parecer lento.
const RoutePrefetcher = () => {
  const { isAuth } = useContext(AuthContext);

  useEffect(() => {
    if (!isAuth || !canPrefetch()) return undefined;

    prefetchPriorityRouteModules();
    const timer = setTimeout(() => {
      prefetchRouteModules();
    }, 1200);

    return () => clearTimeout(timer);
  }, [isAuth]);

  return null;
};

export default RoutePrefetcher;
