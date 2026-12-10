const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const tick = () => new Promise(resolve => setImmediate(resolve));

// Exercise the injected page entry point; only the browser APIs, pixels and worker reply are simulated.
function reader() {
  function node() {
    return {style:{},children:[],isConnected:false,
      append(...nodes){ for (const n of nodes) {n.isConnected=true;this.children.push(n);} },
      replaceChildren(){this.children=[];}, remove(){this.isConnected=false;},
      attachShadow(){return this.shadow=node();},
      getContext(){return {drawImage(){}};}, toDataURL(){return 'data:image/png;base64,YWJj';}};
  }
  const img={naturalWidth:300,naturalHeight:300,isConnected:true,currentSrc:'page1.png',
    getAttribute(){return '';},decode:async()=>{},getBoundingClientRect:()=>({left:0,top:0,right:300,bottom:300,width:300,height:300})};
  const document={body:node(),documentElement:node(),createElement:node,images:[img]};
  const location={href:'https://example.org/chapter/1'};
  const windowEvents={}, navEvents={}, callbacks={}, ports=[], sent=[];
  const listener=()=>({addListener(fn){this.fire=fn;}});
  const runtime={onMessage:listener(),sendMessage:async m=>{sent.push(m);return {ok:true};},
    connect(){const port={onMessage:listener(),onDisconnect:listener(),postMessage(m){this.input=m;},
      disconnect(){this.closed=true;}};ports.push(port);return port;}};
  const window={navigation:{addEventListener:(k,f)=>{navEvents[k]=f;}},
    addEventListener:(k,f)=>{windowEvents[k]=f;}};
  const ctx=vm.createContext({document,window,location,chrome:{runtime},innerWidth:640,innerHeight:480,
    scrollX:0,scrollY:0,fitText:(_lang,text)=>text,setTimeout:()=>1,clearTimeout(){},setInterval(fn){callbacks.poll=fn;},
    MutationObserver:class {constructor(fn){callbacks.mutate=fn;} observe(){} }});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/page.js'),'utf8'),ctx);
  async function start() {
    runtime.onMessage.fire({type:'start',auto:true,uiLang:'es',privateMode:true});
    await tick();
    assert.equal(ports.at(-1).input.image,'data:image/png;base64,YWJj');
    assert.ok(sent.every(m=>m.type==='preparePrivate' && !m.image));
    return ports.at(-1);
  }
  return {document,start,ports,navigate(){location.href+='#next';navEvents.currententrychange();},
    replace(){img.currentSrc+='-new';callbacks.mutate();},hide(){windowEvents.pagehide();},
    clear(){runtime.onMessage.fire({type:'clear'});}};
}
for (const event of ['navigate','replace','hide','clear']) {
  test('Private page cancels pending translation on '+event+' and rejects late replies',async()=>{
    const r=reader(), p=await r.start();
    r[event]();
    assert.equal(p.closed,true);
    p.onMessage.fire({result:{blocks:[{text:'old result'}]}});
    await tick();
    assert.equal(r.document.body.children.some(el=>el.isConnected),false);
    const next=await r.start();
    assert.notEqual(next,p);
    assert.equal(next.input.context.length,0);
    r.clear();
  });
}
test('A translated private page clears its overlay, including the closed shadow contents',async()=>{
  const r=reader(),p=await r.start();
  p.onMessage.fire({result:{targetLabel:'Español',blocks:[{x:0,y:0,w:600,h:500,text:'Nuevo diálogo'}]}});
  await tick();
  assert.equal(p.closed,true);
  const root=r.document.body.children.find(el=>el.shadow);
  assert.ok(root?.isConnected);
  assert.ok(root.shadow.children.length);
  r.navigate();
  assert.equal(root.isConnected,false);
  assert.equal(root.shadow.children.length,0);
});
