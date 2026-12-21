import React, { useEffect, useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import { makeStyles } from "@material-ui/core/styles";
import {
  Box,
  Button,
  Container,
  Grid,
  Typography,
  Accordion,
  AccordionSummary,
  AccordionDetails
} from "@material-ui/core";
import ExpandMoreIcon from "@material-ui/icons/ExpandMore";
import CheckCircleIcon from "@material-ui/icons/CheckCircle";
import { SiteIcon } from "../../components/PublicSite/SiteIcon";
import LegacyLayout, { visibleLegacySections } from "../../components/PublicSite/LegacyLayout";
import PublicPlanSection from "../../components/PublicSite/PublicPlanSection";

import LandingImage from "./LandingImage";
import { ctaProps, exampleLabel, testimonialBadge, testimonialDisclosure, textOnBrand, readableBrand, safeBrandColor } from "./landingMedia";

import useSettings from "../../hooks/useSettings";
import defaultContent, { mergeContent } from "./defaultContent";

const useStyles = makeStyles(theme => ({
  page: {
    backgroundColor: "#ffffff",
    color: "#0f172a",
    fontFamily: theme.typography.fontFamily,
    overflowX: "hidden",
    "& a:focus-visible, & button:focus-visible": { outline: "3px solid #2563eb", outlineOffset: 3 }
  },
  navbar: {
    position: "sticky",
    top: 0,
    zIndex: 100,
    backgroundColor: "rgba(255,255,255,0.92)",
    backdropFilter: "blur(8px)",
    borderBottom: "1px solid #e2e8f0"
  },
  navInner: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "14px 0",
    flexWrap: "wrap",
    gap: 16
  },
  navLinks: {
    display: "flex",
    gap: 24,
    [theme.breakpoints.down("sm")]: { display: "none" }
  },
  navLink: {
    color: "#475569",
    fontWeight: 500,
    fontSize: "0.95rem",
    textDecoration: "none",
    "&:hover": { color: "#0f172a" }
  },
  brandName: {
    fontWeight: 800,
    fontSize: "1.3rem"
  },
  hero: {
    background: "linear-gradient(160deg, #ecfdf5 0%, #eff6ff 60%, #ffffff 100%)",
    padding: "72px 0 56px"
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    padding: "6px 14px",
    borderRadius: 999,
    fontSize: "0.8rem",
    fontWeight: 600,
    marginRight: 8,
    marginBottom: 8,
    border: "1px solid",
    backgroundColor: "#fff"
  },
  heroTitle: {
    fontWeight: 800,
    fontSize: "3rem",
    lineHeight: 1.15,
    marginBottom: 16,
    [theme.breakpoints.down("sm")]: { fontSize: "2.1rem" }
  },
  heroSubtitle: {
    color: "#475569",
    fontSize: "1.15rem",
    maxWidth: 640,
    marginBottom: 28
  },
  statValue: {
    fontWeight: 800,
    fontSize: "1.9rem"
  },
  statLabel: {
    color: "#64748b",
    fontSize: "0.85rem"
  },
  section: {
    padding: "72px 0"
  },
  sectionAlt: {
    padding: "72px 0",
    backgroundColor: "#f8fafc"
  },
  sectionTitle: {
    fontWeight: 800,
    fontSize: "2.2rem",
    textAlign: "center",
    marginBottom: 8,
    [theme.breakpoints.down("sm")]: { fontSize: "1.7rem" }
  },
  sectionSubtitle: {
    color: "#64748b",
    textAlign: "center",
    maxWidth: 620,
    margin: "0 auto 42px"
  },
  card: {
    backgroundColor: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 18,
    padding: 26,
    height: "100%",
    transition: "box-shadow .2s, transform .2s",
    "&:hover": {
      boxShadow: "0 16px 32px rgba(15,23,42,0.08)",
      transform: "translateY(-3px)"
    }
  },
  cardIcon: {
    fontSize: "1.9rem",
    marginBottom: 12
  },
  cardTitle: {
    fontWeight: 700,
    marginBottom: 8
  },
  cardText: {
    color: "#64748b",
    fontSize: "0.95rem"
  },
  audienceItem: {
    textAlign: "center",
    padding: 18
  },
  tagPill: {
    display: "inline-block",
    padding: "6px 14px",
    borderRadius: 999,
    backgroundColor: "#f1f5f9",
    color: "#475569",
    fontSize: "0.82rem",
    fontWeight: 600,
    margin: 4
  },
  stepNumber: {
    width: 44,
    height: 44,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#fff",
    fontWeight: 800,
    fontSize: "1.1rem",
    marginBottom: 14
  },
  checkItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 14
  },
  testimonialCard: {
    backgroundColor: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 18,
    padding: 24,
    height: "100%"
  },
  testimonialTag: {
    display: "inline-block",
    padding: "3px 10px",
    borderRadius: 999,
    fontSize: "0.72rem",
    fontWeight: 700,
    marginBottom: 12
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#fff",
    fontWeight: 700
  },
  faqAccordion: {
    borderRadius: "12px !important",
    border: "1px solid #e2e8f0",
    boxShadow: "none",
    marginBottom: 10,
    "&:before": { display: "none" }
  },
  footer: {
    backgroundColor: "#0f172a",
    color: "#cbd5e1",
    padding: "56px 0 28px"
  },
  footerLink: {
    color: "#94a3b8",
    textDecoration: "none",
    display: "block",
    marginBottom: 8,
    fontSize: "0.92rem",
    "&:hover": { color: "#fff" }
  },
  ctaButton: {
    color: "#fff",
    fontWeight: 700,
    padding: "12px 28px",
    borderRadius: 12,
    textTransform: "none",
    fontSize: "1rem"
  },
  outlineButton: {
    fontWeight: 700,
    padding: "12px 28px",
    borderRadius: 12,
    textTransform: "none",
    fontSize: "1rem"
  }
}));

const SmartLink = React.forwardRef(function SmartLink({ href, children, ...props }, ref) {
  if (href && href.startsWith("/") && !href.startsWith("//")) {
    return (
      <RouterLink ref={ref} to={href} {...props}>
        {children}
      </RouterLink>
    );
  }
  return (
    <a ref={ref} href={href || "#"} {...props}>
      {children}
    </a>
  );
});

const SalesLanding = ({ preview, previewContent }) => {
  const classes = useStyles();
  const { getPublicSetting } = useSettings();
  const [content, setContent] = useState(
    previewContent ? mergeContent(previewContent) : defaultContent
  );

  useEffect(() => {
    if (previewContent) {
      setContent(mergeContent(previewContent));
      return;
    }
    (async () => {
      try {
        const raw = await getPublicSetting("landingPageContent");
        if (raw) {
          setContent(mergeContent(JSON.parse(raw)));
        }
      } catch (_err) {
        // mantém o conteúdo padrão
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview, previewContent]);

  const primary = safeBrandColor(content.brand.primaryColor, "#10b981");
  const secondary = safeBrandColor(content.brand.secondaryColor, "#2563eb");
  const readablePrimary = readableBrand(primary), readableSecondary = readableBrand(secondary);

  const highlightTitle = (title, highlight, color) => {
    if (!highlight || !title.includes(highlight)) return title;
    const [before, after] = title.split(highlight);
    return (
      <>
        {before}
        <span style={{ color }}>{highlight}</span>
        {after}
      </>
    );
  };

  const initials = useMemo(
    () => name =>
      String(name || "?")
        .split(" ")
        .map(part => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    []
  );

  return (
    <LegacyLayout className={classes.page} content={content}>
      {/* NAVBAR */}
      <nav className={classes.navbar}>
        <Container maxWidth="lg">
          <Box className={classes.navInner}>
            <Box display="flex" alignItems="center" style={{ gap: 10 }}>
              {content.brand.logoUrl ? (
                <img src={content.brand.logoUrl} alt={content.brand.name} style={{ height: 36 }} />
              ) : (
                <Typography className={classes.brandName}>
                  {content.brand.name}
                  <span style={{ color: primary }}>.</span>
                </Typography>
              )}
            </Box>
            <Box className={classes.navLinks}>
              {(content.navbar.links || []).filter(link => !link.href?.startsWith("#") || visibleLegacySections(content).includes(link.href.slice(1))).map((link, index) => (
                <a key={index} href={link.href} className={classes.navLink}>
                  {link.href === "#depoimentos" ? exampleLabel(content) : link.label}
                </a>
              ))}
            </Box>
            <Box display="flex" style={{ gap: 10 }}>
              <Button
                component={RouterLink}
                to="/login"
                className={classes.outlineButton}
                style={{ color: readableSecondary }}
              >
                {content.navbar.loginLabel}
              </Button>
              <Button
                component={SmartLink}
                {...ctaProps({ href: content.navbar.ctaHref, newTab: content.navbar.ctaNewTab }, "/cadastro")}
                className={classes.ctaButton}
                style={{ backgroundColor: primary, color: textOnBrand(primary) }}
              >
                {content.navbar.ctaLabel}
              </Button>
            </Box>
          </Box>
        </Container>
      </nav>

      {/* HERO */}
      <header className={classes.hero}>
        <Container maxWidth="lg">
          <Grid container spacing={4} alignItems="center">
            <Grid item xs={12} md={7}>
              <Box marginBottom={2}>
                {(content.hero.badges || []).map((badge, index) => (
                  <span
                    key={index}
                    className={classes.badge}
                    style={{
                      color: index % 2 === 0 ? readablePrimary : readableSecondary,
                      borderColor: index % 2 === 0 ? primary : secondary
                    }}
                  >
                    ✦ {badge}
                  </span>
                ))}
              </Box>
              <Typography component="h1" className={classes.heroTitle}>
                {highlightTitle(content.hero.title, content.hero.highlight, readablePrimary)}
              </Typography>
              <Typography className={classes.heroSubtitle}>{content.hero.subtitle}</Typography>
              <Box display="flex" flexWrap="wrap" style={{ gap: 12 }}>
                <Button
                  component={SmartLink}
                  {...ctaProps(content.hero.primaryCta, "/cadastro")}
                  className={classes.ctaButton}
                  style={{ backgroundColor: primary, color: textOnBrand(primary) }}
                >
                  {content.hero.primaryCta?.label} →
                </Button>
                <Button
                  component={SmartLink}
                  {...ctaProps(content.hero.secondaryCta, "#contato")}
                  variant="outlined"
                  className={classes.outlineButton}
                  style={{ borderColor: readableSecondary, color: readableSecondary }}
                >
                  {content.hero.secondaryCta?.label}
                </Button>
              </Box>
              <Grid container spacing={2} style={{ marginTop: 32 }}>
                {(content.hero.stats || []).map((stat, index) => (
                  <Grid item xs={6} sm={3} key={index}>
                    <Typography
                      className={classes.statValue}
                      style={{ color: index % 2 === 0 ? readablePrimary : readableSecondary }}
                    >
                      {stat.value}
                    </Typography>
                    <Typography className={classes.statLabel}>{stat.label}</Typography>
                  </Grid>
                ))}
              </Grid>
            </Grid>
            <Grid item xs={12} md={5}>
              <LandingImage src={content.hero.imageUrl} alt={content.hero.imageAlt}>
              <Box
                style={{
                  borderRadius: 24,
                  padding: 28,
                  background: `linear-gradient(140deg, ${primary}22, ${secondary}22)`,
                  border: "1px solid #e2e8f0"
                }}
              >
                <Box
                  style={{
                    backgroundColor: "#fff",
                    borderRadius: 18,
                    padding: 22,
                    boxShadow: "0 18px 40px rgba(15,23,42,0.1)"
                  }}
                >
                  <Typography style={{ fontWeight: 700, marginBottom: 6 }}>
                    <SiteIcon value="chat" size={20} /> {content.hero.cardTitle || "Atendimento automático"}
                  </Typography>
                  <Typography variant="body2" style={{ color: "#64748b", marginBottom: 14 }}>
                    {content.hero.cardDescription || "Exemplo ilustrativo de atendimento com IA."}
                  </Typography>
                  <Box
                    style={{
                      backgroundColor: `${primary}18`,
                      borderRadius: 12,
                      padding: 12,
                      marginBottom: 10
                    }}
                  >
                    <Typography variant="body2" style={{ fontWeight: 600 }}>
                      <SiteIcon value="robot" size={20} /> {content.hero.cardLead || "Qualificação de leads com IA"}
                    </Typography>
                  </Box>
                  <Box
                    style={{
                      backgroundColor: `${secondary}14`,
                      borderRadius: 12,
                      padding: 12
                    }}
                  >
                    <Typography variant="body2" style={{ fontWeight: 600 }}>
                      <SiteIcon value="chart" size={20} /> {content.hero.cardOpportunity || "Oportunidades no CRM"}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </LandingImage>
            </Grid>
          </Grid>
        </Container>
      </header>

      {/* AUDIÊNCIAS */}
      <section className={classes.sectionAlt} id="para-quem">
        <Container maxWidth="lg">
          <Typography className={classes.sectionTitle}>{content.audiences.title}</Typography>
          <Grid container spacing={2} style={{ marginTop: 24 }}>
            {(content.audiences.items || []).map((audience, index) => (
              <Grid item xs={6} sm={4} md={2} key={index}>
                <Box className={classes.audienceItem}>
                  <SiteIcon value={audience.icon} />
                  <Typography style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                    {audience.name}
                  </Typography>
                  <Typography variant="caption" style={{ color: "#64748b" }}>
                    {audience.detail}
                  </Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Container>
      </section>

      {/* FUNCIONALIDADES */}
      <section className={classes.section} id="funcionalidades">
        <Container maxWidth="lg">
          <Typography className={classes.sectionTitle}>
            {highlightTitle(content.features.title, content.features.highlight, readableSecondary)}
          </Typography>
          <Typography className={classes.sectionSubtitle}>{content.features.subtitle}</Typography>
          <Grid container spacing={3}>
            {(content.features.items || []).map((feature, index) => (
              <Grid item xs={12} sm={6} md={4} key={index}>
                <Box className={classes.card}>
                  <SiteIcon value={feature.icon} />
                  <Typography className={classes.cardTitle}>{feature.title}</Typography>
                  <Typography className={classes.cardText}>{feature.description}</Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
          <Box textAlign="center" marginTop={4}>
            {(content.features.tags || []).map((tag, index) => (
              <span key={index} className={classes.tagPill}>
                {tag}
              </span>
            ))}
          </Box>
        </Container>
      </section>

      {/* COMO FUNCIONA */}
      <section className={classes.sectionAlt} id="como-funciona">
        <Container maxWidth="lg">
          <Typography className={classes.sectionTitle}>{content.steps.title}</Typography>
          <Typography className={classes.sectionSubtitle}>{content.steps.subtitle}</Typography>
          <Grid container spacing={3}>
            {(content.steps.items || []).map((step, index) => (
              <Grid item xs={12} sm={6} md={3} key={index}>
                <Box className={classes.card}>
                  <Box
                    className={classes.stepNumber}
                    style={{
                      background: `linear-gradient(135deg, ${readablePrimary}, ${readableSecondary})`
                    }}
                  >
                    {index + 1}
                  </Box>
                  <Typography className={classes.cardTitle}>{step.title}</Typography>
                  <Typography className={classes.cardText}>{step.description}</Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Container>
      </section>

      {/* POR QUE ESCOLHER */}
      <section className={classes.section} id="beneficios">
        <Container maxWidth="lg">
          <Typography className={classes.sectionTitle}>{content.why.title}</Typography>
          <Typography className={classes.sectionSubtitle}>{content.why.subtitle}</Typography>
          <Grid container spacing={2}>
            {(content.why.items || []).map((item, index) => (
              <Grid item xs={12} sm={6} md={4} key={index}>
                <Box className={classes.checkItem}>
                  <CheckCircleIcon style={{ color: primary, fontSize: 20, marginTop: 2 }} />
                  <Typography style={{ fontSize: "0.98rem" }}>{item}</Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Container>
      </section>

      {/* DEPOIMENTOS */}
      <section className={classes.sectionAlt} id="depoimentos">
        <Container maxWidth="lg">
          <Typography className={classes.sectionTitle}>
            {highlightTitle(
              content.testimonials.title,
              content.testimonials.highlight,
              readablePrimary
            )}
          </Typography>
          <Typography className={classes.sectionSubtitle}>
            {content.testimonials.subtitle}
            {testimonialDisclosure(content.testimonials) && <span style={{ display: "block", marginTop: 8 }}>{testimonialDisclosure(content.testimonials)}</span>}
          </Typography>
          <Grid container spacing={3}>
            {(content.testimonials.items || []).map((testimonial, index) => (
              <Grid item xs={12} sm={6} md={3} key={index}>
                <Box className={classes.testimonialCard}>
                  {testimonialBadge(content.testimonials, testimonial) && <span
                    className={classes.testimonialTag}
                    style={{
                      backgroundColor: index % 2 === 0 ? `${primary}1c` : `${secondary}18`,
                      color: index % 2 === 0 ? readablePrimary : readableSecondary
                    }}
                  >
                    {testimonialBadge(content.testimonials, testimonial)}
                  </span>}
                  <Typography variant="body2" style={{ color: "#475569", marginBottom: 16 }}>
                    "{testimonial.text}"
                  </Typography>
                  <Box display="flex" alignItems="center" style={{ gap: 10 }}>
                    <LandingImage src={testimonial.imageUrl} alt={testimonial.imageAlt} avatar>
                    <Box
                      className={classes.avatar}
                      style={{
                        background: `linear-gradient(135deg, ${readablePrimary}, ${readableSecondary})`
                      }}
                    >
                      {initials(testimonial.name)}
                    </Box></LandingImage>
                    <Box>
                      <Typography style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                        {testimonial.name}
                      </Typography>
                      <Typography variant="caption" style={{ color: "#64748b" }}>
                        {testimonial.role}
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Container>
      </section>

      {/* SOBRE */}
      <section className={classes.section} id="sobre">
        <Container maxWidth="lg">
          <Typography className={classes.sectionTitle}>{content.about.tagline}</Typography>
          <Typography className={classes.sectionSubtitle}>{content.about.subtitle}</Typography>
          <Grid container spacing={3}>
            <Grid item xs={12} md={7}>
              <Box className={classes.card}>
                <Typography className={classes.cardTitle} style={{ fontSize: "1.2rem" }}>
                  {content.about.title}
                </Typography>
                <Typography className={classes.cardText} style={{ marginBottom: 16 }}>
                  {content.about.description}
                </Typography>
                {(content.about.bullets || []).map((bullet, index) => (
                  <Box key={index} className={classes.checkItem} style={{ marginBottom: 8 }}>
                    <CheckCircleIcon style={{ color: primary, fontSize: 18, marginTop: 2 }} />
                    <Typography style={{ fontSize: "0.95rem" }}>{bullet}</Typography>
                  </Box>
                ))}
              </Box>
            </Grid>
            <Grid item xs={12} md={5}>
              <Box
                className={classes.card}
                style={{
                  background: `linear-gradient(140deg, ${primary}14, ${secondary}14)`
                }}
              >
                <Typography style={{ fontSize: "1.6rem", marginBottom: 8 }}>💚</Typography>
                <Typography className={classes.cardTitle} style={{ fontSize: "1.1rem" }}>
                  {content.about.missionTitle}
                </Typography>
                <Typography className={classes.cardText}>{content.about.mission}</Typography>
              </Box>
            </Grid>
          </Grid>
        </Container>
      </section>

      {/* FAQ */}
      <section className={classes.sectionAlt} id="faq">
        <Container maxWidth="md">
          <Typography className={classes.sectionTitle}>{content.faq.title}</Typography>
          <Typography className={classes.sectionSubtitle}>{content.faq.subtitle}</Typography>
          {(content.faq.items || []).map((item, index) => (
            <Accordion key={index} className={classes.faqAccordion}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography style={{ fontWeight: 600 }}>{item.question}</Typography>
              </AccordionSummary>
              <AccordionDetails>
                <Typography variant="body2" style={{ color: "#475569" }}>
                  {item.answer}
                </Typography>
              </AccordionDetails>
            </Accordion>
          ))}
          <Box textAlign="center" marginTop={3}>
            <Typography variant="body2" style={{ color: "#64748b" }}>
              {content.faq.footerText}{" "}
              <a href={content.faq.footerLinkHref} style={{ color: readableSecondary, fontWeight: 700 }}>
                {content.faq.footerLinkLabel}
              </a>
            </Typography>
          </Box>
        </Container>
      </section>

      <section id="planos"><PublicPlanSection config={content.pricing} preview={preview} /></section>

      {/* CTA FINAL */}
      <section
        className={classes.section}
        id="contato"
        style={{ background: `linear-gradient(135deg, ${readablePrimary}, ${readableSecondary})` }}
      >
        <Container maxWidth="md" style={{ textAlign: "center" }}>
          <Typography className={classes.sectionTitle} style={{ color: "#fff" }}>
            {content.finalCta?.title || "Conheça as possibilidades para sua operação"}
          </Typography>
          <Typography style={{ color: "#ffffff", marginBottom: 28 }}>
            {content.finalCta?.subtitle || "Fale com nossa equipe e conheça as condições disponíveis."}
          </Typography>
          <Button
            component={SmartLink}
            {...ctaProps(content.finalCta, content.hero.primaryCta?.href || "/cadastro")}
            className={classes.ctaButton}
            style={{ backgroundColor: "#fff", color: "#0f172a" }}
          >
            {content.finalCta?.label || content.navbar.ctaLabel}
          </Button>
        </Container>
      </section>

      {/* FOOTER */}
      <footer className={classes.footer}>
        <Container maxWidth="lg">
          <Grid container spacing={4}>
            <Grid item xs={12} md={4}>
              <Typography className={classes.brandName} style={{ color: "#fff" }}>
                {content.brand.name}
                <span style={{ color: primary }}>.</span>
              </Typography>
              <Typography variant="body2" style={{ color: "#94a3b8", marginTop: 8 }}>
                {content.footer.description}
              </Typography>
            </Grid>
            {(content.footer.columns || []).map((column, index) => (
              <Grid item xs={6} sm={4} md={2} key={index}>
                <Typography style={{ fontWeight: 700, color: "#fff", marginBottom: 12 }}>
                  {column.title}
                </Typography>
                {(column.links || []).map((link, linkIndex) => (
                  <SmartLink key={linkIndex} href={link.href} className={classes.footerLink}>
                    {link.href === "#depoimentos" ? exampleLabel(content) : link.label}
                  </SmartLink>
                ))}
              </Grid>
            ))}
          </Grid>
          <Box
            marginTop={5}
            paddingTop={3}
            borderTop="1px solid rgba(255,255,255,0.1)"
            textAlign="center"
          >
            <Typography variant="caption" style={{ color: "#64748b" }}>
              © {new Date().getFullYear()} {content.brand.name}. {content.footer.copyright}
            </Typography>
          </Box>
        </Container>
      </footer>
    </LegacyLayout>
  );
};

export default SalesLanding;
