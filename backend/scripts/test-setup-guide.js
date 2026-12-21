const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm'), ts = require('../node_modules/typescript');
function load(file, deps) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, console, Date, Number, URL, process: { env: {} }, require: id => { if (id in deps) return deps[id]; throw Error(`Unexpected dependency ${id}`); } });
  return module.exports;
}
class AppError extends Error { constructor(message, statusCode) { super(message); this.statusCode = statusCode; } }
let actor = { id: 7, companyId: 154, super: true, profile: 'admin' }, categoryOptions;
const users = { findOne: async options => { assert.equal(Number(options.where.id), 7); assert.equal(options.where.companyId, 154); return actor; } };
const categoryModel = { findOne: async options => { categoryOptions = options; return options.where.id === 2 && options.where.companyId === 1 ? { id: 2 } : null; } };
const policy = load('services/TutorialVideoServices/GuidePolicy.ts', { '../../errors/AppError': AppError, '../../models/User': users, '../../models/TutorialCategory': categoryModel });
for (const value of [0, -1, '', '1e2', true, [], 1.2, 2147483648]) assert.throws(() => policy.positiveGuideId(value));
assert.equal(policy.positiveGuideId('25'), 25);
const valid = { title: 'Tutorial', contentText: 'Texto explicativo', videoUrl: '', categoryId: 2, sortOrder: 0, actionPath: '/contacts' };
assert.equal(policy.validateGuideVideo(valid).contentText, valid.contentText);
for (const patch of [{ title: '' }, { title: ' '.repeat(5) }, { description: 'a'.repeat(301) }, { contentText: 'a'.repeat(12001) }, { videoUrl: 'javascript:alert(1)' }, { thumbnailUrl: 'http://example.com/image.png' }, { videoUrl: 'https://127.0.0.1/test' }, { actionPath: '//evil.test' }, { actionPath: '/contacts?token=secret' }, { sortOrder: -1 }, { isActive: 'false' }]) assert.throws(() => policy.validateGuideVideo({ ...valid, ...patch }), JSON.stringify(patch));
assert.throws(() => policy.validateGuideVideo({ title: 'No content', videoUrl: '' }));
assert.equal(policy.validateGuideVideo({ title: 'Article', contentText: 'Read', videoUrl: null }).videoUrl, '');
assert.equal(policy.validateGuideVideo({ title: 'Rename' }, valid).title, 'Rename');
assert.equal(policy.validateGuideVideo({ ...valid, companyId: 999, userId: 999 }).companyId, undefined);
assert.equal(policy.validateGuideCategory({ name: ' Category ', description: ' Read ', sortOrder: 2 }).name, 'Category');
assert.throws(() => policy.validateGuideCategory({ name: ' ' }));
const Op = { in: Symbol('in') }, calls = {};
const row = { id: 10, title: 'First', companyId: 1, isActive: true };
const controller = load('controllers/TutorialVideoController.ts', {
  express: {}, sequelize: { Op }, '../database': { transaction: async fn => fn({ LOCK: { UPDATE: 'UPDATE' } }) },
  '../models/TutorialVideo': { findAndCountAll: async options => { calls.videos = options; return { rows: [row], count: 101 }; }, update: async (...args) => { calls.unlink = args; } },
  '../models/TutorialCategory': { findAll: async options => { calls.categories = options; return [{ id: 2, name: 'Initial setup' }]; }, findOne: async options => { calls.categoryLookup = options; return { id: 2, destroy: async options => { calls.categoryDelete = options; } }; } },
  '../models/TutorialProgress': { count: async options => { calls.count = options; return 5; }, findAll: async options => { calls.progress = options; return [{ tutorialVideoId: 10 }]; }, findOrCreate: async options => { calls.mark = options; }, destroy: async options => { calls.unmark = options; } },
  '../services/TutorialVideoServices/CreateTutorialVideoService': async values => { calls.created = values; return values; },
  '../services/TutorialVideoServices/ListTutorialVideosService': async values => { calls.list = values; return { tutorialVideos: [], count: 0, hasMore: false }; },
  '../services/TutorialVideoServices/ShowTutorialVideoService': async options => { calls.show = options; return row; },
  '../services/TutorialVideoServices/UpdateTutorialVideoService': async () => ({}), '../services/TutorialVideoServices/DeleteTutorialVideoService': async () => {},
  '../services/TutorialVideoServices/GuidePolicy': policy, '../errors/AppError': AppError
});
const req = extra => ({ user: { id: '7', companyId: 154, super: true }, params: {}, query: {}, body: {}, ...extra });
const res = () => ({ status(code) { this.code = code; return this; }, json(value) { this.value = value; return this; } });
(async () => {
  actor.super = false;
  await assert.rejects(controller.store(req({ body: valid }), res()), error => error.statusCode === 403, 'forged request.super cannot grant catalog write');
  await assert.rejects(controller.index(req({ query: { isActive: 'false' } }), res()), error => error.statusCode === 403);
  await assert.rejects(controller.index(req({ query: { isActive: 'all' } }), res()), error => error.statusCode === 403);
  await controller.show(req({ params: { tutorialVideoId: '10' } }), res()); assert.equal(calls.show.includeInactive, false);
  actor.super = true;
  await controller.store(req({ body: { ...valid, companyId: 999, userId: 999 } }), res()); assert.equal(calls.created.companyId, 1); assert.equal(calls.created.userId, 7, 'superadmin author can belong to company154');
  await controller.index(req({ query: { isActive: 'all' } }), res()); assert.equal(calls.list.isActive, undefined);
  const guide = res(); await controller.guide(req({ query: { pageNumber: '2' } }), guide);
  assert.equal(calls.videos.where.companyId, 1); assert.equal(calls.videos.where.isActive, true); assert.equal(calls.videos.limit, 100); assert.equal(calls.videos.offset, 100);
  assert.equal(calls.progress.where.companyId, 154); assert.equal(calls.progress.where.userId, 7); assert.deepEqual(Array.from(calls.progress.where.tutorialVideoId[Op.in]), [10]);
  assert.equal(calls.count.where.companyId, 154); assert.equal(calls.count.include[0].where.companyId, 1); assert.equal(calls.count.include[0].where.isActive, true);
  assert.equal(guide.value.completedCount, 5); assert.equal(guide.value.count, 101); assert.equal(guide.value.hasMore, false);
  await controller.progress(req({ params: { tutorialVideoId: '10' }, body: { completed: true, companyId: 999, userId: 999 } }), res());
  assert.equal(calls.mark.where.companyId, 154); assert.equal(calls.mark.where.userId, 7); assert.equal(calls.mark.where.tutorialVideoId, 10);
  await controller.progress(req({ params: { tutorialVideoId: '10' }, body: { completed: false } }), res()); assert.equal(calls.unmark.where.companyId, 154);
  await assert.rejects(controller.progress(req({ params: { tutorialVideoId: '10' }, body: { completed: 'true' } }), res()), error => error.statusCode === 400);
  await policy.ensureGuideCategory(2); assert.equal(categoryOptions.where.companyId, 1); await assert.rejects(policy.ensureGuideCategory(999));
  await controller.removeCategory(req({ params: { categoryId: '2' } }), res()); assert.equal(calls.unlink[0].categoryId, null); assert.equal(calls.unlink[1].where.companyId, 1); assert(calls.categoryDelete.transaction, 'unlink/delete share transaction');
  let created;
  const create = load('services/TutorialVideoServices/CreateTutorialVideoService.ts', { '../../models/TutorialVideo': { create: async values => { created = values; return values; } }, './GuidePolicy': policy }).default;
  await create({ title: 'Article', contentText: 'Read', companyId: 1, userId: 7 }); assert.strictEqual(created.videoUrl, '', 'article works on baseline video_url NOT NULL');
  const show = load('services/TutorialVideoServices/ShowTutorialVideoService.ts', { '../../models/TutorialVideo': { findOne: async options => { calls.showActual = options; return null; } }, '../../models/User': {}, '../../models/Company': {}, '../../errors/AppError': AppError, './GuidePolicy': policy }).default;
  await assert.rejects(show({ id: '10', companyId: 1 })); assert.equal(calls.showActual.where.isActive, true, 'inactive cannot leak through direct URL');
  const list = load('services/TutorialVideoServices/ListTutorialVideosService.ts', { sequelize: { Op: { or: Symbol(), iLike: Symbol() } }, '../../models/TutorialVideo': { findAndCountAll: async options => { calls.actualList = options; return { count: 0, rows: [] }; } }, '../../models/User': {}, '../../models/Company': {} }).default;
  await list({ companyId: 1, isActive: undefined, pageNumber: '-5' }); assert(!('isActive' in calls.actualList.where)); assert.equal(calls.actualList.offset, 0);
  const routes = fs.readFileSync(path.join(__dirname, '../src/routes/tutorialVideoRoutes.ts'), 'utf8');
  assert(routes.indexOf('get("/guide"') < routes.indexOf('get("/:tutorialVideoId"'));
  const migration = load('database/migrations/20261031100000-setup-guide-tutorials.ts', {} ).default;
  const sql = []; const query = { sequelize: { transaction: async fn => fn({}), query: async statement => sql.push(statement) } };
  await migration.up(query); await migration.down(query); assert(sql[0].includes('UNIQUE(company_id, user_id, tutorial_video_id)')); assert(sql[1].includes('DROP TABLE tutorial_progress')); assert(!sql[1].includes('DROP TABLE tutorial_videos'), 'rollback preserves preexisting catalog');
  const manager = load('middleware/requireCompanyProfileManager.ts', { '../models/User': users, '../errors/AppError': AppError }).default;
  actor.profile = 'user'; actor.super = false;
  await assert.rejects(manager(req(), {}, () => { throw Error('must not pass'); }), error => error.statusCode === 403);
  actor.profile = 'admin'; let nextCalls = 0; await manager(req(), {}, () => { nextCalls++; }); assert.equal(nextCalls, 1);
  const profileRoutes = fs.readFileSync(path.join(__dirname, '../src/routes/companyProfileRoutes.ts'), 'utf8');
  assert.equal((profileRoutes.match(/isAuth,\s*requireCompanyProfileManager/g) || []).length, 4, 'all four operation-changing routes require current DB manager authority');
  console.log('PASS setup guide: DB Superadmin authority, inactive catalog protection, validated rich content/links, global owner vs author, per-user/tenant progress, pagination, category unlink and migration contracts (mocked DB).');
})().catch(error => { console.error(error); process.exitCode = 1; });
