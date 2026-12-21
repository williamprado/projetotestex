(function () {
  "use strict";
  var script = document.currentScript;
  var channel = script && script.getAttribute("data-channel");
  if (!channel || !/^[a-zA-Z0-9-]{10,100}$/.test(channel)) return;
  var appOrigin = new URL(script.src).origin;
  var instances = window.__waSupportWidgets || (window.__waSupportWidgets = {});
  var instanceKey = appOrigin + ":" + channel;
  if (instances[instanceKey]) return;
  instances[instanceKey] = true;
  var host = document.createElement("div");
  var shadow = host.attachShadow({ mode: "closed" });
  var style = document.createElement("style");
  style.textContent =
    ".launcher{position:fixed;right:20px;bottom:20px;border:0;border-radius:28px;padding:16px 22px;background:#065183;color:white;font:600 15px Arial;cursor:pointer;z-index:2147483646}iframe{position:fixed;right:20px;bottom:82px;width:370px;height:min(590px,calc(100dvh - 110px));border:1px solid #dbe4ee;border-radius:16px;background:white;box-shadow:0 10px 40px #0003;z-index:2147483647}iframe[hidden],.toolbar[hidden]{display:none}.toolbar{position:fixed;z-index:2147483647;box-sizing:border-box;height:44px;display:flex;align-items:center;gap:8px;padding:6px 12px;background:#f1f5f9;color:#17283b;font:12px Arial;touch-action:none;cursor:move;border-radius:16px 16px 0 0}.toolbar span{flex:1}.toolbar button{border:0;background:transparent;cursor:pointer;padding:8px}.launcher{touch-action:none}.launcher:focus-visible,.toolbar:focus-visible,.toolbar button:focus-visible{outline:3px solid #2563eb}@media(max-width:430px){iframe{right:8px;bottom:80px;width:calc(100vw - 16px)}}";
  var button = document.createElement("button");
  button.type = "button";
  button.className = "launcher";
  button.textContent = "Suporte";
  button.setAttribute("aria-expanded", "false");
  function applyTheme(accent) {
    if (typeof accent !== "string" || !/^#[0-9a-f]{6}$/i.test(accent)) return;
    var rgb = [1, 3, 5].map(function (i) { var c = parseInt(accent.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    var luminance = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    button.style.backgroundColor = accent;
    button.style.color = luminance > 0.179 ? "#000000" : "#ffffff";
  }
  var initialAccent = script.getAttribute("data-accent-color");
  applyTheme(typeof initialAccent === "string" && /^#[0-9a-f]{6}$/i.test(initialAccent) ? initialAccent : "#0f766e");
  var frame = document.createElement("iframe");
  frame.title = "Atendimento de suporte";
  frame.hidden = true;
  frame.referrerPolicy = "origin";
  var frameSource =
    appOrigin +
    "/support-widget/" +
    encodeURIComponent(channel) +
    "?origin=" +
    encodeURIComponent(window.location.origin);
  var toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  toolbar.hidden = true;
  toolbar.tabIndex = 0;
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Mover suporte com as setas");
  var label = document.createElement("span"); label.textContent = "Suporte · arraste para mover";
  var reset = document.createElement("button"); reset.type = "button"; reset.textContent = "↺"; reset.setAttribute("aria-label", "Restaurar posição");
  var close = document.createElement("button"); close.type = "button"; close.textContent = "−"; close.setAttribute("aria-label", "Minimizar suporte");
  toolbar.append(label, reset, close);
  var key = "wa-support-position:embed:" + appOrigin + ":" + channel;
  var positions = {};
  try { positions = JSON.parse(localStorage.getItem(key)) || {}; } catch (_) {}
  if (typeof positions !== "object" || Array.isArray(positions)) positions = {};
  function viewport() { var v=window.visualViewport; return {x:v && v.offsetLeft || 0,y:v && v.offsetTop || 0,w:v && v.width || window.innerWidth || 1024,h:v && v.height || window.innerHeight || 768}; }
  function size(name) { var v=viewport(); return name === "button" ? {w:Math.max(1,Math.min(120,v.w-16)),h:Math.max(1,Math.min(48,v.h-16))} : {w:Math.max(1,Math.min(400,v.w-16)),h:Math.max(1,Math.min(640,v.h-24))}; }
  function layout() {
    var v=viewport();
    ["button","panel"].forEach(function(name) {
      var d=size(name), p=positions[name];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) p={x:v.x+v.w-d.w-20,y:v.y+v.h-d.h-88};
      p={x:Math.max(v.x+8,Math.min(p.x,v.x+v.w-d.w-8)),y:Math.max(v.y+8,Math.min(p.y,v.y+v.h-d.h-8))}; positions[name]=p;
      var el=name==="button"?button:toolbar;
      el.style.left=p.x+"px";el.style.top=p.y+"px";el.style.right="auto";el.style.bottom="auto";el.style.width=d.w+"px";
      if (name==="panel") {frame.style.left=p.x+"px";frame.style.top=(p.y+44)+"px";frame.style.right="auto";frame.style.bottom="auto";frame.style.width=d.w+"px";frame.style.height=Math.max(1,d.h-44)+"px";}
    });
  }
  function save() {try {localStorage.setItem(key,JSON.stringify(positions));}catch(_) {}}
  var moved=false;
  function draggable(el,name) {
    var drag=null;
    el.onpointerdown=function(e) {if(e.button!==0 || e.target.tagName==="BUTTON" && e.target!==button)return; moved=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY,p:positions[name]};el.setPointerCapture(e.pointerId);};
    el.onpointermove=function(e) {if(!drag || drag.id!==e.pointerId)return;var dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>6)moved=true;if(moved){positions[name]={x:drag.p.x+dx,y:drag.p.y+dy};layout();save();}};
    el.onpointerup=function(){drag=null;}; el.onpointercancel=function(){drag=null;moved=false;};
    el.onkeydown=function(e){var directions={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]},d=directions[e.key];if(!d || e.target!==el)return;e.preventDefault();positions[name]={x:positions[name].x+d[0],y:positions[name].y+d[1]};layout();save();};
  }
  draggable(button,"button");draggable(toolbar,"panel");
  function visibility(open) {if(open && !frame.src) frame.src=frameSource;frame.hidden=!open;toolbar.hidden=!open;button.style.visibility=open?"hidden":"visible";button.setAttribute("aria-expanded",String(open));}
  button.onclick=function(){if(moved){moved=false;return;} visibility(frame.hidden);};
  close.onclick=function(){visibility(false);};
  reset.onclick=function(){positions={};try{localStorage.removeItem(key);}catch(_){}layout();};
  layout();window.addEventListener("resize",layout);
  if(window.visualViewport){window.visualViewport.addEventListener("resize",layout);window.visualViewport.addEventListener("scroll",layout);}
  window.addEventListener("message", function (event) {
    if (event.source === frame.contentWindow && event.origin === appOrigin && event.data && event.data.type === "wa-support-theme") {
      applyTheme(event.data.accentColor);
    }
    if (
      event.source === frame.contentWindow &&
      event.origin === appOrigin &&
      event.data &&
      event.data.type === "wa-support-close"
    ) {
      visibility(false);
    }
  });
  shadow.append(style, button, frame, toolbar);
  (document.body || document.documentElement).appendChild(host);
})();
