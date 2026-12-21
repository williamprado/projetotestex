import React, { useEffect, useRef, useState } from "react";

export default function GroupAvatar({ group, scope, loader, version = 0, prominent = false }) {
  const root = useRef(null);
  const [visible, setVisible] = useState(prominent);
  const [photo, setPhoto] = useState(null);
  const identity = `${scope}:${group.whatsappId}:${group.id}:${version}`;
  useEffect(() => {
    if (prominent || typeof IntersectionObserver === "undefined") { setVisible(true); return undefined; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "80px" });
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, [prominent, identity]);
  useEffect(() => {
    let current = true;
    setPhoto(null);
    if (visible && scope && group.whatsappId && group.id) {
      loader(scope, group, version).then(url => { if (current) setPhoto(url ? { identity, url } : null); });
    }
    return () => { current = false; };
  }, [identity, visible, loader]);
  const url = photo?.identity === identity ? photo.url : null;
  const size = prominent ? 96 : 44;
  return <span ref={root} style={{ width: size, height: size, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: prominent ? 18 : 12, background: "linear-gradient(135deg, #e0e7ff, #ccfbf1)", color: "#164e63", fontWeight: 700, fontSize: prominent ? 32 : 18, marginBottom: prominent ? 12 : 0 }}>
    {url ? <img src={url} alt={`Foto de ${group.subject || "grupo"}`} width={size} height={size} loading={prominent ? "eager" : "lazy"} referrerPolicy="no-referrer" onError={() => setPhoto(null)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span aria-label={`Grupo ${group.subject || "sem foto"}`}>{String(group.subject || "G").charAt(0).toUpperCase()}</span>}
  </span>;
}
