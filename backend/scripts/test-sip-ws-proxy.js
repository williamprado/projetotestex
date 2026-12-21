// Local sockets only; no production database or JWTs.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const http = require("http");
const { once } = require("events");
const WebSocket = require("ws");
const ts = require("typescript");

async function main() {
  const upstream = http.createServer();
  const upstreamWs = new WebSocket.WebSocketServer({ noServer: true });
  const received = [];
  upstream.on("upgrade", (req, socket, head) => {
    setTimeout(() => upstreamWs.handleUpgrade(req, socket, head, ws => {
      ws.on("message", (data, binary) => {
        received.push({ text: data.toString(), binary });
        ws.send(data, { binary });
      });
    }), 100);
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const fakeProcess = { env: { ASTERISK_WS_URL: `ws://127.0.0.1:${upstream.address().port}` } };
  const output = { exports: {} };
  const quiet = { info() {}, warn() {}, error() {} };
  const sandbox = {
    exports: output.exports,
    module: output,
    URL, Buffer, process: fakeProcess,
    require(name) {
      if (name === "jsonwebtoken") return { verify(token) {
        if (token !== "valid-session") throw Error("Invalid token");
        return { id: "7", companyId: 154 };
      } };
      if (name.endsWith("/models/User")) return { findOne: async () => ({ id: 7 }) };
      if (name.endsWith("/models/SipSetting")) return { findOne: async () => ({ enabled: true }) };
      if (name.endsWith("/config/auth")) return { secret: "test-only" };
      if (name.endsWith("/utils/logger")) return quiet;
      return require(name);
    }
  };
  const source = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "../src/libs/sipWsProxy.ts"), "utf8"),
    { compilerOptions: { target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }
  ).outputText;
  vm.runInNewContext(source, sandbox);
  const proxy = http.createServer();
  output.exports.initSipWsProxy(proxy);
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  const url = `ws://127.0.0.1:${proxy.address().port}/sip-ws`;
  let client;
  try {
    for (const suffix of ["?companyId=154", "?companyId=153&token=valid-session", "?companyId=154&token=invalid"]) {
      await new Promise((resolve, reject) => {
        const rejected = new WebSocket(url + suffix, "sip");
        rejected.on("error", () => {});
        rejected.on("unexpected-response", (_, response) => {
          try { assert.equal(response.statusCode, 401); response.resume(); rejected.terminate(); resolve(); }
          catch (error) { reject(error); }
        });
        rejected.on("open", () => { rejected.terminate(); reject(Error("Unauthorized socket accepted")); });
      });
    }
    client = new WebSocket(url + "?companyId=154&token=valid-session", "sip");
    const echoes = [];
    const complete = new Promise(resolve => client.on("message", data => {
      echoes.push(data.toString()); if (echoes.length === 2) resolve();
    }));
    await once(client, "open");
    client.send("REGISTER sip:test SIP/2.0\r\n");
    client.send("OPTIONS sip:test SIP/2.0\r\n");
    await complete;
    assert.deepEqual(received.map(x => x.text), echoes);
    assert.equal(received.length, 2);
    assert(received.every(x => !x.binary));
    assert(echoes[0].startsWith("REGISTER"));
    console.log("PASS missing/invalid/other-tenant tokens rejected; immediate REGISTER forwarded in order across delayed upstream handshake");
  } finally {
    client?.terminate();
    for (const c of upstreamWs.clients) c.terminate();
    upstreamWs.close();
    proxy.closeAllConnections?.();
    proxy.close(); upstream.close();
  }
}
const timeout = setTimeout(() => { console.error("SIP proxy test timed out"); process.exit(1); }, 10000);
main().then(() => clearTimeout(timeout)).catch(error => { clearTimeout(timeout); console.error(error); process.exit(1); });
