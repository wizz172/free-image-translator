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
      get firstElementChild(){return this.children[0];},
      getBoundingClientRect(){return {left:24,top:30,right:84,bottom:50,width:60,height:20};},
      getContext(){return {drawImage(){}};}, toDataURL(){return 'data:image/png;base64,YWJj';}};
  }
  const img={naturalWidth:300,naturalHeight:300,isConnected:true,currentSrc:'page1.png',
    getAttribute(){return '';},decode:async()=>{},getBoundingClientRect:()=>({left:0,top:0,right:300,bottom:300,width:300,height:300})};
  const document={body:node(),documentElement:node(),createElement:node,images:[img]};
  const location={href:'https://example.org/chapter/1'};
  const windowEvents={}, navEvents={}, callbacks={}, ports=[], sent=[];
  const listener=()=>({addListener(fn){this.fire=fn;}});
  const runtime={id:'test',getURL:f=>'chrome-extension://test/'+f,onMessage:listener(),sendMessage:async m=>{sent.push(m);return {ok:true};},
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
  return {document,start,ports,metrics(url='chrome-extension://test/popup.html'){
    let value;
    runtime.onMessage.fire({type:'performance'},{id:'test',url},r=>{value=r;});
    return value;
  },navigate(){location.href+='#next';navEvents.currententrychange();},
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

test('Conflicting labels stay available in Read text without covering the page or stacking status messages',async()=>{
  const r=reader(),p=await r.start();
  const box={x:100,y:100,w:180,h:100};
  p.onMessage.fire({result:{blocks:[{...box,text:'First line'},{...box,text:'Second line'}]}});
  await tick();
  const root=r.document.body.children.find(el=>el.shadow);
  const [layer,controls]=root.shadow.children;
  assert.equal(layer.children.filter(n=>n.isConnected).length,1);
  assert.equal(root.shadow.children.length,2); // The reader is opened explicitly.
  assert.match(controls.children[1].textContent,/1 por colocar/);
  assert.equal(r.document.documentElement.children.filter(n=>n.isConnected).length,1);
  controls.children[1].onclick();
  const panel=root.shadow.children.at(-1);
  assert.equal(panel.children.at(-1).children[0].textContent,'Second line');
  assert.equal(panel.children.at(-1).children.at(-1).textContent,'Colocar');
});

test('Repeated lines in a single tile remain separate reader entries when OCR coordinates coincide',async()=>{
  const r=reader(),p=await r.start();
  const line={text:'Yes.',original:'はい',x:100,y:100,w:180,h:100};
  p.onMessage.fire({result:{blocks:[line,line]}});
  await tick();
  const shadow=r.document.body.children.find(el=>el.shadow).shadow;
  const controls=shadow.children[1];controls.children[1].onclick();
  assert.equal(shadow.children.at(-1).children.length,4); // Close, instructions, two entries.
});

test('A portrait page fits one vision job and keeps the soft lettering inside the original toggle',async()=>{
  const r=reader();
  Object.assign(r.document.images[0],{naturalWidth:800,naturalHeight:1129});
  const port=await r.start();
  port.onMessage.fire({result:{blocks:[{x:100,y:100,w:300,h:300,text:'Una frase breve.'}]}});
  await tick();
  assert.equal(r.ports.length,1);
  const [body,controls]=r.document.body.children.find(el=>el.shadow).shadow.children;
  const line=body.firstElementChild.firstElementChild.firstElementChild;
  assert.equal(line.textContent,'Una frase breve.');
  assert.match(line.style.backgroundColor,/rgba/);
  controls.firstElementChild.onclick();
  assert.equal(body.hidden,true);
  controls.firstElementChild.onclick();
  assert.equal(body.hidden,false);
});
test('Only popup can retrieve anonymous timings, cleared on navigation',async()=>{
  const page=reader(),port=await page.start();
  port.onMessage.fire({result:{blocks:[],metrics:{model:'vision',mode:'agile',phases:{ocr:300},
    tokens:12,seconds:0.5,load:20,text:'dialogue',image:'private pixels'}}});
  await tick();
  assert.equal(page.metrics().report.inputKind,'original');
  assert.equal(page.metrics().report.phases.ocr,300);
  assert.ok(!JSON.stringify(page.metrics()).includes('dialogue'));
  assert.ok(!JSON.stringify(page.metrics()).includes('pixels'));
  assert.equal(page.metrics('https://example.org/'),undefined);
  page.navigate();
  assert.equal(page.metrics().report,null);
});
test('Tall strips pass the continuation hint only before the last section',async()=>{
  const r=reader();
  Object.assign(r.document.images[0],{naturalWidth:800,naturalHeight:2400});
  await r.start();
  for (const more of [true,true,false]) {
    const p=r.ports.at(-1);
    assert.equal(p.input.moreTiles,more);
    p.onMessage.fire({result:{blocks:[]}});
    await tick();
  }
  assert.equal(r.ports.length,3);
});

test('Overlapping viewport captures form a single page with exact row coverage',async()=>{
  const code=fs.readFileSync(path.join(__dirname,'../extension/page.js'),'utf8');
  const rows=[];
  const ctx=vm.createContext({
    check(){},Image:class {naturalWidth=800;naturalHeight=532;async decode(){}},
    document:{createElement(){return {
      getContext:()=>({drawImage(image,x,y,w,h,left,top,width,height){
        for(let i=0;i<height;i++)rows.push(Math.round(Number(image.src)+y+h*i/height));
      }}),toDataURL:()=>'data:image/png;base64,YWJj'
    }}}
  });
  vm.runInContext(code.slice(code.indexOf('function fitsPage('),code.indexOf('async function directTiles(')),ctx);
  const tiles=[0,425,597].map(y=>({image:String(y),y:y/1129,height:532/1129}));
  const page={w:800,h:1129};
  const result=await ctx.assemblePage(tiles,page,0);
  assert.equal(result.length,1);
  assert.equal(result[0].height,1);
  assert.deepEqual(rows,Array.from({length:1129},(_,i)=>i));
  assert.equal(await ctx.assemblePage(tiles,{w:800,h:4900},0),tiles);
  const gap=[tiles[0],tiles[2]];
  assert.equal(await ctx.assemblePage(gap,page,0),gap);
  ctx.check=()=>{throw Error('cancelled')};
  await assert.rejects(ctx.assemblePage(tiles,page,0),/cancelled/);
});
test('Unplaced original lines open automatically with a source label',async()=>{
  const r=reader(),port=await r.start();
  port.onMessage.fire({result:{blocks:[
    {x:0,y:0,w:0,h:0,original:'首を',text:'El cuello',regionId:3},
    {x:0,y:0,w:0,h:0,original:'ほら',text:'Mira'}
  ]}});
  await tick();
  const shadow=r.document.body.children.find(el=>el.shadow).shadow;
  shadow.children[1].children[1].onclick();
  const rows=shadow.children.at(-1).children.slice(2);
  assert.ok(rows.every(row=>row.children[0].open));
  assert.match(rows[0].children[0].children[0].textContent,/#3/);
  assert.match(rows[1].children[0].children[0].textContent,/Adicional/);
});

test('Automatic screen capture keeps physical page dimensions at 75% and 100% and removes its stage',async()=>{
  const code=fs.readFileSync(path.join(__dirname,'../extension/page.js'),'utf8');
  const section=code.slice(code.indexOf('function fitsPage('),code.indexOf('async function directTiles('));
  for(const zoom of [1,0.75]) for(const border of [true,false]){
    const strips=[];
    let removed=false,listener=false;
    const output={getContext:()=>({
      drawImage(_img,x,y,w,h,dx,dy){if(w>1)strips.push([x,y,w,h,dx,dy]);},
      getImageData(){return {data:border?[22,202,178,255]:[0,0,0,0]};}
    }),toDataURL:()=> 'png'};
    const ctx=vm.createContext({
      innerWidth:1440/zoom,innerHeight:900/zoom,check(){},pause:async()=>{},
      requestAnimationFrame:fn=>fn(),send:async()=>({data:'screen'}),
      Image:class {width=1440;height=900;async decode(){}},
      window:{devicePixelRatio:zoom,addEventListener(){listener=true;},removeEventListener(){listener=false;}},
      document:{createElement(){return output;},documentElement:{append(){}}},
      el:()=>({isConnected:true,attachShadow:()=>({append(){}}),remove(){removed=true;},
        getContext:()=>({fillRect(){},save(){},beginPath(){},rect(){},clip(){},drawImage(){},restore(){}})})
    });
    vm.runInContext(section,ctx);
    const fixed=await ctx.fixedCapture({naturalWidth:1200,naturalHeight:1800},0);
    if(border){
      assert.deepEqual(Array.from(fixed.size),[960,1440]);
      assert.deepEqual(strips,[[240,32,960,836,0,0],[240,32,960,604,0,836]]);
    }else{
      assert.equal(fixed,null);
      assert.equal(strips.length,0);
    }
    assert.equal(removed,true);
    assert.equal(listener,false);
    assert.equal(ctx.capturePlan(900,3600,1440,900,1),null);
  }
});
