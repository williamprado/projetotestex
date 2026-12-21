import React, { useEffect, useState } from "react";
import {
  Box,
  Typography,
  TextField,
  Button,
  Grid,
  Paper,
  CircularProgress,
} from "@material-ui/core";
import { Link, useLocation } from "react-router-dom";
import { openApi } from "../../services/api";
import PublicShell, { Seo } from "../../components/PublicSite/PublicShell";
import RichContent from "../../components/PublicSite/RichContent";
import VideoPlayer from "../../components/PublicSite/VideoPlayer";
import { SiteIcon } from "../../components/PublicSite/SiteIcon";
import { safeHref } from "../../components/PublicSite/siteUtils";
import { useSupportWidgetPage } from "../../context/SupportWidgetContext";

export function HelpArticleView({
  article,
  identity,
  tutorial,
  tutorialUnavailable,
  related = [],
  preview,
}) {
  const c = article.content || {},
    [feedback, setFeedback] = useState(""),
    [busy, setBusy] = useState(false);
  const send = async (helpful) => {
    if (preview || busy) return;
    setBusy(true);
    try {
      await openApi.post(`/public-site/help/articles/${article.id}/feedback`, { helpful });
      setFeedback("Obrigado pela avaliação.");
    } catch {
      setFeedback("Não foi possível registrar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };
  let inCode = false;
  const headings = String(c.body || "")
    .split("\n")
    .filter((line) => {
      if (/^\s*```/.test(line)) {
        inCode = !inCode;
        return false;
      }
      return !inCode && /^#{1,6}\s+/.test(line);
    })
    .map((line) => line.replace(/^#{1,6}\s+/, "").replace(/[*_`]/g, ""));
  return (
    <PublicShell identity={identity} preview={preview}>
      <Seo title={article.title} seo={c.seo} preview={preview} />
      <nav aria-label="Caminho do artigo">
        <Link to="/suporte/pt-br">Central de Ajuda</Link> / {article.title}
      </nav>
      <article style={{ maxWidth: 800, margin: "32px auto" }}>
        <h1>{article.title}</h1>
        <Typography style={{ color: "#52627a" }}>{c.subtitle}</Typography>
        <Typography variant="caption">
          {c.author}
          {article.updatedAt &&
            ` · Atualizado em ${new Date(article.updatedAt).toLocaleDateString("pt-BR")}`}
        </Typography>
        {c.image && (
          <img
            src={safeHref(c.image)}
            alt={article.title}
            loading="lazy"
            style={{ margin: "24px 0" }}
          />
        )}
        {headings.length > 1 && (
          <nav aria-label="Sumário do artigo">
            <Typography variant="h6" component="h2">
              Neste artigo
            </Typography>
            <ul>
              {headings.map((title, i) => (
                <li key={i}>
                  <a href={`#conteudo-${i}`}>{title}</a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <RichContent anchorPrefix="conteudo">{c.body}</RichContent>
        <VideoPlayer video={c.video} preview={preview} />
        {tutorial && (
          <>
            <h2>{tutorial.title}</h2>
            <VideoPlayer
              video={{
                type: /youtu/.test(tutorial.videoUrl) ? "youtube" : "direct",
                url: /youtu/.test(tutorial.videoUrl)
                  ? `https://www.youtube-nocookie.com/embed/${
                      (tutorial.videoUrl.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/) || [])[1] ||
                      ""
                    }`
                  : tutorial.videoUrl,
                cover: tutorial.thumbnailUrl,
              }}
              preview={preview}
            />
          </>
        )}
        {tutorialUnavailable && (
          <Typography role="status">
            Este tutorial está indisponível. O conteúdo do artigo continua acessível.
          </Typography>
        )}
        <Box mt={4} pt={3} borderTop="1px solid #dce4ef">
          <Typography>Este artigo ajudou você?</Typography>
          <Button
            startIcon={<SiteIcon value="thumbUp" size={20} />}
            disabled={busy || feedback === "Obrigado pela avaliação."}
            onClick={() => send(true)}
          >
            Sim
          </Button>
          <Button
            startIcon={<SiteIcon value="thumbDown" size={20} />}
            disabled={busy || feedback === "Obrigado pela avaliação."}
            onClick={() => send(false)}
          >
            Não
          </Button>
          <Typography role="status">{feedback}</Typography>
        </Box>
        {related.length > 0 && (
          <Box mt={4}>
            <Typography variant="h6" component="h2">
              Artigos relacionados
            </Typography>
            {related.map((a) => (
              <Box key={a.slug} mt={1}>
                <Link to={`/suporte/pt-br/artigos/${a.slug}`}>{a.title}</Link>
              </Box>
            ))}
          </Box>
        )}
        <Link to="/suporte/pt-br">Explorar outros artigos</Link>
      </article>
    </PublicShell>
  );
}
export default function PublicHelp({ match }) {
  const location = useLocation(),
    [search, setSearch] = useState(""),
    [data, setData] = useState(null),
    [error, setError] = useState(""),
    [loadedKey, setLoadedKey] = useState(null);
  const slug = match.params.slug,
    category = new URLSearchParams(location.search).get("categoria");
  const requestKey = slug || "home";
  useSupportWidgetPage(loadedKey === requestKey && (Boolean(error) || Boolean(data) && data.help?.supportWidgetEnabled !== false && data.article?.content?.supportWidgetEnabled !== false && data.categories?.find(item => item.slug === category)?.content?.supportWidgetEnabled !== false));
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () => {
        setError("");
        openApi
          .get(
            slug ? `/public-site/help/articles/${encodeURIComponent(slug)}` : "/public-site/help",
            { params: slug ? undefined : { q: search } }
          )
          .then((r) => {
            if (active) { setData(r.data); setLoadedKey(requestKey); }
          })
          .catch((e) => {
            if (active) { setError(e.response?.data?.error || "Erro ao carregar central."); setLoadedKey(requestKey); }
          });
      },
      search ? 350 : 0
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, slug]);
  if (error && loadedKey === requestKey)
    return (
      <Box p={4}>
        <Seo title="Ajuda indisponível" seo={{ noindex: true }} />
        <Typography role="alert">{error}</Typography>
        <Button onClick={() => window.location.reload()}>Tentar novamente</Button>
      </Box>
    );
  if (!data || loadedKey !== requestKey || Boolean(slug) !== Boolean(data.article))
    return (
      <Box p={4}>
        <CircularProgress aria-label="Carregando ajuda" />
      </Box>
    );
  if (slug) return <HelpArticleView key={slug} {...data} />;
  const articles = data.articles.filter(
    (a) =>
      !category || a.content.categoryId === data.categories.find((c) => c.slug === category)?.id
  );
  return (
    <PublicShell identity={data.identity}>
      <Seo
        title={`${data.identity.name} — Central de Ajuda`}
        seo={{ description: data.help.subtitle }}
      />
      <Box
        component="section"
        style={{ textAlign: "center", maxWidth: 760, margin: "16px auto 48px" }}
      >
        <h1>{data.help.title || "Como podemos ajudar?"}</h1>
        <Typography>{data.help.subtitle}</Typography>
        <TextField
          fullWidth
          variant="outlined"
          label="Buscar artigos e tutoriais"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ marginTop: 28 }}
        />
      </Box>
      {!search && (
        <Grid container spacing={3}>
          {data.categories.map((c) => (
            <Grid item xs={12} sm={6} md={4} key={c.id}>
              <Paper
                component={Link}
                to={`/suporte/pt-br?categoria=${c.slug}`}
                elevation={0}
                style={{
                  display: "block",
                  height: "100%",
                  padding: 24,
                  border: "1px solid #dce4ef",
                  borderRadius: 16,
                  textDecoration: "none",
                }}
              >
                <SiteIcon value={c.content.icon} />
                <h2 style={{ fontSize: 20 }}>{c.title}</h2>
                <Typography>{c.content.subtitle}</Typography>
              </Paper>
            </Grid>
          ))}
        </Grid>
      )}
      <Box mt={5}>
        <h2>
          {search
            ? "Resultados da busca"
            : category
            ? "Artigos desta categoria"
            : "Artigos e tutoriais"}
        </h2>
        {!articles.length && (
          <Typography role="status">
            Nenhum artigo encontrado. Tente outro termo ou fale com nossa equipe.
          </Typography>
        )}
        {articles.map((a) => (
          <Paper
            key={a.id}
            component={Link}
            to={`/suporte/pt-br/artigos/${a.slug}`}
            elevation={0}
            style={{
              display: "block",
              padding: 24,
              marginBottom: 12,
              border: "1px solid #dce4ef",
              borderRadius: 12,
              textDecoration: "none",
            }}
          >
            <Typography variant="h6" component="h3">
              {a.title}
            </Typography>
            <Typography>{a.content.subtitle}</Typography>
          </Paper>
        ))}
        {data.help.contactUrl && (
          <Button component="a" href={safeHref(data.help.contactUrl)} variant="outlined">
            Falar com a equipe de suporte
          </Button>
        )}
      </Box>
    </PublicShell>
  );
}
