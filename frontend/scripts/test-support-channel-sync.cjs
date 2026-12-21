const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm'),babel=require('../node_modules/@babel/core');
const source=fs.readFileSync(path.join(__dirname,'../src/hooks/useWhatsApps/index.js'),'utf8');
const effects=[],actions=[],events={},sockets={};let calls=0;const pending=[];
const fetch=()=>{calls++;return new Promise(resolve=>pending.push(resolve));};
const react={useState:v=>[v,()=>{}],useReducer:()=>[[],a=>actions.push(a)],useContext:()=>({user:{companyId:3},loading:false,isAuth:true}),useRef:v=>({current:v}),useEffect:fn=>effects.push(fn)};
const m={exports:{}};
vm.runInNewContext(babel.transformSync(source,{configFile:false,babelrc:false,plugins:[require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code,{module:m,exports:m.exports,Event:class{constructor(type){this.type=type;}},window:{addEventListener:(name,fn)=>events[name]=fn,removeEventListener:name=>delete events[name],dispatchEvent:e=>events[e.type]?.()},require:id=>{
 if(id==='react')return react;if(id==='../../services/api')return {};
 if(id==='../../context/Auth/AuthContext')return {AuthContext:{}};
 if(id==='../useSafeApi')return {__esModule:true,default:()=>({request:fetch,loading:false})};
 if(id==='../../context/SocketContext')return {useSocket:()=>({isReady:true,on:(name,fn)=>{sockets[name]=fn;return ()=>delete sockets[name];}})};throw Error(id);
}});
(async()=>{
 m.exports.default();effects[0]();const cleanup=effects[1]();assert.equal(calls,1);
 sockets['company-3-support-channel']();events['wa-support-channels-changed']();assert.equal(calls,1,'pending notifications are coalesced');
 pending.shift()([{id:8}]);await new Promise(setImmediate);assert.equal(calls,2,'one fresh read follows mutation during pending request');
 const before=actions.length;cleanup();pending.shift()([{id:99}]);await new Promise(setImmediate);assert.equal(actions.length,before,'cleaned-up tenant state ignores late responses');
 assert(!events['wa-support-channels-changed']);assert(!sockets['company-3-support-channel']);
 for(const file of ['pages/SupportChannels/index.js','pages/Canais/index.js'])babel.transformSync(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),{configFile:false,babelrc:false,presets:[require.resolve('../node_modules/@babel/preset-react')]});
 const launcherSource=fs.readFileSync(path.join(__dirname,'../src/components/InternalSupport/index.js'),'utf8');
 function retirement(channelPresent){
   let index=0;const hooks=[],writes={};const state=[channelPresent?[{publicId:'active'}]:[],{publicId:'active',token:'private'},true,true,''];
   const fakeReact={createElement:(type,props)=>({type,props}),useContext:()=>({isAuth:true,loading:false,user:{id:7,companyId:3}}),useMemo:fn=>fn(),useEffect:fn=>hooks.push(fn),useRef:value=>({current:value}),useState:initial=>{const i=index++;return[i<state.length?state[i]:typeof initial==='function'?initial():initial,v=>writes[i]=v];}};
   const module={exports:{}};
   vm.runInNewContext(babel.transformSync(launcherSource,{configFile:false,babelrc:false,presets:[require.resolve('../node_modules/@babel/preset-react')],plugins:[require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')]}).code,{module,exports:module.exports,window:{innerWidth:1000,innerHeight:800,location:{origin:'https://app.example'}},require:id=>{
     if(id==='react')return fakeReact;if(id==='react-router-dom')return{useLocation:()=>({pathname:'/'})};if(id.endsWith('.css'))return{};
     if(id==='./useSupportPosition')return{__esModule:true,default:()=>({position:{x:0,y:0},handlers:{}})};
     if(id==='./supportTheme')return{launcherChannel:()=>({}),supportAccent:()=> '#0f766e',supportForeground:()=> '#ffffff'};
     if(id==='../../services/api')return{};if(id==='../../config')return{getBackendUrl:()=>''};if(id==='../../context/SupportWidgetContext')return{useSupportWidgetVisibility:()=>true};if(id==='../../context/Auth/AuthContext')return{AuthContext:{}};throw Error(id);
   }});
   const entry=module.exports.default();entry.type(entry.props);hooks.find(fn=>String(fn).includes('channels.some'))();return writes;
 }
 assert.equal(retirement(false)[1],null,'deleted channel discards session credential');assert.equal(retirement(false)[2],false,'deleted channel closes chat');assert.equal(retirement(false)[3],false);assert.equal(Object.keys(retirement(true)).length,0,'live channel keeps ongoing session');
 console.log('PASS support channel synchronization: actual hook coalesces socket/local changes, performs fresh reads and ignores unmounted responses; both UIs parse');
})().catch(e=>{console.error(e);process.exitCode=1;});
