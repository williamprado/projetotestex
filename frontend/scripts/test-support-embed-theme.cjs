const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const source = fs.readFileSync(path.join(__dirname, "../public/support-widget.js"), "utf8");
function boot(color) {
  const events = {}, elements = [];
  const attrs = { "data-channel": "a".repeat(64), "data-accent-color": color };
  const element = tag => {
    const node = { tagName: tag.toUpperCase(), style: {}, attributes: {}, children: [],
      append(...nodes) { this.children.push(...nodes); }, appendChild(node) { this.children.push(node); },
      setAttribute(k,v) { this.attributes[k]=v; }, attachShadow() { this.shadow=element("shadow"); return this.shadow; },
      setPointerCapture() {} };
    if(tag === "iframe") node.contentWindow = {};
    elements.push(node); return node;
  };
  const script = { src:"https://app.example/support-widget.js", getAttribute:key=>attrs[key] };
  const window = { location:{origin:"https://site.example"}, innerWidth:1024,innerHeight:768,
    addEventListener:(name,fn)=>events[name]=fn };
  vm.runInNewContext(source, { document:{ currentScript:script,createElement:element,body:element("body") },
    window, URL, localStorage:{getItem:()=>null,setItem(){},removeItem(){}}, Number, Math });
  return {button:elements.find(n=>n.className==="launcher"),frame:elements.find(n=>n.tagName==="IFRAME"),
    message:data=>events.message(data)};
}
const app=boot("#16a5a5");
assert.equal(app.button.style.backgroundColor,"#16a5a5","snippet theme applies before opening");
assert.equal(app.frame.src,undefined,"theme must not eagerly load iframe");
app.message({origin:"https://evil.example",source:app.frame.contentWindow,data:{type:"wa-support-theme",accentColor:"#ffffff"}});
assert.equal(app.button.style.backgroundColor,"#16a5a5");
app.message({origin:"https://app.example",source:{},data:{type:"wa-support-theme",accentColor:"#ffffff"}});
assert.equal(app.button.style.backgroundColor,"#16a5a5");
app.message({origin:"https://app.example",source:app.frame.contentWindow,data:{type:"wa-support-theme",accentColor:"#ffffff"}});
assert.equal(app.button.style.backgroundColor,"#ffffff");assert.equal(app.button.style.color,"#000000");
app.message({origin:"https://app.example",source:app.frame.contentWindow,data:{type:"wa-support-theme",accentColor:"url(javascript:bad)"}});
assert.equal(app.button.style.backgroundColor,"#ffffff","reject non-hex colors");
assert.equal(boot('" onload="bad').button.style.backgroundColor,"#0f766e","invalid attribute uses the safe default");
console.log("PASS embed theme: initial snippet color, lazy iframe, trusted source/origin, invalid colors and contrast");
