const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const babel = require("../node_modules/@babel/core");
const React = require("../node_modules/react");
const root = path.resolve(__dirname, "../src/pages/GroupManagement");
const compile = (name) => babel.transformSync(fs.readFileSync(path.join(root, name), "utf8"), {
  configFile: false, babelrc: false,
  presets: [require.resolve("../node_modules/@babel/preset-react")],
  plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")]
}).code;
const helperModule = { exports: {} };
vm.runInNewContext(compile("botGroups.js"), { module: helperModule, exports: helperModule.exports });
const helpers = helperModule.exports;
const groups = [
  { id: "120363000000001@g.us", groupId: 12, whatsappId: 8, subject: "Grupo próprio" },
  { id: "120363000000002@g.us", groupId: 13, whatsappId: 9, subject: "Outra conexão" },
  { id: "120363000000003@g.us", whatsappId: 8, subject: "Sem sincronização" }
];
const plain = (value) => JSON.parse(JSON.stringify(value));
assert.deepStrictEqual(plain(helpers.botGroupSelection(["12", 12], groups, "8")), [12]);
assert.throws(() => helpers.botGroupSelection([13], groups, 8));
for (const invalid of ["120363000000001@g.us", true, null, "", "1e1", " 12", "12.0", 1.5, 0, -1, Number.MAX_SAFE_INTEGER + 1])
  assert.equal(helpers.directoryId(invalid), null);
assert.throws(() => helpers.normalizeBotGroupIds([groups[0].id]));
assert.deepStrictEqual(plain(helpers.botGroupsForConnection(groups, "")), []);

// Render the real component with lightweight UI stubs and invoke its real save handler.
const form = { whatsapp_id: 8, group_ids: [12], allowed_numbers: [], enabled: true, replies: [] };
let stateIndex = 0, payload;
const state = [form, "5577999999999", false, false, false];
state[10] = form; // Persisted bot state, independent of unsaved form changes.
const updates = [];
const react = { ...React, useEffect: () => {}, useState: () => {
  const index = stateIndex++;
  return [state[index], (next) => updates.push({ index, value: typeof next === "function" ? next(state[index]) : next })];
} };
const mui = Object.fromEntries(["Accordion", "AccordionDetails", "AccordionSummary", "Box", "Button", "Checkbox", "FormControlLabel", "MenuItem", "Paper", "TextField", "Typography"].map((name) => [name, name]));
const api = { put: async (_, body) => { payload = body; return { data: body }; } };
let disabledPayload;
api.post = async (url, body) => { assert.equal(url, '/group-management/bot/disable'); disabledPayload = body; return { data: { ...form, enabled: false } }; };
const mod = { exports: {} };
vm.runInNewContext(compile("BotPanel.js"), {
  module: mod, exports: mod.exports,
  require: (name) => {
    if (name === "react") return react;
    if (name === "@material-ui/core") return mui;
    if (name === "react-toastify") return { toast: { success() {}, error(message) { throw new Error(message); } } };
    if (name === "../../services/api") return { __esModule: true, default: api };
    if (name === "./botGroups") return helpers;
    throw new Error("Unexpected import " + name);
  }
});
const tree = mod.exports.default({ connections: [], groups, canEdit: true });
const nodes = [];
const visit = (element) => {
  if (!element || typeof element !== "object") return;
  nodes.push(element);
  React.Children.forEach(element.props?.children, visit);
};
visit(tree);
const select = nodes.find((node) => node.props?.id === "group-bot-groups");
const options = React.Children.toArray(select.props.children);
assert.equal(options.length, 2);
assert.equal(select.props.SelectProps.MenuProps.PaperProps.style.maxHeight, 320, "Group menu is bounded");
assert.equal(select.props.SelectProps.renderValue([12]), "1 grupo(s) selecionado(s)");
assert.equal(options[0].props.value, 12);
assert.equal(options[1].props.disabled, true);
assert.deepStrictEqual(plain(select.props.value), [12], "Saved selection remains selected");
const aiToggle = nodes.find((node) => node.props?.label === "Usar IA configurada pelo Super Admin");
assert(aiToggle, "Global AI option is configurable");
aiToggle.props.control.props.onChange(null, true);
assert.equal(updates.at(-1).value.options.ai_enabled, true);
assert.equal(updates.at(-1).value.options.moderation.threshold, 3);
const connection = nodes.find((node) => node.props?.id === "group-bot-connection");
connection.props.onChange({ target: { value: 9 } });
const changedConnection = updates.filter(update => update.index === 0).at(-1).value;
assert.deepStrictEqual(plain(changedConnection.group_ids), [], "Connection switch clears selections");
assert.equal(changedConnection.whatsapp_id, 9);
const save = nodes.find((node) => node.type === "Button" && node.props.onClick && String(node.props.children).includes("Salvar configuração"));
assert(save, "Actual save button exists");
save.props.onClick().then(async () => {
  assert.deepStrictEqual(plain(payload.group_ids), [12]);
  assert(!payload.group_ids.includes(groups[0].id));
  assert.equal(payload.options.ai_enabled, false);
  assert.equal(payload.options.moderation.threshold, 3);
  assert.equal(payload.options.capture_trigger, "first_message");
  assert.equal(payload.options.pipeline_id, null);
  const disable = nodes.find(node => node.props?.id === 'group-bot-disable');
  assert(disable, 'Explicit disable button exists');
  assert.equal(disable.props.disabled, false);
  await disable.props.onClick();
  assert.deepStrictEqual(plain(disabledPayload), { whatsapp_id: 8 }, 'Disable sends only the selected connection, not unsaved configuration');
  assert.equal(updates.filter(update => update.index === 0).at(-1).value.enabled, false);
  console.log("PASS: real listing contract, saved selection, safe IDs, connection isolation, disabled unsynced groups and actual save payload");
}).catch((error) => { console.error(error); process.exitCode = 1; });
