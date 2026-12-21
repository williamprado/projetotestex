/* Focused integration: real protocol, OAuth, store and Express routes; DB/provider boundaries isolated. */
const assert = require("assert"),
  fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  http = require("http");
const ts = require("../node_modules/typescript"),
  express = require("../node_modules/express");
const cache = new Map(),
  connections = new Map(),
  tokens = new Map(),
  clients = new Map(),
  authorizations = new Map(),
  calls = new Map(),
  rates = new Map();
const users = [
  { id: 1, companyId: 1, profile: "admin" },
  { id: 2, companyId: 2, profile: "admin" },
  { id: 3, companyId: 1, profile: "user" },
  { id: 4, companyId: 1, profile: "admin", super: true }
];
let writes = 0,
  queries = [],
  taskCalls = 0;
const actionCalls = [];
const catalogSource = fs.readFileSync(
  path.resolve(__dirname, "../src/services/AiCopilotService/AiCopilotTools.ts"),
  "utf8"
);
const catalogAst = ts.createSourceFile(
  "tools.ts",
  catalogSource,
  ts.ScriptTarget.Latest,
  true
);
let copilotCatalog;
function findCatalog(node) {
  if (
    ts.isVariableDeclaration(node) &&
    node.name.getText(catalogAst) === "COPILOT_TOOLS"
  )
    copilotCatalog = vm.runInNewContext(
      "(" + node.initializer.getText(catalogAst) + ")"
    );
  ts.forEachChild(node, findCatalog);
}
findCatalog(catalogAst);
const expires = ms => new Date(Date.now() + ms).toISOString();
const active = a => new Date(a.expires_at) > new Date();
async function query(sql, { replacements: p = {} } = {}) {
  sql = sql.replace(/\s+/g, " ").trim();
  queries.push({ sql, p });
  if (sql.startsWith('SELECT id FROM "Companies"'))
    return [{ id: p.companyId }];
  if (sql.startsWith("SELECT count(*) FROM company_mcp_connections"))
    return [
      {
        count: [...connections.values()].filter(
          c => c.company_id === p.companyId
        ).length
      }
    ];
  if (sql.startsWith("INSERT INTO company_mcp_connections")) {
    connections.set(p.id, {
      id: p.id,
      company_id: p.companyId,
      actor_id: p.actorId,
      name: p.name,
      scopes: JSON.parse(p.scopes),
      origins: JSON.parse(p.origins),
      active: p.active
    });
    return [{ id: p.id }];
  }
  if (sql.startsWith("INSERT INTO company_mcp_tokens")) {
    const id = p.tokenId || p.id;
    const row = {
      id,
      connection_id: p.tokenId ? p.id : p.connectionId,
      token_hash: p.digest,
      expires_at: p.expiresAt || expires(3600000),
      revoked: false,
      actor_id: p.actorId || null,
      scopes: p.scopes ? JSON.parse(p.scopes) : null,
      client_id: p.clientId,
      refresh_hash: p.refreshDigest,
      refresh_expires_at: expires(30 * 86400000)
    };
    tokens.set(id, row);
    return [{ id }];
  }
  if (sql.startsWith("SELECT c.*, COALESCE")) {
    const c = connections.get(p.connectionId),
      t = [...tokens.values()].find(
        t =>
          t.connection_id === p.connectionId &&
          t.token_hash === p.digest &&
          !t.revoked &&
          active(t)
      );
    return c?.active && t
      ? [
          {
            ...c,
            scopes: [...c.scopes],
            actor_id: t.actor_id || c.actor_id,
            grant_scopes: t.scopes,
            token_id: t.id
          }
        ]
      : [];
  }
  if (sql.startsWith("UPDATE company_mcp_tokens SET last_used_at")) {
    tokens.get(p.id).last_used_at = expires(0);
    return [{ id: p.id }];
  }
  if (sql.startsWith("UPDATE company_mcp_tokens SET revoked")) {
    for (const t of tokens.values())
      if (t.connection_id === p.id) t.revoked = true;
    return [];
  }
  if (
    sql.startsWith("SELECT id FROM company_mcp_connections") ||
    sql.startsWith("SELECT id,scopes FROM company_mcp_connections")
  ) {
    const c = connections.get(p.id);
    return c && (!p.companyId || c.company_id === p.companyId)
      ? [{ id: c.id, scopes: c.scopes }]
      : [];
  }
  if (sql.startsWith("UPDATE company_mcp_connections SET active")) {
    connections.get(p.id).active = false;
    return [{ id: p.id }];
  }
  if (sql.startsWith("UPDATE company_mcp_connections SET name")) {
    const c = connections.get(p.id);
    if (!c || c.company_id !== p.companyId) return [];
    Object.assign(c, {
      name: p.name,
      scopes: JSON.parse(p.scopes),
      origins: JSON.parse(p.origins),
      active: p.active
    });
    return [{ id: p.id }];
  }
  if (sql.startsWith("INSERT INTO company_mcp_rate")) {
    const hits = (rates.get(p.bucket) || 0) + 1;
    rates.set(p.bucket, hits);
    return [{ hits }];
  }
  if (sql.startsWith("SELECT c.*, t.expires_at"))
    return [...connections.values()].filter(c => c.company_id === p.companyId);
  if (sql.startsWith("SELECT origins FROM company_mcp_connections")) {
    const c = connections.get(p.id);
    return c?.active ? [{ origins: c.origins }] : [];
  }
  if (sql.startsWith("SELECT * FROM company_mcp_connections")) {
    const c = connections.get(p.id);
    return c?.active ? [{ ...c, scopes: [...c.scopes] }] : [];
  }
  if (sql.startsWith("INSERT INTO company_mcp_calls")) {
    if (
      p.requestKey &&
      [...calls.values()].some(
        c =>
          c.connection_id === p.connectionId && c.request_key === p.requestKey
      )
    )
      return [];
    calls.set(p.id, {
      id: p.id,
      connection_id: p.connectionId,
      company_id: p.companyId,
      tool: p.tool,
      request_key: p.requestKey,
      arguments_hash: p.argumentsHash || p.digest,
      status: sql.includes("'denied'") ? "denied" : "pending"
    });
    return [{ id: p.id }];
  }
  if (sql.startsWith("SELECT tool,arguments_hash"))
    return [...calls.values()].filter(
      c =>
        c.company_id === p.companyId &&
        c.connection_id === p.connectionId &&
        c.request_key === p.requestKey
    );
  if (sql.startsWith("UPDATE company_mcp_calls")) {
    const c = calls.get(p.id);
    assert.equal(c.company_id, p.companyId);
    c.status = sql.includes("'success'") ? "success" : "failed";
    c.result = p.result ? JSON.parse(p.result) : null;
    return [{ id: p.id }];
  }
  if (sql.startsWith("SELECT id,tool,request_key,status"))
    return [...calls.values()].filter(
      c => c.company_id === p.companyId && c.connection_id === p.id
    );
  if (sql.startsWith("SELECT count(*) FROM company_mcp_clients"))
    return [
      {
        count: [...clients.values()].filter(c => c.connection_id === p.id)
          .length
      }
    ];
  if (sql.startsWith("INSERT INTO company_mcp_clients")) {
    clients.set(p.clientId, {
      id: p.clientId,
      connection_id: p.id,
      name: p.name,
      redirects: JSON.parse(p.redirects)
    });
    return [{ id: p.clientId }];
  }
  if (sql.startsWith("SELECT * FROM company_mcp_clients")) {
    const cl = clients.get(p.clientId);
    return cl?.connection_id === p.id ? [cl] : [];
  }
  if (sql.startsWith("INSERT INTO company_mcp_authorizations")) {
    authorizations.set(p.pending, {
      id: p.pending,
      connection_id: p.id,
      client_id: p.clientId,
      redirect_uri: p.redirectUri,
      state: p.state,
      challenge: p.challenge,
      scopes: JSON.parse(p.scopes),
      expires_at: expires(600000),
      decided: false,
      consumed: false
    });
    return [{ id: p.pending }];
  }
  if (sql.startsWith("DELETE FROM company_mcp_authorizations")) {
    for (const [key, a] of authorizations)
      if (a.connection_id === p.id && !active(a)) authorizations.delete(key);
    return [];
  }
  if (sql.startsWith("SELECT count(*) FROM company_mcp_authorizations"))
    return [
      {
        count: [...authorizations.values()].filter(
          a => a.connection_id === p.id && !a.decided && active(a)
        ).length
      }
    ];
  if (
    sql.startsWith("SELECT a.id,a.scopes") ||
    sql.startsWith("SELECT a.*,c.scopes")
  ) {
    const a = authorizations.get(p.id),
      c = connections.get(a?.connection_id),
      cl = clients.get(a?.client_id);
    return a &&
      c.company_id === p.companyId &&
      c.active &&
      !a.decided &&
      active(a)
      ? [
          {
            ...a,
            allowed_scopes: c.scopes,
            name: c.name,
            company_id: c.company_id,
            client_name: cl.name
          }
        ]
      : [];
  }
  if (sql.startsWith("UPDATE company_mcp_authorizations SET decided")) {
    Object.assign(authorizations.get(p.id), {
      decided: true,
      actor_id: p.actorId,
      code_hash: p.digest,
      expires_at: expires(120000)
    });
    return [{ id: p.id }];
  }
  if (sql.startsWith("SELECT * FROM company_mcp_authorizations"))
    return [...authorizations.values()].filter(
      a =>
        a.connection_id === p.id &&
        a.client_id === p.clientId &&
        a.code_hash === p.digest &&
        a.decided &&
        !a.consumed &&
        active(a)
    );
  if (
    sql.startsWith(
      "UPDATE company_mcp_authorizations SET consumed=true,decided"
    )
  ) {
    for (const a of authorizations.values())
      if (a.connection_id === p.id)
        Object.assign(a, { consumed: true, decided: true, code_hash: null });
    return [];
  }
  if (sql.startsWith("UPDATE company_mcp_authorizations SET consumed")) {
    authorizations.get(p.requestId).consumed = true;
    return [{ id: p.requestId }];
  }
  if (sql.startsWith("SELECT * FROM company_mcp_tokens WHERE connection_id"))
    return [...tokens.values()].filter(
      t =>
        t.connection_id === p.id &&
        t.client_id === p.clientId &&
        t.refresh_hash === p.digest &&
        !t.revoked &&
        new Date(t.refresh_expires_at) > new Date()
    );
  if (sql.startsWith("SELECT cl.id,cl.name"))
    return [...clients.values()].filter(
      cl =>
        cl.connection_id === p.id &&
        connections.get(p.id)?.company_id === p.companyId
    );
  if (sql.startsWith("DELETE FROM company_mcp_connections")) {
    if (connections.get(p.id)?.company_id !== p.companyId) return [];
    connections.delete(p.id);
    for (const collection of [tokens, clients, authorizations, calls]) {
      for (const [key, value] of collection) {
        if (value.connection_id === p.id) collection.delete(key);
      }
    }
    return [{ id: p.id }];
  }
  if (sql.startsWith("DELETE FROM company_mcp_clients")) {
    const c = connections.get(p.id),
      cl = clients.get(p.clientId);
    if (c?.company_id === p.companyId && cl?.connection_id === p.id) {
      clients.delete(p.clientId);
      for (const [key, t] of tokens)
        if (t.client_id === p.clientId) tokens.delete(key);
    }
    return [];
  }
  if (
    sql.startsWith("DELETE FROM company_mcp_rate") ||
    sql.startsWith("DELETE FROM company_mcp_calls")
  )
    return [];
  if (sql.includes('FROM "TaskLists"') || sql.includes('FROM "Tasks"')) {
    assert(sql.includes('b."companyId"=:companyId'));
    return [{ id: 10, title: "Tenant task", companyId: p.companyId }];
  }
  if (sql.includes('FROM "Opportunities" o')) {
    assert(sql.includes('o."companyId"=:companyId'));
    assert.equal(p.companyId, 1);
    return [{ total: 5, won: 2, conversion_percent: 40 }];
  }
  if (sql.includes('FROM "AIUsageLogs" l')) {
    assert(sql.includes('l."companyId"=:companyId'));
    assert.equal(p.companyId, 1);
    return [{ requests: 3, credits: 2 }];
  }
  if (sql.startsWith('SELECT id,name,status,"planId"'))
    return [
      { id: 1, name: "Own" },
      { id: 2, name: "Other" }
    ];
  throw Error("Unmocked SQL: " + sql);
}
const database = {
  query,
  transaction: async fn => {
    const maps = [connections, tokens, clients, authorizations, calls],
      snapshots = maps.map(
        m => new Map([...m].map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]))
      );
    try {
      return await fn({});
    } catch (e) {
      maps.forEach((m, i) => {
        m.clear();
        for (const [k, v] of snapshots[i]) m.set(k, v);
      });
      throw e;
    }
  }
};
const model = name => ({
  findOne: async ({ where }) =>
    name === "User"
      ? users.find(
          u =>
            u.id === where.id &&
            u.companyId === where.companyId &&
            (where.super === undefined || u.super === where.super)
        )
      : name === "Company"
      ? [1, 2].includes(where.id)
        ? { id: where.id }
        : null
      : where.id === 20 && where.companyId === 1
      ? { id: 20, name: "Our lead" }
      : null,
  findAll: async options => {
    assert(options.where.companyId);
    assert(options.limit <= 500);
    return [{ id: 20, name: "Our data", companyId: options.where.companyId }];
  }
});
function load(relative) {
  const filename = path.resolve(__dirname, "../src", relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const mockRequire = name => {
    if (!name.startsWith("."))
      return name === "sequelize"
        ? require("../node_modules/sequelize")
        : name === "express"
        ? express
        : require(name);
    if (
      filename.replace(/\\/g, "/").endsWith("/routes/index.ts") &&
      name.includes("Controller")
    )
      return new Proxy(
        {},
        { get: () => (req, res) => res.json({ mock: true }) }
      );
    if (name.endsWith("/database")) return database;
    if (name.endsWith("/AiCopilotTools"))
      return {
        COPILOT_TOOLS: copilotCatalog,
        executeCopilotTool: async (companyId, name, args, ctx) => {
          assert.equal(companyId, 1);
          assert.equal(ctx.userId, 1);
          return {
            name,
            own: true,
            config: { maxTokens: 800, apiKey: "must-not-leak" }
          };
        }
      };
    if (name.endsWith("/AiCopilotActionService"))
      return {
        executeAuthorizedCompanyAction: async (
          companyId,
          userId,
          type,
          payload
        ) => {
          assert.equal(companyId, 1);
          assert.equal(userId, 1);
          actionCalls.push({ type, payload });
          return {
            actionId: 500,
            status: "published",
            authToken: "must-not-leak",
            sentTo: "sensitive"
          };
        }
      };
    if (name.endsWith("/ScheduleServices/CreateService"))
      return async p => {
        assert.equal(p.companyId, 1);
        assert.equal(p.userId, 1);
        actionCalls.push({ type: "schedule", payload: p });
        return { id: 555 };
      };
    if (name.includes("/models/")) return model(name.split("/").pop());
    if (name.endsWith("/isAuth"))
      return (req, res, next) => {
        const id = Number(req.headers["x-user"]);
        const u = users.find(u => u.id === id);
        if (!u) return res.status(401).json({ error: "ERR_SESSION_EXPIRED" });
        req.user = { ...u, id: String(u.id) };
        next();
      };
    if (name.endsWith("/CreateCrmLeadService"))
      return async data => {
        writes++;
        assert.equal(data.companyId, 1);
        assert.equal(data.ownerUserId, 1);
        return { id: 31 };
      };
    if (name.endsWith("/UpdateCrmLeadService"))
      return async data => {
        assert.equal(data.companyId, 1);
        if (data.id !== 20)
          throw new (load("errors/AppError.ts").default)(
            "Lead não encontrado.",
            404
          );
        writes++;
        return { id: 20 };
      };
    if (name.endsWith("/MoveOpportunityService"))
      return async data => {
        assert.equal(data.companyId, 1);
        assert.equal(data.movedBy, "AI");
        if (data.toStageId === 99)
          throw new (load("errors/AppError.ts").default)(
            "Etapa de outra empresa.",
            404
          );
        writes++;
        return { id: data.opportunityId, stageId: data.toStageId };
      };
    if (name.endsWith("/TaskController"))
      return {
        storeTask: async (req, res) => {
          assert.equal(req.user.companyId, 1);
          assert.equal(req.user.super, false);
          taskCalls++;
          return res.json({ id: 40, status: "active" });
        },
        completeTask: async (req, res) => {
          assert.equal(req.user.companyId, 1);
          taskCalls++;
          return res.json({ id: Number(req.params.id), status: "completed" });
        }
      };
    if (
      filename.replace(/\\/g, "/").endsWith("/routes/index.ts") &&
      name !== "./companyMcpRoutes"
    ) {
      const r = express.Router();
      if (name.endsWith("tutorialVideoRoutes"))
        r.use((req, res) =>
          res.status(401).json({ error: "legacy-session-guard" })
        );
      return r;
    }
    const resolved = path.resolve(
      path.dirname(filename),
      name + (name.endsWith(".ts") ? "" : ".ts")
    );
    return load(path.relative(path.resolve(__dirname, "../src"), resolved));
  };
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true
      }
    }).outputText,
    {
      module,
      exports: module.exports,
      require: mockRequire,
      console,
      URL,
      process,
      Buffer,
      setTimeout
    },
    { filename }
  );
  return module.exports;
}
async function run() {
  process.env.BACKEND_URL = "https://api.example.test";
  process.env.FRONTEND_URL = "https://panel.example.test";
  const store = load("services/CompanyMcpService/Store.ts"),
    protocol = load("services/CompanyMcpService/Protocol.ts"),
    tools = load("services/CompanyMcpService/Tools.ts"),
    oauth = load("services/CompanyMcpService/OAuth.ts");
  const menuService = load("services/WorkspaceMenuPreferenceService.ts");
  const migratedMenu = menuService.normalizeSidebarLayout({
    version: 2,
    groups: [
      { id: "sistema", title: "Sistema", items: ["configuracoes"] },
      { id: "custom", title: "Meu grupo", items: ["dashboard"] }
    ]
  });
  assert(migratedMenu.groups[0].items.includes("mcp-ia-externa"));
  assert(!migratedMenu.groups[1].items.includes("mcp-ia-externa"));
  const bridge = load("services/CompanyMcpService/CopilotBridge.ts");
  assert.equal(
    bridge.sanitize({ date: new Date("2026-10-16T12:00:00Z") }).date,
    "2026-10-16T12:00:00.000Z"
  );
  await assert.rejects(() => store.admin(1, 2));
  await assert.rejects(() => store.admin(1, 3));
  assert.throws(() =>
    store.config({
      name: "Bad",
      scopes: ["superadmin"],
      origins: [],
      active: true
    })
  );
  assert.throws(() =>
    store.config({
      name: "Bad",
      scopes: ["crm.read"],
      origins: [],
      active: true,
      companyId: 2
    })
  );
  assert.throws(() =>
    store.config({
      name: "Bad",
      scopes: ["crm.read"],
      origins: ["https://example.test/path"],
      active: true
    })
  );
  const created = await store.create(1, 1, {
    name: "Our AI",
    scopes: Object.keys(store.SCOPES).filter(s => s !== "superadmin.read"),
    origins: ["https://client.example.test"],
    active: true
  });
  const other = await store.create(2, 2, {
    name: "Other AI",
    scopes: ["crm.read"],
    origins: [],
    active: true
  });
  const c = await store.authenticate(created.id, `Bearer ${created.token}`);
  assert(
    !JSON.stringify([...tokens.values()]).includes(created.token),
    "Only hashes persisted"
  );
  await assert.rejects(() =>
    store.authenticate(other.id, `Bearer ${created.token}`)
  );
  await assert.rejects(() => store.authenticate(created.id, "Bearer invalid"));
  const message = (method, params = {}, id = 1) => ({
    jsonrpc: "2.0",
    id,
    method,
    params
  });
  assert.equal(
    (
      await protocol.rpc(
        c,
        message("initialize", { protocolVersion: "2025-06-18" })
      )
    ).result.protocolVersion,
    "2025-06-18"
  );
  assert.equal(
    (await protocol.rpc(c, message("initialize", { protocolVersion: "old" })))
      .result.protocolVersion,
    "2025-11-25"
  );
  const catalog = (
    await protocol.rpc({ ...c, scopes: ["crm.read"] }, message("tools/list"))
  ).result.tools;
  assert(catalog.length >= 5 && catalog.every(t => t.annotations.readOnlyHint));
  assert.equal((await protocol.rpc(c, [])).error.code, -32600);
  assert.equal(
    (await protocol.rpc(c, message("not-found"))).error.code,
    -32601
  );
  assert.equal(
    await protocol.rpc(c, {
      jsonrpc: "2.0",
      method: "notifications/initialized"
    }),
    null
  );
  assert(
    (
      await protocol.rpc(c, {
        jsonrpc: "2.0",
        method: "tools/call",
        params: { name: "lead_create", arguments: { name: "X" } }
      })
    ).error
  );
  const invoke = (name, args, connection = c) =>
    protocol.rpc(connection, message("tools/call", { name, arguments: args }));
  assert((await invoke("leads_list", { companyId: 2 })).result.isError);
  assert((await invoke("leads_list", { limit: 51 })).result.isError);
  assert(!(await invoke("leads_list", { limit: 5 })).result.isError);
  assert((await invoke("lead_get", { id: 21 })).result.isError);
  assert(
    (
      await invoke(
        "lead_create",
        {
          name: "Good",
          email: "good@example.test",
          request_key: "operation-1"
        },
        { ...c, scopes: ["crm.read"] }
      )
    ).result.isError
  );
  const args = {
    name: "Good",
    email: "good@example.test",
    request_key: "operation-1"
  };
  const first = await invoke("lead_create", args);
  assert(!first.result.isError);
  assert.deepEqual(
    await invoke("lead_create", {
      request_key: args.request_key,
      email: args.email,
      name: args.name
    }),
    first
  );
  assert.equal(writes, 1, "Retry does not create twice");
  assert(
    (await invoke("lead_create", { ...args, name: "Changed" })).result.isError
  );
  assert(
    (
      await invoke("lead_update", {
        id: 21,
        name: "Other lead",
        request_key: "operation-2"
      })
    ).result.isError
  );
  assert(
    (
      await invoke("opportunity_move", {
        id: 20,
        stage_id: 99,
        expected_stage_id: 1,
        request_key: "operation-3"
      })
    ).result.isError
  );
  assert(
    !(
      await invoke("opportunity_move", {
        id: 20,
        stage_id: 2,
        expected_stage_id: 1,
        request_key: "operation-4"
      })
    ).result.isError
  );
  assert(
    !(
      await invoke("task_create", {
        list_id: 10,
        title: "Task",
        request_key: "operation-5"
      })
    ).result.isError
  );
  assert.equal(taskCalls, 1);
  await invoke("tasks_list", { limit: 5 });
  for (const log of calls.values())
    assert(
      !JSON.stringify(log).includes("good@example.test"),
      "Audit excludes contact content"
    );
  const createTool = tools.tools.find(t => t.name === "lead_create"),
    execute = createTool.execute;
  createTool.execute = async () => {
    throw Error("secret SQL password");
  };
  const failing = await invoke("lead_create", {
    ...args,
    request_key: "operation-fail"
  });
  assert(!JSON.stringify(failing).includes("secret SQL"));
  createTool.execute = execute;
  assert(
    (await invoke("lead_create", { ...args, request_key: "operation-fail" }))
      .result.isError,
    "Uncertain failed operation is not repeated"
  );
  assert.equal(writes, 2);
  await assert.rejects(() => store.revoke(2, created.id, false));
  await assert.rejects(() =>
    oauth.register(created.id, {
      redirect_uris: ["https://evil.example/callback"]
    })
  );
  const cl = await oauth.register(created.id, {
    client_name: "Test AI",
    redirect_uris: ["https://client.example.test/callback"],
    token_endpoint_auth_method: "none"
  });
  const verifier = "a".repeat(43),
    challenge = require("crypto")
      .createHash("sha256")
      .update(verifier)
      .digest("base64url");
  const authInput = {
    client_id: cl.client_id,
    response_type: "code",
    redirect_uri: cl.redirect_uris[0],
    resource: oauth.resource(created.id),
    code_challenge: challenge,
    code_challenge_method: "S256",
    scope: "crm.read",
    state: "state-123"
  };
  await assert.rejects(() => oauth.authorize(other.id, authInput));
  await assert.rejects(() =>
    oauth.authorize(created.id, {
      ...authInput,
      redirect_uri: "https://client.example.test/other"
    })
  );
  await assert.rejects(() =>
    oauth.authorize(created.id, {
      ...authInput,
      resource: oauth.resource(other.id)
    })
  );
  const location = await oauth.authorize(created.id, authInput),
    requestId = new URL(location).searchParams.get("request");
  await assert.rejects(() => oauth.pending(2, requestId));
  assert.equal((await oauth.pending(1, requestId)).client_name, "Test AI");
  await assert.rejects(() => oauth.decide(2, 2, requestId, true));
  const callback = new URL(await oauth.decide(1, 1, requestId, true));
  assert.equal(callback.searchParams.get("state"), "state-123");
  assert.equal(callback.searchParams.get("iss"), oauth.issuer(created.id));
  const tokenInput = {
    grant_type: "authorization_code",
    code: callback.searchParams.get("code"),
    code_verifier: verifier,
    client_id: cl.client_id,
    redirect_uri: cl.redirect_uris[0],
    resource: oauth.resource(created.id)
  };
  await assert.rejects(() =>
    oauth.token(created.id, { ...tokenInput, code_verifier: "b".repeat(43) })
  );
  const grant = await oauth.token(created.id, tokenInput);
  await assert.rejects(() => oauth.token(created.id, tokenInput));
  assert.deepEqual(
    (await store.authenticate(created.id, `Bearer ${grant.access_token}`))
      .scopes,
    ["crm.read"]
  );
  const refreshed = await oauth.token(created.id, {
    grant_type: "refresh_token",
    client_id: cl.client_id,
    resource: oauth.resource(created.id),
    refresh_token: grant.refresh_token
  });
  await assert.rejects(() =>
    oauth.token(created.id, {
      grant_type: "refresh_token",
      client_id: cl.client_id,
      resource: oauth.resource(created.id),
      refresh_token: grant.refresh_token
    })
  );
  await assert.rejects(() =>
    store.authenticate(created.id, `Bearer ${grant.access_token}`)
  );
  assert.deepEqual(
    (await store.authenticate(created.id, `Bearer ${refreshed.access_token}`))
      .scopes,
    ["crm.read"]
  );
  assert.equal(
    tools.tools.filter(t => t.name.startsWith("copilot_")).length,
    copilotCatalog.length,
    "Every Copilot capability must have a scoped MCP adapter"
  );
  const payloads = [
    [
      "copilot_create_social_post",
      { content: "Postagem", accountIds: ["own-account"], publishMode: "draft" }
    ],
    [
      "copilot_create_campaign_draft",
      {
        name: "Campanha",
        message: "Mensagem",
        contactListId: 20,
        whatsappId: 20
      }
    ],
    [
      "copilot_create_appointment",
      {
        title: "Reunião",
        startDatetime: "2027-01-01T12:00:00-03:00",
        contactId: 20
      }
    ],
    [
      "copilot_send_whatsapp_message",
      { number: "5511999999999", message: "Olá", whatsappId: 20 }
    ],
    [
      "copilot_send_email",
      { to: "own@example.test", subject: "Assunto", body: "Mensagem" }
    ],
    [
      "message_schedule",
      {
        body: "Mensagem agendada",
        contactId: 20,
        whatsappId: 20,
        sendAt: "2027-01-01T12:00:00-03:00"
      }
    ]
  ];
  for (let i = 0; i < payloads.length; i++) {
    const [name, payload] = payloads[i],
      args = { ...payload, request_key: `expanded-${i}` };
    const response = await invoke(name, args);
    assert(!response.result.isError, JSON.stringify(response));
    const before = actionCalls.length;
    assert.deepEqual(await invoke(name, args), response);
    assert.equal(actionCalls.length, before, "External writes must not repeat");
    assert(!JSON.stringify(response).includes("must-not-leak"));
  }
  assert(
    (
      await invoke("copilot_send_whatsapp_message", {
        number: "5511999999999",
        message: "Olá",
        whatsappId: 21,
        request_key: "foreign-connection"
      })
    ).result.isError
  );
  assert(
    (
      await invoke("copilot_create_appointment", {
        title: "Other",
        startDatetime: "2027-01-01T12:00:00Z",
        contactId: 21,
        request_key: "foreign-contact"
      })
    ).result.isError
  );
  assert(
    (
      await invoke("copilot_create_automation", {
        name: "Invalid",
        triggerType: "crm_stage",
        triggerConfig: { companyId: 2 },
        actions: [],
        request_key: "nested-tenant"
      })
    ).result.isError
  );
  assert(
    (
      await invoke(
        "copilot_create_social_post",
        {
          content: "Not authorized",
          publishMode: "draft",
          request_key: "no-social-grant"
        },
        { ...c, scopes: ["crm.read"] }
      )
    ).result.isError
  );
  assert(
    (
      await invoke("copilot_create_social_post", {
        content: "Foreign media",
        publishMode: "draft",
        mediaUrls: ["https://api.example.test/public/company2/file.png"],
        request_key: "foreign-media"
      })
    ).result.isError
  );
  assert(
    (
      await invoke("message_schedule", {
        body: "Invalid schedule",
        contactId: 20,
        whatsappId: 20,
        sendAt: "2000-01-01T00:00:00Z",
        request_key: "past-date"
      })
    ).result.isError
  );
  const ai = await invoke("copilot_get_ai_agents", {});
  assert(!JSON.stringify(ai).includes("must-not-leak"));
  assert(JSON.stringify(ai).includes("maxTokens"));
  assert(!(await invoke("crm_conversion_report", { days: 30 })).result.isError);
  assert((await invoke("crm_conversion_report", { days: 367 })).result.isError);
  assert(!(await invoke("ai_performance", { days: 7 })).result.isError);
  await assert.rejects(() => store.checkGlobalGrant(1, 1, ["superadmin.read"]));
  await assert.rejects(() =>
    store.create(1, 1, {
      name: "Escalation",
      scopes: ["superadmin.read"],
      origins: [],
      active: true
    })
  );
  await assert.rejects(() =>
    store.change(
      1,
      created.id,
      {
        name: "Escalation",
        scopes: ["superadmin.read"],
        origins: [],
        active: true
      },
      1
    )
  );
  const globalCreated = await store.create(1, 4, {
    name: "Global authorized",
    scopes: ["superadmin.read"],
    origins: [],
    active: true
  });
  const globalConnection = await store.authenticate(
    globalCreated.id,
    `Bearer ${globalCreated.token}`
  );
  await assert.rejects(() => store.revoke(1, globalCreated.id, true, 1));
  const globalClient = await oauth.register(globalCreated.id, {
    redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"]
  });
  const globalLocation = await oauth.authorize(globalCreated.id, {
    ...authInput,
    client_id: globalClient.client_id,
    redirect_uri: globalClient.redirect_uris[0],
    resource: oauth.resource(globalCreated.id),
    scope: "superadmin.read"
  });
  const globalRequestId = new URL(globalLocation).searchParams.get("request");
  await assert.rejects(() => oauth.decide(1, 1, globalRequestId, true));
  assert(
    new URL(await oauth.decide(1, 4, globalRequestId, true)).searchParams.get(
      "code"
    )
  );
  assert(
    !(await invoke("superadmin_companies", {}, globalConnection)).result.isError
  );
  assert((await invoke("superadmin_companies", {}, c)).result.isError);
  const globalToken = [...tokens.values()].find(
    t => t.connection_id === globalCreated.id
  );
  globalToken.scopes = null;
  const legacyGlobal = await store.authenticate(
    globalCreated.id,
    `Bearer ${globalCreated.token}`
  );
  assert(
    !legacyGlobal.scopes.includes("superadmin.read"),
    "Legacy unrestricted bearer must never gain global access"
  );
  globalToken.scopes = ["superadmin.read"];
  const rootUser = users.find(u => u.id === 4);
  rootUser.super = false;
  await assert.rejects(() =>
    store.authenticate(globalCreated.id, `Bearer ${globalCreated.token}`)
  );
  rootUser.super = true;
  const app = express();
  app.use("/mcp", store.mcpCors);
  app.use(express.json({ limit: "32kb" }));
  app.use(express.urlencoded({ extended: false }));
  app.use(load("routes/index.ts").default);
  app.use((err, req, res, next) =>
    res.status(err.statusCode || 500).json({ error: err.message })
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const request = (method, url, body, headers = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: server.address().port,
          path: url,
          method,
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            ...headers
          }
        },
        res => {
          let text = "";
          res.on("data", b => (text += b));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: text ? JSON.parse(text) : null
            })
          );
        }
      );
      req.on("error", reject);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  try {
    assert.equal((await request("GET", "/company-mcp")).status, 401);
    assert.equal(
      (await request("GET", "/company-mcp", null, { "x-user": "3" })).status,
      403
    );
    const listing = await request("GET", "/company-mcp", null, {
      "x-user": "1"
    });
    assert.equal(listing.status, 200);
    assert(listing.body.connections.every(c => c.company_id === 1));
    const unauthorized = await request(
      "POST",
      `/mcp/${created.id}`,
      message("tools/list")
    );
    assert.equal(unauthorized.status, 401);
    assert(
      unauthorized.headers["www-authenticate"].includes("resource_metadata=")
    );
    const headers = { authorization: `Bearer ${created.token}` };
    assert.equal(
      (
        await request(
          "POST",
          `/mcp/${created.id}`,
          message("tools/list"),
          headers
        )
      ).status,
      200,
      "Public MCP bypasses legacy session guards"
    );
    assert.equal(
      (
        await request("POST", `/mcp/${created.id}`, message("ping"), {
          ...headers,
          origin: "https://evil.example"
        })
      ).status,
      403
    );
    const preflight = await request("OPTIONS", `/mcp/${created.id}`, null, {
      origin: "https://client.example.test"
    });
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers["access-control-allow-origin"],
      "https://client.example.test"
    );
    assert.equal(
      (
        await request("POST", `/mcp/${created.id}`, message("ping"), {
          ...headers,
          "mcp-protocol-version": "invalid"
        })
      ).status,
      400
    );
    assert.equal(
      (
        await request("POST", `/mcp/${created.id}`, message("ping"), {
          ...headers,
          accept: "application/json"
        })
      ).status,
      406
    );
    assert.equal(
      (await request("GET", `/mcp/${created.id}`, null, headers)).status,
      405
    );
    assert.equal(
      (
        await request(
          "POST",
          `/mcp/${created.id}`,
          { jsonrpc: "2.0", method: "notifications/initialized" },
          headers
        )
      ).status,
      202
    );
    assert.equal(
      (
        await request(
          "GET",
          `/.well-known/oauth-protected-resource/mcp/${created.id}`
        )
      ).body.resource,
      oauth.resource(created.id)
    );
    const metadata = await request(
      "GET",
      `/.well-known/oauth-authorization-server/mcp/${created.id}/oauth`
    );
    assert(metadata.body.code_challenge_methods_supported.includes("S256"));
    assert.equal(metadata.body.issuer, oauth.issuer(created.id));
    assert.equal(
      (
        await request("GET", `/company-mcp/${created.id}/calls`, null, {
          "x-user": "2"
        })
      ).body.length,
      0
    );
    await store.revoke(1, created.id, false);
    await assert.rejects(() =>
      store.authenticate(created.id, `Bearer ${created.token}`)
    );
    await assert.rejects(() =>
      store.authenticate(created.id, `Bearer ${refreshed.access_token}`)
    );
    const deletionUrl = `/company-mcp/${created.id}/permanent`;
    assert.equal((await request("DELETE", deletionUrl, null, {})).status, 401);
    assert.equal((await request("DELETE", deletionUrl, null, { "x-user": "3" })).status, 403);
    assert.equal((await request("DELETE", deletionUrl, null, { "x-user": "2" })).status, 404);
    assert(connections.has(created.id));
    await assert.rejects(() => store.remove(1, globalCreated.id, 1));
    assert(connections.has(globalCreated.id));
    await store.remove(1, globalCreated.id, 4);
    await assert.rejects(() => store.authenticate(globalCreated.id, `Bearer ${globalCreated.token}`));
    assert.equal((await request("DELETE", deletionUrl, null, { "x-user": "1" })).status, 200);
    assert(!connections.has(created.id));
    for (const collection of [tokens, clients, authorizations, calls]) {
      assert(![...collection.values()].some(value => value.connection_id === created.id));
    }
    assert.equal((await request("DELETE", deletionUrl, null, { "x-user": "1" })).status, 404);
    await store.rate("focused-test", 1);
    await assert.rejects(() => store.rate("focused-test", 1));
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  console.log(
    "MCP: PASS — tenant isolation, scopes, protocol/HTTP, audit, idempotency, OAuth PKCE/consent/replay/refresh, revocation, permanent deletion, CORS and rate limits."
  );
}
run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
