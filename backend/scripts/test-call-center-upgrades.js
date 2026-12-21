// Small isolated blocks. No queue, provider, network or real database access.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ts = require("typescript");
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
const sequelize = { QueryTypes: { SELECT: "select" }, Op: { ne: Symbol(), not: Symbol(), in: Symbol(), notIn: Symbol(), between: Symbol() }, fn: (...args) => args, col: value => value };
function load(file, mocks = {}) {
  const filename = path.join(__dirname, "../src", file);
  const result = ts.transpileModule(fs.readFileSync(filename, "utf8"), { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } });
  assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const mod = { exports: {} };
  vm.runInNewContext(result.outputText, { module: mod, exports: mod.exports, Date, process, console, require: id => mocks[id] || (id === "sequelize" ? sequelize : id.endsWith("errors/AppError") ? AppError : {}) });
  return mod.exports;
}
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.data = value; return this; } });
const request = (query = {}) => ({ user: { companyId: 7, id: "3", profile: "admin" }, query, body: {}, params: {} });

async function dashboard() {
  const queries = [];
  const payloads = [[{ total: 2, answered: 1, aiCalls: 2, durationTotalSeconds: 30, durationAverageSeconds: 15 }], [{ provider: "piper", total: 2 }], [{ stt: null, samples: 0, fallbackSamples: 0 }], [{ total: 1 }]];
  const controller = load("controllers/VoiceDashboardController.ts", { "../database": { query: async (sql, options) => { queries.push({ sql, replacements: options.replacements }); return payloads[queries.length - 1]; } } });
  const res = response();
  await controller.index(request({ startDate: "2026-01-01", endDate: "2026-01-02", agentId: "8", campaignId: "9", provider: "piper" }), res);
  assert.equal(res.data.calls.total, 2); assert.equal(res.data.latencyMs.stt, null);
  assert.equal(res.data.ai.appointments, 1); assert.equal(res.data.latencyMs.fallbackRate, null);
  assert.equal(queries.length, 4);
  assert(queries[3].sql.includes("a.created_at")); assert(!queries[3].sql.includes('a."createdAt"'));
  assert(queries[0].sql.includes("CAST(:agentId AS text)")); assert(!queries[0].sql.includes("::integer = :agentId"));
  assert(queries[0].sql.includes("metadata->>'test'"));
  for (const query of queries) { assert.equal(query.replacements.companyId, 7); assert.equal(query.replacements.campaignId, 9); }
  assert.equal(queries[0].replacements.end.toISOString(), "2026-01-02T23:59:59.999Z");
  if (process.env.VOICE_SQL_OUTPUT) fs.writeFileSync(process.env.VOICE_SQL_OUTPUT, JSON.stringify(queries));
  for (const filter of [{ startDate: "invalid" }, { startDate: "2026-02-30" }, { agentId: "-1" }, { campaignId: "unsafe" }, { startDate: "2026-02-01", endDate: "2026-01-01" }]) {
    const invalid = response(); await controller.index(request(filter), invalid); assert.equal(invalid.statusCode, 400);
  }
}

async function outcomes() {
  const record = { id: 1, companyId: 7, userId: 3, leadId: null, opportunityId: null, status: "answered", duration: 30, metadata: { transcript: "original", recordingId: 4 }, async update(data) { Object.assign(this, data); } };
  const lead = { id: 8, companyId: 7, ownerUserId: 3 };
  const save = load("services/CallCenterServices/SaveCallOutcomeService.ts", {
    "../../models/CallRecord": { findOne: async ({ where }) => matches(record, where) ? record : null },
    "../../models/CrmLead": { findOne: async ({ where }) => matches(lead, where) ? lead : null },
    "../../models/Opportunity": { findOne: async () => ({ leadId: 99 }) }
  }).default;
  const req = { companyId: 7, userId: 3, profile: "user", callRecordId: 1, body: { outcome: "callback", note: "Retornar", followUpAt: new Date(Date.now() + 86400000).toISOString(), leadId: 8, status: "failed", duration: 0 } };
  await save(req); assert.equal(record.status, "answered"); assert.equal(record.duration, 30); assert.equal(record.metadata.transcript, "original"); assert.equal(record.metadata.recordingId, 4); assert.equal(record.leadId, 8);
  for (const invalid of [{ callRecordId: NaN }, { companyId: 99 }, { userId: 4 }, { body: null }, { body: { outcome: "arbitrary" } }, { body: { outcome: "callback" } }, { body: { followUpAt: "invalid" } }, { body: { leadId: 99 } }]) await assert.rejects(() => save({ ...req, ...invalid }), AppError);
  record.opportunityId = 9; await assert.rejects(() => save({ ...req, body: { leadId: null } }), error => error.statusCode === 409);
  assert.equal(record.leadId, 8);
}

async function campaigns() {
  const events = []; let shouldFail = false;
  const record = { id: 1, companyId: 7, campaignType: "voice", status: "INATIVA", contactListId: 2, async update(data) { Object.assign(this, data); events.push(data.status); } };
  const controller = load("controllers/VoiceCampaignController.ts", {
    "../models/Campaign": { findOne: async ({ where }) => matches(record, where) ? record : null },
    "../models/ContactListItem": { findAll: async () => [{ id: 1 }] },
    "../models/VoiceCampaignCall": { findOrCreate: async () => {}, findAll: async options => options.group ? [{ status: "pending", total: "51" }] : [{ id: 1 }] },
    "../queues": { campaignQueue: { add: async () => { assert.equal(record.status, "EM_ANDAMENTO"); if (shouldFail) throw new Error("queue unavailable"); events.push("queued"); } } }
  });
  const req = { ...request(), params: { id: 1 }, body: { action: "activate" } };
  const original = process.env.VOICE_OUTBOUND_ENABLED;
  try {
    process.env.VOICE_OUTBOUND_ENABLED = "false"; await assert.rejects(() => controller.changeStatus(req, response()), error => error.statusCode === 503); assert.equal(events.length, 0);
    process.env.VOICE_OUTBOUND_ENABLED = "true"; await controller.changeStatus(req, response()); assert.deepEqual(events, ["EM_ANDAMENTO", "queued"]);
    await assert.rejects(() => controller.changeStatus(req, response()), error => error.statusCode === 409);
    record.status = "PAUSADA"; shouldFail = true; await assert.rejects(() => controller.changeStatus(req, response()), error => error.statusCode === 503); assert.equal(record.status, "PAUSADA");
    const res = response(); await controller.attempts({ ...req, query: { details: "1", pageNumber: "2" } }, res); assert.equal(res.data.total, 51); assert.equal(res.data.hasMore, true);
    await assert.rejects(() => controller.attempts({ ...req, user: { ...req.user, companyId: 99 } }, response()), error => error.statusCode === 404);
  } finally { if (original === undefined) delete process.env.VOICE_OUTBOUND_ENABLED; else process.env.VOICE_OUTBOUND_ENABLED = original; }
}

async function calendars() {
  let lastUpdate; let conflict = true;
  const appointment = { id: 1, companyId: 7, source: "voice_agent", scheduleId: 9, startDatetime: "2026-10-10T13:00:00Z", durationMinutes: 60 };
  const service = load("services/AppointmentServices/VoiceAppointmentService.ts", {
    "../../models/UserSchedule": { findOne: async ({ where }) => where.companyId === 7 && where.id === 9 ? { id: 9 } : null },
    "../../models/Appointment": { findOne: async ({ where }) => matches(appointment, where) ? appointment : null, findAll: async ({ where }) => { assert.equal(where.companyId, 7); assert.equal(where.scheduleId, 9); return conflict ? [appointment] : []; } },
    "../../models/Contact": { findOne: async () => null },
    "./UpdateAppointmentService": async data => { lastUpdate = data; return data; }
  });
  const input = { scheduleId: 9, startDatetime: "2026-10-10T13:30:00Z", durationMinutes: 30 };
  assert.equal((await service.checkVoiceAvailability(7, 3, "admin", input)).available, false);
  conflict = false; assert.equal((await service.checkVoiceAvailability(7, 3, "admin", input)).available, true);
  for (const invalid of [{ scheduleId: 10 }, { durationMinutes: 0 }, { durationMinutes: 1441 }, { startDatetime: "invalid" }, { excludeId: "bad" }]) await assert.rejects(() => service.checkVoiceAvailability(7, 3, "admin", { ...input, ...invalid }), AppError);
  await service.updateVoiceAppointment(7, 3, "admin", 1, { companyId: 99, id: 99, status: "cancelled" }); assert.equal(lastUpdate.companyId, 7); assert.equal(lastUpdate.id, 1);
  await assert.rejects(() => service.updateVoiceAppointment(7, 3, "admin", 1, { durationMinutes: 0 }), AppError);
  await assert.rejects(() => service.updateVoiceAppointment(7, 3, "admin", 1, { contactId: 99 }), AppError);
}

async function agents() {
  const validate = load("services/CallCenterServices/ValidateVoiceAgentService.ts").default;
  const result = validate({ id: 1, prompt: "Persona", config: { voiceAgent: { welcome: "Olá" } }, knowledgeBase: [] });
  assert.equal(result.ready, true); assert.equal(result.knowledgeCount, 0); assert(result.warnings.length >= 2);
  const invalid = validate({ prompt: "", config: { voiceAgent: { active: false, maxDurationMinutes: -1 } } }); assert.equal(invalid.ready, false);
}

async function recordings() {
  const call = { id: 1, companyId: 7, userId: 3, metadata: { transcript: "existing", commercialOutcome: { outcome: "sale" } }, async update(data) { Object.assign(this, data); } };
  let created = 0;
  const controller = load("controllers/CallRecordingController.ts", {
    "../models/CallRecord": { findOne: async ({ where }) => matches(call, where) ? call : null },
    "../models/CallRecording": { create: async data => { created++; return { id: 4, ...data }; } },
    "../services/FlowBuilderService/FlowTriggerPayloads": { dispatchCallFlowTrigger() {} }
  });
  const req = { ...request(), user: { companyId: 7, id: "3", profile: "user" }, body: { callRecordId: 1, publicUrl: "https://media.test/recording.webm" } };
  await controller.store(req, response()); assert.equal(call.metadata.transcript, "existing"); assert.equal(call.metadata.commercialOutcome.outcome, "sale"); assert.equal(call.metadata.recordingId, 4);
  await assert.rejects(() => controller.store({ ...req, user: { ...req.user, id: "4" } }, response()), error => error.statusCode === 404);
  assert.equal(created, 1);
}

async function sequence() {
  const target = { id: 2, sequenceId: 1, status: "PENDING", attempts: 1, async update(data) { Object.assign(this, data); } };
  const sequence = { id: 1, companyId: 7 };
  const controller = load("controllers/CallSequenceController.ts", {
    "../models/CallSequence": { findOne: async () => sequence, update: async () => {} },
    "../models/CallSequenceTarget": { findOne: async () => target, findAll: async () => [target] }
  });
  const req = { ...request(), params: { id: 1, targetId: 2 }, body: { status: "skipped" } };
  await controller.updateTarget(req, response()); assert.equal(target.status, "SKIPPED"); assert.equal(target.attempts, 1); assert(target.completedAt);
  target.status = "CALLING"; await assert.rejects(() => controller.updateTarget(req, response()), error => error.statusCode === 409);
}

const blocks = { dashboard, outcomes, campaigns, calendars, agents, sequence, recordings };
(async () => { for (const name of process.argv[2] ? [process.argv[2]] : Object.keys(blocks)) { await blocks[name](); console.log(`PASS call center block: ${name}`); } })().catch(error => { console.error(error); process.exitCode = 1; });
