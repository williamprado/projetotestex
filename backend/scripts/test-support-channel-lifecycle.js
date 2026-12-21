const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('../node_modules/typescript');
const file=path.join(__dirname,'../src/services/SupportChannelServices/SupportChannelLifecycle.ts');
let allowed=true,missing=false,orphan=false,committed=false,fail=false,queries=[],events=[],updates=[],lookups=[];
const db={transaction:async fn=>{committed=false;const result=await fn({LOCK:{UPDATE:'UPDATE'}});committed=true;return result;},query:async(sql,options)=>{
 queries.push({sql,options});
 if(sql.startsWith('SELECT "whatsappId"'))return [{companyId:3,whatsappId:8}];
 if(sql.startsWith('SELECT *')){assert.equal(options.replacements.companyId,3);return orphan?[]:[{id:2,whatsappId:8}];}
 assert(sql.startsWith('DELETE FROM "SupportChannels"'));assert.equal(options.replacements.companyId,3);return [];
}};
const dependencies={sequelize:{QueryTypes:{SELECT:'SELECT'}},'../../database':db,'../../models/User':{findOne:async options=>{assert.equal(options.where.companyId,3);return allowed?{super:true}:null;}},'../../models/Whatsapp':{findOne:async options=>{lookups.push(options);assert.equal(options.where.companyId,3);assert.equal(options.where.channel,'support');assert.equal(options.lock,'UPDATE');return missing?null:{id:options.where.id,update:async(values,opts)=>{assert(opts.transaction);updates.push(values);if(fail)throw Error('db failure');}};}},'../../errors/AppError':class extends Error{constructor(message,status){super(message);this.statusCode=status;}},'../../libs/socket':{getIO:()=>({of:namespace=>({emit:(name,data)=>{assert(committed,'events only after commit');assert.equal(namespace,'3');events.push({name,data});}})})}};
const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{module:m,exports:m.exports,require:id=>{if(id in dependencies)return dependencies[id];throw Error(id);}});
const s=m.exports, input={companyId:3,userId:7,id:2};
(async()=>{
 await s.removeSupportChannel(input);assert.equal(updates[0].status,'DISCONNECTED');assert.equal(updates[0].isDefault,false);assert.equal(events[0].name,'company-3-whatsapp');assert.equal(events[0].data.action,'delete');assert.equal(events[1].name,'company-3-support-channel');assert(queries.every(q=>!q.sql.includes('Tickets')&&!q.sql.includes('Messages')),'history tables never deleted');
 orphan=true;await assert.rejects(()=>s.removeSupportChannel(input),e=>e.statusCode===404);await s.removeSupportChannel({companyId:3,userId:7,whatsappId:8});assert.equal(lookups.at(-1).where.id,8,'legacy orphan removal remains tenant scoped');orphan=false;
 const before=events.length;allowed=false;await assert.rejects(()=>s.removeSupportChannel(input),e=>e.statusCode===403);assert.equal(events.length,before);allowed=true;
 missing=true;await assert.rejects(()=>s.removeSupportChannel(input),e=>e.statusCode===404);missing=false;
 fail=true;await assert.rejects(()=>s.removeSupportChannel(input),/db failure/);assert.equal(events.length,before,'failed transaction never emits success');fail=false;
 const rows=[{id:8,companyId:3,channel:'support'},{id:9,companyId:3,channel:'support'},{id:8,companyId:4,channel:'support'},{id:10,companyId:3,channel:'whatsapp'}];
 const filtered=await s.visibleSupportConnections(rows);assert.equal(filtered.length,2);assert.equal(filtered[0].id,8);assert.equal(filtered[1].id,10);assert.equal(rows.length,4);
 const controller=fs.readFileSync(path.join(__dirname,'../src/controllers/WhatsAppController.ts'),'utf8');const branch=controller.slice(controller.indexOf('export const remove ='),controller.indexOf('export const removeAdmin'));
 for(const handler of [branch,controller.slice(controller.indexOf('export const removeAdmin'))]){
 const supportBranch=handler.indexOf('if (whatsapp.channel === "support")');assert(supportBranch>=0);assert(supportBranch<handler.indexOf('DeleteWhatsAppService(whatsappId)'),'support deletion never reaches destructive transport delete');
 }
 for(const name of ['ListWhatsAppsService','ListAllWhatsAppService','ListFilterWhatsAppsService'])assert(fs.readFileSync(path.join(__dirname,'../src/services/WhatsappService',name+'.ts'),'utf8').includes('visibleSupportConnections(await Whatsapp.findAll(options))'));
 console.log('PASS support lifecycle: shared deletion, actual role/tenant gate, transport/history preservation, postcommit events, orphan filtering and failure isolation');
})().catch(e=>{console.error(e);process.exitCode=1;});
