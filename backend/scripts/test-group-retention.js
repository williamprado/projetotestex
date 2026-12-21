/* Real retention service/controller, isolated PostgreSQL boundary; bounded fixtures. */
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  assert = require("assert");
const ts = require("../node_modules/typescript");
const { QueryTypes } = require("../node_modules/sequelize");
const policies = new Map(),
  campaigns = [],
  targets = [],
  logs = [],
  statements = [];
let locked = true;
const finished = (row) =>
  ["SENT", "FAILED", "CANCELED"].includes(row.status) &&
  !(row.status === "SENT" && ["daily", "weekly"].includes(row.recurrenceRule));
const query = async (sql, options = {}) => {
  sql = sql.replace(/\s+/g, " ").trim();
  statements.push(sql);
  const p = options.replacements || {};
  if (sql.startsWith("SELECT report_days"))
    return policies.has(p.companyId) ? [policies.get(p.companyId)] : [];
  if (sql.startsWith("INSERT INTO group_retention_settings")) {
    const column = sql.includes("company_id,history_days")
      ? "history_days"
      : "report_days";
    const policy = policies.get(p.companyId) || {
      report_days: 30,
      history_days: 30
    };
    policies.set(p.companyId, { ...policy, [column]: p.days });
    return [];
  }
  if (sql.startsWith('UPDATE "GroupCampaigns"')) {
    assert(sql.includes('"companyId"=:companyId'));
    const selected = campaigns.filter(
      (row) =>
        row.companyId === p.companyId &&
        p.ids.includes(row.id) &&
        finished(row) &&
        !row.deleted
    );
    selected.forEach((row) => (row.deleted = true));
    return selected.map((row) => ({ id: row.id }));
  }
  if (sql.includes("pg_try_advisory_xact_lock")) return [{ locked }];
  if (
    sql.startsWith("WITH expired") &&
    sql.includes('UPDATE "GroupCampaigns"')
  ) {
    assert(sql.includes("COALESCE(s.report_days,30)"));
    assert(sql.includes("FOR UPDATE OF c SKIP LOCKED"));
    assert(sql.includes("LIMIT 100"));
    assert(sql.includes('COALESCE(c."completedAt",c."updatedAt")'));
    const selected = campaigns
      .filter(
        (row) =>
          finished(row) &&
          !row.deleted &&
          row.age > (policies.get(row.companyId)?.report_days || 30)
      )
      .slice(0, 100);
    selected.forEach((row) => (row.deleted = true));
    return selected;
  }
  if (
    sql.startsWith("WITH expired") &&
    sql.includes('DELETE FROM "GroupCampaignTargets"')
  ) {
    assert(sql.includes('c."companyId"=t."companyId"'));
    assert(sql.includes("LIMIT 500"));
    let count = 0;
    for (let i = targets.length - 1; i >= 0 && count < 500; i--) {
      if (
        campaigns.some(
          (row) =>
            row.id === targets[i].campaignId &&
            row.companyId === targets[i].companyId &&
            row.deleted &&
            finished(row)
        )
      ) {
        targets.splice(i, 1);
        count++;
      }
    }
    return [];
  }
  if (
    sql.startsWith("WITH expired") &&
    sql.includes('DELETE FROM "GroupCampaignLogs"')
  ) {
    assert(sql.includes("COALESCE(s.history_days,30)"));
    assert(sql.includes("LIMIT 500"));
    let count = 0;
    for (let i = logs.length - 1; i >= 0 && count < 500; i--)
      if (logs[i].age > (policies.get(logs[i].companyId)?.history_days || 30)) {
        logs.splice(i, 1);
        count++;
      }
    return [];
  }
  throw new Error("Unexpected SQL " + sql);
};
const database = { query, transaction: async (callback) => callback({}) };
const cache = new Map();
function load(relative) {
  if (cache.has(relative)) return cache.get(relative);
  const filename = path.resolve(__dirname, "../src", relative),
    module = { exports: {} };
  const mock = (name) => {
    if (name === "sequelize") return { QueryTypes };
    if (name.endsWith("/database"))
      return { default: database, __esModule: true };
    if (name.endsWith("/errors/AppError")) return load("errors/AppError.ts");
    if (name.endsWith("/GroupRetentionService"))
      return load("services/GroupManagementServices/GroupRetentionService.ts");
    throw new Error(name);
  };
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true
    }
  });
  vm.runInNewContext(
    result.outputText,
    { require: mock, module, exports: module.exports, console },
    { filename }
  );
  cache.set(relative, module.exports);
  return module.exports;
}
async function run() {
  const service = load(
    "services/GroupManagementServices/GroupRetentionService.ts"
  );
  const controller = load("controllers/GroupRetentionController.ts");
  assert.equal((await service.getRetention(1)).report_days, 30);
  assert.equal((await service.getRetention(1)).history_days, 30);
  await service.setRetention(1, { kind: "report", days: 90 });
  await service.setRetention(1, { kind: "history", days: 180 });
  assert.equal(
    (await service.getRetention(1)).report_days,
    90,
    "Independent settings must not overwrite each other"
  );
  await service.setRetention(3, { kind: "report", days: 180 });
  await service.setRetention(3, { kind: "history", days: 90 });
  for (const body of [
    { kind: "report", days: 0 },
    { kind: "history", days: "30" },
    { kind: "report_days=0;--", days: 30 }
  ])
    assert.throws(() => service.retentionInput(body));
  campaigns.push(
    { id: 1, companyId: 1, status: "SENT", age: 91 },
    { id: 2, companyId: 1, status: "FAILED", age: 90 },
    { id: 3, companyId: 2, status: "CANCELED", age: 31 },
    { id: 4, companyId: 2, status: "PROCESSING", age: 300 },
    { id: 5, companyId: 2, status: "PAUSED", age: 300 },
    { id: 6, companyId: 2, status: "SCHEDULED", age: 300 },
    { id: 7, companyId: 2, status: "DRAFT", age: 300 },
    { id: 8, companyId: 3, status: "SENT", age: 179 },
    { id: 9, companyId: 2, status: "SENT", age: 400, recurrenceRule: "daily" },
    { id: 10, companyId: 1, status: "SENT", age: 1 }
  );
  targets.push(
    ...campaigns.map((row) => ({
      campaignId: row.id,
      companyId: row.companyId
    }))
  );
  logs.push(
    { companyId: 1, age: 179 },
    { companyId: 1, age: 181 },
    { companyId: 2, age: 31 },
    { companyId: 3, age: 89 },
    { companyId: 3, age: 91 }
  );
  await service.sweepGroupRetention();
  assert.equal(
    campaigns
      .filter((row) => row.deleted)
      .map((row) => row.id)
      .join(","),
    "1,3"
  );
  assert.equal(logs.length, 2, "Each company uses its own history retention");
  assert(targets.some((row) => row.campaignId === 4));
  assert(targets.some((row) => row.campaignId === 9));
  const count = campaigns.length;
  assert.equal(
    await service.removeReports(1, [8, 10, 4]),
    1,
    "Cannot delete other tenant or active reports"
  );
  assert.equal(
    await service.removeReports(1, [10]),
    0,
    "Repeat removal is idempotent"
  );
  assert.equal(
    campaigns.length,
    count,
    "Campaign definitions must remain available"
  );
  for (const ids of [[], ["1"], [0], new Array(501).fill(1)])
    await assert.rejects(() => service.removeReports(1, ids));
  locked = false;
  const before = statements.length;
  await service.sweepGroupRetention();
  assert.equal(
    statements.length - before,
    1,
    "Second replica must skip the cleanup"
  );
  locked = true;
  const response = {
    json(value) {
      this.body = value;
      return this;
    }
  };
  await assert.rejects(() =>
    controller.save(
      {
        user: { companyId: 1, profile: "user" },
        body: { kind: "history", days: 30 }
      },
      response
    )
  );
  await assert.rejects(() =>
    controller.remove(
      { user: { companyId: 1, profile: "user" }, body: { ids: [1] } },
      response
    )
  );
  await controller.show({ user: { companyId: 2, profile: "user" } }, response);
  assert.equal(response.body.report_days, 30);
  const migration = load(
    "database/migrations/20261017160000-group-data-retention.ts"
  ).default;
  const ddl = [];
  await migration.up({
    sequelize: {
      transaction: async (callback) => callback({}),
      query: async (sql) => ddl.push(sql)
    }
  });
  assert(ddl[0].includes("CHECK (report_days IN (30,90,180))"));
  assert(ddl[0].includes("DEFAULT 30"));
  const original = fs.readFileSync(
    path.resolve(
      __dirname,
      "../src/services/GroupManagementServices/GroupRetentionService.ts"
    ),
    "utf8"
  );
  assert(!/DELETE FROM "GroupCampaigns"/.test(original));
  console.log(
    "Group retention: PASS — 30/90/180 defaults, independent tenant policies, deadline boundaries, bounded cleanup/replica lock, active and recurrent campaign protection, manual deletion/admin validation and migration contract."
  );
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
