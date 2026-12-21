import React, { useEffect } from "react";
import { Box, Button, Typography } from "@material-ui/core";
import { Link } from "react-router-dom";
import { safeHref, textOnColor } from "./siteUtils";

export function Seo({ seo = {}, title, preview }) {
  useEffect(() => {
    const oldTitle = document.title;
    document.title = seo.title || title || "";
    const elements = [];
    const meta = (attr, key, content) => {
      const m = document.createElement("meta");
      m.setAttribute(attr, key);
      m.content = content;
      document.head.appendChild(m);
      elements.push(m);
    };
    meta("name", "description", seo.description || "");
    meta("name", "robots", preview || seo.noindex ? "noindex,nofollow" : "index,follow");
    meta("property", "og:title", seo.title || title || "");
    meta("property", "og:description", seo.description || "");
    if (safeHref(seo.image)) meta("property", "og:image", safeHref(seo.image));
    if (!preview) {
      const link = document.createElement("link");
      link.rel = "canonical";
      link.href = `${window.location.origin}${seo.canonical || window.location.pathname}`;
      document.head.appendChild(link);
      elements.push(link);
    }
    return () => {
      document.title = oldTitle;
      elements.forEach((e) => e.remove());
    };
  }, [seo.title, seo.description, seo.image, seo.noindex, seo.canonical, title, preview]);
  return null;
}
export default function PublicShell({ identity = {}, children, menuHidden, preview }) {
  useEffect(() => {
    if (preview || !safeHref(identity.faviconUrl)) return;
    const link = document.createElement("link");
    link.rel = "icon";
    link.href = identity.faviconUrl;
    document.head.appendChild(link);
    return () => link.remove();
  }, [identity.faviconUrl, preview]);
  const primary = identity.primaryColor || "#065183";
  return (
    <Box
      className="public-site-shell"
      style={{
        minHeight: "100vh",
        background: "#fafbfd",
        color: "#17243a",
        fontFamily: identity.font === "serif" ? "Georgia, serif" : "system-ui, sans-serif",
        overflowWrap: "anywhere",
      }}
    >
      <style>{`.public-site-shell *{box-sizing:border-box}.public-site-shell a{color:${
        textOnColor(primary) === "#000000" ? "#065183" : primary
      }}.public-site-shell a:focus-visible,.public-site-shell button:focus-visible{outline:3px solid ${primary};outline-offset:4px}.public-site-shell img{max-width:100%}.public-site-shell p,.public-site-shell li{line-height:1.7}.public-site-shell h1{font-size:clamp(30px,5vw,58px);line-height:1.12;letter-spacing:-.035em}.public-site-shell h2{line-height:1.25}.public-site-shell .MuiButton-containedPrimary{background:${primary};color:${textOnColor(
        primary
      )}}`}</style>
      <header
        style={{
          padding: "20px max(20px, calc((100% - 1120px)/2))",
          borderBottom: "1px solid #e3e9f2",
          display: "flex",
          flexWrap: "wrap",
          gap: 16,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Link
          to="/"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            textDecoration: "none",
            fontWeight: 800,
            fontSize: 20,
          }}
        >
          {identity.logoUrl && (
            <img src={safeHref(identity.logoUrl)} alt="" style={{ maxWidth: 180, maxHeight: 44 }} />
          )}
          {identity.name}
        </Link>
        {!menuHidden && (
          <nav
            aria-label="Navegação principal"
            style={{ display: "flex", alignItems: "center", gap: 16 }}
          >
            <Link to="/suporte/pt-br">Ajuda</Link>
            <Button component="a" href={safeHref(identity.loginUrl) || "/login"} variant="outlined">
              Acessar sistema
            </Button>
          </nav>
        )}
      </header>
      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "40px 20px 64px" }}>
        {children}
      </main>
      <footer
        style={{
          borderTop: "1px solid #e3e9f2",
          padding: "28px 20px",
          maxWidth: 1120,
          margin: "auto",
          display: "flex",
          flexWrap: "wrap",
          gap: 20,
        }}
      >
        <Typography>{identity.name}</Typography>
        {identity.email && <a href={`mailto:${identity.email}`}>{identity.email}</a>}
        {identity.phone && <a href={`https://wa.me/${identity.phone}`}>Fale com a equipe</a>}
        {identity.privacyUrl && <a href={safeHref(identity.privacyUrl)}>Privacidade</a>}
        {identity.termsUrl && <a href={safeHref(identity.termsUrl)}>Termos</a>}
        {identity.social?.map((s) => (
          <a key={s.url} href={safeHref(s.url)} rel="noopener noreferrer">
            {s.label}
          </a>
        ))}
      </footer>
    </Box>
  );
}
