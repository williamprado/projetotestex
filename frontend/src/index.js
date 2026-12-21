import React from "react";
import ReactDOM from "react-dom";
import CssBaseline from "@material-ui/core/CssBaseline";

import SupportWidget from "./pages/SupportWidget";

// Registrar Service Worker para PWA (instalação no Android e iOS)
if (!window.location.pathname.startsWith('/support-widget/') && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        console.log('[PWA] Service Worker registrado com sucesso:', registration.scope);
      })
      .catch((error) => {
        console.warn('[PWA] Falha ao registrar Service Worker:', error);
      });
  });
}

const widgetMatch = window.location.pathname.match(/^\/support-widget\/([a-zA-Z0-9_-]+)\/?$/);
const finish = () => { if (typeof window.finishProgress === "function") window.finishProgress(); };
if (widgetMatch) {
  // Embeds have no private auth, socket, theme fetches or application route graph.
  ReactDOM.render(<CssBaseline><SupportWidget match={{ params: { publicId: widgetMatch[1] } }} /></CssBaseline>, document.getElementById("root"), finish);
} else {
  import("./App").then(({ default: App }) => {
    ReactDOM.render(<CssBaseline><App /></CssBaseline>, document.getElementById("root"), finish);
  }).catch(() => {
    const root = document.getElementById("root");
    root.textContent = "Não foi possível carregar. Atualize a página para tentar novamente.";
    finish();
  });
}
