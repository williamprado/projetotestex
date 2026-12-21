import React from "react";
import Markdown from "markdown-to-jsx";
import { safeHref } from "./siteUtils";
// Raw HTML is disabled. Links and images use the same HTTPS/internal URL policy as the editor.
export default function RichContent({ children, anchorPrefix }) {
  let index = 0;
  const heading =
    (level) =>
    ({ children: label }) =>
      React.createElement(
        `h${level}`,
        { id: anchorPrefix ? `${anchorPrefix}-${index++}` : undefined },
        label
      );
  return (
    <Markdown
      options={{
        disableParsingRawHTML: true,
        forceBlock: true,
        overrides: {
          h1: { component: heading(2) },
          h2: { component: heading(2) },
          h3: { component: heading(3) },
          h4: { component: heading(4) },
          h5: { component: heading(5) },
          h6: { component: heading(6) },
          a: {
            component: ({ href, children: label }) =>
              safeHref(href) ? (
                <a href={safeHref(href)} rel="noopener noreferrer">
                  {label}
                </a>
              ) : (
                <span>{label}</span>
              ),
          },
          img: {
            component: ({ src, alt }) =>
              safeHref(src) ? (
                <img
                  src={safeHref(src)}
                  alt={alt || ""}
                  loading="lazy"
                  style={{ maxWidth: "100%", height: "auto" }}
                />
              ) : null,
          },
        },
      }}
    >
      {String(children || "")}
    </Markdown>
  );
}
