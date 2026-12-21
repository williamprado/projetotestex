/* Isolated transaction/tenant contracts. No production database, upload or provider calls. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert"),
  ts = require("../node_modules/typescript");
class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}
let db,
  writes = 0;
const clone = x => JSON.parse(JSON.stringify(x));
const sort = rows =>
  rows.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.id - b.id);
function reset() {
  db = {
    quick_reply_groups: [
      { id: 1, companyId: 1, name: "Implantação", sortOrder: 0 },
      { id: 2, companyId: 1, name: "Renovação", sortOrder: 1 },
      { id: 3, companyId: 2, name: "Outra empresa", sortOrder: 0 }
    ],
    quick_reply_stages: [
      { id: 10, groupId: 1, companyId: 1, name: "Geral", sortOrder: 0 },
      { id: 11, groupId: 1, companyId: 1, name: "Treinamento", sortOrder: 1 },
      { id: 20, groupId: 2, companyId: 1, name: "Geral", sortOrder: 0 },
      { id: 30, groupId: 3, companyId: 2, name: "Geral", sortOrder: 0 }
    ],
    quick_replies: [
      {
        id: 100,
        companyId: 1,
        groupId: 1,
        stageId: 10,
        sortOrder: 0,
        shortcut: "boas-vindas",
        message: "Olá {{firstName}}! {{ms}}",
        mediaUrl: "file.png",
        mediaFileId: 7,
        interactiveConfig: { buttons: ["Sim"] }
      },
      {
        id: 101,
        companyId: 1,
        groupId: 1,
        stageId: 10,
        sortOrder: 1,
        shortcut: "diagnostico",
        message: "Como posso ajudar?"
      },
      {
        id: 102,
        companyId: 1,
        groupId: null,
        stageId: null,
        sortOrder: 0,
        message: "Avulsa"
      },
      {
        id: 200,
        companyId: 2,
        groupId: 3,
        stageId: 30,
        sortOrder: 0,
        message: "Privada"
      }
    ]
  };
  writes = 0;
}
const database = {
  transaction: async fn => {
    const before = clone(db),
      beforeWrites = writes;
    try {
      return await fn({});
    } catch (e) {
      db = before;
      writes = beforeWrites;
      throw e;
    }
  },
  query: async (sql, { replacements: p }) => {
    sql = sql.replace(/\s+/g, " ");
    if (sql.includes("pg_advisory")) return [];
    const table = (sql.match(/(?:FROM|UPDATE|INTO) (quick_\w+)/) || [])[1];
    if (!table) throw Error("Unexpected query: " + sql);
    let rows = db[table].filter(r => r.companyId === p.companyId);
    if (sql.startsWith("SELECT")) {
      if (sql.includes("MAX")) {
        const target = rows.filter(r => (r.stageId || null) === p.stageId);
        return [
          { position: Math.max(-1, ...target.map(r => r.sortOrder)) + 1 }
        ];
      }
      if (sql.includes("id=:id")) rows = rows.filter(r => r.id === p.id);
      if (sql.includes('"stageId" IS NOT DISTINCT'))
        rows = rows.filter(r => (r.stageId || null) === p.stageId);
      if (sql.includes("id<>:id")) rows = rows.filter(r => r.id !== p.id);
      if (sql.includes('"groupId"=:groupId'))
        rows = rows.filter(r => r.groupId === p.groupId);
      if (sql.includes('"groupId"=:id'))
        rows = rows.filter(r => r.groupId === p.id);
      if (sql.includes('"stageId"=:id'))
        rows = rows.filter(r => r.stageId === p.id);
      rows = sort(rows);
      if (sql.includes("LIMIT 1")) rows = rows.slice(0, 1);
      return clone(rows);
    }
    if (sql.startsWith("UPDATE")) {
      rows = rows.filter(r => r.id === p.id);
      for (const r of rows) {
        if (sql.includes('"groupId"=:groupId'))
          Object.assign(r, { groupId: p.groupId, stageId: p.stageId });
        if (sql.includes('"sortOrder"=:position')) r.sortOrder = p.position;
        if (sql.includes("name=:name"))
          Object.assign(r, {
            name: p.name,
            description: p.description,
            sortOrder: p.sortOrder
          });
      }
      writes += rows.length;
      return clone(rows);
    }
    if (sql.startsWith("INSERT")) {
      const row = {
        id: Math.max(0, ...db[table].map(r => r.id)) + 1,
        companyId: p.companyId,
        name: p.name || "Geral",
        description: p.description || "",
        sortOrder: p.sortOrder || 0,
        ...(p.groupId ? { groupId: p.groupId } : {})
      };
      db[table].push(row);
      writes++;
      return [clone(row)];
    }
    if (sql.startsWith("DELETE")) {
      const field = sql.includes('"groupId"=:id') ? "groupId" : "id",
        removed = p.id === undefined ? rows : rows.filter(r => r[field] === p.id);
      db[table] = db[table].filter(r => !removed.includes(r));
      writes += removed.length;
      return clone(removed);
    }
    throw Error("Unexpected mutation: " + sql);
  }
};
function load(relative, mocks) {
  const filename = path.resolve(__dirname, "../src", relative),
    module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true
    }
  }).outputText;
  vm.runInNewContext(
    code,
    {
      module,
      exports: module.exports,
      require: n => {
        if (n in mocks) return mocks[n];
        throw Error("Unexpected import " + n);
      },
      console,
      Buffer,
      process,
      __dirname: path.dirname(filename)
    },
    { filename }
  );
  return module.exports;
}
const O = load("services/QuickReplyService/Organization.ts", {
  sequelize: { QueryTypes: { SELECT: "select" } },
  "../../database": database,
  "../../errors/AppError": AppError
});
async function organization() {
  reset();
  const original = clone(db.quick_replies[0]);
  await O.moveReply(1, 100, { groupId: 1, stageId: 11, index: 0 });
  assert.strictEqual(db.quick_replies[0].stageId, 11);
  await O.moveReply(1, 100, { groupId: 2, stageId: 20 });
  assert.strictEqual(db.quick_replies[0].groupId, 2);
  await O.moveReply(1, 102, { groupId: 1, stageId: 10, index: 0 });
  assert.strictEqual(
    sort(db.quick_replies.filter(r => r.stageId === 10))[0].id,
    102
  );
  await O.moveReply(1, 100, { groupId: null, stageId: null });
  assert.strictEqual(db.quick_replies[0].groupId, null);
  for (const key of [
    "shortcut",
    "message",
    "mediaUrl",
    "mediaFileId",
    "interactiveConfig"
  ])
    assert.deepStrictEqual(db.quick_replies[0][key], original[key]);
  const before = clone(db);
  await assert.rejects(
    () => O.moveReply(1, 200, { groupId: 1, stageId: 10 }),
    e => e.statusCode === 404
  );
  assert.deepStrictEqual(db, before);
  await assert.rejects(
    () => O.moveReply(1, 100, { groupId: 3, stageId: 30 }),
    e => e.statusCode === 404
  );
  assert.deepStrictEqual(db, before);
  await assert.rejects(
    () => O.moveReply(1, 100, { groupId: 1, stageId: 20 }),
    e => e.statusCode === 400
  );
  assert.deepStrictEqual(db, before);
  await assert.rejects(
    () =>
      O.moveReply(1, 100, {
        groupId: 1,
        stageId: 10,
        index: 0,
        expected: { sourceIds: [999], targetIds: [] }
      }),
    e => e.statusCode === 409
  );
  assert.deepStrictEqual(db, before);
  assert.deepStrictEqual(
    clone(await O.destination(1, 1, undefined, {}, true)),
    { groupId: 1, stageId: 10 }
  );
}
async function deletion() {
  reset();
  let before = clone(db);
  await assert.rejects(
    () => O.deleteContainer(1, "quick_reply_stages", 10, {}),
    e => e.statusCode === 400
  );
  assert.deepStrictEqual(db, before);
  await assert.rejects(
    () =>
      O.deleteContainer(1, "quick_reply_stages", 10, {
        destination: { groupId: 1, stageId: 10 }
      }),
    e => e.statusCode === 400
  );
  assert.deepStrictEqual(db, before);
  await assert.rejects(
    () =>
      O.deleteContainer(1, "quick_reply_groups", 1, {
        destination: { groupId: 3, stageId: 30 }
      }),
    e => e.statusCode === 404
  );
  assert.deepStrictEqual(db, before);
  await O.deleteContainer(1, "quick_reply_stages", 10, {
    destination: { groupId: 1, stageId: 11 }
  });
  assert.strictEqual(db.quick_replies.length, 4);
  assert.strictEqual(db.quick_replies[0].stageId, 11);
  assert(!db.quick_reply_stages.some(s => s.id === 10));
  await O.deleteContainer(1, "quick_reply_groups", 1, {
    destination: { groupId: null, stageId: null }
  });
  assert.strictEqual(db.quick_replies.length, 4);
  assert(!db.quick_reply_groups.some(g => g.id === 1));
  assert(
    db.quick_replies.filter(r => r.companyId === 1).every(r => !r.groupId)
  );
  assert.strictEqual(db.quick_replies[3].message, "Privada");
}
async function migration() {
  let transactional = false,
    statement = "";
  const M = load(
    "database/migrations/20261010143000-quick-reply-funnel-stages.ts",
    {}
  ).default;
  const q = {
    sequelize: {
      transaction: async fn => {
        transactional = true;
        await fn({ id: "tx" });
      },
      query: async (s, options) => {
        assert(options.transaction);
        statement = s;
      }
    }
  };
  await M.up(q);
  assert(transactional);
  assert(statement.includes('NOT "stagesInitialized"'));
  assert(statement.includes('SET "stagesInitialized"=true'));
  assert(statement.includes("ADD COLUMN IF NOT EXISTS"));
  assert(statement.includes("ON DELETE RESTRICT"));
  assert(!statement.match(/DELETE FROM quick_replies/i));
  await M.up(q);
  assert(statement.includes("CREATE TABLE IF NOT EXISTS"));
  // These are structural migration checks. A real PostgreSQL replay is a separate deployment check.
}
async function crud() {
  reset();
  const C = load("controllers/QuickReplyGroupController.ts", {
    "../errors/AppError": AppError,
    "../services/QuickReplyService/Organization": O
  });
  let response;
  const res = {
    json: r => {
      response = r;
      return res;
    }
  };
  await C.store(
    {
      user: { companyId: 1 },
      params: {},
      body: { name: "Novo A", description: "A" }
    },
    res
  );
  const a = response.id;
  await C.store(
    {
      user: { companyId: 1 },
      params: {},
      body: { name: "Novo B", description: "B" }
    },
    res
  );
  const b = response.id;
  assert.notStrictEqual(a, b);
  assert.strictEqual(
    db.quick_reply_stages.filter(s => s.groupId === a).length,
    1
  );
  assert.strictEqual(
    db.quick_reply_stages.filter(s => s.groupId === b).length,
    1
  );
  await C.saveStage(
    {
      user: { companyId: 1 },
      params: {},
      body: { groupId: a, name: "Diagnóstico" }
    },
    res
  );
  const stage = response.id;
  await C.saveStage(
    {
      user: { companyId: 1 },
      params: { id: stage },
      body: { name: "Configuração", sortOrder: 0 }
    },
    res
  );
  assert.strictEqual(response.name, "Configuração");
  const before = clone(db);
  await assert.rejects(
    () =>
      C.saveStage(
        {
          user: { companyId: 1 },
          params: { id: 30 },
          body: { name: "Invasão" }
        },
        res
      ),
    e => e.statusCode === 404
  );
  assert.deepStrictEqual(db, before);
  await C.sortStages(
    {
      user: { companyId: 1 },
      body: {
        stages: [
          { id: stage },
          {
            id: db.quick_reply_stages.find(
              s => s.groupId === a && s.id !== stage
            ).id
          }
        ]
      }
    },
    res
  );
  assert.strictEqual(
    sort(db.quick_reply_stages.filter(s => s.groupId === a))[0].id,
    stage
  );
}
async function compatibility() {
  reset();
  const wrap = row =>
    row && {
      ...row,
      reload: async () => {},
      update: async values => Object.assign(row, values),
      getDataValue: key => row[key]
    };
  const model = {
    findOne: async ({ where }) =>
      wrap(
        db.quick_replies.find(
          r => r.companyId === where.companyId && r.id === Number(where.id)
        )
      ),
    create: async values => {
      const row = {
        id: Math.max(...db.quick_replies.map(r => r.id)) + 1,
        ...values
      };
      db.quick_replies.push(row);
      return row;
    },
    findAndCountAll: async () => ({
      rows: db.quick_replies,
      count: db.quick_replies.length
    })
  };
  const C = load("controllers/QuickReplyController.ts", {
    fs: fs,
    path: path,
    sequelize: require("../node_modules/sequelize"),
    "../models/QuickReply": model,
    "../models/QuickReplyGroup": {},
    "../models/MediaFile": {},
    "../errors/AppError": AppError,
    "../services/QuickReplyService/Organization": O
  });
  let response;
  const res = {
    status: () => res,
    json: r => {
      response = r;
      return res;
    }
  };
  const request = {
    user: { companyId: 1, id: 9 },
    params: {},
    body: {
      shortcut: "nova",
      message: "{{ms}} {{firstName}}",
      groupId: 1,
      stageId: 11
    }
  };
  await C.store(request, res);
  const created = response.id;
  assert.strictEqual(response.stageId, 11);
  assert.strictEqual(response.message, request.body.message);
  await C.update(
    {
      ...request,
      params: { id: created },
      body: { ...request.body, stageId: 20, groupId: 2 }
    },
    res
  );
  assert.strictEqual(response.stageId, 20);
  const before = clone(db);
  await assert.rejects(
    () =>
      C.update(
        {
          ...request,
          params: { id: created },
          body: { ...request.body, stageId: 30, groupId: 3 }
        },
        res
      ),
    e => e.statusCode === 404
  );
  assert.deepStrictEqual(db, before);
  await C.update(
    {
      ...request,
      params: { id: 100 },
      body: {
        shortcut: "boas-vindas",
        message: "{{firstName}} {{date}}",
        groupId: 1
      }
    },
    res
  );
  assert.strictEqual(response.stageId, 10);
  assert.strictEqual(response.mediaUrl, "file.png");
  assert.strictEqual(response.mediaFileId, 7);
  assert.deepStrictEqual(response.interactiveConfig, null); // Existing text editor semantics are preserved.
  await C.store(
    {
      ...request,
      body: { shortcut: "legado", message: "{{name}}", groupId: 1 }
    },
    res
  );
  assert.strictEqual(response.stageId, 10);
}
async function companyRemoval() {
  reset();
  const source = fs.readFileSync(path.resolve(__dirname, "../src/services/CompanyService/DeleteCompanyService.ts"), "utf8");
  const mocks = {};
  for (const [, name] of source.matchAll(/from "([^"]+)"/g)) {
    mocks[name] = { destroy: async () => {} };
  }
  let fail = true;
  mocks["../../models/Company"] = { findOne: async () => ({id:1, name:"Empresa", destroy:async options => {
    assert(options.transaction);
    assert.strictEqual(db.quick_reply_stages.filter(r => r.companyId === 1).length, 0);
    if (fail) throw Error("simulated company failure");
  }}) };
  mocks["../../errors/AppError"] = AppError;
  mocks["../QuickReplyService/Organization"] = O;
  const remove = load("services/CompanyService/DeleteCompanyService.ts", mocks).default;
  const before = clone(db);
  await assert.rejects(() => remove("1"));
  assert.deepStrictEqual(db, before);
  fail = false;
  await remove("1");
  for (const table of Object.keys(db)) assert.deepStrictEqual(db[table], before[table].filter(r=>r.companyId===2));
}
(async () => {
  const block = process.argv[2];
  const blocks = { organization, deletion, migration, crud, compatibility, companyRemoval };
  if (!blocks[block])
    throw Error(
      "Choose organization, deletion, migration, crud or compatibility"
    );
  await blocks[block]();
  console.log("PASS quick-reply funnels: " + block);
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
