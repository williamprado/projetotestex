import React, { useEffect } from "react";

// Callback da conexão de canal (hub): o OAuth termina aqui dentro do POPUP.
// Avisa a aba principal (postMessage) para atualizar as contas e fecha a
// janela — o usuário volta direto para o AtendZappy, sem ver nada externo.
const HubCallback = () => {
  useEffect(() => {
    try {
      if (window.opener) {
        window.opener.postMessage({ type: "channel-hub-connected" }, window.location.origin);
      }
    } catch (_) {}
    const timer = setTimeout(() => {
      window.close();
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "'Roboto', 'Helvetica', 'Arial', sans-serif",
        background: "linear-gradient(160deg, #ecfdf5 0%, #eff6ff 100%)",
        gap: 12,
        textAlign: "center",
        padding: 24
      }}
    >
      <div style={{ fontSize: 48 }}>✅</div>
      <h2 style={{ margin: 0, color: "#0f172a" }}>Conta conectada com sucesso!</h2>
      <p style={{ margin: 0, color: "#475569" }}>
        Esta janela vai fechar automaticamente. Se não fechar, pode fechá-la.
      </p>
    </div>
  );
};

export default HubCallback;
