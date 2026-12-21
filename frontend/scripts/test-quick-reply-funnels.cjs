/* Focused DOM flows using the actual page/components. Network and media picker are isolated. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert"),
  babel = require("../node_modules/@babel/core");
const { JSDOM } = require("../node_modules/jsdom");
const dom = new JSDOM(
  '<!doctype html><html><head></head><body><div id="root"></div></body></html>',
  { url: "http://localhost:4317", pretendToBeVisual: true }
);
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, "navigator", {
  value: dom.window.navigator,
  configurable: true,
});
global.HTMLElement = dom.window.HTMLElement;
global.Element = dom.window.Element;
global.Node = dom.window.Node;
global.getComputedStyle = dom.window.getComputedStyle;
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(
  dom.window
);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
// JSDOM has no layout; give menu anchors a box. Pixel QA uses a real browser separately.
dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({
  top: 0,
  left: 0,
  right: 320,
  bottom: 40,
  width: 320,
  height: 40,
  x: 0,
  y: 0,
  toJSON: () => ({}),
});
const React = require("../node_modules/react"),
  ReactDOM = require("../node_modules/react-dom"),
  { act } = require("../node_modules/react-dom/test-utils");
const {
  fireEvent,
  getByText,
  getByLabelText,
  getAllByText,
  queryByText,
} = require("../node_modules/@testing-library/react/node_modules/@testing-library/dom");
const root = path.resolve(__dirname, "../src"),
  cache = new Map(),
  errors = [];
const state = {
  groups: [
    {
      id: 1,
      name: "WA Painel — Implantação",
      description: "Modelos para cada momento da implantação.",
      sortOrder: 0,
    },
    {
      id: 2,
      name: "Renovação",
      description: "Acompanhamento da renovação.",
      sortOrder: 1,
    },
  ],
  stages: [
    { id: 10, groupId: 1, name: "Boas-vindas", sortOrder: 0 },
    { id: 11, groupId: 1, name: "Diagnóstico", sortOrder: 1 },
    { id: 12, groupId: 1, name: "Configuração", sortOrder: 2 },
    { id: 13, groupId: 1, name: "Treinamento", sortOrder: 3 },
    { id: 14, groupId: 1, name: "Conclusão", sortOrder: 4 },
    { id: 20, groupId: 2, name: "Geral", sortOrder: 0 },
  ],
  replies: [
    {
      id: 100,
      groupId: 1,
      stageId: 10,
      shortcut: "implantacao-ola",
      message: "Olá, {{firstName}}! Vamos preparar sua implantação.",
      sortOrder: 0,
    },
    {
      id: 101,
      groupId: 1,
      stageId: 11,
      shortcut: "diagnostico",
      message: "Qual é o principal objetivo da sua equipe?",
      sortOrder: 0,
    },
    {
      id: 102,
      groupId: 1,
      stageId: 12,
      shortcut: "configurar",
      message: "Confira o guia de configuração antes do treinamento.",
      mediaUrl: "https://example.test/guia.pdf",
      mediaName: "guia.pdf",
      sortOrder: 0,
    },
    {
      id: 103,
      groupId: 2,
      stageId: 20,
      shortcut: "renovar",
      message: "Mensagem exclusiva do outro funil.",
      sortOrder: 0,
    },
    {
      id: 104,
      groupId: null,
      stageId: null,
      shortcut: "avulsa",
      message: "Resposta sem classificação.",
      sortOrder: 0,
    },
  ],
};
const copy = (x) => JSON.parse(JSON.stringify(x));
const api = {
  get: async (url) => ({
    data: url.endsWith("/media")
      ? new dom.window.Blob(["sample"], { type: "application/pdf" })
      : copy(
          url === "/quick-reply-groups"
            ? state.groups
            : url === "/quick-reply-stages"
            ? state.stages
            : { records: state.replies, hasMore: false }
        ),
  }),
  post: async (url, body) => {
    if (url === "/quick-reply-groups") {
      const row = {
        id: Math.max(...state.groups.map((g) => g.id)) + 1,
        ...body,
      };
      state.groups.push(row);
      state.stages.push({
        id: Math.max(...state.stages.map((s) => s.id)) + 1,
        groupId: row.id,
        name: "Geral",
        sortOrder: 0,
      });
      return { data: copy(row) };
    }
    if (url === "/quick-reply-stages") {
      const row = {
        id: Math.max(...state.stages.map((s) => s.id)) + 1,
        ...body,
      };
      state.stages.push(row);
      return { data: copy(row) };
    }
    if (url === "/quick-replies") {
      const row = {
        id: Math.max(...state.replies.map((r) => r.id)) + 1,
        ...body,
        sortOrder: 99,
      };
      state.replies.push(row);
      return { data: copy(row) };
    }
    throw Error("Unexpected POST " + url);
  },
  put: async (url, body) => {
    const reply = state.replies.find((r) => r.id === Number(url.split("/")[2]));
    if (reply) {
      Object.assign(reply, body);
      return { data: copy(reply) };
    }
    throw Error("Unexpected PUT " + url);
  },
  delete: async () => {
    throw Error("Unexpected deletion in UI contract");
  },
};
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const requireMock = (name) => {
    if (name === "react-toastify")
      return { toast: { success: () => {}, error: (e) => errors.push(e) } };
    if (!name.startsWith("."))
      return require(require.resolve(name, {
        paths: [path.resolve(__dirname, "../node_modules")],
      }));
    let target = path.resolve(path.dirname(filename), name);
    if (!path.extname(target))
      target = fs.existsSync(target + ".js")
        ? target + ".js"
        : path.join(target, "index.js");
    if (target.endsWith(path.join("services", "api.js")))
      return { __esModule: true, default: api };
    if (target.includes("MediaDrivePickerModal"))
      return { __esModule: true, default: () => null };
    if (target.includes("errors" + path.sep + "toastError"))
      return { __esModule: true, default: (e) => errors.push(e.message) };
    return load(target);
  };
  const code = babel.transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: [require.resolve("../node_modules/@babel/preset-react")],
    plugins: [
      require.resolve(
        "../node_modules/@babel/plugin-transform-modules-commonjs"
      ),
    ],
  }).code;
  vm.runInNewContext(
    code,
    {
      module,
      exports: module.exports,
      require: requireMock,
      console,
      process,
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      HTMLElement: dom.window.HTMLElement,
      requestAnimationFrame: global.requestAnimationFrame,
      URL,
      File: dom.window.File,
      FormData: dom.window.FormData,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
    },
    { filename }
  );
  return module.exports;
}
const page = load(path.join(root, "pages/QuickMessages/index.js")).default;
const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
async function changeSelect(label, option) {
  await act(async () => {
    fireEvent.mouseDown(getByLabelText(document.body, label));
    await flush();
  });
  await act(async () => {
    fireEvent.click(
      getByText(document.body, option, { selector: 'li[role="option"]' })
    );
    await flush();
  });
}
function snapshot(name) {
  const dir = process.env.QUICK_REPLY_QA_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  const css = [...document.querySelectorAll("style")]
    .flatMap((el) => {
      try {
        return [...el.sheet.cssRules].map((r) => r.cssText);
      } catch {
        return [];
      }
    })
    .join("\n").replace(/[ \t]+$/gm, "");
  fs.writeFileSync(
    path.join(dir, name + ".html"),
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA — funis de respostas rápidas</title><style>html,body,#root{margin:0;height:100%;font-family:Arial,sans-serif}*{box-sizing:border-box}${css}</style></head><body>${
      document.getElementById("root").outerHTML
    }</body></html>`
  );
}
(async () => {
  await act(async () => {
    ReactDOM.render(React.createElement(page), document.getElementById("root"));
    await flush();
  });
  assert(getByText(document.body, "Resposta sem classificação."));
  assert(!queryByText(document.body, "Mensagem exclusiva do outro funil."));
  snapshot("avulsas");
  await changeSelect("Funil de respostas", "WA Painel — Implantação");
  assert(getByText(document.body, "Boas-vindas"));
  assert(getByText(document.body, "Diagnóstico"));
  assert(!queryByText(document.body, "Mensagem exclusiva do outro funil."));
  assert(!queryByText(document.body, "Resposta sem classificação."));
  snapshot("implantacao");
  await act(async () => {
    fireEvent.change(
      getByLabelText(document.body, "Buscar atalho ou conteúdo"),
      { target: { value: "configurar" } }
    );
    await flush();
  });
  assert(getByText(document.body, /Arraste e ordenação pausados/));
  assert(
    !queryByText(document.body, "Qual é o principal objetivo da sua equipe?")
  );
  await act(async () => {
    fireEvent.change(
      getByLabelText(document.body, "Buscar atalho ou conteúdo"),
      { target: { value: "" } }
    );
    fireEvent.click(
      getAllByText(document.body, "Resposta", { selector: "span" })[0]
    );
    await flush();
  });
  assert.strictEqual(
    getByLabelText(document.body, "Funil").textContent,
    "WA Painel — Implantação"
  );
  assert.strictEqual(
    getByLabelText(document.body, "Etapa").textContent,
    "Boas-vindas"
  );
  await act(async () => {
    fireEvent.change(getByLabelText(document.body, "Atalho"), {
      target: { value: "teste-var" },
    });
    fireEvent.change(getByLabelText(document.body, "Mensagem"), {
      target: { value: "Olá {{firstName}} {{date}}" },
    });
    await flush();
  });
  await act(async () => {
    fireEvent.click(getByText(document.body, "Salvar", { selector: "span" }));
    await flush();
  });
  const created = state.replies.find((r) => r.shortcut === "teste-var");
  assert(created);
  assert.strictEqual(created.stageId, 10);
  assert.strictEqual(created.message, "Olá {{firstName}} {{date}}");
  await act(async () => {
    fireEvent.click(
      getByLabelText(document.body, "Ações da resposta /teste-var")
    );
    await flush();
    fireEvent.click(getByText(document.body, "Mover para funil / etapa"));
    await flush();
  });
  await changeSelect("Funil", "Renovação");
  await changeSelect("Etapa", "Geral");
  await act(async () => {
    fireEvent.click(
      getByText(document.body, "Mover resposta", { selector: "span" })
    );
    await flush();
  });
  assert.strictEqual(created.groupId, 2);
  assert.strictEqual(created.stageId, 20);
  assert(!queryByText(document.body, "Olá {{firstName}} {{date}}"));
  await changeSelect("Funil de respostas", "Renovação");
  assert(getByText(document.body, "Olá {{firstName}} {{date}}"));
  await act(async () => {
    ReactDOM.unmountComponentAtNode(document.getElementById("root"));
    ReactDOM.render(React.createElement(page), document.getElementById("root"));
    await flush();
  });
  await changeSelect("Funil de respostas", "Renovação");
  assert(getByText(document.body, "Olá {{firstName}} {{date}}"));
  assert.deepStrictEqual(errors, []);
  console.log(
    "PASS quick-reply UI: selected funnel, loose replies, search, column defaults, variables, cross-funnel movement and reload"
  );
  await act(async () =>
    ReactDOM.unmountComponentAtNode(document.getElementById("root"))
  );
  const Chat = load(
      path.join(root, "components/QuickRepliesModal/index.js")
    ).default,
    selected = [];
  await act(async () => {
    ReactDOM.render(
      React.createElement(Chat, {
        open: true,
        onClose: () => {},
        onSelect: (...args) => selected.push(args),
      }),
      document.getElementById("root")
    );
    await flush();
  });
  await act(async () => {
    fireEvent.click(
      getByText(document.body, "WA Painel — Implantação", {
        selector: ".MuiChip-label",
      })
    );
    await flush();
  });
  await changeSelect("Etapa do funil", "Diagnóstico");
  assert.strictEqual(selected.length, 0);
  assert(
    !queryByText(
      document.body,
      "Confira o guia de configuração antes do treinamento."
    )
  );
  await act(async () => {
    fireEvent.click(
      getByText(document.body, "Qual é o principal objetivo da sua equipe?")
    );
    await flush();
  });
  assert.strictEqual(selected.length, 1);
  assert.strictEqual(
    selected[0][0],
    "Qual é o principal objetivo da sua equipe?"
  );
  assert.strictEqual(selected[0][1], null);
  assert.strictEqual(selected[0][2], true);
  assert.strictEqual(selected[0][3].id, 101);
  await changeSelect("Etapa do funil", "Configuração");
  assert.strictEqual(selected.length, 1);
  await act(async () => {
    fireEvent.click(
      getByText(
        document.body,
        "Confira o guia de configuração antes do treinamento."
      )
    );
    await flush();
  });
  assert.strictEqual(selected.length, 2);
  assert.strictEqual(selected[1][1].name, "guia.pdf");
  assert.strictEqual(selected[1][1].type, "application/pdf");
  assert.strictEqual(selected[1][3].id, 102);
  console.log(
    "PASS quick-reply chat: navigation sends nothing; selecting text/media preserves callback semantics"
  );
  await act(async () =>
    ReactDOM.unmountComponentAtNode(document.getElementById("root"))
  );
  dom.window.close();
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
  ReactDOM.unmountComponentAtNode(document.getElementById("root"));
  dom.window.close();
  setTimeout(() => process.exit(1), 0);
});
