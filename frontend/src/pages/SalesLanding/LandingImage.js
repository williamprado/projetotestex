import React, { useEffect, useState } from "react";
import { safeLandingLink } from "./landingMedia";
export default function LandingImage({ src, alt, avatar = false, children }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const url = safeLandingLink(src);
  if (!url || failed) return children || null;
  return <img src={url} alt={alt || ""} loading={avatar ? "lazy" : "eager"} decoding="async" onError={() => setFailed(true)} style={avatar ? { width: 44, height: 44, borderRadius: "50%", objectFit: "cover", flexShrink: 0 } : { display: "block", width: "100%", height: "auto", aspectRatio: "16 / 10", objectFit: "contain", borderRadius: 18 }} />;
}
