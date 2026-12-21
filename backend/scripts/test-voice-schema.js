const { Sequelize, DataTypes, QueryTypes } = require("sequelize");

const sequelize = new Sequelize(process.env.DATABASE_URL || "postgres://postgres:postgres@127.0.0.1:5432/voice_schema_test", { logging: false });
const qi = sequelize.getQueryInterface();
const queueMigration = require("../dist/database/migrations/20261003120000-allow-null-prompt-queue");
const routeMigration = require("../dist/database/migrations/20261003121000-add-voice-agent-to-sip-did-routes");

async function baseline() {
  await qi.createTable("Companies", { id: { type: DataTypes.INTEGER, primaryKey: true } });
  await qi.createTable("Queues", { id: { type: DataTypes.INTEGER, primaryKey: true }, companyId: { type: DataTypes.INTEGER } });
  await qi.createTable("Prompts", { id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true }, companyId: { type: DataTypes.INTEGER, allowNull: false }, name: { type: DataTypes.STRING, allowNull: false }, prompt: { type: DataTypes.TEXT, allowNull: false }, queueId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Queues", key: "id" } } });
  await qi.createTable("SipDids", { id: { type: DataTypes.INTEGER, primaryKey: true }, companyId: { type: DataTypes.INTEGER, allowNull: false } });
  await qi.createTable("SipDidRoutes", { id: { type: DataTypes.INTEGER, primaryKey: true }, companyId: { type: DataTypes.INTEGER, allowNull: false }, didId: { type: DataTypes.INTEGER, references: { model: "SipDids", key: "id" } } });
  await qi.createTable("SipCallLogs", { id: { type: DataTypes.INTEGER, primaryKey: true }, companyId: { type: DataTypes.INTEGER, allowNull: false }, providerCallId: { type: DataTypes.STRING, allowNull: true } });
  await sequelize.query('INSERT INTO "Companies"(id) VALUES (1); INSERT INTO "Queues"(id,"companyId") VALUES (10,1); INSERT INTO "Prompts"("companyId",name,prompt,"queueId") VALUES (1,\'human\',\'existing\',10)');
}

async function run() {
  await sequelize.authenticate();
  await sequelize.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await baseline();
  await queueMigration.up(qi, Sequelize); await routeMigration.up(qi, Sequelize);
  await sequelize.query('INSERT INTO "Prompts"("companyId",name,prompt,"queueId") VALUES (1,\'voice\',\'hello\',NULL)');
  const rows = await sequelize.query('SELECT name,"queueId" FROM "Prompts" ORDER BY id', { type: QueryTypes.SELECT });
  if (rows[0].queueId !== 10 || rows[1].queueId !== null) throw new Error("queue migration lost historical data");
  let fkRejected = false;
  try { await sequelize.query('INSERT INTO "SipDidRoutes"(id,"companyId","didId","voiceAgentId") VALUES (1,1,NULL,999)'); } catch { fkRejected = true; }
  if (!fkRejected) throw new Error("voiceAgentId FK was not enforced");
  await sequelize.query('INSERT INTO "SipCallLogs"(id,"companyId","providerCallId","inboundVoiceIdempotencyKey") VALUES (1,1,\'human-shared\',NULL),(2,1,\'human-shared\',NULL),(3,1,\'voice\',\'1:voice\')');
  let replayRejected = false;
  try { await sequelize.query('INSERT INTO "SipCallLogs"(id,"companyId","providerCallId","inboundVoiceIdempotencyKey") VALUES (4,1,\'voice\',\'1:voice\')'); } catch { replayRejected = true; }
  if (!replayRejected) throw new Error("concurrent inbound replay uniqueness was not enforced");
  let downBlocked = false;
  try { await queueMigration.down(qi, Sequelize); } catch { downBlocked = true; }
  if (!downBlocked) throw new Error("down migration accepted queue-less prompts");
  await sequelize.query('DELETE FROM "Prompts" WHERE "queueId" IS NULL');
  await routeMigration.down(qi, Sequelize); await queueMigration.down(qi, Sequelize);
  const finalRows = await sequelize.query('SELECT name,"queueId" FROM "Prompts"', { type: QueryTypes.SELECT });
  if (finalRows.length !== 1 || finalRows[0].queueId !== 10) throw new Error("rollback lost queued prompt");
}

run().finally(() => sequelize.close()).catch(error => {
  console.error(JSON.stringify({ name: error.name, message: error.message, code: error.parent?.code, constraint: error.parent?.constraint }));
  process.exitCode = 1;
});
