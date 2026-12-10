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
test('Three linked bubbles share an utterance; replies and panel boundaries start a new one',()=>{
  const e=engine();
  const inputs=['Ven,','mira','esto','Vale','Aquí'].map((text,i)=>({
    text,panel:i<4?1:2,sequence:i<4?i+1:1,continuesPrevious:i!==3,x:i*10,y:0,w:10,h:10
  }));
  const units=e.translationUnits(inputs,{from:'es',to:'en'});
  assert.deepEqual(Array.from(units,u=>u.text),['Ven, mira esto','Vale','Aquí']);
  const positions=e.placeTranslations([{...units[0],text:'Come, look at this.',original:units[0].text}]);
  assert.deepEqual(Array.from(positions,b=>b.x),[0,10,20]);
  assert.equal(positions.map(b=>b.text).join(' '),'Come, look at this.');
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
