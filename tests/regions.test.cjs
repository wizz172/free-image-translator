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
