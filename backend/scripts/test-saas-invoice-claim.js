const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('../node_modules/typescript');
function load(file,deps){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{exports:m.exports,module:m,console,process,require:id=>{if(id in deps)return deps[id];throw Error(id);}});return m.exports;}
class AppError extends Error{}
const state=load('services/SaasBillingService/CompanyBillingState.ts',{moment:require('../node_modules/moment'),'../../errors/AppError':AppError});
let tail=Promise.resolve(),invoice,company,events=[],tokenCount=0;
const tx={LOCK:{UPDATE:'UPDATE'}};
const db={transaction:fn=>{const next=tail.then(()=>fn(tx));tail=next.catch(()=>{});return next;}};
const companyModel={findByPk:async(id,o)=>{assert.equal(o.lock,'UPDATE');assert.equal(o.transaction,tx);events.push('company');return id===5?company:null;}};
const invoiceModel={findOne:async o=>{assert.equal(o.lock,'UPDATE');assert.equal(o.transaction,tx);events.push('invoice');return o.where.id===8&&o.where.companyId===invoice.companyId?invoice:null;}};
const planModel={findByPk:async(id,o)=>{assert.equal(o.transaction,tx);return{id,name:'Monthly'};}};
const helper=load('services/SaasBillingService/InvoiceChargeClaim.ts',{'crypto':{randomUUID:()=>`request-${++tokenCount}`},'../../database':db,'../../models/Company':companyModel,'../../models/Invoices':invoiceModel,'../../models/Plan':planModel,'../../errors/AppError':AppError,'./CompanyBillingState':state});
function reset(){events=[];company={id:5,planId:3};invoice={id:8,companyId:5,status:'open',value:39.9,paymentMeta:{saasIntroOffer:{amount:39.9}},async update(patch,o){assert.equal(o.transaction,tx);Object.assign(this,patch);return this;}};}
(async()=>{
 reset();const claims=await Promise.allSettled([helper.claimInvoiceCharge(5,8,false),helper.claimInvoiceCharge(5,8,false)]);
 assert.equal(claims.filter(x=>x.status==='fulfilled').length,1);assert.deepEqual(events,['company','invoice','company','invoice']);
 const first=claims.find(x=>x.status==='fulfilled').value;assert(first.token);assert.equal(first.invoice.value,39.9);
 invoice.paymentMeta.payment={paidAt:'now'};await helper.settleInvoiceChargeClaim(5,8,first.token,{paymentLink:'https://gateway.example/link'},{history:['done']});
 assert.equal(invoice.paymentMeta.issuing,null);assert(invoice.paymentMeta.payment);assert(invoice.paymentMeta.saasIntroOffer);assert.equal((await helper.claimInvoiceCharge(5,8,false)).token,null,'existing charge is reused');
 reset();invoice.companyId=99;await assert.rejects(helper.claimInvoiceCharge(5,8,false));
 reset();invoice.status='paid';await assert.rejects(helper.claimInvoiceCharge(5,8,false));
 reset();invoice.status='cancelled';await assert.rejects(helper.claimInvoiceCharge(5,8,false));
 reset();invoice.paymentMeta.adminCancellationClaim={state:'uncertain'};await assert.rejects(helper.claimInvoiceCharge(5,8,false));
 reset();invoice.value=NaN;await assert.rejects(helper.claimInvoiceCharge(5,8,false));
 for(const field of ['linkInvoice','stripe_id','txid']){reset();invoice[field]='legacy-reference';assert.equal((await helper.claimInvoiceCharge(5,8,false)).token,null,`legacy ${field} never silently issues again`);}
 for(const field of ['pix','boleto']){reset();invoice.paymentMeta[field]={value:'legacy'};assert.equal((await helper.claimInvoiceCharge(5,8,false)).token,null,`metadata ${field} is an existing charge`);}
 reset();const claimed=await helper.claimInvoiceCharge(5,8,false);await assert.rejects(helper.settleInvoiceChargeClaim(5,8,'wrong-token'));await helper.settleInvoiceChargeClaim(5,8,claimed.token,{}, {}, true);assert.equal(invoice.paymentMeta.issuing.state,'uncertain');await assert.rejects(helper.claimInvoiceCharge(5,8,true));
 let networkCalls=0, networkFails=true, gatewayConfigured=true, paidDuringCall=false;
 const gateway={PROVIDER_LABELS:{infinitepay:'InfinitePay'},PROVIDER_METHODS:{infinitepay:'Pix'},loadGatewayCredentials:async()=>({infinitepayHandle:'test'}),buildGatewayAvailability:()=>[{key:'infinitepay',configured:gatewayConfigured}],resolveProviderChoice:()=> 'infinitepay',getBackendUrl:()=>'',getFrontendUrl:()=>''};
 const service=load('services/SaasBillingService/CreateInvoiceChargeService.ts',{
  axios:{},moment:require('../node_modules/moment'),stripe:class{},'gn-api-sdk-typescript':class{},'../../errors/AppError':AppError,'../../models/Company':companyModel,'../../models/Invoices':invoiceModel,'../../models/Plan':planModel,'../../utils/logger':{error(){},warn(){}},'../../config/Gn':{},'./InvoiceChargeClaim':helper,
  '../PaymentGatewayService/infinitePay':{toCents:n=>Math.round(n*100),createInfinitePayLink:async()=>{networkCalls++;if(networkFails)throw Error('timeout');if(paidDuringCall){invoice.status='paid';invoice.paymentMeta.payment={provider:'fake'};}return {url:'https://gateway.example/success',slug:'charge-8'};}},'./AsaasChargeService':{},'./SaasGatewayService':gateway
 });
 reset();await assert.rejects(service.createInvoiceCharge({company,invoice,plan:null}));assert.equal(invoice.paymentMeta.issuing.state,'uncertain');await assert.rejects(service.createInvoiceCharge({company,invoice,plan:null}));assert.equal(networkCalls,1,'uncertain gateway response never automatically issues a duplicate');
 reset();networkFails=false;const result=await service.createInvoiceCharge({company,invoice,plan:null});assert.equal(result.paymentLink,'https://gateway.example/success');assert.equal(invoice.paymentMeta.issuing,null);assert(invoice.paymentMeta.saasIntroOffer);const callsAfterSuccess=networkCalls;await service.createInvoiceCharge({company,invoice,plan:null});assert.equal(networkCalls,callsAfterSuccess,'existing successful charge is reused');
 reset();paidDuringCall=true;await service.createInvoiceCharge({company,invoice,plan:null});assert.equal(invoice.status,'paid');assert(invoice.paymentMeta.payment,'gateway finalization keeps webhook payment metadata');assert.equal(invoice.paymentMeta.issuing,null);paidDuringCall=false;
 reset();gatewayConfigured=false;const callsBeforeConfig=networkCalls;await assert.rejects(service.createInvoiceCharge({company,invoice,plan:null}));assert.equal(networkCalls,callsBeforeConfig);assert.equal(invoice.paymentMeta.issuing,null,'definite configuration failure releases claim');
 const migration=load('database/migrations/20261027190000-saas-first-month-offer.ts',{sequelize:{DataTypes:{JSONB:'JSONB',DECIMAL:(p,s)=>[p,s]}}});
 const calls=[];const qi={sequelize:{transaction:async fn=>fn(tx)},addColumn:async(table,column,definition,options)=>{assert.equal(options.transaction,tx);assert.equal(definition.allowNull,true);calls.push(['add',table,column]);},removeColumn:async(table,column,options)=>{assert.equal(options.transaction,tx);calls.push(['remove',table,column]);}};
 await migration.up(qi);await migration.down(qi);assert.deepEqual(calls,[['add','Plans','firstMonthAmount'],['add','Companies','saasIntroOffer'],['remove','Companies','saasIntroOffer'],['remove','Plans','firstMonthAmount']]);
 console.log('PASS invoice issuance claim: company/invoice lock order, tenant/status/value checks, concurrent claim, metadata merge, uncertain gateway retry gate and reversible no-backfill migration');
})().catch(e=>{console.error(e);process.exitCode=1;});
