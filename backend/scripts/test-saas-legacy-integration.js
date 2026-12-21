// Actual middleware/controllers; fictional database and no network/credentials.
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('../node_modules/typescript');
function load(file,deps){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{module:m,exports:m.exports,console,process:{env:{COMPANY_TOKEN:'fixture-token'}},URL,Date,require:id=>{if(id in deps)return deps[id];throw Error(`Unexpected dependency ${id}`);}});return m.exports;}
class AppError extends Error{constructor(message,statusCode){super(message);this.statusCode=statusCode;}}
const denied=e=>e.statusCode===403;
const policy=load('services/SaasBillingService/SaasAdminPolicy.ts',{'moment':require('../node_modules/moment'),'../../errors/AppError':AppError});
let invoice,created=0,lastCompanyId,audits=[];
const reset=()=>{invoice={id:8,companyId:5,status:'open',value:197,dueDate:'2026-10-29',paymentMeta:{},async update(values){Object.assign(this,values);return this;}};};reset();
const users={findOne:async({where})=>Number(where.id)===9&&Number(where.companyId)===1?{id:9,companyId:1,super:true}:Number(where.id)===20&&Number(where.companyId)===5?{id:20,companyId:5,super:false}:null};
const invoices={findByPk:async id=>Number(id)===8?invoice:null,findOne:async({where})=>Number(where.id)===8&&(where.companyId===undefined||Number(where.companyId)===5)?invoice:null};
const company={id:5,name:'Empresa fictícia'};
const controller=load('controllers/SaasPlanAdminController.ts',{
  'sequelize':{},'moment':require('../node_modules/moment'),'crypto':require('crypto'),'../database':{transaction:fn=>fn({LOCK:{UPDATE:'UPDATE'}})},
  '../models/User':users,'../models/Company':{findByPk:async id=>Number(id)===5?company:null},'../models/Plan':{},'../models/Invoices':invoices,'../models/Whatsapp':{},'../models/SaasChargeDispatch':{},'../errors/AppError':AppError,
  '../services/SaasBillingService/SubscriptionStateEvents':{notifySubscriptionChanged(){}},'../services/SaasBillingService/SaasAdminPolicy':policy,'../services/SaasBillingService/CancelAsaasInvoicePayment':{},'../services/SaasBillingService/SaasGatewayService':{},
  '../services/PaymentGatewayService/confirmSaasInvoicePaid':{confirmSaasInvoicePaid:async(id,info)=>{audits.push(info);invoice.status='paid';return true;}},
  '../helpers/GetSmtpSettingByCompany':{},'../services/SmtpServices/smtpService':{},'../services/SaasBillingService/CompanyBillingState':{},'../helpers/normalizeContactNumber':{}
});
const legacy=load('controllers/InvoicesController.ts',{
  '../errors/AppError':AppError,'../models/Invoices':invoices,'../models/User':users,'./SaasPlanAdminController':controller,
  '../services/InvoicesService/FindAllInvoiceService':async id=>{lastCompanyId=id;return[invoice];},
  '../services/InvoicesService/ListInvoicesServices':async()=>({invoices:[invoice],count:1,hasMore:false}),
  '../services/InvoicesService/CreateInvoiceService':async data=>{created++;return data;}
});
const auth=load('middleware/isAuthCompany.ts',{'../errors/AppError':AppError}).default;
const response=()=>({payload:null,status(){return this;},json(data){this.payload=data;return this;}});
const integration=async(body={},params={id:'8'})=>{const req={headers:{authorization:'Bearer fixture-token'},body,params,query:{}};await auth(req,{},()=>{});return req;};
(async()=>{
  const forged={headers:{authorization:'Bearer invalid'},companyApiAuthenticated:true,body:{companyApiAuthenticated:true}};
  await assert.rejects(auth(forged,{},()=>{}),denied);assert.equal(forged.companyApiAuthenticated,undefined);
  await assert.rejects(controller.requireSaasSuper({body:{companyApiAuthenticated:true},query:{companyApiAuthenticated:true}}),denied);
  const req=await integration();assert.equal(Object.keys(req).includes('companyApiAuthenticated'),false);
  assert.equal((await controller.requireSaasSuper(req)).source,'company_api');assert.equal((await controller.requireSaasSuper(req)).id,null);
  const indexed=response();await legacy.index(req,indexed);assert.equal(indexed.payload.count,1);
  const shown=response();await legacy.show(req,shown);assert.equal(shown.payload.id,8);
  await legacy.list(await integration({}, {companyId:'5'}),response());assert.equal(lastCompanyId,5);
  await assert.rejects(legacy.list(await integration({}, {companyId:'invalid'}),response()),e=>e.statusCode===400);
  await assert.rejects(legacy.show({params:{id:'8'}},response()),denied);
  await assert.rejects(legacy.list({params:{}},response()),denied);
  const made=response();await legacy.store(await integration({companyId:5,value:197}),made);assert.equal(made.payload.status,'open');assert.equal(created,1);
  for(const status of ['paid','cancelled'])await assert.rejects(legacy.store(await integration({companyId:5,status}),response()),e=>e.statusCode===400);
  assert.equal(created,1,'no partial invoice creation before rejecting unaudited statuses');
  await legacy.update(await integration({status:'paid',reason:'Comprovante fictício recebido',requestKey:'legacy-paid-001'}),response());assert.equal(invoice.status,'paid');assert.equal(audits[0].actorUserId,null);assert.equal(audits[0].source,'company_api');
  reset();await legacy.remove(await integration({reason:'Cancelamento fictício solicitado',requestKey:'legacy-cancel-001'}),response());assert.equal(invoice.status,'cancelled');assert.equal(invoice.paymentMeta.adminCancellation.source,'company_api');assert.equal(invoice.paymentMeta.adminCancellation.actorUserId,null);
  const own={user:{id:'20',companyId:5},params:{companyId:'99'},body:{},query:{}};await legacy.list(own,response());assert.equal(lastCompanyId,5,'JWT clients cannot select another company by path');
  assert.equal((await controller.requireSaasSuper({user:{id:'9',companyId:1}})).source,'user');
  console.log('PASS legacy SaaS integration: real token middleware, unforgeable HTTP-body flags, global reads, audited source, no human impersonation, tenant JWT isolation and no partial creation');
})().catch(error=>{console.error(error);process.exitCode=1;});
