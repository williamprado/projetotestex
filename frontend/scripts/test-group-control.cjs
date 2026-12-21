const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const babel = require("../node_modules/@babel/core");
const { JSDOM } = require("../node_modules/jsdom");
const dom = new JSDOM(
  '<!doctype html><html><body><div id="root"></div></body></html>',
  { url: "https://panel.example.test/groups", pretendToBeVisual: true }
);
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, "navigator", {
  value: dom.window.navigator,
  configurable: true
});
for (const key of ["HTMLElement", "Element", "Node"])
  global[key] = dom.window[key];
global.getComputedStyle = dom.window.getComputedStyle;
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(
  dom.window
);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
const React = require("../node_modules/react"),
  ReactDOM = require("../node_modules/react-dom");
const { act } = require("../node_modules/react-dom/test-utils");
const {
  getByText,
  getByLabelText,
  fireEvent
} = require("../node_modules/@testing-library/react/node_modules/@testing-library/dom");
const mui = require("../node_modules/@material-ui/core");
const requests = [],
  errors = [];
let failure = false,
  changed = 0;
const config = {
  whatsapp_id: 8,
  enabled: true,
  allowed_numbers: ["5577999999999"],
  group_ids: [12],
  allow_changes: false,
  welcome_text: "Olá {nome}",
  capture_leads: true,
  replies: []
};
const api = {
  get: async (url) => {
    requests.push({ method: "GET", url });
    if (failure) throw new Error("offline");
    return { data: url === "/group-management/retention" ? { report_days: 30, history_days: 30 } : config };
  },
  put: async (url, body) => {
    requests.push({ method: "PUT", url, body });
    return { data: body };
  },
  post: async (url, body) => {
    requests.push({ method: "POST", url, body });
    return { data: { deleted: body.ids.length } };
  }
};
const options = {
  babelrc: false,
  configFile: false,
  presets: [require.resolve("../node_modules/@babel/preset-react")],
  plugins: [
    require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")
  ]
};
function load(filename) {
  const file = path.resolve(
      __dirname,
      "../src/pages/GroupManagement",
      filename
    ),
    module = { exports: {} };
  const mock = (name) => {
    if (name === "react") return React;
    if (name === "@material-ui/core") return mui;
    if (name === "react-toastify")
      return {
        toast: {
          success() {},
          error(text) {
            errors.push(text);
          }
        }
      };
    if (name.endsWith("/services/api")) return api;
    if (name === "./RetentionSettings") return { __esModule: true, default: load("RetentionSettings.js") };
    throw new Error(name);
  };
  vm.runInNewContext(
    babel.transformFileSync(file, options).code,
    {
      require: mock,
      exports: module.exports,
      module,
      console,
      window,
      document,
      setTimeout,
      clearTimeout
    },
    { filename: file }
  );
  return module.exports.default;
}
const root = document.getElementById("root"),
  body = () => document.body;
const tick = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
const render = async (Component, props) => {
  await act(async () =>
    ReactDOM.render(React.createElement(Component, props), root)
  );
  await tick();
};
const unmount = async () =>
  act(async () => ReactDOM.unmountComponentAtNode(root));
async function run() {
  const History = load("HistoryPanel.js"),
    Bot = load("BotPanel.js");
  await render(History, {
    initialRows: [
      { id: 1, message: "Enviada", createdAt: "2026-10-17T10:00:00Z" },
      { id: 2, message: "Finalizada", createdAt: "2026-10-17T10:01:00Z" }
    ],
    canDelete: true,
    onChanged: async () => {
      changed++;
    }
  });
  fireEvent.click(getByLabelText(body(), "Selecionar registro 1"));
  fireEvent.click(getByText(body(), "Excluir selecionados"));
  await tick();
  assert(
    !requests.some((item) => item.method === "POST"),
    "No delete before confirmation"
  );
  fireEvent.click(getByText(body(), "Cancelar"));
  await tick();
  assert.equal(changed, 0);
  fireEvent.click(getByText(body(), "Excluir selecionados"));
  await tick();
  await act(async () =>
    fireEvent.click(getByText(body(), "Confirmar exclusão"))
  );
  await tick();
  assert.equal(
    requests.find((item) => item.method === "POST").body.ids.join(","),
    "1"
  );
  assert.equal(changed, 1);
  await unmount();
  await render(History, { initialRows: [], canDelete: false, onChanged() {} });
  assert(!body().textContent.includes("Excluir selecionados"));
  await unmount();
  const props = {
    canEdit: true,
    connections: [{ id: 8, name: "Bot teste", status: "CONNECTED" }],
    groups: [{ id: 12, subject: "Grupo teste", whatsappId: 8 }]
  };
  await render(History, { initialRows: [{ id: 7, name: "Campanha finalizada", status: "SENT", completedAt: "2026-10-17T10:00:00Z" }, { id: 8, name: "Campanha com falha", status: "FAILED", createdAt: "2026-10-17T10:00:00Z" }], canDelete: true, resource: "reports", onChanged: async () => { changed++; } });
  getByLabelText(body(), "Manter por").getBoundingClientRect = () => ({ width: 150, height: 32, top: 0, bottom: 32, left: 0, right: 150 });
  fireEvent.mouseDown(getByLabelText(body(), "Manter por")); await tick();
  fireEvent.click(getByText(body(), "90 dias")); await tick();
  await act(async () => fireEvent.click(getByText(body(), "Salvar prazo"))); await tick();
  const policySave = requests.find(item => item.url === "/group-management/retention" && item.method === "PUT");
  assert.equal(policySave.body.kind, "report"); assert.equal(policySave.body.days, 90);
  window.confirm = () => false;
  fireEvent.mouseDown(getByLabelText(body(), "Manter por")); await tick();
  fireEvent.click(getByText(body(), "30 dias")); await tick();
  await act(async () => fireEvent.click(getByText(body(), "Salvar prazo"))); await tick();
  assert.equal(requests.filter(item => item.url === "/group-management/retention" && item.method === "PUT").length, 1, "Shortening retention needs confirmation");
  window.confirm = () => true;
  fireEvent.click(getByLabelText(body(), "Selecionar relatório 7"));
  fireEvent.click(getByLabelText(body(), "Selecionar relatório 8"));
  fireEvent.click(getByText(body(), "Excluir selecionados")); await tick();
  await act(async () => fireEvent.click(getByText(body(), "Confirmar exclusão"))); await tick();
  const reportDelete = requests.find(item => item.url === "/group-management/reports/bulk-delete");
  assert.equal(reportDelete.body.ids.join(","), "7,8");
  await unmount();
  await render(Bot, props);
  assert(getByText(body(), "Bot e administração privada"));
  assert.equal(
    getByLabelText(body(), "Números administradores autorizados").value,
    "5577999999999"
  );
  fireEvent.change(
    getByLabelText(body(), "Boas-vindas na primeira mensagem do participante"),
    { target: { value: "Bem-vindo {nome}" } }
  );
  await act(async () =>
    fireEvent.click(getByText(body(), "Salvar configuração do bot"))
  );
  await tick();
  const save = requests.find((item) => item.method === "PUT" && item.url === "/group-management/bot");
  assert.equal(save.body.welcome_text, "Bem-vindo {nome}");
  assert.equal(save.body.whatsapp_id, 8);
  assert.equal(save.body.group_ids.join(","), "12");
  await unmount();
  failure = true;
  await render(Bot, props);
  assert(getByText(body(), "Tentar carregar novamente"));
  assert(!body().textContent.includes("Salvar configuração do bot"));
  await unmount();
  const before = requests.length;
  await render(Bot, { ...props, canEdit: false });
  assert.equal(requests.length, before);
  await unmount();
  const file = path.resolve(__dirname, "../src/pages/GroupManagement/index.js");
  new vm.Script(babel.transformFileSync(file, options).code, {
    filename: file
  });
  const source = fs.readFileSync(file, "utf8");
  const ast = babel.parseSync(source, { babelrc: false, configFile: false, parserOpts: { sourceType: "module", plugins: ["jsx"] } });
  const component = ast.program.body.find(item => item.type === "ExportDefaultDeclaration").declaration;
  const saveNode = component.body.body.flatMap(item => item.declarations || []).find(item => item.id?.name === "saveTemplate").init;
  const templateForm = { id: 5, name: "Template editado", messageType: "imagem", message: "Olá {{firstName}}", mediaPath: "existing.png", mediaName: "Foto.png", mediaContent: null, buttons: [{ displayText: "Ajuda", value: "ajuda" }], listItems: [], carouselCards: [], pollOptions: [] };
  const actualSaveTemplate = vm.runInNewContext(`(${source.slice(saveNode.start, saveNode.end)})`, {
    templateForm, templateSaving: false, setTemplateSaving() {}, validateInteractivePayload() { return null; },
    toast: { success() {}, error(text) { throw new Error(text); } }, api, initialTemplate: {}, setTemplateForm() {}, setTemplateFileKey() {}, refreshAll() {}
  });
  await actualSaveTemplate();
  const templateRequest = requests.find(item => item.url === "/group-management/templates/5");
  assert.equal(templateRequest.method, "PUT");
  assert.equal(templateRequest.body.mediaPath, "existing.png");
  assert.equal(templateRequest.body.message, "Olá {{firstName}}");
  assert.equal(templateRequest.body.buttons[0].value, "ajuda");
  assert.equal(errors.length, 1);
  console.log(
    "Group UI: PASS — history and reports selection/confirmation/cancel/admin, retention 30/90 and shortening confirmation, bot configuration, template media/variables/buttons and JSX compilation."
  );
  dom.window.close();
  process.exit(0);
}
run().catch(async (error) => {
  console.error(error);
  await unmount();
  dom.window.close();
  process.exit(1);
});
