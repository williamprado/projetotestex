const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm"), babel = require("../node_modules/@babel/core"), crypto = require("crypto");
const root = path.join(__dirname, "../src/components/PlansManager");
const transform = file => babel.transformSync(fs.readFileSync(path.join(root, file), "utf8"), { configFile: false, babelrc: false, presets: [require.resolve("../node_modules/@babel/preset-react")], plugins: [require.resolve("../node_modules/@babel/plugin-transform-modules-commonjs")] }).code;
function load(file, bindings) { const module = { exports: {} }; vm.runInNewContext(transform(file), { module, exports: module.exports, window: { crypto: crypto.webcrypto }, URL, Uint8Array, Date, ...bindings }); return module.exports; }
const view = load("billingView.js", {});
assert.equal(view.dateLabel("2026-11-28T00:00:00Z"), "28/11/2026");
assert.equal(view.dateLabel(null), "—");
assert.equal(view.invoiceStatus({ status: "paid", dueDate: "2000-01-01" }), "paid");
assert.equal(view.invoiceStatus({ status: "cancelled", dueDate: "2000-01-01" }), "cancelled");
assert.equal(view.invoiceStatus({ status: "open", dueDate: "2000-01-01" }), "overdue");
assert.equal(view.safePaymentLink("javascript:alert(1)"), null);
assert.equal(view.safePaymentLink("http://example.com"), null);
assert.equal(view.safePaymentLink("https://example.com/a"), "https://example.com/a");
assert.match(view.actionKey(), /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/);
assert.equal(view.isCompanyActive("false"), false);

const states = [], refs = [], effects = [], pendingEffects = [], timers = [], calls = [];
let index = 0, refIndex = 0, effectIndex = 0, tree;
const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  useState: initial => { const i = index++; if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial; return [states[i], value => { states[i] = typeof value === "function" ? value(states[i]) : value; }]; },
  useRef: initial => refs[refIndex] || (refs[refIndex++] = { current: initial }),
  useEffect: (fn, deps) => { const i = effectIndex++; const previous = effects[i]; if (!previous || deps.some((value, n) => value !== previous.deps[n])) pendingEffects.push(() => { previous?.cleanup?.(); effects[i] = { deps, cleanup: fn() }; }); }
};
// One ref in this component; reset its cursor at each render.
react.useRef = initial => { const i = refIndex++; return refs[i] || (refs[i] = { current: initial }); };
const api = {};
for (const method of ["get", "post"]) api[method] = (url, body) => new Promise((resolve, reject) => calls.push({ method, url, body, resolve, reject }));
const mui = new Proxy({}, { get: (_, key) => key });
const component = load("SaasBillingPanel.js", { setTimeout: fn => { const timer = { fn }; timers.push(timer); return timer; }, clearTimeout: timer => { timer.cancelled = true; }, require: id => {
  if (id === "react") return react;
  if (id === "@material-ui/core") return mui;
  if (id === "../../services/api") return { __esModule: true, default: api };
  if (id === "./billingView") return view;
  throw Error(id);
} }).default;
let props = { mode: "invoices", plans: [], onSelectCompany() {}, onClearCompany() {} };
function render() { index = 0; refIndex = 0; effectIndex = 0; tree = component(props); pendingEffects.splice(0).forEach(fn => fn()); return tree; }
function nodes(node) { if (!arguments.length) node = tree; if (!node || typeof node !== "object") return []; if (Array.isArray(node)) return node.flatMap(nodes); return [node, ...nodes(node.props?.children), ...nodes(node.props?.control)]; }
const text = node => typeof node === "string" ? node : Array.isArray(node) ? node.map(text).join("") : node?.props ? text(node.props.children) : "";
const button = label => nodes().find(node => node.type === "Button" && text(node) === label);
const field = label => nodes().find(node => node.type === "TextField" && node.props.label === label);
const tick = async () => { await new Promise(setImmediate); };
function runTimers() { timers.splice(0).forEach(timer => { if (!timer.cancelled) timer.fn(); }); }
async function respond(call, data) { call.resolve({ data }); await tick(); render(); }
(async () => {
  render(); runTimers();
  const firstList = calls.shift(); assert.equal(firstList.url, "/saas-admin/invoices");
  field("Buscar empresa ou e-mail").props.onChange({ target: { value: "Nova busca" } }); render(); runTimers();
  const secondList = calls.shift(); assert.equal(secondList.body.params.searchParam, "Nova busca");
  await respond(secondList, { records: [{ id: 2, companyId: 9, company: { name: "Empresa de teste" }, status: "open", value: 197, dueDate: "2099-01-01", canCancel: false }], count: 1, hasMore: false });
  await respond(firstList, { records: [{ id: 999, status: "paid" }], count: 1 });
  assert(text(tree).includes("Empresa de teste")); assert(!text(tree).includes("#999"), "late response cannot overwrite newer filters");
  assert.equal(button("Cancelar").props.disabled, true, "issued/unsafe cancellation stays disabled");
  button("Dar baixa").props.onClick(); render();
  assert.equal(button("Confirmar").props.disabled, true);
  field("Motivo / comprovante").props.onChange({ target: { value: "Recebimento conferido por comprovante" } }); render();
  const execute = button("Confirmar").props.onClick();
  const firstAttempt = calls.shift(); assert.equal(firstAttempt.url, "/saas-admin/invoices/2/settle"); const key = firstAttempt.body.requestKey;
  firstAttempt.reject(Error("network")); await execute; render();
  const retry = button("Confirmar").props.onClick(); const secondAttempt = calls.shift(); assert.equal(secondAttempt.body.requestKey, key, "retries reuse the exact request key");
  secondAttempt.resolve({ data: { status: "paid" } }); await retry; render(); runTimers();
  const refreshed = calls.shift(); await respond(refreshed, { records: [{ id: 2, companyId: 9, company: { name: "Empresa de teste" }, status: "open", value: 197 }], count: 1 });
  const opening = button("Cobrar").props.onClick(); const channels = calls.shift(); channels.resolve({ data: { emailConfigured: true, whatsapps: [] } }); await opening; render();
  assert.equal(button("Confirmar envio").props.disabled, true, "sending requires explicit preview and confirmation");
  const preparing = button("Preparar prévia").props.onClick(); const preview = calls.shift(); preview.resolve({ data: { recipient: "fake@example.com", message: "Cobrança pronta", paymentLink: "https://example.com/pay" } }); await preparing; render();
  assert.equal(button("Confirmar envio").props.disabled, true);
  nodes().find(node => node.type === "Checkbox").props.onChange({ target: { checked: true } }); render();
  const sending = button("Confirmar envio").props.onClick(); const send = calls.shift(); assert.equal(send.url, "/saas-admin/invoices/2/send");
  send.resolve({ data: { status: "uncertain" } }); await sending; render();
  assert.equal(button("Confirmar envio").props.disabled, true, "uncertain delivery cannot be repeated from the current dialog");
  assert(text(tree).includes("resultado incerto"));
  button("Fechar").props.onClick(); render();
  button("Atualizar").props.onClick(); render(); runTimers();
  await respond(calls.shift(), { records: [{ id: 3, companyId: 9, status: "open", value: 197, canCancel: true, cancellationSupported: "asaas" }], count: 1 });
  button("Cancelar").props.onClick(); render(); assert(text(tree).includes("diretamente no Asaas"));
  field("Motivo / comprovante").props.onChange({ target: { value: "Cancelamento solicitado pelo cliente" } }); render();
  const cancelling = button("Confirmar").props.onClick(); const cancel = calls.shift(); const cancelKey = cancel.body.requestKey;
  cancel.resolve({ data: { status: "uncertain", cancellationState: "uncertain" } }); await cancelling; render(); runTimers();
  await respond(calls.shift(), { records: [{ id: 3, companyId: 9, status: "open", value: 197, canCancel: false, cancellationSupported: "asaas", cancellationState: "uncertain" }], count: 1 });
  assert.equal(button("Cobrar").props.disabled, true); assert.equal(button("Dar baixa").props.disabled, true);
  assert.equal(button("Conciliar cancelamento").props.disabled, false);
  assert.equal(button("Consultar cancelamento").props.disabled, false, "safe reconciliation remains available after uncertain gateway response");
  const reconciling = button("Consultar cancelamento").props.onClick(); const reconcile = calls.shift();
  assert.equal(reconcile.body.requestKey, cancelKey, "reconciliation retains the original operation key");
  reconcile.resolve({ data: { status: "cancelled" } }); await reconciling; render(); runTimers();
  await respond(calls.shift(), { records: [{ id: 4, companyId: 9, status: "open", value: 197, cancellationState: "blocked", canCancel: false }], count: 1 });
  assert.equal(button("Cobrar").props.disabled, true, "blocked cancellation must not resend a possibly revoked payment link");
  assert.equal(button("Dar baixa").props.disabled, false, "verified manual settlement remains available after a definitive gateway refusal");
  props = { ...props, mode: "companies" }; render(); render(); runTimers();
  const companyList = calls.shift(); assert.equal(companyList.url, "/saas-admin/plan-companies");
  await respond(companyList, { records: [{ id: 9, name: "Empresa com acesso expirado", status: true, accessStatus: "inactive" }], count: 1 });
  assert(nodes().some(node => node.type === "Chip" && node.props.label === "Inativa"), "effective API access status takes precedence over raw active flag");
  for (const file of ["index.js", "PlansManagerList.js"]) transform(file);
  console.log("PASS SaaS admin UI: safe links/date/status, effective company access, stale-list protection, cancel guards/Asaas reconciliation, reason requirement, stable retry UUID, preview/confirmation and uncertain send lock; editor/list parse.");
})().catch(error => { console.error(error); process.exitCode = 1; });
