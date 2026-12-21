const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('../node_modules/typescript');
const moment=require('../node_modules/moment');
function load(file,deps){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{module:m,exports:m.exports,console,Date,Number,require:id=>{if(id in deps)return deps[id];throw Error(`Unexpected dependency ${id}`);}});return m.exports;}
class AppError extends Error{constructor(message,statusCode){super(message);this.statusCode=statusCode;}}
const events=[];let committed=false,fail=false,snapshotMissing=false;
const notify=load('services/SaasBillingService/SubscriptionStateEvents.ts',{'../../libs/socket':{getIO:()=>({of:namespace=>({emit:(name,payload)=>{assert(committed);events.push({namespace,name,payload});}})})}});
const state=load('services/SaasBillingService/CompanyBillingState.ts',{'moment':moment,'../../errors/AppError':AppError});
assert.equal(state.normalizeCompanyBillingUpdate({dueDate:'2026-11-28',expiration_date:'2026-10-01'},{dueDate:'2026-10-01',expiration_date:'2026-10-01'}).dueDate,'2026-10-01','explicit civil-date form edit replaces a divergent legacy alias');
const company={id:158,name:'Fictícia',status:false,planId:3,recurrence:'MENSAL',billing_cycle:'monthly',dueDate:'2099-11-28',expiration_date:'2099-11-28',plan:{id:3,name:'Essencial',amount:197},async update(values){if(fail)throw Error('write failure');Object.assign(this,values);return this;}};
const db={transaction:async callback=>{committed=false;const result=await callback({LOCK:{UPDATE:'UPDATE'}});committed=true;return result;}};
const update=load('services/CompanyService/UpdateCompanyService.ts',{
 '../../errors/AppError':AppError,'../../models/Company':{findByPk:async()=>company},'../../models/Setting':{findOrCreate:async()=>[{value:'[]',update:async()=>{}},false]},'../../models/User':{},'../../models/Invoices':{},'../../models/Plan':{},'../../database':db,
 '../SaasBillingService/EnsureInvoiceLadderService':{ensureInvoiceLadder:async()=>{},planAmountToNumber:Number},'../SaasBillingService/CompanyBillingState':state,'../SaasBillingService/SubscriptionStateEvents':notify
}).default;
const tx={snapshot:'same'};
const reader=load('services/SaasBillingService/ReadSubscriptionState.ts',{
 'sequelize':{Transaction:{ISOLATION_LEVELS:{REPEATABLE_READ:'REPEATABLE READ'}}},'../../database':{transaction:async(options,callback)=>{assert.equal(options.isolationLevel,'REPEATABLE READ');return callback(tx);}},
 '../../models/Company':{findByPk:async(id,options)=>{assert.equal(id,158);assert.strictEqual(options.transaction,tx);assert(!options.lock);return snapshotMissing?null:company;}},'../../models/Plan':{},
 '../../models/Invoices':{findAll:async options=>{assert.strictEqual(options.transaction,tx);assert.equal(options.where.companyId,158);return[];}},'../../errors/AppError':AppError
}).readSubscriptionState;
const stale={...company,status:false,dueDate:'2000-09-28',expiration_date:'2000-09-28'};
const response=()=>({json(value){this.value=value;return this;}});
let snapshotReads=0,providerReads=0,snapshotInvoices=[];
const pendingInvoice={id:8,companyId:158,status:'open',paymentLink:'https://example.test/old',paymentMeta:{}};
const billingController=load('controllers/SaasBillingController.ts',{
 'moment':moment,'sequelize':{},'../errors/AppError':AppError,'../models/Company':{findByPk:async()=>stale},'../models/Invoices':{findByPk:async()=>pendingInvoice},'../models/Plan':{},'../models/User':{findByPk:async()=>({super:false})},
 '../services/SaasBillingService/SaasGatewayService':{PROVIDER_LABELS:{},PROVIDER_METHODS:{}},'../services/SaasBillingService/CreateInvoiceChargeService':{resolveInvoiceProvider:async()=>{providerReads++;return{provider:null,gateway:null,choice:'auto'};}},
 '../services/SaasBillingService/EnsureInvoiceLadderService':{ensureInvoiceLadder:async()=>{},planAmountToNumber:Number},'../services/SaasBillingService/CompanyBillingState':state,
 '../services/SaasBillingService/ReadSubscriptionState':{readSubscriptionState:async id=>{snapshotReads++;assert.equal(id,158);return{company,invoices:snapshotInvoices};}}
});
const summary=billingController.summary;
(async()=>{
 await update({id:158,status:true});assert.equal(company.status,true);assert.equal(events.length,1);assert.equal(events[0].namespace,'158');assert.equal(events[0].name,'company-158-subscription');assert.deepEqual(JSON.parse(JSON.stringify(events[0].payload)),{companyId:158,reason:'company_updated'});
 await update({id:158,status:false});assert.equal(company.status,false,'future access date cannot override explicit deactivation');assert.equal(events.length,2);
 fail=true;await assert.rejects(update({id:158,status:true}));assert.equal(events.length,2,'failed transaction cannot announce success');fail=false;
 committed=true;notify.notifySubscriptionChanged(0,'ignored');assert.equal(events.length,2);
 const snapshot=await reader(158);assert.strictEqual(snapshot.company,company);snapshotMissing=true;await assert.rejects(reader(158),e=>e.statusCode===404);snapshotMissing=false;
 company.status=true;const active=response();await summary({user:{companyId:158}},active);assert.equal(active.value.planStatus,'active');assert.equal(active.value.company.dueDate,'2099-11-28');assert.equal(active.value.company.status,true);assert.equal(snapshotReads,1,'fresh coherent state replaces initial stale pre-ladder object');
 company.status=false;const inactive=response();await summary({user:{companyId:158}},inactive);assert.equal(inactive.value.planStatus,'inactive');assert.equal(inactive.value.counters.overdue,0,'disabled is not evidence of unpaid invoices');
 // Reproduce the reported account: past cancelled debt and three invoices
 // available for advance payment. They must not change an active account.
 snapshotInvoices=[{id:125,status:'cancelled',dueDate:'2000-05-18'},...['2099-11-25','2099-12-25','2100-01-25'].map((dueDate,index)=>({id:134+index,status:'open',dueDate}))].map(row=>({...row,companyId:158,value:197,toJSON(){return {...row,companyId:158,value:197};}}));
 company.status=true;const futureOnly=response();await summary({user:{companyId:158}},futureOnly);
 assert.equal(futureOnly.value.company.id,158);assert.equal(futureOnly.value.company.status,true);assert.equal(futureOnly.value.planStatus,'active');
 assert.equal(futureOnly.value.counters.open,3);assert.equal(futureOnly.value.counters.overdue,0);assert.equal(futureOnly.value.hasHistoricalDebt,false);
 company.status=false;const disabledFuture=response();await summary({user:{companyId:158}},disabledFuture);
 assert.equal(disabledFuture.value.planStatus,'inactive');assert.equal(disabledFuture.value.counters.overdue,0,'administrative state and future invoices are independent');
 const providerReadsBefore=providerReads;
 for(const status of ['pending','uncertain','blocked']){pendingInvoice.paymentMeta.adminCancellationClaim={state:status};await assert.rejects(billingController.checkout({user:{id:9,companyId:158},params:{id:'8'},body:{}},response()),e=>e.statusCode===409);}
 assert.equal(providerReads,providerReadsBefore,'cancel claims block even reusable checkout links before provider lookup');
 await assert.rejects(billingController.checkout({user:{id:9,companyId:999},params:{id:'8'},body:{}},response()),e=>e.statusCode===403,'tenant authorization precedes cancellation details');
 const disconnected=load('services/SaasBillingService/SubscriptionStateEvents.ts',{'../../libs/socket':{getIO:()=>{throw Error('offline');}}});disconnected.notifySubscriptionChanged(158,'company_updated');
 console.log('PASS subscription sync: committed tenant invalidation, explicit activation/deactivation, failed writes, coherent MVCC reads, authoritative summary, disabled without debt and offline socket recovery');
})().catch(error=>{console.error(error);process.exitCode=1;});
