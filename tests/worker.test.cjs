const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const src = name => fs.readFileSync(path.join(__dirname,'../extension',name),'utf8');
const tile = 'data:image/png;base64,YWJj';
const page = {id:'test',frameId:0,documentId:'document',url:'https://example.org/read',tab:{id:4,windowId:9}};
const popup = {id:'test',url:'chrome-extension://test/popup.html'};
const sw = {id:'test',url:'chrome-extension://test/background.js'};
const runtimeBase = () => ({id:'test', getURL:p=>'chrome-extension://test/'+p});
function listener() { return {addListener(fn){this.fire=fn;}}; }
function load(files, globals) {
  const ctx = vm.createContext(globals);
  ctx.importScripts = (...names) => names.forEach(n=>vm.runInContext(src(n),ctx,{filename:n}));
  ctx.importScripts(...files);
  return ctx;
}
function background(saved = {}) {
  const injected=[],delivered=[],menus=[],icons=[],titles=[];
  let keyReads = 0;
  const runtime={...runtimeBase(),onInstalled:listener(),onStartup:listener(),onMessage:listener(),
    getContexts:async()=>[],sendMessage:async m=>{delivered.push(m);return {ok:true};}};
  const chrome={runtime,action:{setIcon:async({path})=>icons.push(path),setTitle:async({title})=>titles.push(title)},contextMenus:{onClicked:listener(),removeAll:fn=>fn(),
    create:m=>menus.push(m),update:(id,m)=>menus.push(m)},
    scripting:{executeScript:async m=>{injected.push(m);return [{documentId:'document'}];}},
    tabs:{query:async()=>[{id:4}],sendMessage:async(id,m)=>delivered.push(m),captureVisibleTab:async()=>tile},
    storage:{local:{setAccessLevel:async()=>{},get:async()=>saved},session:{get:async()=>{keyReads++;return {geminiKey:'test-only'};}},onChanged:listener()},
    offscreen:{createDocument:async()=>{}}};
  const ctx=load(['background.js'],{chrome,crypto:require('node:crypto').webcrypto,console});
  return {ctx,chrome,injected,delivered,menus,icons,titles,keyReads:()=>keyReads};
}
test('Menu, popup, capture and ordinary job routing retain saved preferences',async()=>{
  const {ctx,chrome,injected,delivered,menus}=background({uiLang:'en',format:'manhua',direction:'ltr',privateMode:false});
  await chrome.runtime.onInstalled.fire();
  assert.equal(menus[0].title,'Translate full image');
  chrome.storage.onChanged.fire({uiLang:{newValue:'es'}},'local');
  assert.equal(menus.at(-1).title,'Traducir imagen completa');
  await ctx.handle({type:'startTab',auto:true},popup);
  assert.deepEqual(Array.from(injected[0].files),['ui.js','page.js']);
  assert.equal(delivered[0].uiLang,'en');
  assert.equal(delivered[0].auto,true);
  const {id}=await ctx.handle({type:'job',op:'translate',image:tile},page);
  assert.equal(delivered.at(-1).id,id);
  assert.equal(delivered.at(-1).config.direction,'ltr');
  assert.equal(delivered.at(-1).owner,'4:document');
  assert.equal((await ctx.handle({type:'capture'},page)).data,tile);
  await assert.rejects(ctx.handle({type:'capture'},{...page,tab:{id:3,windowId:9}}),/lectura/);
  await ctx.handle({type:'clearTab'},popup);
  assert.equal(delivered.at(-1).type,'clear');
});
test('The toolbar uses the saved privacy setting, including the private default, and a localized title',async()=>{
  const saved={};
  const {chrome,icons,titles}=background(saved);
  await chrome.runtime.onInstalled.fire();
  assert.equal(icons.at(-1)[16],'icons/private-16.png');
  assert.equal(titles.at(-1),'Free Image Translator · Modo privado');

  Object.assign(saved,{privateMode:false,uiLang:'en'});
  await chrome.storage.onChanged.fire({privateMode:{oldValue:true,newValue:false},uiLang:{newValue:'en'}},'local');
  assert.equal(icons.at(-1)[32],'icons/standard-32.png');
  assert.equal(titles.at(-1),'Free Image Translator · Standard mode');
  await chrome.runtime.onStartup.fire();
  assert.equal(icons.at(-1)[16],'icons/standard-16.png');

  saved.privateMode=true;
  await chrome.storage.onChanged.fire({privateMode:{oldValue:false,newValue:true}},'local');
  assert.equal(icons.at(-1)[24],'icons/private-24.png');
  assert.equal(titles.at(-1),'Free Image Translator · Private mode');
});
test('The two icon sets contain transparent PNGs in the declared sizes',()=>{
  const manifest=JSON.parse(src('manifest.json'));
  for (const mode of ['standard','private']) {
    for (const size of [16,24,32,48,128]) {
      const file='icons/'+mode+'-'+size+'.png';
      const bytes=fs.readFileSync(path.join(__dirname,'../extension',file));
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      assert.equal(bytes.readUInt32BE(16),size);
      assert.equal(bytes.readUInt32BE(20),size);
      assert.equal(bytes[25],6);
      if (mode==='standard') {
        assert.equal(manifest.icons[size],file);
        if (size<=48) assert.equal(manifest.action.default_icon[size],file);
      }
    }
  }
});
test('Private is the migration default even with saved Gemini, and controls verify their caller',async()=>{
  const {ctx,delivered,keyReads}=background({provider:'gemini'});
  const c=await ctx.handle({type:'privateConfig'},{id:'test',url:'chrome-extension://test/offscreen.html'});
  assert.equal(c.privateMode,true);
  assert.equal(c.provider,'local');
  assert.equal(c.geminiKey,undefined);
  assert.equal(keyReads(),0);
  await assert.rejects(ctx.handle({type:'job',op:'translate',image:tile},page),/privado/);
  for(const [message,sender] of [[{type:'privateConfig'},page],[{type:'startTab'},page],
    [{type:'capture'},{...page,frameId:12}],[{type:'preparePrivate'},{...page,id:'other'}],
    [{type:'capture'},popup],[{type:'job',op:'test'},page]])
    await assert.rejects(ctx.handle(message,sender),/inválida/);
  assert.equal(delivered.length,0);
});
function offscreen(getConfig=async()=>({provider:'local',privateMode:true})) {
  const workers=[];
  class Worker {constructor(){workers.push(this);} postMessage(m){this.message=m;} terminate(){this.closed=true;}}
  const runtime={...runtimeBase(),onMessage:listener(),onConnect:listener(),sendMessage:getConfig};
  load(['privacy.js','offscreen.js'],{Worker,chrome:{runtime},Date});
  const rpc=(type,id,owner='A',sender=sw)=>{
    let result;runtime.onMessage.fire({target:'offscreen',type,id,owner,op:'test',config:{privateMode:true}},sender,r=>{result=r;});
    return result;
  };
  function connect(sender=page) {
    const p={name:'fit-private',sender,onDisconnect:listener(),onMessage:listener(),
      disconnect(){this.closed=true;},postMessage(m){this.reply=m;}};
    runtime.onConnect.fire(p);
    return p;
  }
  return {rpc,workers,connect};
}
test('Ordinary jobs reject direct page messages, isolate polling and recover from a worker error',()=>{
  const {rpc,workers}=offscreen();
  assert.equal(rpc('submit','a','A',page),undefined);
  assert.equal(rpc('submit','a').ok,true);
  assert.equal(rpc('poll','a','B').error.includes('perdió'),true);
  assert.equal(rpc('poll','a').done,false);
  workers[0].onerror({message:'ignored'});
  assert.match(rpc('poll','a').error,/motor/);
  assert.equal(workers[0].closed,true);
  rpc('submit','b');workers[1].onmessage({data:{id:'b',result:'ok'}});
  assert.equal(rpc('poll','b').result,'ok');
});
test('Leaving one private document terminates only its worker and ignores late output',async()=>{
  const {connect,workers,rpc}=offscreen();
  const a=connect(), b=connect({...page,tab:{id:5}});
  await a.onMessage.fire({image:tile,config:{provider:'gemini'},url:'https://example.org/'});
  await b.onMessage.fire({image:tile});
  assert.equal(workers[0].message.config.provider,'local');
  assert.equal(workers[0].message.url,undefined);
  a.onDisconnect.fire();
  assert.equal(workers[0].closed,true);
  assert.ok(!workers[1].closed);
  workers[0].onmessage({data:{result:'late'}});
  assert.equal(a.reply,undefined);
  workers[1].onmessage({data:{result:'translated'}});
  assert.equal(b.reply.result,'translated');
  assert.equal(workers[1].closed,true);
  rpc('purge');
  assert.equal(b.closed,true);
});
test('Private navigation during setup creates no worker; external senders and invalid images are rejected',async()=>{
  let resolve;
  const {connect,workers}=offscreen(()=>new Promise(r=>{resolve=r;}));
  const p=connect(), pending=p.onMessage.fire({image:tile});
  p.onDisconnect.fire();
  resolve({privateMode:true,provider:'local'});
  await pending;
  assert.equal(workers.length,0);
  assert.equal(connect({...page,id:'unknown'}).closed,true);
  const bad=connect();
  await bad.onMessage.fire({image:'https://example.org/file'});
  assert.match(bad.reply.error,/Captura/);
  assert.equal(workers.length,0);
});
test('Private section hint can never supply its own model or memory duration',async()=>{
  const {connect,workers}=offscreen();
  for(const value of [true,false,undefined,'10m']) {
    const p=connect();
    await p.onMessage.fire({image:tile,moreTiles:value,config:{localModel:'user',keep_alive:'10m'}});
    const config=workers.at(-1).message.config;
    assert.equal(config.moreTiles,value===true);
    assert.equal(config.localModel,undefined);
    assert.equal(config.keep_alive,undefined);
    p.onDisconnect.fire();
  }
});
