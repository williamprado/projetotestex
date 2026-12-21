import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Typography,
  CircularProgress,
  FormControlLabel,
  Checkbox,
} from "@material-ui/core";
import { openApi } from "../../services/api";
import PublicShell, { Seo } from "../../components/PublicSite/PublicShell";
import LeadForm from "../../components/PublicSite/LeadForm";
import VideoPlayer from "../../components/PublicSite/VideoPlayer";
import RichContent from "../../components/PublicSite/RichContent";
import { SiteIcon } from "../../components/PublicSite/SiteIcon";
import { safeHref } from "../../components/PublicSite/siteUtils";
import useTracking from "../../components/PublicSite/useTracking";
import SalesLanding from "../SalesLanding";
import Login from "../Login";
import "../../components/PublicSite/conversion-page.css";
import PublicPlanSection from "../../components/PublicSite/PublicPlanSection";
import { planSignupUrl } from "../../components/PublicSite/publicPlans";
import { useSupportWidgetPage } from "../../context/SupportWidgetContext";

export function ConversionView({ page, identity, preview = false }) {
  const c = page.content || {},
    brand = c.brand?.name ? { ...identity, ...c.brand } : identity;
  const hasTracking = Object.values(c.tracking || {}).some(Boolean),
    tracking = hasTracking ? c.tracking : identity.tracking || {};
  const { consent, choose, event } = useTracking(page.id, tracking, preview);
  const [preferences, setPreferences] = useState(false),
    [analytics, setAnalytics] = useState(false),
    [marketing, setMarketing] = useState(false),
    [seconds, setSeconds] = useState(0);
  const cta = c.cta || {},
    href =
      cta.action === "form"
        ? "#formulario"
        : cta.action === "whatsapp"
        ? `https://wa.me/${cta.phone || brand.phone || ""}`
        : cta.action === "signup"
        ? "/cadastro"
        : safeHref(cta.url);
  const visible =
    !["direct", "youtube"].includes(c.video?.type) || seconds >= Number(c.video?.delay || 0);
  const design = c.design || {};
  const sections = (c.sections || []).filter(
    (s) => s.visible !== false && (s.title || s.body || s.image || (s.type === "plan" && s.plan))
  );
  const content = c.legacy ? (
    <>
      <Seo
        seo={{
          ...c.seo,
          canonical:
            c.seo?.canonical || (page.kind === "sales" && page.slug === "principal" ? "/" : ""),
        }}
        title={page.title}
        preview={preview}
      />
      <SalesLanding
        preview={preview}
        previewContent={{ ...c.legacy, brand: { ...c.legacy.brand, ...brand } }}
      />
      <LeadForm key={page.id} pageId={page.id} config={c.form} preview={preview} onEvent={event} />
    </>
  ) : (
    <PublicShell identity={brand} menuHidden={c.menuHidden} preview={preview}>
      <Seo
        seo={{
          ...c.seo,
          canonical:
            c.seo?.canonical || (page.kind === "sales" && page.slug === "principal" ? "/" : ""),
        }}
        title={page.title}
        preview={preview}
      />
      <div
        className="conversion-page"
        style={{
          "--section-columns": [1, 2, 3].includes(design.sectionColumns)
            ? design.sectionColumns
            : 2,
        }}
      >
        <section className={`conversion-hero ${design.layout === "center" ? "center" : "split"}`}>
          <div>
            <div className="conversion-badges">
              {(design.badges || []).filter(Boolean).map((badge, i) => (
                <span className="conversion-badge" key={i}>
                  {badge}
                </span>
              ))}
            </div>
            <span className="conversion-eyebrow">{design.eyebrow || brand.name}</span>
            <h1>{c.title || page.title}</h1>
            <Typography style={{ fontSize: 18, color: "#52627a", marginBottom: 24 }}>
              {c.subtitle}
            </Typography>
            {visible && cta.label && href && (
              <Button
                component="a"
                href={href}
                variant="contained"
                color="primary"
                size="large"
                onClick={() => event(cta.action === "whatsapp" ? "whatsapp_click" : "cta_click")}
                style={{
                  padding: "14px 28px",
                  borderRadius: 10,
                  boxShadow: "none",
                }}
              >
                {cta.label}
              </Button>
            )}
            {!visible && (
              <Typography role="status">
                Continue assistindo para liberar a próxima ação.
              </Typography>
            )}
            <div className="conversion-stats">
              {(design.stats || [])
                .filter((s) => s.value || s.label)
                .map((s, i) => (
                  <div className="conversion-stat" key={i}>
                    <strong>{s.value}</strong>
                    <span>{s.label}</span>
                  </div>
                ))}
            </div>
          </div>
          <div className="conversion-media">
            {c.video?.url ? (
              <VideoPlayer
                video={c.video}
                preview={preview}
                onPlayed={setSeconds}
                onEvent={event}
              />
            ) : safeHref(design.heroImage) ? (
              <img
                key={design.heroImage}
                src={safeHref(design.heroImage)}
                alt={design.heroImageAlt || ""}
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            ) : (
              <div className="conversion-product">
                <SiteIcon value={c.icon || "chat"} />
                <h2>Conecte cada etapa da sua operação</h2>
                <p>Atendimento, relacionamento e próximos passos em um só lugar.</p>
                {[
                  ["chat", "Conversas organizadas"],
                  ["chart", "Relacionamento com clientes"],
                  ["workflow", "Automações e inteligência artificial"],
                ].map(([icon, label]) => (
                  <div className="conversion-product-row" key={icon}>
                    <SiteIcon value={icon} size={22} />
                    <strong>{label}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
        {sections.length > 0 && !c.menuHidden && (
          <nav className="conversion-nav" aria-label="Seções da página">
            {sections.map((s) => (
              <a key={s.id} href={`#${s.id}`}>
                {s.title}
              </a>
            ))}
          </nav>
        )}
        <div className="conversion-grid">
          {sections.map((s) => (
            <section
              key={s.id}
              id={s.id}
              className={`conversion-card ${s.type || "text"} ${
                ["green", "blue"].includes(s.tone) ? s.tone : "plain"
              }`}
            >
              {s.type === "faq" ? (
                <details>
                  <summary>{s.title}</summary>
                  {s.subtitle && <p className="conversion-subtitle">{s.subtitle}</p>}
                  <RichContent>{s.body}</RichContent>
                </details>
              ) : (
                <>
                  <span className="conversion-icon">
                    <SiteIcon value={s.icon} />
                  </span>
                  <h2>{s.title}</h2>
                  {s.subtitle && <p className="conversion-subtitle">{s.subtitle}</p>}
                  {s.type === "example" && (
                    <Typography variant="caption">
                      Cenário ilustrativo · não é depoimento de cliente
                    </Typography>
                  )}
                  {s.type === "plan" && s.plan && (
                    <Box>
                      <Typography variant="h5">{s.plan.name}</Typography>
                      <div className="conversion-plan-price">
                        R${" "}
                        {Number(s.plan.amount).toLocaleString("pt-BR", {
                          minimumFractionDigits: 2,
                        })}
                      </div>
                      <Typography>
                        {s.period} · {s.plan.users} usuários · {s.plan.connections} conexões ·{" "}
                        {s.plan.queues} filas
                      </Typography>
                      {Number.isSafeInteger(Number(s.plan.id)) && Number(s.plan.id) > 0 && (
                        <Button
                          component="a"
                          variant="contained"
                          color="primary"
                          href={preview ? undefined : planSignupUrl(s.plan.id)}
                          disabled={preview}
                          onClick={() => event("cta_click")}
                          aria-label={`Escolher plano: ${s.plan.name}`}
                        >
                          Escolher plano
                        </Button>
                      )}
                    </Box>
                  )}
                  <RichContent>{s.body}</RichContent>
                  {safeHref(s.image) && (
                    <img
                      key={s.image}
                      src={safeHref(s.image)}
                      alt={s.imageAlt || s.title || ""}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                  {s.type === "case" && (
                    <Typography variant="caption">
                      {s.person} · {s.period} · <a href={safeHref(s.source)}>Fonte do resultado</a>
                    </Typography>
                  )}
                </>
              )}
            </section>
          ))}
        </div>
      </div>
      <PublicPlanSection config={c.pricing} preview={preview} />
      <LeadForm key={page.id} pageId={page.id} config={c.form} preview={preview} onEvent={event} />
    </PublicShell>
  );
  return (
    <>
      {content}
      {!preview && (
        <Box
          component="aside"
          aria-label="Preferências de privacidade"
          style={{
            position: consent && !preferences ? "static" : "sticky",
            bottom: 0,
            padding: 20,
            borderTop: "1px solid #dce4ef",
            background: "#f8fafc",
            boxShadow: "0 -4px 20px #17243a12",
          }}
        >
          {consent && !preferences ? (
            <Button
              onClick={() => {
                setAnalytics(consent.analytics);
                setMarketing(consent.marketing);
                setPreferences(true);
              }}
            >
              Preferências de cookies
            </Button>
          ) : (
            <>
              <Typography>
                Escolha se permite métricas de navegação e tags de marketing. Você pode revogar sua
                escolha.
              </Typography>
              <FormControlLabel
                control={
                  <Checkbox checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />
                }
                label="Analytics"
              />
              <FormControlLabel
                control={
                  <Checkbox checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
                }
                label="Marketing"
              />
              <Button
                onClick={() => {
                  choose({ analytics: false, marketing: false });
                  setPreferences(false);
                }}
              >
                Recusar opcionais
              </Button>
              <Button
                onClick={() => {
                  choose({ analytics, marketing });
                  setPreferences(false);
                }}
              >
                Salvar escolha
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={() => {
                  choose({ analytics: true, marketing: true });
                  setPreferences(false);
                }}
              >
                Aceitar opcionais
              </Button>
            </>
          )}
        </Box>
      )}
    </>
  );
}
export default function ConversionPage({ match, root = false }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [loadedKey, setLoadedKey] = useState("");
  const type = root
      ? "root"
      : match.path.startsWith("/vsl")
      ? "vsl"
      : match.path.startsWith("/cadastro/")
      ? "capture"
      : "sales",
    slug = match?.params?.slug;
  const requestKey = `${type}:${slug || ""}`;
  useSupportWidgetPage(
    loadedKey === requestKey &&
      (Boolean(error) ||
        (Boolean(data) &&
          data.page?.content?.supportWidgetEnabled !== false &&
          data.legacy?.supportWidgetEnabled !== false))
  );
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    openApi
      .get(root ? "/public-site/root" : `/public-site/pages/${type}/${encodeURIComponent(slug)}`)
      .then((r) => {
        if (active) {
          setData(r.data);
          setLoadedKey(requestKey);
        }
      })
      .catch((e) => {
        if (active) {
          setError(e.response?.data?.error || "Não foi possível carregar a página.");
          setLoadedKey(requestKey);
        }
      });
    return () => {
      active = false;
    };
  }, [root, type, slug]);
  if (error && loadedKey === requestKey)
    return (
      <Box p={4}>
        <Seo title="Página indisponível" seo={{ noindex: true }} />
        <Typography role="alert">{error}</Typography>
        <Button onClick={() => window.location.reload()}>Tentar novamente</Button>
      </Box>
    );
  if (!data || loadedKey !== requestKey)
    return (
      <Box p={4} textAlign="center">
        <CircularProgress aria-label="Carregando página" />
      </Box>
    );
  if (data.page) return <ConversionView page={data.page} identity={data.identity} />;
  if (data.legacy)
    return (
      <ConversionView
        page={{
          id: "legacy-root",
          kind: "sales",
          title: data.legacy.hero?.title,
          content: { legacy: data.legacy, seo: {} },
        }}
        identity={data.identity}
      />
    );
  if (data.productLoginAllowed) return <Login />;
  return (
    <PublicShell identity={data.identity}>
      <Seo title={data.identity.name} seo={{ noindex: true }} />
      <h1>{data.identity.name}</h1>
      <Typography>As páginas desta marca ainda não foram publicadas.</Typography>
      <Button component="a" href={safeHref(data.identity.loginUrl) || "/login"}>
        Acessar sistema
      </Button>
    </PublicShell>
  );
}
