/* Extract and render the actual policy control, not a separately implemented mockup. */
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const babel = require("../node_modules/@babel/core");
const React = require("../node_modules/react");
const { renderToString } = require("../node_modules/react-dom/server");
const ServerStyleSheets = require("../node_modules/@material-ui/styles/ServerStyleSheets").default;
const mui = Object.fromEntries(["Box", "Typography", "TextField", "MenuItem"].map(name => [name, require("../node_modules/@material-ui/core/" + name).default]));
const file = path.resolve(__dirname, "../src/components/PromptModal/index.js");
const source = fs.readFileSync(file, "utf8");
const ast = babel.parseSync(source, { configFile: false, babelrc: false, parserOpts: { sourceType: "module", plugins: ["jsx"] } });
let node;
function visit(value) {
  if (!value || typeof value !== "object") return;
  if (value.type === "JSXElement" && value.openingElement.name.name === "Box" && source.slice(value.start, value.end).includes('label="Origem das permissões"')) {
    if (!node || value.end - value.start < node.end - node.start) node = value;
  }
  for (const child of Object.values(value)) if (Array.isArray(child)) child.forEach(visit); else if (child && typeof child === "object") visit(child);
}
visit(ast); assert(node, "Actual policy control not found");
const jsx = source.slice(node.start, node.end);
const code = babel.transformSync(`module.exports = function Policy({ values, setFieldValue }) { return (${jsx}); };`, {
  configFile: false, babelrc: false, presets: [require.resolve("../node_modules/@babel/preset-react")]
}).code;
const mod = { exports: {} };
vm.runInNewContext(code, { module: mod, React, ...mui });
const Policy = mod.exports;
let saved;
const control = Policy({ values: { config: { voiceAgent: { active: true } }, toolsEnabled: [] }, setFieldValue: (key, value) => { saved = { key, value }; } });
const selector = React.Children.toArray(control.props.children).find(child => child.type === mui.TextField);
assert(selector && selector.props.label === "Origem das permissões");
selector.props.onChange({ target: { value: "explicit" } });
assert.equal(saved.key, "config"); assert.equal(saved.value.toolPermissionMode, "explicit"); assert(saved.value.voiceAgent.active);
const cases = [
  { key: "legacy", config: {}, expected: "regra antiga" },
  { key: "explicit", config: { toolPermissionMode: "explicit" }, expected: "0 ferramenta(s) selecionada(s)" },
  { key: "inherit", config: { toolPermissionMode: "inherit" }, expected: "seleção individual é ignorada" }
];
for (const item of cases) {
  const sheets = new ServerStyleSheets();
  const html = renderToString(sheets.collect(React.createElement(Policy, { values: { config: item.config, toolsEnabled: [] }, setFieldValue: () => {} })));
  assert(html.includes(item.expected), item.key);
  if (process.env.AI_POLICY_PREVIEW_DIR) {
    fs.mkdirSync(process.env.AI_POLICY_PREVIEW_DIR, { recursive: true });
    fs.writeFileSync(path.join(process.env.AI_POLICY_PREVIEW_DIR, item.key + ".html"), `<!doctype html><html lang="pt-br"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${sheets.toString()} body{font-family:Arial,sans-serif;margin:0;background:#f5f7fa}main{max-width:780px;margin:24px auto;background:white;padding:24px;border-radius:12px;box-sizing:border-box} @media(max-width:600px){main{margin:12px;padding:16px}}</style><title>Política de ferramentas — prévia isolada</title><main><h1>Permissões do agente</h1><p>Prévia isolada do componente real. Dados fictícios.</p>${html}</main></html>`);
  }
}
// Parse/compile the complete changed component without building the application.
babel.transformFileSync(file, { configFile: false, babelrc: false,
  presets: [require.resolve("../node_modules/@babel/preset-react")],
  plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")] });
console.log("Agent tool policy UI: PASS — actual control rendered in legacy/explicit-empty/inherit modes and full component JSX compiled.");
