const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const {webcrypto} = require('node:crypto');

function engine() {
  const context = vm.createContext({self:{}, crypto:webcrypto, TextEncoder, console});
  context.importScripts = (...names) => {
    for (const name of names) {
      const filename = path.join(__dirname, '../extension', name);
      vm.runInContext(fs.readFileSync(filename,'utf8'),context,{filename});
    }
  };
  context.importScripts('engine.js');
  return context;
}
const left  = {text:'左', panel:1, sequence:2, bbox_2d:[100,100,200,250]};
const right = {text:'右', panel:1, sequence:1, bbox_2d:[700,110,800,250]};
const below = {text:'下', panel:2, sequence:1, bbox_2d:[750,450,800,500]};
const tile = 'data:image/png;base64,YWJj';
const settings = {provider:'local', privateMode:false, localModel:'vision', sourceLang:'ja', targetLang:'es',
  uiLang:'en', format:'manga', direction:'rtl', reviewQuality:true};

test('Ollama: OCR, first draft, review, language-independent order, original positions, cache separation', async () => {
  const e = engine();
  e.request = async () => ({models:[{name:'vision'}]});
  let ocrCalls = 0;
  e.localChat = async (config, messages, schema) => {
    const text = messages.map(m=>m.content).join('\n');
    const direction = config.direction === 'rtl' ? 'right to left' : 'left to right';
    assert.ok(text.includes(direction));
    if (schema.properties.scene) {
      ocrCalls++;
      const raw = [below,left,right].map(b=>({...b}));
      if (config.direction==='ltr') { raw[1].sequence=1; raw[2].sequence=2; }
      return JSON.stringify({blocks:raw,scene:'Three captions.'});
    }
    const input = JSON.parse(messages.at(-1).content.split('\n').at(-1));
    assert.equal(input.length,3);
    return JSON.stringify({translations:input.map(u=>({id:u.id,translation:'Block '+u.original.charCodeAt(0)})).reverse()});
  };
  for (const [config, expected] of [
    [settings,[right,left,below]],
    [{...settings,targetLang:'en'},[right,left,below]],
    [{...settings,direction:'ltr'},[left,right,below]],
    [{...settings,format:'manhua'},[right,left,below]]
  ]) {
    const result=await e.translate(config,tile,[]);
    assert.deepEqual(Array.from(result.blocks,b=>[b.original,b.x,b.y,b.trace.review]),
      expected.map(b=>[b.text,...b.bbox_2d.slice(0,2),'applied']));
  }
  assert.equal(ocrCalls,3);
});
test('Legacy settings, ambiguous sequence and missing coordinates', () => {
  const e=engine();
  assert.match(e.readingGuide(),/Infer the publication/);
  assert.match(e.readingGuide('webcomic','vertical'),/top to bottom/);
  assert.match(e.readingGuide('manhua','default'),/editions vary/);
  for (const blocks of [[left,{...right,sequence:2}],[{text:'solo'}]]) {
    assert.equal(e.applyReadingOrder(blocks),blocks);
  }
  assert.equal(e.normalize(JSON.stringify({blocks:[{text:'位置'}]})).blocks[0].w,0);
});
test('Gemini: reading preferences reach vision request, sorted results keep geometry',async()=>{
  const e=engine();
  e.gemini=async(config,parts)=>{
    assert.match(parts[0].text,/scrolling webcomic/);
    assert.match(parts[0].text,/top to bottom/);
    assert.equal(parts[1].inlineData.data,'YWJj');
    return JSON.stringify({blocks:[{...below,text:'Third'},{...left,text:'Second'},{...right,text:'First'}]});
  };
  const r=await e.translate({...settings,provider:'gemini',format:'webcomic',direction:'vertical'},tile,[]);
  assert.deepEqual(Array.from(r.blocks,b=>[b.text,b.x]),[['First',700],['Second',100],['Third',750]]);
});
test('Adjacent speech, a caption and a reply keep separate IDs and anchors through both translation passes',async()=>{
  const e=engine(), reads=[];
  e.request=async()=>({models:[{name:'vision'}]});
  const input=[
    {...right,text:'ほら',kind:'speech'}, {...left,text:'持ってみて',kind:'speech',continues_previous:true},
    {panel:1,sequence:3,bbox_2d:[250,310,590,375],text:'春の日',kind:'caption',continues_previous:true},
    {...below,text:'本当に？',kind:'speech'}
  ];
  const translations=['Mira,','prueba a sostenerlo.','Un día de primavera','¿En serio?'];
  e.localChat=async (_c,m,schema)=>{
    if (schema.properties.scene) return JSON.stringify({blocks:input,scene:'A person holds a parcel.'});
    const items=JSON.parse(m.at(-1).content.split('\n').at(-1));reads.push(items);
    return JSON.stringify({translations:items.map(({id})=>({id,translation:translations[id]})).reverse()});
  };
  const result=await e.translate(settings,tile,[]);
  for (const items of reads) {
    assert.deepEqual(items.map(b=>b.original),input.map(b=>b.text));
    assert.equal(items[1].continues_previous,true);
    assert.equal(items[2].kind,'caption');
  }
  assert.equal(reads.length,2);
  assert.deepEqual(Array.from(result.blocks,b=>[b.text,b.x,b.trace.source]),
    input.map((b,i)=>[translations[i],b.bbox_2d[0],b.text]));
});
test('A panel-sized OCR reading is split after one visual retry and only the corrected reading is cached',async()=>{
  const e=engine(), pair={from:'ja',source:'Japanese'};
  const caption={panel:1,sequence:3,text:'春の日',bbox_2d:[250,310,590,375],kind:'caption'};
  const merged={panel:1,sequence:1,text:right.text+left.text+caption.text,bbox_2d:[45,70,950,430]};
  const replies=[[merged,below],[right,left,caption,below]];
  let calls=0;
  e.localChat=async()=>JSON.stringify({blocks:replies[calls++],scene:'page'});
  const r=await e.recognizeText(settings,'test-image',pair);
  assert.deepEqual(Array.from(r.blocks,b=>b.x),[700,100,250,750]);
  await e.recognizeText(settings,'test-image',pair);
  assert.equal(calls,2);
});
test('An incomplete visual retry retains all first-pass text, leaves doubtful bounds unplaced, and is not cached',async()=>{
  const e=engine(), pair={from:'ja',source:'Japanese'};
  const bad={...right,bbox_2d:[100,100,850,510]};
  let calls=0;
  e.localChat=async()=>JSON.stringify({blocks:++calls%2 ? [bad,below] : [below]});
  const r=await e.recognizeText(settings,'test-image',pair);
  assert.deepEqual(Array.from(r.blocks,b=>[b.text,b.w]),[[right.text,0],[below.text,50]]);
  assert.equal(calls,2);
  assert.equal(vm.runInContext('ocrCache.size',e),0);
});
test('Overlapping OCR boxes receive at most one retry, including in private mode',async()=>{
  const e=engine();
  let calls=0;
  e.localChat=async()=>{
    if (++calls===2) throw Error('layout read failed');
    return JSON.stringify({blocks:[right,{...left,bbox_2d:[700,110,790,248]}]});
  };
  const r=await e.recognizeText({...settings,privateMode:true},'test-image',{from:'ja',source:'Japanese'});
  assert.equal(calls,2);
  assert.deepEqual(Array.from(r.blocks,b=>[b.text,b.w]),[[right.text,0],[left.text,0]]);
  assert.equal(vm.runInContext('ocrCache.size',e),0);
});
test('Private OCR is ephemeral, hides drafts and refuses remote aliases before uploading an image', async () => {
  const e=engine();
  const config={...settings, privateMode:true, reviewQuality:false};
  const names={models:[{name:'vision'}]};
  let metadata={model_info:{'general.architecture':'qwen3vl'}}, reads=0;
  e.request=async url=>url.endsWith('/tags') ? names : metadata;
  e.localChat=async (_c,_m,schema)=>{
    if (schema.properties.scene) { reads++; return JSON.stringify({scene:'Private scene',blocks:[right]}); }
    return JSON.stringify({translations:[{id:0,translation:'Aquí'}]});
  };
  for(let i=0;i<2;i++) {
    const result=await e.translate(config,tile,[]);
    assert.equal(result.blocks[0].trace,undefined);
    assert.equal(result.blocks[0].text,'Aquí');
  }
  assert.equal(reads,2);
  assert.equal(vm.runInContext('ocrCache.size',e),0);
  for (const info of [{remote_host:'https://example.org'}, {remote_model:'remote'}, {}]) {
    metadata=info;
    await assert.rejects(e.translate(config,tile,[]),/confirmar/);
    assert.equal(reads,2);
  }
  await assert.rejects(e.translate({...config,provider:'gemini'},tile,[]),/privado/);
});
test('Network calls accept fixed endpoints only and never follow redirects or send cookies',async()=>{
  const e=engine(); e.AbortSignal=AbortSignal; let calls=0;
  e.fetch=async(u,options)=>{
    calls++;
    assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');assert.equal(options.referrerPolicy,'no-referrer');
    return {ok:true,json:async()=>({models:[]})};
  };
  await e.models();
  await assert.rejects(e.request('http://127.0.0.1:11434/anything',{},'local'),/inválida/);
  await assert.rejects(e.request('https://example.org',{},'local'),/inválida/);
  assert.equal(calls,1);
});

test('Clear side-by-side speech follows the selected direction without moving a caption or an anchor',()=>{
  const e=engine();
  const sample=[
    {text:'A',kind:'speech',panel:1,sequence:1,x:20,y:10,w:50,h:100},
    {text:'B',kind:'speech',panel:1,sequence:2,x:400,y:35,w:50,h:90,continuesPrevious:true},
    {text:'C',kind:'caption',panel:1,sequence:3,x:250,y:35,w:40,h:80},
    {text:'D',kind:'speech',panel:2,sequence:1,x:700,y:500,w:55,h:50}
  ];
  const sorted=e.applyReadingOrder(sample,{format:'manga',direction:'default'});
  assert.deepEqual(Array.from(sorted,b=>[b.text,b.x,b.sequence]),[['B',400,1],['A',20,2],['C',250,3],['D',700,1]]);
  assert.equal(sorted[0].continuesPrevious,false);
  assert.deepEqual(Array.from(e.applyReadingOrder(sample,{direction:'ltr'}),b=>b.text),['A','B','C','D']);
});

test('Ollama mode controls the number of passes and keeps source and translation together after sorting',async()=>{
  for (const [translationMode,expected] of [['fast',1],['balanced',2],['quality',3]]) {
    const e=engine();
    e.request=async()=>({models:[{name:'vision'}]});
    let calls=0;
    e.localChat=async(_c,m,schema)=>{
      calls++;
      if (schema.properties.blocks) {
        return JSON.stringify({blocks:[{...left,translation:'Izquierda'},{...right,translation:'Derecha'}]});
      }
      return JSON.stringify({translations:[{id:0,translation:'Derecha'},{id:1,translation:'Izquierda'}]});
    };
    const result=await e.translate({...settings,translationMode},tile,[]);
    assert.equal(calls,expected);
    assert.deepEqual(Array.from(result.blocks,b=>[b.original,b.text]),[['右','Derecha'],['左','Izquierda']]);
  }
});
test('Invalid fast output switches to a separate OCR and translation without a review',async()=>{
  const e=engine();
  e.request=async()=>({models:[{name:'vision'}]});
  let calls=0;
  e.localChat=async()=>{
    calls++;
    if (calls===1) return JSON.stringify({blocks:[{...right,translation:'右'}]});
    if (calls===2) return JSON.stringify({blocks:[right]});
    return JSON.stringify({translations:[{id:0,translation:'Derecha'}]});
  };
  const result=await e.translate({...settings,translationMode:'fast'},tile,[]);
  assert.equal(calls,3);
  assert.equal(result.blocks[0].text,'Derecha');
});

test('Stream metrics use final counters and only memory of the active model', async()=>{
  const e=engine(),calls=[];
  Object.assign(e,{TextDecoder,AbortSignal});
  e.fetch=async(url,init)=>{
    calls.push(url);
    if(url.endsWith('/ps')) return Response.json({models:[
      {name:'other',size:500,size_vram:10},
      {name:'vision:latest',size:400,size_vram:300}
    ]});
    assert.equal(init.onFirstToken,undefined);
    return new Response([
      {message:{content:'a'}},{message:{content:'b'}},
      {done:true,load_duration:42000000,eval_count:20,eval_duration:500000000}
    ].map(v=>JSON.stringify(v)).join('\n'));
  };
  const metrics={model:'vision',tokens:0,seconds:0,phases:{}};
  for(const stage of ['ocr','check','translate','review']) {
    assert.equal(await e.localChat({...settings,metrics},[],{},200,false,stage),'ab');
  }
  assert.equal(metrics.load,168);
  assert.equal(metrics.tokens/metrics.seconds,40);
  assert.equal(metrics.memory.vram,300);
  assert.equal(metrics.memory.size,400);
  assert.equal(calls.filter(x=>x.endsWith('/ps')).length,1);
  assert.deepEqual(Object.keys(metrics.phases),['ocr','check','translate','review']);
  assert.ok(!JSON.stringify(metrics).includes('other'));
});
test('No invented performance data on missing fields or offline memory API',async()=>{
  const e=engine(),metrics={model:'vision',tokens:0,seconds:0,phases:{}};
  e.request=async()=>{throw Error('unavailable')};
  await e.sampleMemory(metrics);
  e.measure(metrics,{load_duration:-1,eval_duration:0,eval_count:20});
  assert.equal(metrics.load,undefined);
  assert.equal(metrics.memory,undefined);
  assert.equal(metrics.seconds,0);
});
