const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const babel = require('../node_modules/@babel/core');
const source = fs.readFileSync(path.join(__dirname, '../src/components/InternalSupport/useSupportPosition.js'), 'utf8');
const memory = new Map(), listeners = {}, effects = [];
let states = [], cursor = 0;
const viewport = { width: 1000, height: 800, offsetLeft: 0, offsetTop: 0,
  addEventListener(type, fn) { listeners[type] = fn; }, removeEventListener() {} };
const moduleValue = { exports: {} };
vm.runInNewContext(babel.transformSync(source, { configFile:false, babelrc:false,
  plugins:[require.resolve('../node_modules/@babel/plugin-transform-modules-commonjs')] }).code, {
  module: moduleValue, exports:moduleValue.exports,
  window:{ visualViewport:viewport, innerWidth:1000, innerHeight:800, addEventListener(){}, removeEventListener(){} },
  localStorage:{ getItem:key=>memory.get(key), setItem:(key,value)=>memory.set(key,value), removeItem:key=>memory.delete(key) },
  require(id) { assert.equal(id,'react'); return {
    useState(initial) { const i=cursor++; if (!(i in states)) states[i] = typeof initial==='function' ? initial() : initial;
      return [states[i], value=>{ states[i]=typeof value==='function'?value(states[i]):value; }]; },
    useRef(value) { const i=cursor++; return states[i] || (states[i]={current:value}); },
    useEffect(fn) { effects.push(fn); }
  }; }
});
const hook = moduleValue.exports.default;
const render = (scope='10:7', size={width:120,height:48}) => { cursor=0; return hook(scope,'button',size); };
let current = render(); effects[0]();
assert.equal(current.position.x,176,'authenticated default clears the sidebar and right-hand controls');
assert.equal(current.position.y,732);
const target = { closest:()=>false, setPointerCapture(){} };
current.handlers.onPointerDown({button:0,pointerId:1,clientX:50,clientY:50,currentTarget:target,target});
current.handlers.onPointerMove({pointerId:1,clientX:-10000,clientY:10000});
current.handlers.onPointerUp();
assert.equal(current.consumeDrag(),true,'drag suppresses the subsequent activation');
current=render(); assert.equal(current.position.x,8); assert.equal(current.position.y,744);
assert(memory.has('wa-support-position:10:7:button'));
current.handlers.onPointerDown({button:0,pointerId:2,clientX:50,clientY:50,currentTarget:target,target});
current.handlers.onPointerMove({pointerId:2,clientX:52,clientY:51}); current.handlers.onPointerUp();
assert.equal(current.consumeDrag(),false,'ordinary click remains an activation');
let prevented=false;
current.handlers.onKeyDown({key:'ArrowRight',target,currentTarget:target,preventDefault(){prevented=true;}});
assert(prevented); current=render(); assert.equal(current.position.x,24);
viewport.height=300; listeners.resize(); current=render(); assert.equal(current.position.y,244,'keyboard resize clamps position');
current.reset(); assert.equal(memory.has('wa-support-position:10:7:button'),false);
states=[]; current=render('20:9'); assert.equal(current.position.x,176,'another user has independent default position');
states=[]; current=render('public'); assert.equal(current.position.x,20,'public pages use the bottom-left margin');
viewport.width=390;
states=[]; current=render('20:9'); assert.equal(current.position.x,20,'mobile does not reserve desktop sidebar space');
memory.set('wa-support-position:20:9:button', JSON.stringify({x:220,y:120}));
states=[]; current=render('20:9'); assert.equal(current.position.x,220,'existing dragged positions are preserved');
current.reset(); current=render('20:9'); assert.equal(current.position.x,20,'reset restores the new left-hand default');
const panel=moduleValue.exports.defaultSupportPosition('20:9',{width:374,height:640},{x:0,y:0,width:390,height:668});
assert.equal(panel.x,8); assert.equal(panel.y,8,'small-screen panel stays within the viewport');
console.log('PASS pointer drag/click threshold, keyboard move, virtual viewport clamp, reset and tenant/user preference scope');
const entry=fs.readFileSync(path.join(__dirname,'../src/index.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const launcher=fs.readFileSync(path.join(__dirname,'../src/components/InternalSupport/index.js'),'utf8');
assert(entry.includes('import("./App")'));
assert(!entry.includes('import App from'));
assert(!html.includes('TOTAL_DURATION'));
assert(!html.includes('mic-recorder-to-mp3@'));
assert(launcher.includes('(open || session)'));
assert(launcher.includes('display: open ? "flex" : "none"'));
assert(!launcher.includes('}:${hidden}'));
console.log('PASS isolated widget entry, removal of synthetic timer/blocking recorder, persistent frame on close and route-policy stable key');
