const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("typescript");
function load(file, mocks) {
  const source = fs.readFileSync(path.join(__dirname, "../src", file), "utf8");
  const result = ts.transpileModule(source, { reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } });
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const mod = { exports: {} };
  vm.runInNewContext(result.outputText, { module: mod, exports: mod.exports, require: id => mocks[id] || {} });
  return mod.exports.default;
}
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
const stages = [{ id: 1, companyId: 154, pipelineId: 10 }, { id: 2, companyId: 154, pipelineId: 10 }, { id: 3, companyId: 154, pipelineId: 20 }, { id: 4, companyId: 157, pipelineId: 10 }];
let rows, calls, failId, query;
const bulkMove = load("services/OpportunityServices/BulkMoveOpportunitiesService.ts", {
  "../../models/PipelineStage": { findOne: async ({ where }) => stages.find(s => matches(s, where)) },
  "../../models/Opportunity": { findAll: async options => { query = options; return rows.filter(r => matches(r, options.where)); } },
  "../../errors/AppError": AppError,
  "../../utils/logger": { warn() {} },
  "./MoveOpportunityService": async args => {
    calls.push(args);
    if (args.opportunityId === failId) throw new Error("failure");
    rows.find(r => r.id === args.opportunityId).stageId = args.toStageId;
  }
});
const request = { companyId: 154, userId: 7, profile: "admin", fromStageId: 1, toStageId: 2 };
function reset() {
  rows = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, companyId: 154, pipelineId: 10, stageId: 1, status: "OPEN", assignedUserId: i < 60 ? 7 : 8 }));
  rows.push({ id: 121, companyId: 157, pipelineId: 10, stageId: 1, status: "OPEN" }, { id: 122, companyId: 154, pipelineId: 10, stageId: 1, status: "WON" });
  calls = []; failId = undefined;
}
(async () => {
  reset(); const result = await bulkMove(request);
  assert.equal(result.moved, 120); assert.equal(result.failed, 0); assert.equal(query.limit, undefined);
  assert.equal(rows[120].stageId, 1); assert.equal(rows[121].stageId, 1);
  assert(calls.every(c => c.expectedFromStageId === 1 && c.movedBy === "USER" && c.companyId === 154));
  for (const scope of [{ profile: "user", ownerUserId: 8 }, { viewMode: "personal" }, { ownerUserId: 8 }]) {
    reset(); await bulkMove({ ...request, ...scope }); assert.equal(calls.length, 60);
    assert.equal(query.where.assignedUserId, scope.profile === "user" || scope.viewMode === "personal" ? 7 : 8);
  }
  for (const invalid of [{ toStageId: 1 }, { toStageId: 3 }, { toStageId: 4 }, { fromStageId: 4 }, { toStageId: NaN }, { ownerUserId: -1 }]) {
    reset(); await assert.rejects(() => bulkMove({ ...request, ...invalid }), AppError); assert.equal(calls.length, 0);
  }
  reset(); failId = 5; const partial = await bulkMove(request);
  assert.equal(partial.moved, 119); assert.equal(partial.failed, 1);
  calls = []; failId = undefined; const retry = await bulkMove(request);
  assert.equal(retry.moved, 1); assert.deepEqual(calls.map(c => c.opportunityId), [5]);
  assert.equal((await bulkMove(request)).total, 0);

  // Exercise the real single-move guard before any update/history/automation.
  let updated = false;
  let opportunity = { stageId: 2, status: "OPEN", update: async () => { updated = true; } };
  const move = load("services/OpportunityServices/MoveOpportunityService.ts", {
    "../../models/Opportunity": { findOne: async () => opportunity }, "../../errors/AppError": AppError
  });
  await assert.rejects(() => move({ opportunityId: 1, companyId: 154, toStageId: 3, expectedFromStageId: 1 }), e => e.statusCode === 409);
  opportunity.stageId = 1; opportunity.status = "WON";
  await assert.rejects(() => move({ opportunityId: 1, companyId: 154, toStageId: 3, expectedFromStageId: 1 }), e => e.statusCode === 409);
  assert.equal(updated, false);
  console.log("PASS: bulk move covers pagination, tenant/owner scope, invalid destinations, partial retry and concurrent changes");
})().catch(error => { console.error(error); process.exitCode = 1; });
