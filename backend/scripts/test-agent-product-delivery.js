/* Execute the production send_product handler with isolated transport/DB boundaries. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ts = require('../node_modules/typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/services/IntegrationsServices/OpenAiService.ts'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('            if (call.function.name === "send_product")');
const end = source.indexOf('            if (call.function.name === "like_message")', start);
assert(start >= 0 && end > start);
const geminiStart = source.indexOf('            } else if (toolName === "send_product")');
const geminiEnd = source.indexOf('            } else {\n              result = await executeGeminiTool', geminiStart);
assert(geminiStart > 0 && geminiEnd > geminiStart);
const handlers = [source.slice(start, end), 'if (toolName === "send_product") {' + source.slice(geminiStart + '            } else if (toolName === "send_product") {'.length, geminiEnd) + '}'].map(body => ts.transpileModule(`async function run() { let result; for (const call of [{function:{name:"send_product"}}]) { ${body} } return result; }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS }
}).outputText);
async function scenario(handler, { image = true, gallery = [], sendFails = false, ackMissing = false, persistFails = false, markFails = false, missing = false, blockedImage = false } = {}) {
  let sent = 0, marked = 0;
  const context = {
    args: { productId: 42 }, ticket: { companyId: 7 }, contact: {}, ticketTraking: {}, toolName: 'send_product', toolResults: [],
    msg: { key: { remoteJid: 'fixture' } }, messagesOpenAi: [], sentProductIds: new Set(),
    productKey: '42', sentProductIdsGemini: new Set(), hasProductBeenSent: () => false, buildProductAlreadySentResult: () => ({}),
    Produto: { findOne: async ({where}) => { assert.equal(where.companyId, 7); assert.equal(where.id, 42); return missing ? null : { id: 42, nome: 'Fixture', imagem_principal: image ? 'photo.jpg' : null, galeria: gallery }; } },
    publicFolder: '/public/company7', path, fs: { existsSync: () => true }, isNil: x => x == null,
    companyKnowledgePath: (root, reference, companyId) => { assert.equal(companyId, 7); return blockedImage ? null : path.join(root, 'company7', reference); },
    console: { warn() {}, error() {} }, logger: { warn() {} },
    wbot: { sendMessage: async () => { sent++; if (sendFails) throw Error('transport'); return ackMissing ? undefined : { key: { id: String(sent) } }; } },
    verifyMediaMessage: async () => { if (persistFails) throw Error('persistence'); },
    verifyMessage: async () => { if (persistFails) throw Error('persistence'); },
    markProductAsSent: async () => { if (markFails) throw Error('history'); marked++; }
  };
  vm.createContext(context); vm.runInContext(handler, context);
  const result = await context.run(); return { result, sent, marked };
}
(async () => {
  for (const handler of handlers) {
    let out = await scenario(handler, { sendFails: true, gallery: ['gallery.jpg'] }); assert.equal(out.result.success, false); assert.equal(out.marked, 0); assert.equal(out.sent, 1, 'uncertain send stops fallback and gallery');
    out = await scenario(handler, { ackMissing: true, gallery: ['gallery.jpg'] }); assert.equal(out.result.success, false); assert.equal(out.marked, 0); assert.equal(out.sent, 1);
    out = await scenario(handler); assert.equal(out.result.success, true); assert.equal(out.marked, 1);
    out = await scenario(handler, { persistFails: true }); assert.equal(out.result.success, true); assert.equal(out.sent, 1, 'accepted image must not trigger duplicate text on persistence failure'); assert.equal(out.marked, 1);
    out = await scenario(handler, { markFails: true }); assert.equal(out.result.success, true); assert.equal(out.result.delivery, 'provider_accepted'); assert(out.result.warning); assert.equal(out.sent, 1);
    out = await scenario(handler, { image: false }); assert.equal(out.result.success, true); assert.equal(out.marked, 1);
    out = await scenario(handler, { blockedImage: true }); assert.equal(out.result.success, true); assert.equal(out.sent, 1, 'unsafe or absent image uses text without reading outside tenant');
    out = await scenario(handler, { missing: true }); assert.equal(out.result.success, false); assert.equal(out.sent, 0); assert.equal(out.marked, 0);
  }
  console.log('PASS OpenAI/Gemini product handlers: tenant lookup, uncertain ACK stops retries, accepted delivery survives persistence failures, safe text fallback');
})().catch(error => { console.error(error); process.exitCode = 1; });
