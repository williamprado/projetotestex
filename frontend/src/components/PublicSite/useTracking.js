import { useCallback, useEffect, useState } from "react";

const script = (src, id) => {
  if (document.getElementById(id)) return;
  const s = document.createElement("script");
  s.id = id;
  s.src = src;
  s.async = true;
  document.head.appendChild(s);
};
export default function useTracking(pageId, config = {}, preview = false) {
  const key = `site-consent:${window.location.hostname}`;
  const [consent, setConsent] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  });
  const choose = useCallback(
    (value) => {
      const revoke =
        (consent?.analytics && !value.analytics) || (consent?.marketing && !value.marketing);
      localStorage.setItem(key, JSON.stringify(value));
      setConsent(value);
      // A reload removes already executed GTM/custom tags as well as direct SDKs after revocation.
      if (revoke) window.location.reload();
    },
    [key, consent]
  );
  useEffect(() => {
    if (preview) return;
    window.dataLayer = window.dataLayer || [];
    window.gtag =
      window.gtag ||
      function () {
        window.dataLayer.push(arguments);
      };
    window.gtag("consent", "update", {
      analytics_storage: consent?.analytics ? "granted" : "denied",
      ad_storage: consent?.marketing ? "granted" : "denied",
      ad_user_data: consent?.marketing ? "granted" : "denied",
      ad_personalization: consent?.marketing ? "granted" : "denied",
    });
    if (window.fbq) window.fbq("consent", consent?.marketing ? "grant" : "revoke");
    if (!consent?.analytics && !consent?.marketing) return;
    // GTM is mutually exclusive with direct tags; loaded only after BOTH choices since its contents are external.
    if (config.gtm) {
      if (consent.analytics && consent.marketing) {
        window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
        script(`https://www.googletagmanager.com/gtm.js?id=${config.gtm}`, "site-gtm");
      }
      return;
    }
    if ((consent.analytics && config.ga4) || (consent.marketing && config.ads)) {
      const id = consent.analytics && config.ga4 ? config.ga4 : config.ads;
      script(`https://www.googletagmanager.com/gtag/js?id=${id}`, "site-gtag");
      window.gtag("js", new Date());
      if (consent.analytics && config.ga4)
        window.gtag("config", config.ga4, { send_page_view: false });
      if (consent.marketing && config.ads) window.gtag("config", config.ads);
    }
    if (consent.marketing && config.meta) {
      if (!window.fbq) {
        const f = function () {
          f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments);
        };
        f.queue = [];
        f.loaded = true;
        f.version = "2.0";
        window.fbq = f;
        script("https://connect.facebook.net/en_US/fbevents.js", "site-meta");
      }
      window.fbq("set", "autoConfig", false, config.meta);
      window.fbq("init", config.meta);
      window.fbq("consent", "grant");
    }
  }, [config.meta, config.ga4, config.ads, config.gtm, consent, preview]);
  const event = useCallback(
    (name, extra = {}) => {
      if (preview || !consent) return;
      const data = {
        page_id: pageId,
        page_location: `${window.location.origin}${window.location.pathname}`,
        ...extra,
      }; // No query strings, contact or form content.
      if (name === "lead" && data.event_id) {
        const dedup = `site-conversion:${data.event_id}`;
        if (localStorage.getItem(dedup)) return;
        localStorage.setItem(dedup, "1");
      }
      if (config.gtm) {
        if (consent.analytics && consent.marketing)
          window.dataLayer?.push({ event: name, ...data });
        return;
      }
      if (consent.analytics && config.ga4)
        window.gtag?.(
          "event",
          name === "page_view" ? "page_view" : name === "lead" ? "generate_lead" : name,
          { ...data, send_to: config.ga4 }
        );
      if (consent.marketing && config.meta && ["page_view", "lead"].includes(name))
        window.fbq?.(
          "trackSingle",
          config.meta,
          name === "lead" ? "Lead" : "PageView",
          { page_id: pageId },
          { eventID: data.event_id || `${pageId}:view:${Date.now()}` }
        );
      if (consent.marketing && name === "lead" && config.ads && config.adsLabel)
        window.gtag?.("event", "conversion", {
          send_to: `${config.ads}/${config.adsLabel}`,
          transaction_id: data.event_id,
        });
    },
    [pageId, consent, config.meta, config.ga4, config.ads, config.adsLabel, config.gtm, preview]
  );
  useEffect(() => {
    event("page_view");
  }, [event]);
  return { consent, choose, event };
}
