const fs = require('fs'), vm = require('vm'), assert = require('assert');
const ts = require('../node_modules/typescript');
const keys = new Set(), sent = [], leads = [], cards = [];
const config = { enabled: true, owner_id: 7, capture_leads: true, welcome_text: 'Olá {nome} em {grupo}', group_ids: [12], options: { capture_trigger: 'both', pipeline_id: 3, stage_id: 4 } };
const wa = { id: 8, companyId: 1, provider: 'wacalls', number: '5577000000000' };
const group = { id: 12, companyId: 1, whatsappId: 8, groupJid: '123@g.us', subject: 'Teste' };
let active = true, stage = true, existing = false, contactCount = 0;
const db = { transaction: async fn => fn({}), query: async (sql, { replacements: p }) => {
  if (sql.includes('FROM group_control_settings')) return p.companyId === 1 ? [config] : [];
  if (sql.startsWith('SELECT event_key')) return [p.eventKey, p.phoneKey].filter(k => keys.has(k)).map(event_key => ({event_key}));
  if (sql.includes('INSERT INTO group_control_events')) {
    const key = sql.includes('(:phoneKey') ? p.phoneKey : p.eventKey;
    if (keys.has(key)) return []; keys.add(key); return [{ event_key: key }];
  }
  if (sql.startsWith('DELETE')) { keys.delete(p.eventKey); keys.delete(p.phoneKey); return []; }
  throw Error(sql);
}};
const defaults = {
 '../../database': db,
 '../../models/Whatsapp': {findOne: async ({where}) => where.companyId === 1 && where.id === 8 ? wa : null},
 '../../models/Contact': {findOne: async () => null},
 '../../models/Company': {findOne: async () => active ? {} : null},
 '../../models/User': {findOne: async () => active ? {} : null},
 '../../models/GroupDirectory': {findOne: async ({where}) => where.whatsappId === 8 && where.companyId === 1 ? group : null},
 '../../models/PipelineStage': {findOne: async ({where}) => stage && where.companyId === 1 && where.pipelineId === 3 && where.id === 4 ? {} : null},
 '../../models/Opportunity': {findOne: async () => existing ? {} : null},
 '../ContactServices/CreateOrUpdateContactService': async p => { contactCount++; return {...p, id: 55}; },
 '../CrmLeadService/helpers/syncContactToLead': async p => leads.push(p),
 '../OpportunityServices/CreateOpportunityService': async p => cards.push(p)
};
const moduleRef = { exports: {} };
const code = ts.transpileModule(fs.readFileSync(require('path').join(__dirname, '../src/services/GroupManagementServices/GroupBotParticipantService.ts'), 'utf8'), { compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true} }).outputText;
vm.runInNewContext(code, {module: moduleRef, exports: moduleRef.exports, require: name => {
 if (name === 'crypto') return require('crypto');
 if (name === 'sequelize') return { QueryTypes: {SELECT: 'select'} };
 if (name === '../../libs/wbot') return {getWbot: () => ({})};
 if (name.includes('ProviderFactory')) return {ProviderFactory: {createProvider: () => ({sendGroupMessage: async (_, body) => sent.push(body)})}};
 if (name in defaults) return { __esModule: true, default: defaults[name] };
 throw Error(name);
}});
const {captureGroupParticipant, handleGroupParticipantJoin} = moduleRef.exports;
(async () => {
 const contact = { id: 55, companyId: 1, number: '5577999999999', name: 'Pessoa', remoteJid: '5577999999999@s.whatsapp.net' };
 await captureGroupParticipant(config, 1, wa, group, contact, 'first_message');
 assert.equal(sent.length, 1); assert.equal(cards.length, 1); assert.equal(leads.length, 1);
 await captureGroupParticipant(config, 1, wa, group, {...contact, id: 99}, 'join');
 assert.equal(sent.length, 1, 'phone identity deduplicates different contact IDs');
 await captureGroupParticipant(config, 2, wa, group, contact, 'join'); assert.equal(sent.length, 1);
 config.options.capture_trigger = 'join';
 await captureGroupParticipant(config, 1, wa, group, {...contact, number:'5577888888888'}, 'first_message'); assert.equal(sent.length, 1);
 await handleGroupParticipantJoin({companyId:1, whatsappId:8, groupJid:'123@g.us', participantJid:'123456789012@lid', eventId:'a'}); assert.equal(contactCount, 0);
 active = false;
 await handleGroupParticipantJoin({companyId:1, whatsappId:8, groupJid:'123@g.us', participantJid:'5577888888888@s.whatsapp.net', eventId:'a'}); assert.equal(contactCount, 0);
 active = true; config.capture_leads = false;
 await handleGroupParticipantJoin({companyId:1, whatsappId:8, groupJid:'123@g.us', participantJid:'5577888888888@s.whatsapp.net', eventId:'b'});
 assert.equal(contactCount, 0, 'welcome-only never creates CRM contacts'); assert.equal(sent.length, 2);
 config.options.capture_trigger = 'both'; config.capture_leads = true;
 await captureGroupParticipant(config, 1, wa, group, {...contact, id: 77, number:'5577888888888'}, 'first_message');
 assert.equal(sent.length, 2, 'ephemeral welcome deduplicates real first message');
 console.log('PASS participant capture: trigger, scoped tenant, lead/card reuse, LID rejection, inactive owner/company, phone dedup and welcome-only');
})().catch(error => {console.error(error); process.exitCode = 1;});
