/* Focused UI checks with actual React/Material UI; no application build or external API. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert"),
  babel = require("../node_modules/@babel/core");
const { JSDOM } = require("../node_modules/jsdom");
const dom = new JSDOM(
  '<!doctype html><html><body><div id="root"></div></body></html>',
  {
    url: "https://panel.example.test/settings?tab=mcp",
    pretendToBeVisual: true,
  }
);
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
for (const key of ["HTMLElement", "Element", "Node"])
  global[key] = dom.window[key];
global.getComputedStyle = dom.window.getComputedStyle;
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(
  dom.window
);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
const React = require("../node_modules/react"),
  ReactDOM = require("../node_modules/react-dom"),
  { act } = require("../node_modules/react-dom/test-utils");
const {
  fireEvent,
  getByText,
  getByLabelText,
  queryByText,
} = require("../node_modules/@testing-library/react/node_modules/@testing-library/dom");
const context = React.createContext({
  user: { companyId: 1, profile: "admin" },
  isAuth: true,
  loading: false,
});
const id = "10000000-0000-4000-8000-000000000001",
  items = [],
  requests = [],
  errors = [];
let readFailure = false;
let pendingScopes = ["crm.read"];
const api = {
  get: async (url) => {
    requests.push({ method: "GET", url });
    if (readFailure)
      throw { response: { data: { error: "Falha de leitura" } } };
    if (url === "/company-mcp")
      return { data: { connections: items.map((c) => ({ ...c })) } };
    if (url.endsWith("/calls"))
      return {
        data: [
          {
            id: "call-1",
            tool: "leads_list",
            status: "success",
            created_at: new Date().toISOString(),
          },
        ],
      };
    if (url.endsWith("/clients")) return { data: [] };
    return {
      data: {
        name: "CRM AI",
        client_name: "Test AI",
        company_id: 1,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        scopes: pendingScopes,
      },
    };
  },
  post: async (url, body) => {
    requests.push({ method: "POST", url, body });
    if (url === "/company-mcp") {
      items.push({ id, name: body.name, ...body });
      return {
        data: {
          id,
          token: "wamcp_test_visible_once",
          expiresAt: "2027-01-01T00:00:00Z",
        },
      };
    }
    return { data: { revoked: true } };
  },
  put: async (url, body) => {
    requests.push({ method: "PUT", url, body });
    Object.assign(items[0], body);
    return { data: {} };
  },
  delete: async (url) => {
    requests.push({ method: "DELETE", url });
    if (url.endsWith("/permanent")) items.splice(0, 1);
    else items[0].active = false;
    return { data: { revoked: true } };
  },
};
const options = {
  babelrc: false,
  configFile: false,
  presets: [require.resolve("../node_modules/@babel/preset-react")],
  plugins: [
    require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs"),
  ],
};
function load(relative) {
  const filename = path.resolve(__dirname, "../src", relative),
    module = { exports: {} };
  const mock = (name) => {
    if (name.endsWith("/components/CompanyMcpSettings"))
      return load("components/CompanyMcpSettings/index.js");
    if (name.endsWith("/components/ForbiddenPage"))
      return () => React.createElement("div", null, "Forbidden");
    if (name.includes("/AuthContext")) return { AuthContext: context };
    if (name.endsWith("/constants/mcpScopes"))
      return load("constants/mcpScopes.js");
    if (name.endsWith("/constants/workspaceMenuOptions"))
      return load("constants/workspaceMenuOptions.js");
    if (name.endsWith("/services/api")) return api;
    if (name.endsWith("/config"))
      return { getBackendUrl: () => "https://api.example.test" };
    if (name === "react-toastify")
      return {
        toast: {
          success: () => {},
          info: () => {},
          error: (e) => errors.push(e),
        },
      };
    if (name === "@material-ui/icons")
      return new Proxy(
        {},
        {
          get: () => () => React.createElement("span", { "aria-hidden": true }),
        }
      );
    return require(require.resolve(name, {
      paths: [path.resolve(__dirname, "../node_modules")],
    }));
  };
  vm.runInNewContext(
    babel.transformFileSync(filename, options).code,
    {
      module,
      exports: module.exports,
      require: mock,
      console,
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      URLSearchParams,
      URL,
      setTimeout,
      clearTimeout,
    },
    { filename }
  );
  return module.exports.default || module.exports;
}
const tick = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 250));
  });
};
const body = () => document.body;
async function run() {
  for (const file of [
    "pages/SettingsCustom/index.js",
    "routes/index.js",
    "pages/CompanyMcp/index.js",
    "layout/index.js",
    "constants/workspaceMenuOptions.js",
  ])
    babel.transformFileSync(path.resolve(__dirname, "../src", file), options);
  const Settings = load("components/CompanyMcpSettings/index.js");
  const settingsSource = fs.readFileSync(
    path.resolve(__dirname, "../src/pages/SettingsCustom/index.js"),
    "utf8"
  );
  assert(
    !settingsSource.includes("<CompanyMcpSettings"),
    "MCP must be independent of Settings"
  );
  assert(
    settingsSource.includes('history.replace("/mcp")'),
    "Old links redirect to the standalone module"
  );
  const menu = load("constants/workspaceMenuOptions.js");
  assert(
    menu.DEFAULT_WORKSPACE_MENU_LAYOUT.find(
      (g) => g.id === "sistema"
    ).items.includes("mcp-ia-externa")
  );
  const sidebar = load("utils/sidebarLayout.js");
  const migrated = sidebar.hydrateSidebarLayout(
    {
      version: 2,
      groups: [
        { id: "sistema", title: "Sistema", items: ["configuracoes"] },
        { id: "custom", title: "Custom", items: ["dashboard"] },
      ],
    },
    ["configuracoes", "dashboard", "mcp-ia-externa"]
  );
  assert(migrated.groups[0].items.includes("mcp-ia-externa"));
  assert(!migrated.groups[1].items.includes("mcp-ia-externa"));
  await act(async () =>
    ReactDOM.render(
      React.createElement(Settings),
      document.getElementById("root")
    )
  );
  await tick();
  assert(getByText(body(), "Nenhuma IA externa conectada."));
  assert(body().textContent.includes("empresa #1"));
  fireEvent.click(getByText(body(), "Nova integração MCP"));
  await tick();
  assert(getByLabelText(body(), "Consultar CRM").checked);
  assert(!getByLabelText(body(), "Alterar CRM").checked);
  assert(
    !queryByText(
      body(),
      "GLOBAL · Empresas, assinaturas e saúde (somente Superadmin)"
    )
  );
  fireEvent.change(getByLabelText(body(), "Nome da integração"), {
    target: { value: "CRM AI" },
  });
  fireEvent.click(getByLabelText(body(), "Alterar CRM"));
  assert(body().textContent.includes("A IA poderá alterar registros"));
  await act(async () => fireEvent.click(getByText(body(), "Salvar")));
  await tick();
  const create = requests.find(
    (r) => r.method === "POST" && r.url === "/company-mcp"
  );
  assert(create.body.scopes.includes("crm.write"));
  assert(!("companyId" in create.body));
  assert(
    getByLabelText(
      body(),
      "Authorization (cliente com cabeçalhos)"
    ).value.includes("wamcp_test_visible_once")
  );
  fireEvent.click(getByText(body(), "Já copiei · fechar"));
  await tick();
  assert(!body().textContent.includes("wamcp_test_visible_once"));
  fireEvent.click(getByText(body(), "Permissões e estado"));
  await tick();
  fireEvent.click(getByText(body(), "Liberar todas as ferramentas da empresa"));
  fireEvent.click(getByLabelText(body(), "Integração habilitada"));
  await act(async () => fireEvent.click(getByText(body(), "Salvar")));
  await tick();
  assert.equal(requests.find((r) => r.method === "PUT").body.active, false);
  assert(
    requests
      .find((r) => r.method === "PUT")
      .body.scopes.includes("messages.write")
  );
  assert(
    requests
      .find((r) => r.method === "PUT")
      .body.scopes.includes("social.write")
  );
  assert(
    !requests
      .find((r) => r.method === "PUT")
      .body.scopes.includes("superadmin.read")
  );
  assert(getByText(body(), "Desabilitada"));
  await act(async () => fireEvent.click(getByText(body(), "Execuções")));
  await tick();
  assert(getByText(body(), "leads_list · success"));
  fireEvent.click(getByText(body(), "Fechar"));
  await tick();
  fireEvent.click(getByText(body(), "Revogar acesso"));
  await tick();
  assert(
    !requests.some((r) => r.method === "DELETE"),
    "Revocation requires confirmation"
  );
  await act(async () =>
    fireEvent.click(getByText(body(), "Confirmar revogação"))
  );
  await tick();
  assert(requests.some((r) => r.method === "DELETE"));
  fireEvent.click(getByText(body(), "Excluir integração"));
  await tick();
  assert(!requests.some(r => r.url.endsWith("/permanent")));
  fireEvent.click(getByText(body(), "Cancelar"));
  await tick();
  assert.equal(items.length, 1);
  fireEvent.click(getByText(body(), "Excluir integração"));
  await tick();
  await act(async () => fireEvent.click(getByText(body(), "Excluir definitivamente")));
  await tick();
  assert.equal(items.length, 0);
  assert(requests.some(r => r.method === "DELETE" && r.url.endsWith("/permanent")));
  await act(async () =>
    ReactDOM.unmountComponentAtNode(document.getElementById("root"))
  );
  readFailure = true;
  await act(async () =>
    ReactDOM.render(
      React.createElement(Settings),
      document.getElementById("root")
    )
  );
  await tick();
  assert(getByText(body(), "Falha de leitura"));
  assert(getByText(body(), "Nova integração MCP").closest("button").disabled);
  await act(async () =>
    ReactDOM.unmountComponentAtNode(document.getElementById("root"))
  );
  readFailure = false;
  const Standalone = load("pages/CompanyMcp/index.js");
  await act(async () =>
    ReactDOM.render(
      React.createElement(Standalone),
      document.getElementById("root")
    )
  );
  await tick();
  assert.equal(document.querySelector("h1").textContent, "MCP / IA externa");
  await act(async () =>
    ReactDOM.unmountComponentAtNode(document.getElementById("root"))
  );
  const Authorize = load("pages/McpAuthorize/index.js");
  await act(async () =>
    ReactDOM.render(
      React.createElement(Authorize),
      document.getElementById("root")
    )
  );
  await tick();
  assert(getByText(body(), "Autorizar IA externa"));
  assert(
    getByText(body(), "https://chatgpt.com/connector_platform_oauth_redirect")
  );
  assert(getByText(body(), "crm.read"));
  assert(getByText(body(), "Autorizar acesso"));
  assert(
    !requests.some(
      (r) =>
        r.url.startsWith("/company-mcp-authorizations") && r.method === "POST"
    ),
    "OAuth requires explicit consent"
  );
  await act(async () =>
    ReactDOM.unmountComponentAtNode(document.getElementById("root"))
  );
  pendingScopes = ["superadmin.read"];
  await act(async () =>
    ReactDOM.render(
      React.createElement(Authorize),
      document.getElementById("root")
    )
  );
  await tick();
  assert(getByText(body(), "Autorizar acesso").closest("button").disabled);
  assert(body().textContent.includes("ACESSO GLOBAL DE LEITURA"));
  await act(async () =>
    ReactDOM.unmountComponentAtNode(document.getElementById("root"))
  );
  dom.window.close();
  assert.equal(errors.length, 0);
  console.log(
    "MCP UI: PASS — defaults/read-only, company scope, permissions, one-time secret, edit, audit, revocation confirmation, read failures and explicit OAuth consent; JSX compilation PASS."
  );
}
run()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(String(e.message || e).slice(0, 500));
    ReactDOM.unmountComponentAtNode(document.getElementById("root"));
    dom.window.close();
    process.exit(1);
  });
