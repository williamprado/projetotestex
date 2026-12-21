const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('../node_modules/typescript');
const moment=require('../node_modules/moment');
function load(file,deps){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{exports:m.exports,module:m,console,require:id=>{if(id in deps)return deps[id];throw Error(id);}});return m.exports;}
const error=class extends Error{};
const state=load('services/SaasBillingService/CompanyBillingState.ts',{moment,'../../errors/AppError':error});
const intro=load('services/PlanService/IntroductoryPrice.ts',{'../../errors/AppError':error});
assert.equal(intro.normalizeIntroPrice('39,90','197.00','MENSAL'),'39.90');
assert.equal(intro.normalizeIntroPrice('39.90','1.197,00','MENSAL'),'39.90');
assert.equal(intro.normalizeIntroPrice('',197,'ANUAL'),null);
for(const [raw,regular,cadence] of [[0,197,'MENSAL'],[-1,197,'MENSAL'],[197,197,'MENSAL'],[198,197,'MENSAL'],['abc',197,'MENSAL'],['1.005',197,'MENSAL'],[39.9,197,'ANUAL'],[39.9,30,'MENSAL']])assert.throws(()=>intro.normalizeIntroPrice(raw,regular,cadence));
const plan={id:3,name:'Essencial',amount:'197.00',firstMonthAmount:'39.90',recurrence:'MENSAL',users:3,connections:2,queues:3};
const snapshot=intro.introductorySnapshot(plan);assert.equal(snapshot.amount,39.9);assert.equal(intro.introductorySnapshot({...plan,firstMonthAmount:null}),null);
let company,invoices,queue=Promise.resolve(),txCount=0;
const transaction=callback=>{const task=queue.then(()=>callback({LOCK:{UPDATE:'UPDATE'}}));queue=task.catch(()=>{});return task;};
const checkTx=options=>assert(options?.transaction,'every DB query/mutation uses transaction');
const makeInvoice=data=>({...data,id:data.id||invoices.length+1,async update(patch,options){checkTx(options);Object.assign(this,patch);return this;}});
const database={transaction};
const ladder=load('services/SaasBillingService/EnsureInvoiceLadderService.ts',{
 moment,'../../database':database,'../../utils/logger':{info(){}},'./CompanyBillingState':state,
 '../../models/Company':{findByPk:async(id,options)=>{checkTx(options);assert.equal(options.lock,'UPDATE');assert.equal(id,company.id);txCount++;return company;}},
 '../../models/Plan':{findByPk:async(id,options)=>{checkTx(options);return id===plan.id?plan:{...plan,id,amount:'397.00'};}},
 '../../models/Invoices':{findAll:async options=>{checkTx(options);assert.equal(options.where.companyId,company.id);return [...invoices];},create:async(data,options)=>{checkTx(options);const item=makeInvoice(data);invoices.push(item);return item;}}
});
function reset(offer=snapshot){invoices=[];company={id:5,planId:3,dueDate:'2026-11-01',expiration_date:'2026-11-01',billing_cycle:'monthly',recurrence:'MENSAL',saasIntroOffer:offer,async update(patch,options){checkTx(options);Object.assign(this,patch);return this;}};}
(async()=>{
 reset();await Promise.all([ladder.ensureInvoiceLadder(company,plan),ladder.ensureInvoiceLadder(company,plan)]);
 assert.equal(invoices.length,3);assert.deepEqual(invoices.map(x=>x.value),[39.9,197,197]);assert.equal(company.saasIntroOffer.invoiceId,invoices[0].id);assert(invoices[0].paymentMeta.saasIntroOffer);assert(txCount>=2);
 invoices[0].status='paid';company.dueDate='2026-12-01';await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices.filter(x=>x.value===39.9).length,1);assert.equal(invoices.at(-1).value,197);
 reset(null);await ladder.ensureInvoiceLadder(company,plan);assert(invoices.every(x=>x.value===197),'existing customers have no enrollment snapshot');
 reset({...snapshot,planId:99});await ladder.ensureInvoiceLadder(company,plan);assert(invoices.every(x=>x.value===197),'plan changes cannot inherit another offer');
 reset();invoices.push(makeInvoice({status:'cancelled',dueDate:'2026-10-01',value:197}));await ladder.ensureInvoiceLadder(company,plan);assert(invoices.every(x=>x.value===197),'cancelled prior history cannot reset first billing eligibility');
 reset(null);invoices.push(makeInvoice({status:'cancelled',dueDate:'2026-11-01',value:197,paymentMeta:{adminCancellation:{actorUserId:1}}}));await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices.filter(x=>x.dueDate==='2026-11-01').length,1,'an administrative cancellation is a tombstone for its billing period');
 reset(null);invoices.push(makeInvoice({status:'open',dueDate:'2026-10-01',value:197,paymentMeta:{adminCancellationClaim:{state:'pending'}}}));await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices.length,1,'pending cancellation defers the ladder');
 reset();await ladder.ensureInvoiceLadder(company,plan);company.dueDate='2027-02-01';await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices.find(x=>x.id===company.saasIntroOffer.invoiceId).value,39.9,'rescheduling keeps accepted intro invoice amount');
 reset();company.recurrence='ANUAL';await ladder.ensureInvoiceLadder(company,{...plan,recurrence:'ANUAL'});assert.equal(invoices.length,1);assert.equal(invoices[0].value,197);
 reset();company.recurrence='ANUAL';await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices.length,1);assert.equal(invoices[0].value,197,'an annual company cycle never consumes a monthly introductory discount');
 reset({...snapshot,invoiceId:999});await ladder.ensureInvoiceLadder(company,plan);assert(invoices.every(x=>x.value===197),'consumed snapshot never enrolls twice even without invoice rows');
 reset();invoices.push(makeInvoice({status:'open',dueDate:'2026-10-01',value:39.9,paymentMeta:{issuing:{token:'pending'}}}));
 await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices.length,1,'ladder defers while a gateway issuance is pending');assert.equal(invoices[0].dueDate,'2026-10-01');
 invoices[0].status='paid';await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices.length,4,'a verified paid invoice with a late issuance response does not block future cycles');
 reset();invoices.push(makeInvoice({status:'open',dueDate:'2026-10-01',value:39.9,paymentLink:'https://gateway.example/issued',paymentExternalId:'charge-1'}));
 await ladder.ensureInvoiceLadder(company,plan);assert.equal(invoices[0].dueDate,'2026-10-01');assert.equal(invoices[0].paymentExternalId,'charge-1','issued references are never cleared by ladder rescheduling');assert.equal(invoices[0].status,'open');
 const amountFile=fs.readFileSync(path.join(__dirname,'../src/services/SaasBillingService/CreateInvoiceChargeService.ts'),'utf8');assert(amountFile.includes('invoiceValue(invoice)'),'gateway uses invoice amount, not current plan promotional display');
 let invoiceReads=0,userWrites=0,foreignEmail=false;
 const updater=load('services/CompanyService/UpdateCompanyService.ts',{
  '../SaasBillingService/SubscriptionStateEvents':{notifySubscriptionChanged(){}},'../../errors/AppError':error,'../../database':database,
  '../../models/Company':{findByPk:async(id,options)=>{checkTx(options);assert.equal(options.lock,'UPDATE');return company;}},
  '../../models/Plan':{findByPk:async(id,options)=>{checkTx(options);return {...plan,id,amount:'397.00'};}},
  '../../models/User':{findOne:async options=>{checkTx(options);return {companyId:foreignEmail?99:company.id,async update(){userWrites++;}};}},
  '../../models/Setting':{findOrCreate:async options=>[{value:'[]',update:async(_patch,opts)=>checkTx(opts)},true]},
  '../../models/Invoices':{findAll:async options=>{checkTx(options);invoiceReads++;assert.equal(options.where.companyId,company.id);return invoices;}},
  '../SaasBillingService/EnsureInvoiceLadderService':ladder,'../SaasBillingService/CompanyBillingState':state
 }).default;
 reset();company.email='company@example.test';await ladder.ensureInvoiceLadder(company,plan);
 const introInvoice=invoices[0],offerBefore=company.saasIntroOffer;
 await updater({id:5,name:'New name',email:company.email,planId:3});
 assert.equal(invoiceReads,0,'same plan echoed by ordinary edit never touches billing');assert.equal(introInvoice.value,39.9);assert.strictEqual(company.saasIntroOffer,offerBefore);
 await updater({id:5,name:'New name',email:company.email,planId:3,dueDate:'2026-11-20'});
 assert.equal(invoiceReads,0,'dueDate-only edit reconciles the ladder without repricing');assert.equal(introInvoice.value,39.9);assert.equal(introInvoice.dueDate,'2026-11-20');assert.equal(company.expiration_date,'2026-11-20');
 introInvoice.paymentLink='https://gateway.example/charge';const writesBefore=userWrites;
 await assert.rejects(updater({id:5,name:'Changed',email:company.email,planId:4}));assert.equal(company.planId,3);assert.equal(introInvoice.value,39.9);assert.equal(userWrites,writesBefore,'generated charge conflict rejects before mutation');
 introInvoice.paymentLink=null;
 for(const field of ['pix','boleto']){
   introInvoice.paymentMeta[field]={code:'legacy'};
   await assert.rejects(updater({id:5,name:'Changed',email:company.email,planId:4}));assert.equal(company.planId,3);assert.equal(introInvoice.value,39.9);
   delete introInvoice.paymentMeta[field];
 }
 await updater({id:5,name:'Changed',email:company.email,planId:4});
 assert.equal(company.saasIntroOffer,null,'real plan change retires introductory enrollment');assert.equal(introInvoice.value,397);assert.equal(invoices[1].status,'cancelled');assert.equal(introInvoice.paymentMeta.saasIntroOffer,undefined);
 foreignEmail=true;const readsBefore=invoiceReads;
 await assert.rejects(updater({id:5,name:'Rejected',email:'other@example.test',planId:3}));assert.equal(invoiceReads,readsBefore,'email validation precedes all billing mutation');
 foreignEmail=false;reset(null);const credentialWrites=userWrites;
 await updater({id:5,name:'Billing only',status:true,planId:3,expiration_date:'2026-12-10',billingChangedBy:9});
 assert.equal(company.dueDate,'2026-12-10');assert.equal(company.expiration_date,'2026-12-10');assert.equal(userWrites,credentialWrites,'billing edits work without an owner email and never rewrite credentials');assert(invoices.every(row=>row.status!=='paid'),'access grants do not invent payments');
 console.log('PASS first-month pricing: cents validation, monthly restriction, enrollment snapshot, transaction lock, concurrent/repeated calls, renewal full price, old tenant, plan switch, cancellation and rescheduling');
})().catch(e=>{console.error(e);process.exitCode=1;});
