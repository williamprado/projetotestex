const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const ts=require('../node_modules/typescript');
function load(file,mocks){const module={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,{module,exports:module.exports,Buffer,process,__dirname:__dirname,require:id=>id in mocks?mocks[id]:require(id)});return module.exports;}
const protocol=load('helpers/groupProtocolMessage.ts',{}),records=new Map(),contacts=[],tickets=[],writes=[];
const wa={id:8,companyId:1,provider:'whatsmeow',channel:'whatsapp_whatsmeow',allowGroup:true};
const handler=load('services/WhatsmeowServices/HandleWhatsmeowEventService.ts',{
 '../../models/Whatsapp':{findByPk:async id=>id===8?wa:null},
 '../../models/Ticket':{},
 '../../models/Message':{findOne:async({where})=>records.get(where.wid)||null},
 '../../models/GroupDirectory':{findOne:async({where})=>{assert.equal(where.companyId,1);assert.equal(where.whatsappId,8);return{subject:'Grupo'};}},
 '../ContactServices/CreateOrUpdateContactService':async p=>{const c={...p,id:contacts.length+1};contacts.push(c);return c;},
 '../TicketServices/FindOrCreateTicketService':async(...args)=>{assert.equal(args[3],1);assert.equal(args[6].isGroup,true);tickets.push(args);return{id:12,update:async()=>{}};},
 '../MessageServices/CreateMessageService':async({companyId,messageData})=>{assert.equal(companyId,1);records.set(messageData.wid,messageData);},
 '../FlowBuilderService/FlowTriggerDispatchService':{dispatchFlowTrigger:()=>{throw Error('Group must not trigger private flow');}},
 '../../libs/socket':{},'../../utils/logger':{info(){},warn(){}},
 '../../helpers/groupProtocolMessage':protocol,
 '../whatsapp/providers/ProviderFactory':{ProviderFactory:{createProvider:()=>({resolveLidToPhone:async()=>null})}},
 fs:{existsSync:()=>true,writeFileSync:(...a)=>writes.push(a)},
 'fluent-ffmpeg':()=>{throw Error('Not expected');},'mime-types':{extension:m=>m==='image/webp'?'webp':'pdf'}
}).default;
(async()=>{
 const payload={Info:{ID:'one',Chat:'123@g.us',Sender:'5577999999999@s.whatsapp.net',IsGroup:true,PushName:'Pessoa'},Message:{conversation:'Olá'}};
 await handler({session:'wa-8',event:'message',data:payload});
 assert.equal(records.size,1);assert.equal(contacts.length,2);assert.equal(tickets[0][0].isGroup,false);
 assert.equal(records.get('whatsmeow:8:one').remoteJid,'123@g.us');
 await handler({session:'wa-8',event:'message',data:payload});assert.equal(contacts.length,2,'redelivery creates no contacts');
 await handler({session:'wa-8',event:'message',data:{...payload,Info:{...payload.Info,ID:'lid',Sender:'123456789012345@lid'},Message:{conversation:'LID'}}});
 assert.equal(contacts.length,3,'unresolved LID creates only group contact');assert.equal(tickets.at(-1)[0].isGroup,true);
 await handler({session:'wa-8',event:'message',data:{...payload,Info:{...payload.Info,ID:'alt',Sender:'123456789012345@lid',SenderAlt:'5577888888888@s.whatsapp.net'}}});
 assert.equal(tickets.at(-1)[0].number,'5577888888888');
 await handler({session:'wa-8',event:'message',data:{...payload,Info:{...payload.Info,ID:'sticker'},Message:{stickerMessage:{}},Media:{base64:Buffer.from('webp').toString('base64'),mimetype:'image/webp',filename:'../../sticker.webp'}}});
 const sticker=records.get('whatsmeow:8:sticker');assert.equal(sticker.mediaType,'image');assert.equal(JSON.parse(sticker.dataJson).groupBotType,'sticker');assert.equal(writes.length,1);assert.ok(!sticker.mediaUrl.includes('/'));
 const count=records.size;wa.allowGroup=false;await handler({session:'wa-8',event:'message',data:{...payload,Info:{...payload.Info,ID:'disabled'}}});assert.equal(records.size,count);
 wa.allowGroup=true;await handler({session:'wa-8',event:'message',data:{...payload,Info:{...payload.Info,ID:'bad',Chat:'not-a-group'}}});assert.equal(records.size,count);
 await handler({session:'wa-9',event:'message',data:payload});assert.equal(records.size,count);
 console.log('PASS WhatsMeow group ingress: scoped group tickets, idempotence, LID/PN identity, sticker semantics/rendering, safe filename, disabled groups and unknown sessions');
})().catch(e=>{console.error(e);process.exitCode=1;});
