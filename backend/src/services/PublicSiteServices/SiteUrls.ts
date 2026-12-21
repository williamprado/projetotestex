export const pagePath = (doc: any): string =>
  `${
    {
      sales: "/vendas/",
      vsl: "/vsl/",
      capture: "/cadastro/",
      article: "/suporte/pt-br/artigos/",
      category: "/suporte/pt-br?categoria="
    }[doc.kind] || "/"
  }${doc.slug}`;
