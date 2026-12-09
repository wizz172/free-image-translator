const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const src = name => fs.readFileSync(path.join(__dirname,'../extension',name),'utf8');
function listener() { return {addListener(fn){this.fire=fn;}}; }

test('Menu, popup, capture and offscreen routing with saved English settings', async()=>{
  const injected=[], delivered=[], menus=[];
  const runtime={onInstalled:listener(),onMessage:listener(),getURL:p=>'chrome-extension://test/'+p,
    getContexts:async()=>[], sendMessage:async m=>{delivered.push(m);return {ok:true};}};
  const chrome={runtime,contextMenus:{onClicked:listener(),removeAll:fn=>fn(),
    create:m=>menus.push(m), update:(id,m)=>menus.push(m)},
    scripting:{executeScript:async m=>injected.push(m)},
    tabs:{query:async()=>[{id:4}], sendMessage:async(id,m)=>delivered.push(m),captureVisibleTab:async()=>'data:image/png;base64,ABC'},
    storage:{local:{get:async()=>({uiLang:'en',format:'manhua',direction:'ltr'})},session:{get:async()=>({})},onChanged:listener()},
    offscreen:{createDocument:async()=>{}}};
  const ctx=vm.createContext({chrome,crypto:require('node:crypto').webcrypto,console});
  ctx.importScripts=(...names)=>names.forEach(n=>vm.runInContext(src(n),ctx));
  ctx.importScripts('background.js');
  await runtime.onInstalled.fire();
  assert.equal(menus[0].title,'Translate full image');
  chrome.storage.onChanged.fire({uiLang:{newValue:'es'}},'local');
  assert.equal(menus.at(-1).title,'Traducir imagen completa');
  await ctx.handle({type:'startTab',auto:true},{});
  assert.deepEqual(Array.from(injected[0].files),['ui.js','page.js']);
  assert.equal(delivered[0].uiLang,'en');
  assert.equal(delivered[0].auto,true);
  const {id}=await ctx.handle({type:'job',op:'translate',image:'IMG'},{tab:{id:4}});
  const posted=delivered.at(-1);
  assert.equal(posted.id,id);
  assert.equal(posted.config.provider,'local');
  assert.equal(posted.config.direction,'ltr');
  assert.equal(posted.config.format,'manhua');
  assert.equal((await ctx.handle({type:'capture'},{tab:{id:4,windowId:9}})).data,'data:image/png;base64,ABC');
  await assert.rejects(ctx.handle({type:'capture'},{tab:{id:3,windowId:9}}),/lectura/);
  await ctx.handle({type:'clearTab'},{});
  assert.equal(delivered.at(-1).type,'clear');
});
test('Pending jobs report worker failure and the next request starts a fresh worker',()=>{
  const workers=[];
  class Worker {constructor(){workers.push(this);} postMessage(m){this.message=m;} terminate(){this.closed=true;}}
  const onMessage=listener();
  vm.runInNewContext(src('offscreen.js'),{Worker,chrome:{runtime:{onMessage}},Date});
  const rpc=(type,id)=>{let result;onMessage.fire({target:'offscreen',type,id},{},r=>{result=r;});return result;};
  assert.equal(rpc('submit','a').ok,true);
  assert.equal(rpc('poll','a').done,false);
  workers[0].onerror({message:'failure'});
  assert.match(rpc('poll','a').error,/failure/);
  assert.equal(workers[0].closed,true);
  rpc('submit','b');workers[1].onmessage({data:{id:'b',result:'ok'}});
  assert.equal(rpc('poll','b').result,'ok');
});
