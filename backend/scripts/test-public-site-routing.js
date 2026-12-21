/* Real Express route composition, isolated from DB/providers and legacy application boot. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const ts = require("../node_modules/typescript"),
  express = require("../node_modules/express"),
  http = require("http");
const auth = (req, res, next) => {
  if (req.headers.authorization !== "Bearer valid-test")
    return res.status(401).json({ error: "ERR_SESSION_EXPIRED" });
  req.user = { companyId: 1, id: 1, profile: "admin" };
  next();
};
const controller = new Proxy(
  {},
  { get: (_, name) => (req, res) => res.json({ handler: name }) }
);
function load(relative) {
  const filename = path.resolve(__dirname, "../src", relative),
    module = { exports: {} };
  const requireMock = name => {
    if (name === "express") return express;
    if (name === "multer") return require("../node_modules/multer");
    if (name.endsWith("/isAuth")) return auth;
    if (name.includes("Controller")) return controller;
    if (name.includes("SiteStore")) return { scope: async () => 1 };
    if (name.includes("SiteAssets"))
      return { storeAsset: async () => "/asset" };
    if (name.includes("SiteSeo"))
      return {
        sitemap: async () => "<urlset/>",
        seoHtml: async () => "<html/>"
      };
    if (name === "./publicSiteRoutes")
      return load("routes/publicSiteRoutes.ts").default;
    if (name.startsWith(".")) {
      const router = express.Router();
      // Reproduce the legacy unscoped guards in their real positions in index.ts.
      if (
        [
          "tutorialVideoRoutes",
          "sliderHomeRoutes",
          "profissionalRoutes",
          "servicoRoutes",
          "proposalRoutes"
        ].some(part => name.endsWith(part))
      )
        router.use(auth);
      return router;
    }
    throw Error("Unexpected import: " + name);
  };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true
      }
    }).outputText,
    { module, exports: module.exports, require: requireMock, console },
    { filename }
  );
  return module.exports;
}
async function run() {
  const app = express();
  app.use(express.json());
  app.use(load("routes/index.ts").default);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const request = (method, pathname, authorization) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: server.address().port,
          path: pathname,
          method,
          headers: authorization ? { authorization } : {}
        },
        res => {
          let body = "";
          res.on("data", chunk => (body += chunk));
          res.on("end", () => resolve({ status: res.statusCode, body }));
        }
      );
      req.on("error", reject);
      req.end();
    });
  try {
    for (const pathname of [
      "/public-site/root",
      "/public-site/pages/sales/wa-painel",
      "/public-site/pages/vsl/campanha",
      "/public-site/pages/capture/cadastro",
      "/public-site/help",
      "/public-site/help/articles/introducao",
      "/public-site/sitemap.xml",
      "/public-site/seo?path=/vendas/wa-painel"
    ]) {
      for (const token of [
        undefined,
        "Bearer expired-test",
        "Bearer valid-test"
      ])
        assert.strictEqual(
          (await request("GET", pathname, token)).status,
          200,
          pathname
        );
    }
    for (const pathname of [
      "/public-site/submissions/page",
      "/public-site/help/articles/article/feedback"
    ])
      assert.strictEqual(
        (await request("POST", pathname)).status,
        200,
        pathname
      );
    for (const [method, pathname] of [
      ["GET", "/site-admin"],
      ["PUT", "/site-admin/identity"],
      ["POST", "/site-admin/documents"],
      ["PUT", "/site-admin/documents/id"],
      ["POST", "/site-admin/documents/id/publish"],
      ["GET", "/site-admin/documents/id/versions"],
      ["POST", "/site-admin/import-legacy"],
      ["GET", "/site-admin/submissions"],
      ["POST", "/site-admin/generate"]
    ]) {
      assert.strictEqual(
        (await request(method, pathname)).status,
        401,
        pathname
      );
      assert.strictEqual(
        (await request(method, pathname, "Bearer expired-test")).status,
        401,
        pathname
      );
      assert.strictEqual(
        (await request(method, pathname, "Bearer valid-test")).status,
        200,
        pathname
      );
    }
    console.log(
      "PASS public-site routing: anonymous/expired-session public access; authenticated admin remains protected"
    );
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
