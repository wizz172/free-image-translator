const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
function engine() {
  const ctx=vm.createContext({self:{},TextEncoder,crypto:require('node:crypto').webcrypto});
  ctx.importScripts=(...names)=>names.forEach(name=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension',name),'utf8'),ctx));
  ctx.importScripts('engine.js');
  return ctx;
}
function syntheticPage(scale=1) {
  const width=Math.round(800*scale),height=Math.round(700*scale);
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  function rect(x,y,w,h,color) {
    for(let yy=Math.round(y*scale);yy<Math.round((y+h)*scale);yy++)
      for(let xx=Math.round(x*scale);xx<Math.round((x+w)*scale);xx++) {
        const p=(yy*width+xx)*4;
        data[p]=color;data[p+1]=color;data[p+2]=color;
      }
  }
  // Two neighbouring balloons contain several vertical columns on a grey drawing.
  rect(0,0,800,700,170);
  const groups=[{x:600,y:40,columns:[6,2]},{x:80,y:100,columns:[5]},
    {x:580,y:300,columns:[6,4,5]},{x:480,y:380,columns:[4,4,2]},
    {x:80,y:330,columns:[8,6,4]}];
  for (const group of groups) group.columns.forEach((count,column)=>{
    for(let row=0;row<count;row++) {
      const x=group.x+column*26,y=group.y+row*23;
      rect(x-3,y-3,18,22,255);
      rect(x,y,3,16,0);rect(x+9,y,3,16,0);rect(x,y+6,12,3,0);
    }
  });
  // A dark frame and large drawing shapes must not be identified as glyphs.
  rect(10,20,3,650,0);rect(300,100,50,150,0);
  return {data,width,height,groups};
}
test('Local anchors keep columns of one balloon together and staggered adjacent balloons apart at two scales',()=>{
  const e=engine();
  for(const scale of [1,0.8]) {
    const page=syntheticPage(scale),regions=e.findVerticalRegions(page);
    assert.equal(regions.length,5);
    for(const group of page.groups) {
      const matches=regions.filter(r=>{
        const cx=(group.x+6)*scale/page.width*1000,cy=(group.y+8)*scale/page.height*1000;
        return cx>=r.textBox.x && cx<=r.textBox.x+r.textBox.w && cy>=r.textBox.y && cy<=r.textBox.y+r.textBox.h;
      });
      assert.equal(matches.length,1);
      assert.ok(matches[0].crop.w>=26*scale*(group.columns.length-1));
    }
    for(let i=0;i<regions.length;i++) for(let j=0;j<i;j++)
      assert.equal(e.overlapArea(regions[i],regions[j]),0);
  }
});
test('Empty and oversized pixel buffers do not supply made-up anchors',()=>{
  const e=engine();
  assert.equal(e.findVerticalRegions({data:new Uint8ClampedArray(100*100*4).fill(255),width:100,height:100}).length,0);
  assert.equal(e.findVerticalRegions({data:[],width:2000,height:2000}).length,0);
});
const regions=[
  {id:1,x:700,y:100,w:100,h:180,textBox:{x:710,y:110,w:70,h:150}},
  {id:2,x:100,y:100,w:100,h:200,textBox:{x:130,y:110,w:30,h:180}}
];
const raw={scene:'A person offers a parcel.',blocks:[
  {region_id:2,panel:1,sequence:2,kind:'speech',bbox_2d:[0,0,0,0],text:'持ってみて'},
  {region_id:1,panel:1,sequence:1,kind:'speech',bbox_2d:[0,0,0,0],text:'ほら メリアも'},
  {region_id:0,panel:1,sequence:3,kind:'caption',bbox_2d:[250,350,600,400],text:'春の日'}
]};
const config={provider:'local',localModel:'vision',sourceLang:'ja',targetLang:'es',format:'manga',direction:'rtl',privateMode:true,reviewQuality:true};
test('Numbered crops retain one ID and local geometry through OCR, Spanish/English drafts and reviews',async()=>{
  const e=engine();let reads=0,translations=0;
  e.request=async url=>url.endsWith('/tags')?{models:[{name:'vision'}]}:{model_info:{'general.architecture':'test'}};
  e.prepareRegionCrops=async()=>({regions,image:'numbered-crops'});
  e.localChat=async (_c,m,schema)=>{
    if(schema.properties.scene) {
      reads++;
      assert.deepEqual(Array.from(m[0].images),['YWJj','numbered-crops']);
      return JSON.stringify(raw);
    }
    translations++;
    const input=JSON.parse(m.at(-1).content.split('\n').at(-1));
    assert.deepEqual(input.map(b=>b.original),['ほら メリアも','持ってみて','春の日']);
    return JSON.stringify({translations:input.map(b=>({id:b.id,translation:'Translated '+b.id}))});
  };
  for(const targetLang of ['es','en']) {
    const result=await e.translate({...config,targetLang},'data:image/png;base64,YWJj',[]);
    assert.deepEqual(Array.from(result.blocks,b=>b.x),[700,100,250]);
    assert.equal(result.blocks[0].anchored,true);
    assert.equal(result.blocks[0].textBox.x,710);
    assert.equal(result.blocks[0].trace,undefined);
    assert.equal(result.blocks[2].kind,'caption');
  }
  assert.equal(reads,2);assert.equal(translations,4);
  assert.equal(vm.runInContext('ocrCache.size',e),0);
});
test('Missing, duplicated, foreign or overlapping extra crop IDs trigger ordinary OCR instead of silently moving text',async()=>{
  const e=engine();
  for(const blocks of [raw.blocks.slice(1),[...raw.blocks,raw.blocks[0]],
    raw.blocks.map((b,i)=>i===0?{...b,region_id:99}:b),
    [...raw.blocks,{region_id:0,text:'duplicate',bbox_2d:[710,110,780,260]}]]) {
    assert.equal(e.anchoredReading(JSON.stringify({...raw,blocks}),regions,config),null);
  }
  e.prepareRegionCrops=async()=>({regions,image:'crops'});
  let reads=0;
  e.localChat=async()=>{
    reads++;
    if(reads===1) return JSON.stringify({...raw,blocks:raw.blocks.slice(1)});
    return JSON.stringify({blocks:[{text:'本文',bbox_2d:[100,100,200,200]}]});
  };
  const result=await e.recognizeText(config,'image',{source:'Japanese'});
  assert.equal(result.blocks[0].text,'本文');assert.equal(result.blocks[0].x,100);
  assert.equal(reads,2);
});

test('A visible divider prevents joining neighbouring columns from different balloons',()=>{
  const e=engine(),page=syntheticPage();
  // Extend the short column so both resulting balloons meet the text-evidence threshold.
  for(let row=2;row<4;row++) {
    const x=626,y=40+row*23;
    for(let dy=-3;dy<19;dy++) for(let dx=-3;dx<15;dx++) {
      const p=((y+dy)*page.width+x+dx)*4;
      const stroke=dy>=0 && dy<16 && ((dx>=0 && dx<3) || (dx>=9 && dx<12) || (dx>=0 && dx<12 && dy>=6 && dy<9));
      page.data[p]=page.data[p+1]=page.data[p+2]=stroke?0:255;
    }
  }
  // The top-right sample has two columns separated by a black balloon boundary.
  for(let y=30;y<190;y++) for(let x=619;x<621;x++) {
    const p=(y*page.width+x)*4;
    page.data[p]=page.data[p+1]=page.data[p+2]=0;
  }
  const regions=e.findVerticalRegions(page);
  assert.equal(regions.length,6);
  assert.equal(regions.filter(r=>r.textBox.y<100).length,2);
});
test('The model can decline an incomplete crop and locate its full balloon in the original',()=>{
  const e=engine();
  const blocks=raw.blocks.map(b=>b.region_id===1?{...b,text:''}:b);
  blocks.push({region_id:0,panel:1,sequence:1,kind:'speech',text:'ほら メリアも',bbox_2d:[690,90,810,310]});
  const result=e.anchoredReading(JSON.stringify({...raw,blocks}),regions,config);
  assert.ok(result);
  assert.equal(result.blocks.length,3);
  assert.equal(result.blocks[0].x,690);
  assert.equal(result.blocks[0].anchored,undefined);
});

test('Repair replaces ink with neighbouring colours and leaves the artwork transparent',()=>{
  const e=engine();
  e.btoa=btoa;
  const page=syntheticPage();
  const detected=e.findVerticalRegions(page,true);
  assert.equal(detected.length,5);
  for (const region of detected) {
    const {width,height,pixels}=region.repair;
    const patch=Buffer.from(pixels,'base64');
    assert.equal(patch.length,width*height*4);
    assert.ok(patch.some((v,i)=>i%4===3 && v===255));
    assert.ok(patch.some((v,i)=>i%4===3 && v===0));
  }
  const data=new Uint8ClampedArray([170,180,190,255,0,0,0,255,210,220,230,255]);
  const repair=e.restoreInk({data,width:3},{x:0,y:0,w:3,h:1},[0,1,0]);
  assert.deepEqual([...Buffer.from(repair.pixels,'base64')],[0,0,0,0,190,200,210,255,0,0,0,0]);
});
test('In a manga, a floating reply over artwork goes to the reader while narration keeps its position',()=>{
  const e=engine();
  const boxes=[...regions,{...regions[1],id:3,y:500,textBox:{x:130,y:520,w:30,h:180}}];
  const speech={text:'はい',x:390,y:410,w:180,h:100,kind:'speech'};
  const located={...speech,x:120,y:110,w:60,h:170};
  const result=e.alignDialogue({blocks:[speech,{...speech,kind:'caption'},located]},boxes,config);
  assert.equal(result.blocks[0].w,0);
  assert.equal(result.blocks[0].text,'はい');
  assert.equal(result.blocks[1].x,390);
  assert.equal(result.blocks[2].regionId,2);
  assert.equal(result.blocks[2].x,100);
});
test('Standard OCR cache retains text but no repair pixels',async()=>{
  const e=engine();
  e.prepareRegionCrops=async()=>({regions:regions.map(r=>({...r,repair:{pixels:'example'}})),image:'crops'});
  e.localChat=async()=>JSON.stringify(raw);
  const read=()=>e.recognizeText({...config,privateMode:false},'image',{from:'ja',source:'Japanese'});
  assert.equal((await read()).blocks[0].repair.pixels,'example');
  assert.equal(vm.runInContext('ocrCache.values().next().value.blocks[0].repair',e),undefined);
  assert.equal((await read()).blocks[0].repair.pixels,'example');
});

test('Independent source cells correct a displaced question and a reply over the artwork',async()=>{
  const e=engine();
  const left={x:50,y:550,w:150,h:390,textBox:{x:80,y:590,w:90,h:310}};
  const right={x:725,y:530,w:135,h:285,textBox:{x:740,y:570,w:108,h:204}};
  const middle={x:594,y:635,w:108,h:185,textBox:{x:610,y:658,w:75,h:132}};
  const detected=[left,right,middle];
  const ordered=e.orderCrops(detected,config);
  assert.deepEqual(Array.from(ordered,r=>[r.id,r.x]),[[1,725],[2,594],[3,50]]);
  assert.deepEqual(Array.from(e.orderCrops(detected,{...config,direction:'ltr'}),r=>r.x),[50,594,725]);
  e.prepareRegionCrops=async()=>({regions:ordered,image:'sheet'});
  const question='どうすればいいか…わからない…', worry='もし怪我でもしたら…', reply='大丈夫よ ほら まずは肘で首をそっと支えて…';
  const line=(region_id,sequence,text,bbox_2d=[0,0,0,0],kind='speech')=>
    ({region_id,panel:2,sequence,text,bbox_2d,kind});
  e.localChat=async (_c,m,schema)=>{
    if (schema.properties.crop_1) {
      assert.deepEqual(Array.from(m[0].images),['sheet']);
      return JSON.stringify({crop_1:'ど…'+question,crop_2:worry,crop_3:reply.replaceAll(' ','')});
    }
    return JSON.stringify({scene:'Family',blocks:[
      line(3,1,question),line(2,2,worry,undefined,'thought'),line(1,6,''),
      line(0,3,reply,[270,650,555,770]),line(0,4,'でも',[680,810,755,860]),
      line(0,5,'幸せな家族の光景…',[250,410,560,470],'caption')
    ]});
  };
  const {blocks}=await e.recognizeText(config,'page',{source:'Japanese',from:'ja'});
  const find=text=>blocks.find(b=>b.text===text);
  assert.equal(find(question).x,right.x);
  assert.equal(find(worry).x,middle.x);
  assert.equal(find(reply).x,left.x);
  assert.equal(find('でも').w,0);
  assert.equal(find('幸せな家族の光景…').x,250);
  assert.equal(blocks.filter(b=>b.verified).length,3);
});
test('Repeated words and incomplete checks cannot swap original anchors',async()=>{
  const e=engine(),reading=e.anchoredReading(JSON.stringify(raw),regions,config);
  const checked=e.verifyPlacement(reading,regions,{crop_1:'持ってみて',crop_2:'持ってみて'},config);
  assert.equal(checked.blocks.some(b=>b.verified),false);
  e.localChat=async()=>JSON.stringify({crop_1:'持ってみて'});
  assert.equal(await e.checkCrops(config,reading,{regions,image:'sheet'}),reading);
});

function mockRunner(e, scene='A family.', failDraft=false) {
  const calls=[];
  const boxes=[...regions,{id:3,x:590,y:460,w:130,h:200,textBox:{x:600,y:470,w:100,h:180}}];
  e.prepareRegionCrops=async()=>({regions:boxes,image:'sheet'});
  e.request=async(url,opts)=>{
    if(url.endsWith('/tags')) return {models:[{name:'vision'}]};
    if(url.endsWith('/show')) return {model_info:{'general.architecture':'test'}};
    const body=JSON.parse(opts.body);
    calls.push(body);
    if(!body.messages.length) return {};
    const schema=body.format.properties;
    let data;
    if(schema.scene) data={scene,blocks:[...raw.blocks,{...raw.blocks[0],panel:2,sequence:1,region_id:3,text:'赤ちゃん'}]};
    else if(schema.crop_1) data={crop_1:'ほら メリアも',crop_2:'持ってみて',crop_3:'赤ちゃん'};
    else if(failDraft) {failDraft=false;data={translations:[]};}
    else data={translations:['Mira','Sostenlo','Primavera','Bebé'].map((translation,id)=>({translation,id}))};
    return {message:{content:JSON.stringify(data)}};
  };
  return calls;
}
test('Agile retains crop verification with one page upload and releases the private runner',async()=>{
  for(const [translationMode,keep,pages] of [
    ['agile',['10s','10s',0],1],['balanced',['10s','10s',0],2],['quality',['10s','10s','10s',0],3]
  ]) {
    const e=engine(),calls=mockRunner(e);
    const result=await e.translate({...config,translationMode},'data:image/png;base64,YWJj',[]);
    assert.deepEqual(calls.map(c=>c.keep_alive),keep);
    assert.equal(calls.flatMap(c=>c.messages.flatMap(m=>m.images||[])).filter(i=>i==='YWJj').length,pages);
    assert.equal(result.blocks.filter(b=>b.verified).length,3);
    assert.equal(result.blocks.some(b=>b.trace),false);
    if(translationMode==='agile') assert.match(calls.at(-1).messages.at(-1).content,/A family/);
  }
});
test('Agile falls back to the original image without a scene or on invalid translation',async()=>{
  for(const scene of ['','A family.']) {
    const e=engine(),calls=mockRunner(e,scene,!!scene);
    await e.translate({...config,translationMode:'agile'},'data:image/png;base64,YWJj',[]);
    assert.deepEqual(calls.at(-1).messages.at(-1).images,['YWJj']);
    assert.equal(calls.at(-1).keep_alive,0);
  }
});
test('Private OCR failure requests unload without sending page data again',async()=>{
  const e=engine(),calls=mockRunner(e);
  e.recognizeText=async c=>{
    await e.localChat(c,[{role:'user',content:'test'}],{properties:{scene:{}}},100);
    throw Error('OCR failure');
  };
  await assert.rejects(e.translate(config,'data:image/png;base64,YWJj',[]),/OCR failure/);
  assert.deepEqual(calls.at(-1),{model:'vision',messages:[],stream:false,keep_alive:0});
});

test('Dense manga reads the page once, checks a separate sheet and rejoins confirmed columns',async()=>{
  const e=engine(),calls=[];
  const boxes=[...regions,{id:3,x:590,y:460,w:130,h:200,textBox:{x:600,y:470,w:100,h:180}}];
  const lines=[
    ['ほら メリアも',[710,110,780,260]],['大丈夫よ',[147,110,160,250]],
    ['そっと支えて',[130,110,144,250]],['春の日',[250,350,600,400]],
    ['もし怪我でもしたら',[600,470,700,650]]
  ];
  e.request=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    calls.push(body.messages[0].images);
    const data=body.format.properties.scene?{scene:'Family',blocks:lines.map(([text,bbox_2d],i)=>({
      panel:i<4?1:2,sequence:i+1,text,bbox_2d,kind:i===3?'caption':'speech'
    }))}:{crop_1:'ほら メリアも',crop_2:'大丈夫よ、そっと支えて',crop_3:'もし怪我でもしたら'};
    return {message:{content:JSON.stringify(data)},prompt_eval_duration:100000000,eval_duration:200000000};
  };
  const metrics={phases:{},tokens:0,seconds:0};
  const r=await e.recognizeText({...config,metrics},'page',{source:'Japanese'},{regions:boxes,image:'sheet'});
  assert.deepEqual(calls,[['page'],['sheet']]);
  assert.equal(metrics.reads,1);
  assert.equal(metrics.ocrInput,100);
  assert.equal(metrics.ocrOutput,200);
  assert.equal(r.blocks.length,4);
  assert.equal(r.blocks.find(b=>b.regionId===2).text,'大丈夫よ、そっと支えて');
  assert.equal(r.blocks.find(b=>b.kind==='caption').x,250);
  assert.equal(r.blocks.filter(b=>b.verified).length,3);
});
test('Columns from separate panels or with different letters remain independent',()=>{
  const e=engine(),region=regions[0],a={text:'大丈夫',kind:'speech',panel:1,x:740,y:120,w:20,h:80};
  for(const b of [{...a,x:712,text:'ですよ',panel:2},{...a,x:712,text:'かな'}]) {
    const parts=e.joinColumns([a,b],[region],['大丈夫ですよ'],{crop_1:'大丈夫ですよ'});
    assert.equal(parts.length,2);
  }
});
test('Private long strips reuse the runner only until the final section',async()=>{
  const e=engine(),calls=mockRunner(e);
  for(const moreTiles of [true,false]) {
    await e.translate({...config,moreTiles,translationMode:'quality'},'data:image/png;base64,YWJj',[]);
  }
  assert.deepEqual(calls.map(c=>c.keep_alive),[...Array(7).fill('10s'),0]);
  assert.equal(vm.runInContext('ocrCache.size',e),0);
});

test('A merged page sentence maps to two separate verified cells, with no third OCR call',async()=>{
  const e=engine();
  const boxes=[
    {id:1,x:737,y:606,w:104,h:220,textBox:{x:741,y:612,w:97,h:207}},
    {id:2,x:619,y:716,w:99,h:162,textBox:{x:631,y:722,w:75,h:150}},
    {id:3,x:75,y:646,w:132,h:290,textBox:{x:80,y:664,w:120,h:260}}
  ];
  const a='どうすればいいか…わからない…',b='もし怪我でもしたら…',c='大丈夫よ ほら まずは肘で首をそっと支えて…';
  let calls=0;
  e.localChat=async()=>{
    calls++;
    return JSON.stringify(calls===1?{blocks:[
      {text:a+b,panel:2,sequence:1,kind:'speech',bbox_2d:[610,602,860,880]},
      {text:c,panel:2,sequence:2,kind:'speech',bbox_2d:[80,664,200,924]}
    ]}:{crop_1:a,crop_2:b,crop_3:c});
  };
  const r=await e.recognizeText(config,'page',{source:'Japanese'},{regions:boxes,image:'sheet'});
  assert.equal(calls,2);
  assert.deepEqual(Array.from(r.blocks,v=>[v.text,v.x,v.sequence,v.verified]),[[a,737,1,true],[b,619,2,true],[c,75,3,true]]);
});
test('One OCR difference is allowed in long unique phrases only',()=>{
  const e=engine();
  const line={text:'もし怪我でもしたら',kind:'thought',x:0,y:0,w:0,h:0};
  const run=(a,b)=>e.verifyPlacement({blocks:[line]},regions,{crop_1:a,crop_2:b},config).blocks[0];
  assert.equal(run('もし怪我てもしたら','別の台詞').x,700);
  assert.equal(run('も怪我でもしたら','別の台詞').x,700);
  assert.equal(run('もし怪我てもしたら','もし怪我でもしたか').w,0);
  assert.equal(e.closeSource('持って','取って'),false);
  assert.equal(e.closeSource('もし怪我でもしたら','もし事故でもしたら'),false);
});
test('Uncertain extras cannot displace a verified dialogue region',()=>{
  const e=engine();
  const box={x:600,y:100,w:110,h:170,kind:'speech',verified:true,anchored:true};
  assert.deepEqual([...e.uncertainRegions([box,{...box,kind:'caption',verified:false,anchored:false}],'manga')],[1]);
});

test('Text-first preserves physical IDs across languages, reversed translations and missing page boxes',async()=>{
  const e=engine();
  const layout=e.orderCrops(e.findVerticalRegions(syntheticPage(),false,true),config);
  assert.equal(layout.length,5);
  for(const r of layout) {
    assert.ok(Math.abs(r.x+r.w/2-r.textBox.x-r.textBox.w/2)<0.001);
    assert.ok(Math.abs(r.y+r.h/2-r.textBox.y-r.textBox.h/2)<0.001);
  }
  const sources=['ほら','抱いてみて','どうすればいいか','もし怪我でもしたら','大丈夫よ'];
  const cells=Object.fromEntries(sources.map((v,i)=>['crop_'+(i+1),v]));
  const calls=[];
  e.prepareRegionCrops=async()=>({regions:layout,image:'text-sheet'});
  e.request=async url=>url.endsWith('/tags')?{models:[{name:'vision'}]}:{model_info:{'general.architecture':'test'}};
  e.localChat=async(c,m,schema)=>{
    if(schema.properties.crop_1){calls.push('sheet');return JSON.stringify(cells);}
    if(schema.properties.scene){
      calls.push('page');
      return JSON.stringify({scene:'Family',blocks:[
        {kind:'caption',text:'春の日',bbox_2d:[310,320,550,358]},
        {kind:'speech',text:sources[3],bbox_2d:[0,0,0,0]}
      ]});
    }
    const input=JSON.parse(m.at(-1).content.split('\n').at(-1));
    return JSON.stringify({translations:input.map(b=>({id:b.id,translation:'Line '+sources.indexOf(b.original)})).reverse()});
  };
  for(const targetLang of ['es','en']){
    const r=await e.translate({...config,textFirst:true,targetLang},'data:image/png;base64,YWJj',[]);
    assert.equal(r.blocks.length,6);
    assert.equal(r.metrics.recognized,5);
    assert.equal(r.blocks.find(b=>b.kind==='caption').x,310);
    layout.forEach((region,i)=>{
      const b=r.blocks.find(b=>b.regionId===region.id);
      assert.equal(b.text,'Line '+i);
      assert.equal(b.original,sources[i]);
      assert.equal(b.x,region.x);
      assert.equal(b.y,region.y);
    });
  }
  assert.deepEqual(calls,['sheet','page','sheet','page']);
  assert.equal(vm.runInContext('ocrCache.size',e),0);
});
test('Incomplete sheet preserves valid cells and fills the missing cell using page text',async()=>{
  const e=engine();
  e.localChat=async()=>JSON.stringify({crop_1:'はい',crop_2:null,crop_7:'余分'});
  const r=await e.readTextFirst(config,{regions,image:'sheet'},async()=>({blocks:[
    {kind:'speech',text:'はい',x:130,y:110,w:30,h:180}
  ]}),'read');
  assert.deepEqual(Array.from(r.blocks,b=>b.x),[700,100]);
  assert.equal(r.blocks[0].regionId,1);
  assert.equal(r.blocks[1].regionId,2);
});
test('Failed supplementary OCR cannot erase the ink anchors or populate the cache',async()=>{
  const e=engine();
  e.localChat=async(c,m,schema)=>{
    if(schema.properties.crop_1) return JSON.stringify({crop_1:'こんにちは',crop_2:''});
    throw Error('page unavailable');
  };
  const metrics={};
  const r=await e.recognizeText({...config,textFirst:true,privateMode:false,metrics},'image',{from:'ja',source:'Japanese'},{regions,image:'sheet'});
  assert.equal(r.blocks[0].text,'こんにちは');
  assert.equal(metrics.partialPage,true);
  assert.equal(vm.runInContext('ocrCache.size',e),0);
});

test('Overlapping margins do not displace verified, distinct ink footprints',()=>{
  const e=engine();
  const a={...regions[0],verified:true,anchored:true,kind:'speech',w:180,textBox:{x:710,y:110,w:60,h:150}};
  const b={...a,x:760,textBox:{x:805,y:110,w:60,h:150}};
  assert.equal(e.uncertainRegions([a,b],'manga').size,0);
  assert.equal(e.uncertainRegions([a,{...b,textBox:a.textBox}],'manga').size,2);
});
test('Supplement hides complete groups only and recovers a name from a truncated crop',async()=>{
  const e=engine(),metrics={};
  const boxes=regions.map(r=>({...r,estimatedChars:7}));
  const prepared={regions:boxes,image:'sheet',supplement:async anchors=>{
    assert.deepEqual(Array.from(anchors,a=>a.regionId),[2]);
    return 'masked';
  }};
  e.localChat=async()=>JSON.stringify({crop_1:'ほら',crop_2:'抱いてみて'});
  const seen=[];
  const result=await e.readTextFirst({...config,metrics},prepared,async(_,image)=>{
    seen.push(image);
    return {blocks:[
      {text:'ほら メルアリアも',kind:'speech',x:715,y:115,w:65,h:140},
      {text:'抱いてみて',kind:'speech',x:130,y:115,w:25,h:150},
      {text:'春の日',kind:'caption',x:260,y:360,w:200,h:50}
    ]};
  },'read');
  assert.deepEqual(seen,['masked']);
  assert.equal(metrics.extras,1);
  assert.equal(result.blocks.length,3);
  assert.equal(result.blocks[0].text,'ほら メルアリアも');
  assert.equal(result.blocks[0].x,700);
});
test('A repeated page sentence spanning two already-read groups appears once per group',()=>{
  const e=engine(),cells={crop_1:'どうすればいいか',crop_2:'わからない'};
  const anchors=e.textAnchors(regions,cells);
  const reading={blocks:[{text:'どうすればいいか…わからない',kind:'speech',x:110,y:110,w:670,h:150}]};
  const r=e.completeTextPage(anchors,reading,regions,config);
  assert.equal(r.blocks.length,2);
  assert.ok(r.blocks.every(b=>b.verified));
});
test('A spatially separate repeated phrase is kept even when the wording is identical',()=>{
  const e=engine();
  const anchors=e.textAnchors(regions,{crop_1:'大丈夫よ',crop_2:'はい'});
  const r=e.completeTextPage(anchors,{blocks:[{text:'大丈夫よ',kind:'speech',x:110,y:510,w:70,h:150}]},regions,config);
  assert.equal(r.blocks.length,3);
});

test('A wider bottom mark does not split three aligned columns into overlapping crops',()=>{
  const e=engine(),page=syntheticPage();
  // A short line below the central column reaches under both neighbours.
  for(let y=462;y<467;y++) for(let x=88;x<142;x++) {
    const pos=(y*page.width+x)*4;
    page.data[pos]=page.data[pos+1]=page.data[pos+2]=(y>=463&&y<=465&&x%10!==0)?0:255;
  }
  const cells=e.findVerticalRegions(page,false,true).filter(b=>b.textBox.y>400 && b.x<300);
  assert.equal(cells.length,1);
  assert.ok(cells[0].textBox.w>=80);
});
test('A longer unique reading without coordinates can restore the end of an instruction',()=>{
  const e=engine(),boxes=regions.map(b=>({...b,estimatedChars:18}));
  const anchors=e.textAnchors(boxes,{crop_1:'抱いてみて',crop_2:'肘で首を'});
  const text='大丈夫よ ほら まずは肘で首をそっと支えて…';
  const page={blocks:[{text,x:0,y:0,w:0,h:0,kind:'speech'}]};
  const r=e.completeTextPage(anchors,page,boxes,config);
  assert.equal(r.blocks.length,2);
  assert.equal(r.blocks.find(b=>b.regionId===2).text,text);
  assert.equal(r.blocks.find(b=>b.regionId===2).x,100);
  assert.equal(e.completeTextPage(anchors,{blocks:[{...page.blocks[0],text:'抱いてみて '+text}]},boxes,config).blocks.length,3);
});
test('Vertical Japanese rejoins names and verbs inside a single OCR item',()=>{
  const e=engine();
  assert.equal(e.continuousJapanese('ほら\r\nメ\nル\nア\nリ\nア\nも'),'ほらメルアリアも');
  assert.equal(e.continuousJapanese('抱\nい\nて\nみ\nて'),'抱いてみて');
  assert.equal(e.continuousJapanese('Hi\nthere'),'Hi\nthere');
});
test('Coincident ink duplicates collapse, separate repetitions survive',()=>{
  const e=engine(),boxes=[...regions,{...regions[1],id:3}];
  const a=e.textAnchors(boxes,{crop_1:'首を',crop_2:'首を',crop_3:'首\nを'});
  assert.equal(e.completeTextPage(a,{blocks:[]},boxes,config).blocks.length,2);
});
test('A conditional ending stays visible and joins a prefix only at the same location',async()=>{
  const e=engine(),boxes=[{...regions[0],estimatedChars:4}];
  e.localChat=async()=>JSON.stringify({crop_1:'し\nた\nら…'});
  const extra={...boxes[0].textBox,text:'もし怪我でも',kind:'thought'};
  const prepared={regions:boxes,image:'sheet',supplement:async()=>{throw Error('unexpected mask')}};
  const r=await e.readTextFirst(config,prepared,async prompt=>{
    assert.equal(prompt,'read');
    return {blocks:[extra]};
  },'read');
  assert.equal(r.partialPage,undefined);
  assert.equal(r.blocks.length,1);
  assert.equal(e.continuousJapanese(r.blocks[0].text),"もし怪我でもしたら…");
  const larger=[{...boxes[0],estimatedChars:9}];
  const a=e.textAnchors(larger,{crop_1:'したら…'});
  assert.equal(e.completeTextPage(a,{blocks:[extra]},larger,config).blocks[0].text,'もし怪我でもしたら…');
  assert.equal(e.completeTextPage(a,{blocks:[{...extra,x:0}]},larger,config).blocks.length,2);
});

test('Truncated crop response retains only closed fields, including escaped text',async()=>{
  const e=engine(),metrics={};
  let budget;
  e.localChat=async(c,m,s,n)=>{budget=n;return '{"crop_1":"ほら\\nメリアも","crop_2":"抱い';};
  const result=await e.readTextFirst({...config,metrics},{regions,image:'sheet'},async()=>({blocks:[
    {kind:'speech',text:'抱いてみて',...regions[1].textBox}
  ]}),'read');
  assert.equal(metrics.sheetIncomplete,true);
  assert.equal(metrics.recognized,1);
  assert.equal(result.blocks.length,2);
  assert.equal(result.blocks.find(b=>b.regionId===1).text,'ほら\nメリアも');
  assert.equal(result.blocks.find(b=>b.regionId===2).text,'抱いてみて');
  assert.equal(budget,512);
  for(const text of ['{"crop_2":"unfinished','{"crop_99":"不明",','{"data":{"crop_1":"不明"}}'])
    assert.equal(e.completeCells(text,['crop_1','crop_2']),null);
});

test('Zero of six crops uses the page once, preserving unique IDs and actual caption bounds',async()=>{
  const e=engine(),metrics={},calls=[];
  const cells=Array.from({length:6},(_,i)=>({...regions[0],id:i+1,x:800-i*140,
    textBox:{...regions[0].textBox,x:810-i*140}}));
  e.localChat=async(c,m,s)=>{
    calls.push(m[0].images[0]);
    if(s.properties.crop_1) throw Error('sheet failed');
    assert.ok(s.properties.blocks.items.properties.region_id);
    return JSON.stringify(raw);
  };
  const result=await e.recognizeText({...config,textFirst:true,metrics},'page',{source:'Japanese',from:'ja'},{regions:cells,image:'sheet'});
  assert.deepEqual(calls,['sheet','page']);
  assert.equal(metrics.recognized,0);
  assert.equal(metrics.groups,6);
  assert.equal(metrics.sheetFailed,true);
  assert.equal(metrics.pageFallback,true);
  assert.equal(metrics.extras,3);
  assert.equal(result.blocks.find(b=>b.regionId===2).x,660);
  assert.equal(result.blocks.find(b=>b.regionId===1).x,800);
  assert.equal(result.blocks.find(b=>b.kind==='caption').x,250);
});

test('Interrupted streaming is recoverable only for a requested local crop sheet',async()=>{
  const e=engine();
  Object.assign(e,{TextDecoder,AbortSignal});
  const content='{"crop_1":"はい","crop_2":"';
  e.fetch=async()=>({ok:true,status:200,body:new Response(JSON.stringify({message:{content}})+'\n').body});
  const url='http://127.0.0.1:11434/api/chat';
  const r=await e.request(url,{streamResponse:true,allowPartialSheet:true},'local');
  assert.equal(r.interrupted,true);
  assert.equal(r.message.content,content);
  await assert.rejects(e.request(url,{streamResponse:true},'local'),/inválida/);
});

test('Aligned lower fragment joins a column unless a panel edge separates it',()=>{
  const e=engine();
  for(const barrier of [true,false]) {
    const ink=new Uint8Array(100*150);
    if(barrier) ink.fill(1,7500,7600);
    const line={x:40,y:10,w:11,h:54,glyphCount:6};
    const tail={x:41,y:81,w:10,h:11,glyphCount:1};
    const groups=[[line,{x:60,y:10,w:11,h:48,glyphCount:4}]];
    e.recoverColumnTails(groups,[line,tail],10,ink,100);
    assert.equal(line.h,barrier?54:82);
  }
});
test('Detached direct object rejoins the nearby instruction only with spatial and grammatical evidence',()=>{
  const e=engine(),box={...regions[1],textBox:{x:100,y:450,w:100,h:240}};
  const input='大丈夫よ ほらまずは肘でそっと支えて…';
  const part={kind:'speech',text:'首を',x:134,y:700,w:30,h:54};
  const run=(a,b)=>e.completeTextPage(e.textAnchors([box],{crop_2:a}),{blocks:[b]},[box],config).blocks;
  const joined=run(input,part);
  assert.equal(joined.length,1);
  assert.equal(joined[0].text,'大丈夫よ ほらまずは肘で首をそっと支えて…');
  assert.equal(run(joined[0].text,part).length,1);
  assert.equal(run(input,{...part,x:400}).length,2);
  assert.equal(run(input,{...part,kind:'caption'}).length,2);
  assert.equal(run('大丈夫よ',part).length,2);
});
test('Japanese vocabulary guidance is restricted to matching lines and language',()=>{
  const e=engine(),lines=[{text:'抱いてみて'},{text:'ほら'},{text:'首をそっと支えて'}];
  const terms=to=>e.dialogueTerms(lines,{from:'ja',to});
  assert.match(terms('es')[0],/ID 0: .*brazos.*prueba/);
  assert.match(terms('en')[1],/ID 2: .*neck/);
  assert.equal(terms('es').length,2);
  assert.equal(terms('de').length,0);
});

test('Short supplemental OCR keeps complete captions on truncation without a third call',async()=>{
  const e=engine(),metrics={},calls=[];
  const caption={kind:'caption',text:'物語「始まり」',bbox_2d:[300,300,500,350]};
  e.localChat=async(c,m,s,budget)=>{
    calls.push(budget);
    if(s.properties.crop_1) return JSON.stringify({crop_1:'それでは',crop_2:'受賞者は'});
    return '{"blocks":['+JSON.stringify(caption)+',{"text":"未';
  };
  const r=await e.recognizeText({...config,textFirst:true,metrics},'page',{source:'Japanese'},
    {regions,image:'sheet',supplement:async()=> 'masked'});
  assert.deepEqual(calls,[512,768]);
  assert.equal(r.blocks.length,3);
  assert.equal(r.blocks.find(b=>b.kind==='caption').text,caption.text);
  assert.equal(r.partialPage,true);
  assert.equal(metrics.partialPage,true);
});
test('A numbered tail with a shared particle reattaches without duplicating the particle',()=>{
  const e=engine(),cells=[
    {...regions[1],textBox:{x:100,y:450,w:100,h:240}},
    {...regions[0],textBox:{x:134,y:700,w:30,h:54}}
  ];
  const a=e.textAnchors(cells,{crop_2:'まずは肘でそっと支えて…',crop_1:'で首を'});
  const r=e.completeTextPage(a,{blocks:[]},cells,config);
  assert.equal(r.blocks.length,1);
  assert.equal(r.blocks[0].text,'まずは肘で首をそっと支えて…');
  assert.equal(r.blocks[0].regionId,2);
});
test('Report the actual OCR token limit independent of timing',async()=>{
  const e=engine(),metrics={phases:{},tokens:0,seconds:0};
  e.request=async()=>({message:{content:'{}'},eval_count:768,stopReason:'length'});
  await e.localChat({...config,metrics},[],{},768);
  assert.equal(metrics.ocrLimited,true);
});

test('A bad translation retries only its original ID without moving good neighbours',async()=>{
  for(const retry of ['Premio','受賞者',null]){
    const e=engine(),calls=[],metrics={};
    e.recognizeText=async()=>({scene:'An award',blocks:['こんにちは','受賞者','世界'].map((text,i)=>({text,x:100*i,y:30,w:90,h:60}))});
    e.localChat=async(c,m,s)=>{
      const input=JSON.parse(m.at(-1).content.split('\n').at(-1));
      calls.push(input.map(b=>b.id));
      if(calls.length===1)return JSON.stringify({translations:[{id:2,translation:'Mundo'},{id:0,translation:'Hola'},{id:1,translation:'受賞者'}]});
      assert.deepEqual(Array.from(s.properties.translations.items.properties.id.enum),[1]);
      if(!retry) throw Error('interrupted retry');
      return JSON.stringify({translations:[{id:0,translation:'Otro'},{id:1,translation:retry}]});
    };
    const r=await e.runSection({...config,translationMode:'balanced',metrics},'page',e.languagePair(config),[]);
    assert.deepEqual(calls,[[0,1,2],[1]]);
    assert.equal(r.blocks[0].text,'Hola');
    assert.equal(r.blocks.at(-1).x,200);
    assert.equal(r.blocks.at(-1).text,'Mundo');
    assert.equal(r.blocks.length,retry==='Premio'?3:2);
    assert.equal(metrics.retried,1);
    assert.equal(metrics.untranslated||0,retry==='Premio'?0:1);
  }
});
test('Repeated or unknown IDs do not overwrite an unrelated translation',()=>{
  const e=engine();
  const r=e.collectTranslations(JSON.stringify({translations:[
    {id:1,translation:'Hola'},{id:1,translation:'Adiós'},{id:0,translation:'Hoy'},{id:77,translation:'Otro'}
  ]}),[{text:'今日'},{text:'こんにちは'}],e.languagePair(config),[0,1]);
  assert.deepEqual([...r.keys()],[0]);
});
test('All invalid outputs leave the page untouched and stop after one retry',async()=>{
  const e=engine();
  let count=0;
  e.recognizeText=async()=>({blocks:[{text:'今日'}]});
  e.localChat=async()=>{count++;return '{"translations":[{"id":0,"translation":"今日"}]}';};
  await assert.rejects(e.runSection(config,'page',e.languagePair(config),[]),/Ningún bloque/);
  assert.equal(count,2);
});

test('Japanese edge readings belong to a unique nearby verb or name, not a distant speaker',()=>{
  const e=engine(),anchors=e.textAnchors(regions,{crop_1:'ほらメルアリア',crop_2:'いてみて'});
  const extras=[{kind:'speech',x:725,y:265,w:20,h:22,text:'も'},
    {kind:'speech',x:134,y:85,w:20,h:22,text:'抱'},
    {kind:'speech',x:134,y:750,w:20,h:22,text:'抱'}];
  const r=e.completeTextPage(anchors,{blocks:extras},regions,config);
  assert.equal(r.blocks.length,3);
  assert.equal(r.blocks.find(b=>b.regionId===1).text,'ほらメルアリアも');
  assert.equal(r.blocks.find(b=>b.regionId===2).text,'抱いてみて');
  assert.ok(r.blocks.some(b=>b.text==='抱'));
});
test('An extra noun at the foot of its already complete column is not translated twice',()=>{
  const e=engine(),anchors=e.textAnchors(regions,{crop_2:'まずは肘で首をそっと支えて'});
  const r=e.completeTextPage(anchors,{blocks:[{kind:'speech',x:132,y:291,w:25,h:40,text:'首を'}]},regions,config);
  assert.equal(r.blocks.length,1);
});
test('A long side stack of white outlines is separate from regular lettering',()=>{
  const e=engine(),white=new Uint8Array(400*600);
  for(let y=30;y<500;y+=64) for(let i=0;i<60;i++) for(let j=0;j<60;j++)
    if(i<4||j<4||i>=56||j>=56)white[(y+j)*400+310+i]=1;
  assert.equal(e.sideTitles(white,400,600).length,1);
  white.fill(0);
  assert.equal(e.sideTitles(white,400,600).length,0);
});
test('Review retains a draft that preserved an explicit Japanese anatomy term',()=>{
  const e=engine(),draft=[{original:'肘で 首を そっと 支えて',text:'Sostén su cuello con el codo.'}];
  const bad=[{...draft[0],text:'Sostén su cuello con el vientre.'}];
  const good=[{...draft[0],text:'Apoya su cuello en el codo.'}];
  assert.equal(e.preserveTerms(draft,bad,e.languagePair(config))[0],draft[0]);
  assert.equal(e.preserveTerms(draft,good,e.languagePair(config))[0],good[0]);
});
test('Supplemental dots leave artwork untouched and sentence punctuation survives',async()=>{
  const e=engine();
  e.localChat=async()=>JSON.stringify({crop_1:'ほら…',crop_2:'抱いてみて'});
  const r=await e.readTextFirst(config,{regions,image:'sheet'},async()=>({blocks:[
    {text:'...',kind:'other'},{text:'…',kind:'speech'},
    {text:'春の日…',kind:'caption',x:300,y:400,w:120,h:40}
  ]}),'read');
  assert.equal(r.blocks.length,3);
  assert.ok(r.blocks.some(b=>b.text==='ほら…'));
  assert.ok(r.blocks.some(b=>b.text==='春の日…'));
});

test('A title ending and its separate repeated syllable are reconciled only beside that title',()=>{
  const e=engine(),side={id:1,x:750,y:50,w:100,h:700,textBox:{x:760,y:50,w:80,h:700},sideTitle:true};
  const run=x=>{
    const list=[side,{id:2,x,y:748,w:60,h:100,textBox:{x,y:748,w:60,h:100}}];
    const a=e.textAnchors(list,{crop_1:'俺は努力し続けた',crop_2:'た…'});
    return e.completeTextPage(a,{blocks:[]},list,config).blocks;
  };
  assert.equal(run(770).length,1);
  assert.equal(run(100).length,2);
});
test('A kana reading beside a Japanese name supplies one pronunciation hint',()=>{
  const e=engine();
  const hints=e.dialogueTerms([{text:'かみしろあきら神代彰先生です!!'}],e.languagePair(config));
  assert.match(hints[0],/かみしろあきら for 神代彰.*ONE name/);
});
test('Separated columns on continuous paper join without crossing a solid divider',()=>{
  const e=engine(),width=400,height=400;
  for(const divider of [false,true]){
    const white=new Uint8Array(width*height),dark=new Uint8Array(width*height);
    for(let y=60;y<220;y++) for(let x=60;x<180;x++) if(!divider || x!==120) white[y*width+x]=1;
    for(const x of [80,140]) for(let row=0;row<7;row++) for(let y=80+row*18;y<90+row*18;y++)
      for(let dx=0;dx<10;dx++){white[y*width+x+dx]=0;dark[y*width+x+dx]=1;}
    const boxes=[80,140].map(x=>({x,y:80,w:10,h:100,estimatedChars:6}));
    e.refinePaperGroups(boxes,white,dark,width,height,12,null);
    assert.equal(boxes.length,divider?2:1);
    if(!divider) assert.ok(boxes[0].h>=118);
  }
});
