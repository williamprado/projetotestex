const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const webpack = require('../node_modules/webpack');
const root = path.resolve(__dirname, '..'), src = path.join(root, 'src');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-support-qa-'));
const out = path.join(work, 'dist'); fs.mkdirSync(out);
const plans = [
 {id:3,isPublic:true,name:'Essencial QA',amount:'99.90',users:3,connections:1,queues:3,recurrence:'MENSAL',useWhatsapp:true,useKanban:true},
 {id:7,isPublic:true,name:'Profissional QA',amount:'249.90',users:10,connections:4,queues:10,recurrence:'MENSAL',useWhatsapp:true,useKanban:true,useOpenAi:true,useInstagram:true,useFacebook:true}
];
function write(name, value) { const p = path.join(work, name); fs.writeFileSync(p, value); return p; }
const cssLoader = write('qa-css-loader.cjs', `module.exports = function(source) { return 'const style = document.createElement("style"); style.textContent = ' + JSON.stringify(source) + '; document.head.appendChild(style);'; };`);
const settingsMock = write('settings.js', `
import fixture from './fixture';
const key = 'wa-qa-landing-content';
export default () => ({
 getAll: async () => [{key:'landingPageContent', value:localStorage.getItem(key)||JSON.stringify(fixture)}, {key:'landingEnabled', value:'enabled'}],
 getPublicSetting: async key => key === 'landingPageContent' ? localStorage.getItem('wa-qa-landing-content')||JSON.stringify(fixture) : 'enabled',
 update: async ({key:name,value}) => { if(name === 'landingPageContent')localStorage.setItem(key,value); return {key:name,value}; }
});`);
const configMock = write('config.js', `export const getBackendUrl = () => window.location.origin; export const getFrontendUrl = () => window.location.origin;`);
const authMock = write('auth.js', `import React from 'react'; export const AuthContext = React.createContext({loading:false,isAuth:false,user:{}});`);
const socketMock = write('socket.js', 'export const useSocket = () => ({ isReady:false, on:()=>()=>{} });');
const loginMock = write('login.js', `import React from 'react'; export default function Login(){return <main><h1>Login isolado para QA</h1></main>;}`);
const apiMock = write('api.js', `
async function request(url, options={}) { const response=await fetch(url, {method:options.method||'GET',headers:{'Content-Type':'application/json'},body:options.data?JSON.stringify(options.data):undefined}); if(!response.ok)throw new Error('QA simulated failure'); return {data:response.status===204?null:await response.json()}; }
const api={delete:(url)=>request(url,{method:'DELETE'}),put:(url,data)=>request(url,{method:'PUT',data}),get:(url)=>request(url),post:(url,data)=>request(url,{method:'POST',data}), request:({url,...options})=>request(url,options)};
export const openApi=api; export default api;`);
write('fixture.js', `import defaults from ${JSON.stringify(path.join(src,'pages/SalesLanding/defaultContent.js'))};
export default {...defaults,pricing:{enabled:true,title:'Planos conectados ao sistema',subtitle:'Dados fictícios de QA',planIds:[3,7],featuredPlanId:7,buttonLabel:'Escolher plano'},brand:{...defaults.brand,name:'WA Painel'},hero:{...defaults.hero,title:'Transforme conversas em oportunidades com IA',highlight:'oportunidades com IA',subtitle:'Centralize WhatsApp, Instagram e Facebook, organize seus leads no CRM e automatize o atendimento.',imageUrl:'/qa-hero.svg',imageAlt:'Captura ilustrativa do produto para QA'},testimonials:{title:'Exemplos de uso para sua operação',subtitle:'Cenários ilustrativos com personagens fictícios.',navigationLabel:'Exemplos de uso',items:[{name:'Mariana Costa',role:'Atendimento',tag:'Organização',text:'Receba uma solicitação e encaminhe a conversa à equipe responsável.',kind:'example',imageUrl:'/qa-avatar.svg',imageAlt:'Personagem ilustrativo'},{name:'Rafael Almeida',role:'Vendas',tag:'CRM',text:'Organize um interessado no funil e acompanhe as tentativas.',kind:'example',imageUrl:'/qa-image-missing.png',imageAlt:'Imagem indisponível para teste'},{name:'Camila Ribeiro',role:'Telefonia',tag:'Webphone',text:'Configure a telefonia e consulte o histórico.',kind:'example'},{name:'Lucas Martins',role:'Inteligência Artificial',tag:'IA',text:'Prepare instruções e teste antes de ativar.',kind:'example'}]}};`);
write('conversion-fixture.js', `export const brand={name:'WA Painel',primaryColor:'#10b981',secondaryColor:'#2563eb',loginUrl:'/login',social:[],tracking:{}};
export const design={layout:'split',eyebrow:'WA PAINEL',heroImage:'/qa-hero.svg',heroImageAlt:'Captura ilustrativa do produto',badges:['Omnichannel e CRM','Agentes de IA'],stats:[{value:'CRM',label:'Oportunidades conectadas'},{value:'IA',label:'Atendimento configurável'},{value:'Voz',label:'Webphone'}],sectionColumns:2};
export const makePage=kind=>({id:'qa-'+kind,kind,slug:'qa',title:'Conheça o WA Painel',content:{title:kind==='vsl'?'Veja como transformar seu atendimento':'Conecte conversas e oportunidades',subtitle:'Organize canais, equipe, CRM e inteligência artificial em uma experiência integrada.',design,cta:{label:'Conhecer a plataforma',action:'url',url:'/login'},tracking:{},video:kind==='vsl'?{type:'direct',url:'/qa-video.mp4',cover:'/qa-hero.svg',delay:0}:{},form:{enabled:false},pricing:{enabled:true,title:'Escolha seu plano',planIds:[3,7],featuredPlanId:7,buttonLabel:'Escolher plano'},sections:[{id:'crm',type:'text',title:'Mais clareza em cada atendimento',body:'Reúna conversas e oportunidades em uma operação organizada.',icon:'chat',tone:'green'},{id:'ia',type:'text',title:'Inteligência artificial integrada',body:'Configure seus agentes e acompanhe o trabalho da equipe.',icon:'robot',tone:'blue'},{id:'galeria',type:'gallery',title:'Sua operação em um só lugar',image:'/qa-hero.svg',imageAlt:'Captura ilustrativa',body:'Imagem fictícia para validação visual.'},{id:'pergunta',type:'faq',title:'Como começar?',body:'Escolha um plano e crie sua conta.'},{id:'plano',type:'plan',planId:3,plan:${JSON.stringify(plans[0])},period:'Mensal',title:'Essencial QA'}]}});`);
const entry = write('entry.js', `
import React from 'react'; import ReactDOM from 'react-dom';
import {BrowserRouter,Route,Switch} from 'react-router-dom';
import {ThemeProvider,createTheme,CssBaseline} from '@material-ui/core';
import SalesLanding from ${JSON.stringify(path.join(src,'pages/SalesLanding'))};
import SupportChannels from ${JSON.stringify(path.join(src,'pages/SupportChannels'))};
import SalesLandingAdmin from ${JSON.stringify(path.join(src,'pages/SalesLandingAdmin'))};
import {ConversionView} from ${JSON.stringify(path.join(src,'pages/ConversionPage'))};
import PageDesignEditor from ${JSON.stringify(path.join(src,'components/PublicSite/PageDesignEditor'))};
import {brand,design,makePage} from './conversion-fixture';
import InternalSupport from ${JSON.stringify(path.join(src,'components/InternalSupport'))};
import SupportWidget from ${JSON.stringify(path.join(src,'pages/SupportWidget'))};
import {SupportWidgetProvider,useSupportWidgetPage} from ${JSON.stringify(path.join(src,'context/SupportWidgetContext'))};
import {AuthContext} from './auth'; import fixture from './fixture';
function Landing(){useSupportWidgetPage(true);return <SalesLanding previewContent={JSON.parse(localStorage.getItem('wa-qa-landing-content')||JSON.stringify(fixture))}/>;}
function Conversion({match}){useSupportWidgetPage(true);const kind=match.params.kind;return <ConversionView page={makePage(kind)} identity={brand}/>;}
function DesignScreen(){const [value,setValue]=React.useState(()=>JSON.parse(localStorage.getItem('wa-qa-design')||JSON.stringify(design)));return <main style={{padding:24,maxWidth:1100,margin:'auto'}}><PageDesignEditor value={value} onChange={setValue}/><button onClick={()=>localStorage.setItem('wa-qa-design',JSON.stringify(value))}>Salvar design local</button><ConversionView page={{...makePage('sales'),content:{...makePage('sales').content,design:value}}} identity={brand} preview/></main>;}
function App(){ const auth=new URLSearchParams(location.search).get('auth')==='1';return <ThemeProvider theme={createTheme({palette:{primary:{main:'#10b981'},secondary:{main:'#2563eb'}}})}><CssBaseline/><BrowserRouter><AuthContext.Provider value={{loading:false,isAuth:auth,user:auth?{id:9,companyId:7,super:true}: {}}}><SupportWidgetProvider><Switch><Route path='/qa/channels' component={SupportChannels}/><Route path='/qa/design-editor' component={DesignScreen}/><Route path='/qa/:kind(sales|vsl|capture)' component={Conversion}/><Route path='/support-widget/:publicId' component={SupportWidget}/><Route path='/admin/pagina-vendas-legado' component={SalesLandingAdmin}/><Route path='/workspace' render={()=> <main style={{padding:32}}><h1>Área autenticada de QA</h1><label>Estado preservado <input id='persistent-state' defaultValue='Conversa em andamento'/></label></main>}/><Route component={Landing}/></Switch><InternalSupport/></SupportWidgetProvider></AuthContext.Provider></BrowserRouter></ThemeProvider>;}
ReactDOM.render(<App/>,document.getElementById('root'));`);
const mappings = [[/context[\\/]SocketContext(?:\.js)?$/,socketMock],[/pages[\\/]Login(?:[\\/]index\.js)?$|^\.\.\/Login$/,loginMock],[/services[\\/]api(?:\.js)?$/,apiMock],[/context[\\/]Auth[\\/]AuthContext(?:\.js)?$/,authMock],[/hooks[\\/]useSettings(?:[\\/]index\.js)?$/,settingsMock],[/(?:^|[\\/])config(?:[\\/]index\.js)?$/,configMock]];
const compiler = webpack({ mode:'development',devtool:false,entry,output:{path:out,filename:'qa.js'},resolve:{extensions:['.js','.jsx'],modules:['node_modules',path.join(root,'node_modules')]},module:{rules:[{test:/\.jsx?$/,exclude:/node_modules/,use:{loader:require.resolve('../node_modules/babel-loader'),options:{babelrc:false,configFile:false,presets:[[require.resolve('../node_modules/@babel/preset-env'),{targets:{chrome:'70'},modules:false}],require.resolve('../node_modules/@babel/preset-react')]}}},{test:/\.css$/,use:[cssLoader]}]},plugins:[new webpack.NormalModuleReplacementPlugin(/./,resource=> {if(!resource.context.startsWith(src))return;const match=mappings.find(([pattern])=>pattern.test(resource.request));if(match)resource.request=match[1];})],optimization:{minimize:false},performance:{hints:false},stats:'errors-warnings'});
const channel={id:1,publicId:'qa',name:'Suporte WA Painel',welcomeMessage:'Olá! Como podemos ajudar?',widgetConfig:{title:'Como podemos ajudar?',subtitle:'Atendimento, dúvidas e sugestões em um só lugar.',accentColor:'#087f8c',helpUrl:'https://example.com/ajuda',announcements:[{title:'Conheça a plataforma',text:'Conteúdo fictício para validação do widget.',url:'https://example.com'}]}};
let qaChannels=[{...channel,enabled:true,allowedOrigins:[],knowledgeUrls:[],internalGlobal:true}];const mode={delay:0,fail:false};const history=[];const calls=[];
compiler.run((error,stats)=> {if(compiler.close)compiler.close(()=>{});if(error||stats.hasErrors()){console.error(error||stats.toString({all:false,errors:true}));process.exitCode=1;return;}
 console.log('QA bundle ready. Actual source components; network/auth/settings are fixtures. No production access.');
 const server=http.createServer(async(req,res)=> { const url=new URL(req.url,'http://127.0.0.1:4190');
 const json=(body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
 if(url.pathname==='/qa-control'){mode.delay=Number(url.searchParams.get('delay'))||0;mode.fail=url.searchParams.get('fail')==='1';return json(mode);}
 if(url.pathname==='/support-channels/resources')return json({prompts:[],queues:[]});
 if(url.pathname==='/support-channels')return json(qaChannels);
 if(url.pathname==='/support-channels/1'&&req.method==='DELETE'){if(mode.fail)return json({error:'Falha simulada'},503);qaChannels=[];res.writeHead(204);return res.end();}
 if(url.pathname==='/qa-stats')return json({calls,mode});
 if(url.pathname==='/public-site/plans'||url.pathname==='/site-admin/plans'){calls.push({path:url.pathname,method:req.method,time:Date.now()});return json(plans);}
 if(url.pathname==='/qa-video.mp4'){res.writeHead(404);return res.end();}
 if(url.pathname === '/support-channels/available' || url.pathname === '/support-widget/default' || /\/(config|messages|internal-session|sessions|handoff)$/.test(url.pathname)){calls.push({path:url.pathname,method:req.method,time:Date.now()});if(mode.delay)await new Promise(r=>setTimeout(r,mode.delay));if(mode.fail)return json({error:'Simulated support unavailable'},503);
 if(url.pathname==='/support-widget/default'||url.pathname==='/support-channels/available')return json(qaChannels);
 if(url.pathname.endsWith('/config'))return json(channel);
 if(url.pathname.endsWith('/internal-session')||url.pathname.endsWith('/sessions'))return json({token:'qa-session',publicId:'qa',channel});
 if(url.pathname.endsWith('/messages')&&req.method==='POST'){let body='';for await(const part of req)body+=part;const message=JSON.parse(body||'{}');history.push({id:history.length+1,body:message.body,fromMe:false,createdAt:new Date().toISOString()});return json({ok:true});}
 if(url.pathname.endsWith('/messages'))return json({messages:history});
 if(url.pathname.endsWith('/handoff'))return json({ok:true});return json({error:'Unknown QA endpoint'},404);}
 if(url.pathname==='/site-admin/legacy-assets' && req.method==='POST')return json({url:'/qa-upload.png'});
 if(url.pathname==='/qa-upload.png'){res.writeHead(200,{'Content-Type':'image/png'});return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZsAAAAABJRU5ErkJggg==','base64'));}
 if(url.pathname==='/qa-avatar.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'});return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"><rect width="88" height="88" fill="#087f8c"/><circle cx="44" cy="30" r="16" fill="#f4c9a7"/><ellipse cx="44" cy="83" rx="28" ry="32" fill="#2563eb"/></svg>');}
 if(url.pathname==='/qa-hero.svg'){res.writeHead(200,{'Content-Type':'image/svg+xml'});return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" rx="20" fill="#ecfdf5"/><rect x="20" y="20" width="600" height="360" rx="12" fill="#fff"/><rect x="20" y="20" width="140" height="360" rx="12" fill="#0f172a"/><text x="40" y="65" fill="#fff" font-size="18">WA Painel</text><text x="190" y="68" fill="#0f172a" font-size="22">Atendimentos</text><rect x="190" y="96" width="395" height="52" rx="8" fill="#d1fae5"/><rect x="190" y="166" width="290" height="52" rx="8" fill="#dbeafe"/><text x="190" y="320" fill="#475569" font-size="17">Imagem ilustrativa de QA</text></svg>');}
 if(url.pathname==='/qa-image-missing.png'){res.writeHead(404);return res.end();}
 if(url.pathname==='/qa.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return fs.createReadStream(path.join(out,'qa.js')).pipe(res);}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>WA Painel - QA isolado</title><style>body{margin:0}*{box-sizing:border-box}</style></head><body><div id="root"></div><script src="/qa.js"></script></body></html>');
 });server.listen(4190,'127.0.0.1',()=>console.log('READY http://127.0.0.1:4190/ | /workspace?auth=1 | /admin/pagina-vendas-legado?auth=1 | /qa-control?delay=5000&fail=1 | /qa-stats'));
});
