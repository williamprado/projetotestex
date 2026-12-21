// Registro dos chunks das rotas carregadas sob demanda (React.lazy).
//
// Cada `React.lazy` das rotas passa por `registerRouteLoader`, que guarda a
// mesma função de import usada pelo componente. Depois do login, o
// RoutePrefetcher chama essas funções em segundo plano, durante o tempo ocioso
// do navegador: quando o usuário clica em um módulo, o chunk já está baixado e
// avaliado, então a tela abre na hora — sem a espera de "Preparando área de
// trabalho".
const routeLoaders = [];
const priorityLoaders = [];

let prefetchStarted = false;

export const registerRouteLoader = (loader, { priority = false } = {}) => {
  if (priority) {
    priorityLoaders.push(loader);
  } else {
    routeLoaders.push(loader);
  }
  return loader;
};

// Não faz sentido baixar módulos com a aba em segundo plano: segura a fila até
// o usuário voltar.
const waitForVisible = () =>
  new Promise((resolve) => {
    if (typeof document === "undefined" || document.visibilityState !== "hidden") {
      resolve();
      return;
    }
    const handler = () => {
      document.removeEventListener("visibilitychange", handler);
      resolve();
    };
    document.addEventListener("visibilitychange", handler);
  });

const nextIdle = () =>
  new Promise((resolve) => {
    if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function") {
      // O timeout garante que a fila ande mesmo com a aba ocupada (socket,
      // animações): sem ele um único requestIdleCallback poderia demorar.
      window.requestIdleCallback(() => resolve(), { timeout: 300 });
      return;
    }
    setTimeout(resolve, 120);
  });

const runLoaders = async (loaders, concurrency) => {
  let index = 0;

  const worker = async () => {
    while (index < loaders.length) {
      await waitForVisible();
      if (index >= loaders.length) return;
      const loader = loaders[index];
      index += 1;
      try {
        await loader();
      } catch (error) {
        // Falha de rede em um chunk não pode quebrar a navegação: o import
        // normal da rota tenta de novo quando o usuário abrir o módulo.
      }
      await nextIdle();
    }
  };

  const total = Math.min(concurrency, loaders.length);
  if (!total) return;
  await Promise.all(Array.from({ length: total }, () => worker()));
};

// O layout autenticado é necessário antes de qualquer tela: carrega primeiro.
export const prefetchPriorityRouteModules = () => runLoaders(priorityLoaders, 1);

// Os demais módulos entram aos poucos, em tempo ocioso e com pouca concorrência
// para não competir com a tela que o usuário está usando.
export const prefetchRouteModules = ({ concurrency = 2 } = {}) => {
  if (prefetchStarted) return Promise.resolve();
  prefetchStarted = true;
  return runLoaders(routeLoaders, concurrency);
};
