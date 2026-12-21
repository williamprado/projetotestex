// Real guide UI with fictional API, auth and AI modal. No production calls.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const webpack = require('../node_modules/webpack');
const root = path.resolve(__dirname, '..'), src = path.join(root, 'src');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-guide-qa-')), out = path.join(work, 'dist'); fs.mkdirSync(out);
const write = (name, value) => { const file = path.join(work, name); fs.writeFileSync(file, value); return file; };
const auth = write('auth.js', `import React from 'react';export const AuthContext=React.createContext({user:{id:7,name:'Marina QA',companyId:41,profile:'admin',super:true},isAuth:true});`);
const ai = write('ai.js', `import React from 'react';import{Dialog,DialogTitle,DialogContent,DialogActions,Button}from'@material-ui/core';export default({open,onClose})=><Dialog open={open} onClose={onClose}><DialogTitle>Monte sua operação com IA</DialogTitle><DialogContent>Simulação local do ponto de integração. Nenhum provedor de IA ou recurso real será acionado.</DialogContent><DialogActions><Button onClick={onClose}>Voltar ao guia</Button></DialogActions></Dialog>;`);
const api = write('api.js', `async function request(url,options={}){const response=await fetch(url,{method:options.method||'GET',headers:{'Content-Type':'application/json'},body:options.data?JSON.stringify(options.data):undefined});const data=await response.json();if(!response.ok)throw new Error(data.error||'Falha simulada');return{data};}export default{get:(url,options={})=>request(url+(options.params?'?'+new URLSearchParams(options.params):'')),put:(url,data)=>request(url,{method:'PUT',data}),post:(url,data)=>request(url,{method:'POST',data}),delete:url=>request(url,{method:'DELETE'})};`);
const entry = write('entry.js', `import React from'react';import ReactDOM from'react-dom';import{BrowserRouter,Switch,Route}from'react-router-dom';import{ThemeProvider,createTheme,CssBaseline}from'@material-ui/core';import Guide from${JSON.stringify(path.join(src, 'pages/SetupGuide'))};import Editor from${JSON.stringify(path.join(src,'pages/TutorialVideos'))};ReactDOM.render(<ThemeProvider theme={createTheme({palette:{primary:{main:'#087d6c'}}})}><CssBaseline/><BrowserRouter><div style={{background:'#e6f5ef',padding:8,textAlign:'center',fontSize:12}}>QA local · dados fictícios · nenhuma alteração em produção</div><Switch><Route path="/tutorial-videos" component={Editor}/><Route component={Guide}/></Switch></BrowserRouter></ThemeProvider>,document.getElementById('root'));`);
const mappings = [[/Auth[\\/]AuthContext(?:\.js)?$/, auth], [/services[\\/]api(?:\.js)?$/, api], [/components[\\/]CompanyEcosystemModal(?:\.js)?$/, ai]];
const compiler = webpack({ mode: 'development', devtool: false, entry, output: { path: out, filename: 'qa.js', publicPath: '/' },
  resolve: { extensions: ['.js', '.jsx'], modules: [path.join(root, 'node_modules'), 'node_modules'] },
  module: { rules: [{ test: /\.jsx?$/, exclude: /node_modules/, use: { loader: require.resolve('../node_modules/babel-loader'), options: { babelrc: false, configFile: false, presets: [[require.resolve('../node_modules/@babel/preset-env'), { targets: { chrome: '70' }, modules: false }], require.resolve('../node_modules/@babel/preset-react')] } } }] },
  plugins: [new webpack.NormalModuleReplacementPlugin(/./, resource => { if (!resource.context.startsWith(src)) return; const match = mappings.find(([pattern]) => pattern.test(resource.request)); if (match) resource.request = match[1]; })],
  optimization: { minimize: false }, performance: { hints: false }, stats: 'errors-warnings' });
const categories = [{ id: 1, name: 'Primeiros passos', description: 'Prepare sua conta e conheça as ferramentas essenciais.', sortOrder: 0 }, { id: 2, name: 'Atendimento', description: 'Organize sua equipe e as conversas.', sortOrder: 1 }, { id: 3, name: 'CRM e vendas', description: 'Acompanhe as oportunidades do primeiro contato à venda.', sortOrder: 2 }];
const tutorials = [
  { id: 101, title: 'Conheça seu painel de operação', description: 'Veja onde acompanhar os principais indicadores.', contentText: 'Abra o Dashboard e acompanhe sua operação. As informações exibidas respeitam as permissões da sua empresa.', actionPath: '/painel', categoryId: 1, sortOrder: 0, videoUrl: 'https://example.invalid/tutorial.mp4', thumbnailUrl: 'https://example.invalid/capa.png' },
  { id: 102, title: 'Organize seu primeiro atendimento', description: 'Entenda a distribuição e a atribuição das conversas.', contentText: 'Defina as filas da equipe e conecte um canal. Depois, acompanhe os atendimentos na caixa de conversas.', actionPath: '/atendimentos', categoryId: 2, sortOrder: 1 },
  { id: 103, title: 'Prepare seu funil comercial', description: 'Crie etapas para acompanhar cada oportunidade.', contentText: 'Adapte as etapas ao processo da sua equipe. O assistente de IA pode propor uma estrutura inicial para você revisar.', actionPath: '/kanban', categoryId: 3, sortOrder: 2 }
];
const completed = new Set();
tutorials.forEach(item => { item.isActive = true; });
compiler.run((error, stats) => {
  if (error || stats.hasErrors()) { console.error(error || stats.toString('errors-only')); process.exitCode = 1; return; }
  if (typeof compiler.close === 'function') compiler.close(() => {});
  http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const json = (data, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
    if (url.pathname === '/tutorial-videos/guide') { const active = tutorials.filter(item=>item.isActive!==false); return json({ categories, tutorialVideos: active, completedIds: [...completed], completedCount: active.filter(item=>completed.has(item.id)).length, count: active.length, hasMore: false, canManage: true }); }
    if (url.pathname === '/company-profile/status') return json({ shouldInvite: true, onboardingStatus: 'pending' });
    if (url.pathname === '/tutorial-videos/categories' && req.method === 'GET') return json({ categories, canManage: true });
    if (url.pathname === '/tutorial-videos' && req.method === 'GET' && !req.headers.accept?.includes('text/html')) return json({ tutorialVideos: tutorials.filter(item=> (url.searchParams.get('isActive') === 'all' || (item.isActive!==false) === (url.searchParams.get('isActive') !== 'false')) && item.title.toLowerCase().includes((url.searchParams.get('searchParam')||'').toLowerCase())), hasMore: false, canManage: true });
    if (['POST','PUT','DELETE'].includes(req.method) && /^\/tutorial-videos(?:\/categories)?(?:\/\d+)?$/.test(url.pathname)) {
      let body='';for await (const chunk of req) body+=chunk;const data=body?JSON.parse(body):{};
      const collection=url.pathname.includes('/categories')?categories:tutorials;const match=url.pathname.match(/\/(\d+)$/);const id=match?Number(match[1]):null;
      if (req.method==='POST') { const row={...data,id:Math.max(...collection.map(item=>item.id),0)+1};collection.push(row);return json(row,201); }
      const index=collection.findIndex(item=>item.id===id);if(index<0)return json({error:'Registro fictício não encontrado'},404);
      if (req.method==='PUT') { Object.assign(collection[index],data);return json(collection[index]); }
      if(collection===categories){collection.splice(index,1);tutorials.forEach(item=>{if(item.categoryId===id)item.categoryId=null;});}else collection[index].isActive=false;
      return json({ok:true});
    }
    if (/^\/tutorial-videos\/\d+\/progress$/.test(url.pathname) && req.method === 'PUT') {
      let body = ''; for await (const chunk of req) body += chunk;
      const id = Number(url.pathname.split('/')[2]); const data = JSON.parse(body);
      if (data.completed) completed.add(id); else completed.delete(id);
      return json({ completed: data.completed, tutorialVideoId: id });
    }
    if (url.pathname.endsWith('.js')) { const file = path.join(out, path.basename(url.pathname)); if (!fs.existsSync(file)) return json({ error: 'Arquivo não encontrado' }, 404); res.writeHead(200, { 'Content-Type': 'text/javascript' }); return fs.createReadStream(file).pipe(res); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA local · Guia de configuração</title><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column}#root>div:last-child{flex:1;min-height:0;height:auto}*{box-sizing:border-box}</style><div id="root"></div><script src="/qa.js"></script></html>');
  }).listen(4193, '127.0.0.1', () => console.log('READY http://127.0.0.1:4193/ · fictional guide only'));
});
