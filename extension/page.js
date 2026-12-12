(()=>{if(globalThis.__mangaES)return;globalThis.__mangaES=true;let uiLang='es';const t=message=>fitText(uiLang,message);let overlays=[],epoch=0,view=null,cancelSelection=null;const notices=new Map();
const overlayContents = new WeakMap();
let cancelJob=null;
function discardOverlay(root) {
  overlayContents.get(root)?.replaceChildren();
  overlayContents.delete(root);
  root.remove();
}
const imageIdentity=img=>img?JSON.stringify([img.currentSrc,img.getAttribute('src'),img.getAttribute('srcset')]):'';
// One volatile summary, scoped to the current reading document.
let report=null;
function addMetrics(m) {
  if (!m) return;
  if (!report) report={model:m.model,mode:m.mode,sections:0,phases:{},tokens:0,seconds:0};
  if(report.model!==m.model || report.mode!==m.mode) report.mixed=true;
  report.sections++;
  for(const key of ['retried','untranslated']) if(m[key]) report[key]=(report[key]||0)+m[key];
  if (m.partialPage || m.untranslated) report.partial=true;
  for(const flag of ["sheetIncomplete","sheetFailed","pageFallback","ocrLimited"]) if(m[flag]) report[flag]=true;
  if (m.groups) {
    report.extras=(report.extras??0)+(m.extras??0);
    report.groups=(report.groups??0)+m.groups;
    report.recognized=(report.recognized??0)+m.recognized;
  }
  report.reads=(report.reads??0)+(m.reads??0);
  for(const [key,time] of Object.entries(m.phases)) report.phases[key]=(report.phases[key]??0)+time;
  for(const key of ['load','ocrInput','ocrOutput']) {
    if(m[key]!=null) report[key]=(report[key]??0)+m[key];
  }
  if(m.memory) report.memory=m.memory;
  report.tokens+=m.tokens;
  report.seconds+=m.seconds;
}
function clearPage(){report=null;epoch++;view=null;cancelJob?.();cancelSelection?.();for(const o of overlays)discardOverlay(o);overlays=[];for(const [n,timer] of notices){clearTimeout(timer);n.remove();}notices.clear();}
function inspectView(){if(view&&(location.href!==view.url||(view.img&&(!view.img.isConnected||imageIdentity(view.img)!==view.identity))))clearPage();}
function check(token){inspectView();if(token!==epoch)throw Error(t('Traducción cancelada: cambió la página.'));}
function bindView(img){view={url:location.href,img,identity:imageIdentity(img)};}
new MutationObserver(inspectView).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['src','srcset']});
setInterval(inspectView,250);window.addEventListener('popstate',inspectView);window.addEventListener('hashchange',inspectView);window.addEventListener('pagehide',clearPage);
window.navigation?.addEventListener('currententrychange',inspectView);
const send=async m=>{const r=await chrome.runtime.sendMessage(m);if(!r)throw Error(t('Sin respuesta de la extensión. Recarga la página.'));if(r.error)throw Error(t(r.error));return r;};
async function privateJob(image, token, context, moreTiles) {
  await send({type:'preparePrivate'});
  check(token);
  return new Promise((resolve,reject) => {
    const port = chrome.runtime.connect({name:'fit-private'});
    let settled = false;
    function finish(reply) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cancelJob = null;
      port.disconnect();
      if (reply?.result) resolve(reply.result);
      else reject(Error(t(reply?.error || 'Traducción cancelada: cambió la página.')));
    }
    const timer = setTimeout(() => finish({error:'El procesamiento superó el límite. Prueba una imagen más pequeña.'}), 900000);
    cancelJob = () => finish();
    port.onDisconnect.addListener(() => { void chrome.runtime.lastError; finish(); });
    port.onMessage.addListener(finish);
    try { port.postMessage({image,context,moreTiles}); } catch { finish(); }
  });
}
async function job(op,image,token,context,privateMode,moreTiles){check(token);if(privateMode){const result=await privateJob(image,token,context,moreTiles);check(token);return result;}const {id}=await send({type:'job',op,image,context});for(let n=0;n<450;n++){await new Promise(r=>setTimeout(r,2000));check(token);const j=await send({type:'poll',id});check(token);if(j.error)throw Error(t(j.error));if(j.done)return j.result;}throw Error(t('El procesamiento superó el límite. Prueba una imagen más pequeña.'));}function el(tag,style,text){const e=document.createElement(tag);Object.assign(e.style,style);if(text)e.textContent=text;return e;}function toast(text,persistent=false){const e=el('div',{position:'fixed',top:'12px',right:'12px',zIndex:'2147483647',background:'#202124',color:'white',padding:'12px',maxWidth:'360px',font:'14px system-ui',borderRadius:'8px'},text);document.documentElement.append(e);notices.set(e,setTimeout(()=>{if(!persistent||!e.isConnected){e.remove();notices.delete(e);}},12000));return e;}function select(){return new Promise(resolve=>{const layer=el('div',{position:'fixed',inset:'0',zIndex:'2147483647',cursor:'crosshair',background:'rgba(0,0,0,.08)',touchAction:'none'});const box=el('div',{position:'absolute',border:'2px solid #1688ff',background:'rgba(30,130,255,.12)',pointerEvents:'none'});layer.append(box);document.documentElement.append(layer);let a;const done=r=>{layer.remove();window.removeEventListener('keydown',esc,true);if(cancelSelection===cancel)cancelSelection=null;resolve(r);};const cancel=()=>done(null);cancelSelection=cancel;const esc=e=>{if(e.key==='Escape')done(null);};window.addEventListener('keydown',esc,true);layer.addEventListener('pointerdown',e=>{a=[e.clientX,e.clientY];layer.setPointerCapture(e.pointerId);});layer.addEventListener('pointermove',e=>{if(!a)return;Object.assign(box.style,{left:Math.min(a[0],e.clientX)+'px',top:Math.min(a[1],e.clientY)+'px',width:Math.abs(e.clientX-a[0])+'px',height:Math.abs(e.clientY-a[1])+'px'});});layer.addEventListener('pointerup',e=>{if(!a)return;done({x:Math.min(a[0],e.clientX),y:Math.min(a[1],e.clientY),w:Math.abs(e.clientX-a[0]),h:Math.abs(e.clientY-a[1])});});layer.addEventListener('pointercancel',()=>done(null));});}
async function cropVisible(r,token){await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));check(token);const data=(await send({type:'capture'})).data;check(token);const im=new Image();im.src=data;await im.decode();check(token);const sx=im.width/innerWidth,sy=im.height/innerHeight;const c=document.createElement('canvas');c.width=Math.max(1,Math.round(r.w*sx));c.height=Math.max(1,Math.round(r.h*sy));c.getContext('2d').drawImage(im,r.x*sx,r.y*sy,c.width,c.height,0,0,c.width,c.height);return downscaleCanvas(c,2000).toDataURL('image/png');}
function downscaleCanvas(source,maxSide){const longest=Math.max(source.width,source.height);if(longest<=maxSide)return source;const scale=maxSide/longest;const d=document.createElement('canvas');d.width=Math.max(1,Math.round(source.width*scale));d.height=Math.max(1,Math.round(source.height*scale));d.getContext('2d').drawImage(source,0,0,d.width,d.height);return d;}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function tilePlan(height,maxHeight){const h=Math.min(height,maxHeight);if(h<=0)throw Error(t('Área vacía.'));const step=Math.max(1,Math.floor(h*0.8));const offsets=[0];while(offsets.at(-1)+h<height-0.1){const next=Math.min(height-h,offsets.at(-1)+step);if(next<=offsets.at(-1)+0.01)break;offsets.push(next);if(offsets.length>60)throw Error(t('Imagen demasiado larga (más de 60 secciones). Usa una región menor.'));}return offsets.map(y=>({y,h:Math.min(h,height-y)}));}
function fitsPage(width,height) {
  return width>0 && height>0 && height<=width*1.6;
}
// Only combine crops of the selected image. A viewport screenshot is never
// placed on this canvas. Use the middle of each overlap as the seam.
async function assemblePage(tiles,rect,token) {
  if (tiles.length<2 || !fitsPage(rect.w,rect.h)) return tiles;
  let canvas,ctx,top=0;
  try {
    for (const [i,tile] of tiles.entries()) {
      check(token);
      const part=new Image();
      part.src=tile.image;
      await part.decode();
      check(token);
      const width=part.naturalWidth,height=part.naturalHeight;
      if (!width || !height || !(tile.height>0)) return tiles;
      if (!canvas) {
        const totalHeight=width*rect.h/rect.w;
        const factor=Math.min(1,1800/Math.max(width,totalHeight));
        canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(width*factor));
        canvas.height=Math.max(1,Math.round(totalHeight*factor));
        ctx=canvas.getContext('2d');
      }
      const next=tiles[i+1],end=tile.y+tile.height;
      if (Math.abs(height-width*rect.h/rect.w*tile.height)>3 ||
          (next && (next.y<=tile.y || next.y>end+1e-6))) return tiles;
      const bottom=next ? Math.round((end+next.y)*canvas.height/2) : canvas.height;
      const startY=(top/canvas.height-tile.y)/tile.height*height;
      const endY=(bottom/canvas.height-tile.y)/tile.height*height;
      if (bottom<=top || startY < -0.01 || endY>height+0.01) return tiles;
      ctx.drawImage(part,0,Math.max(0,startY),width,Math.min(height,endY)-Math.max(0,startY),
        0,top,canvas.width,bottom-top);
      top=bottom;
    }
    const image=canvas.toDataURL('image/png');
    if (!image.startsWith('data:image/png;base64,') || image.length>24*1024*1024) return tiles;
    return [{image,y:0,height:1}];
  } catch {
    check(token);
    return tiles; // Decoding failed. Keep the original independent crops.
  }
}
// Keep a selected comic page at the same physical pixel size across zoom
// levels. Draw only the existing image; never load its URL a second time.
function capturePlan(width,height,vw,vh,dpr) {
  if(!fitsPage(width,height) || !Number.isFinite(dpr) || dpr<=0) return null;
  const scale=Math.min(1,960/width,(Math.floor(vw*dpr)-64)/width);
  const w=Math.floor(width*scale),h=Math.round(height*scale);
  const rows=Math.min(h,Math.floor(vh*dpr)-64);
  if(w<320 || rows<100 || h/rows>4) return null;
  return {w,h,rows};
}
async function fixedCapture(img,token) {
  const ratio=window.devicePixelRatio;
  const plan=capturePlan(img.naturalWidth,img.naturalHeight,innerWidth,innerHeight,ratio);
  if(!plan || document.hidden || document.fullscreenElement) return null;
  const {w,h,rows}=plan;
  const host=el('div',{all:'initial',position:'fixed',inset:'0',zIndex:'2147483647',
    background:'#202124',display:'block',overflow:'hidden',pointerEvents:'auto'});
  const shadow=host.attachShadow({mode:'closed'});
  const left=Math.floor((innerWidth*ratio-w)/2),top=Math.floor((innerHeight*ratio-rows)/2);
  const canvas=el('canvas',{position:'absolute',display:'block',left:(left-4)/ratio+'px',
    top:(top-4)/ratio+'px',width:(w+8)/ratio+'px',height:(rows+8)/ratio+'px'});
  canvas.width=w+8;canvas.height=rows+8;
  shadow.append(canvas);
  const src=canvas.getContext('2d');
  const output=document.createElement('canvas');
  output.width=w;output.height=h;
  const dst=output.getContext('2d',{willReadFrequently:true});
  let stop=false;
  const cancel=e=>{if(e.key==='Escape')stop=true;};
  const verify=()=>{
    check(token);
    if(stop || document.hidden) throw Error(t('Captura cancelada.'));
  };
  window.addEventListener('keydown',cancel,true);
  document.documentElement.append(host);
  try {
    for(let y=0;y<h;y+=rows) {
      const count=Math.min(rows,h-y);
      src.fillStyle='#16cab2';src.fillRect(0,0,w+8,rows+8);
      src.save();src.beginPath();src.rect(4,4,w,count);src.clip();
      src.fillStyle='white';src.fillRect(4,4,w,count);
      src.drawImage(img,4,4-y,w,h);src.restore();
      await pause(y?600:130);
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      verify();
      if(!host.isConnected || ratio!==window.devicePixelRatio) return null;
      const frame=new Image();
      frame.src=(await send({type:'capture'})).data;
      await frame.decode();verify();
      // Reject misplaced captures instead of sending surrounding pixels.
      if(frame.width<left+w+4 || frame.height<top+rows+4) return null;
      for(const x of [left-2,left+w+2]) for(const v of [top-2,top+rows+2]) {
        dst.drawImage(frame,x,v,1,1,0,y,1,1);
        const [r,g,b]=dst.getImageData(0,y,1,1).data;
        if(Math.abs(r-22)>12 || Math.abs(g-202)>12 || Math.abs(b-178)>12) return null;
      }
      dst.drawImage(frame,left,top,w,count,0,y,w,count);
    }
    return {tiles:[{image:output.toDataURL('image/png'),y:0,height:1}],size:[w,h]};
  } finally {
    host.remove();
    window.removeEventListener('keydown',cancel,true);
  }
}
async function directTiles(img, token) {
  await img.decode();
  check(token);
  const width = img.naturalWidth, height = img.naturalHeight;
  if (!width || !height) throw Error(t('Imagen sin cargar.'));
  // A portrait page just over the section limit otherwise runs through OCR twice.
  const targetHeight = Math.max(1, Math.round(width * 1.35));
  const limit = fitsPage(width,height) ? height : targetHeight;
  return tilePlan(height, limit).map(tile => {
    const scale = Math.min(1, 1800 / Math.max(width, tile.h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(tile.h * scale));
    canvas.getContext('2d').drawImage(img, 0, tile.y, width, tile.h, 0, 0, canvas.width, canvas.height);
    return {image:canvas.toDataURL('image/png'), y:tile.y / height, height:tile.h / height};
  });
}
function documentRect(img){const a=img.getBoundingClientRect();return {x:a.left+scrollX,y:a.top+scrollY,w:a.width,h:a.height};}
async function scrollTiles(img,r,token){const root=document.documentElement,body=document.body;const original={x:scrollX,y:scrollY};const styles=[root,body].filter(Boolean).map(e=>({e,behavior:e.style.getPropertyValue('scroll-behavior'),behaviorPriority:e.style.getPropertyPriority('scroll-behavior'),snap:e.style.getPropertyValue('scroll-snap-type'),snapPriority:e.style.getPropertyPriority('scroll-snap-type')}));
if(r.w>innerWidth-2)throw Error(t('La imagen es más ancha que la ventana. Reduce el zoom y vuelve a intentar.'));const plan=tilePlan(r.h,Math.max(1,Math.floor(innerHeight*0.76)));const tiles=[];let stop=false;const cancel=e=>{if(e.key==='Escape')stop=true;};window.addEventListener('keydown',cancel,true);
try{for(const {e} of styles){e.style.setProperty('scroll-behavior','auto','important');e.style.setProperty('scroll-snap-type','none','important');}for(const tile of plan){check(token);if(stop)throw Error(t('Captura cancelada.'));window.scrollTo({left:Math.max(0,r.x-(innerWidth-r.w)/2),top:Math.max(0,r.y+tile.y-innerHeight*0.12),behavior:'instant'});await pause(650);check(token);if(stop)throw Error(t('Captura cancelada.'));const now=documentRect(img);if(!img.isConnected||Math.abs(now.y-r.y)>3||Math.abs(now.x-r.x)>3||Math.abs(now.h-r.h)>3||Math.abs(now.w-r.w)>3)throw Error(t('La página cambió de tamaño durante la captura. Espera a que cargue y reintenta.'));const x=r.x-scrollX,y=r.y+tile.y-scrollY;if(x< -1||y< -1||x+r.w>innerWidth+1||y+tile.h>innerHeight+1)throw Error(t('No se pudo desplazar hasta toda la imagen. Si el lector tiene su propio scroll, usa la selección visible.'));const xx=Math.max(0,x),yy=Math.max(0,y);const data=await cropVisible({x:xx,y:yy,w:Math.min(r.w,innerWidth-xx),h:Math.min(tile.h,innerHeight-yy)},token);check(token);tiles.push({image:data,y:tile.y/r.h,height:tile.h/r.h});}}finally{if(token===epoch)window.scrollTo({left:original.x,top:original.y,behavior:'instant'});for(const v of styles){v.e.style.setProperty('scroll-behavior',v.behavior,v.behaviorPriority);v.e.style.setProperty('scroll-snap-type',v.snap,v.snapPriority);}window.removeEventListener('keydown',cancel,true);}return tiles;}
function mergeTileBlocks(sets){const all=[];for(let k=0;k<sets.length;k++){const {tile,blocks}=sets[k];const priorCount=all.length;const matched=new Set();for(const b of blocks){if(![b.x,b.y,b.w,b.h].every(Number.isFinite)||b.w<8||b.h<8||b.x<0||b.y<0||b.x+b.w>1000.01||b.y+b.h>1000.01||b.w*b.h>350000){all.push({...b,x:0,y:0,w:0,h:0});continue;}const item={...b,y:1000*tile.y+b.y*tile.height,h:b.h*tile.height,...(b.textBox ? {textBox:{...b.textBox,y:1000*tile.y+b.textBox.y*tile.height,h:b.textBox.h*tile.height}} : {})};const area=item.w*item.h;const same=all.findIndex((a,index)=>{if(index>=priorCount||matched.has(index)||!a.w||!a.h)return false;const ix=Math.max(0,Math.min(a.x+a.w,item.x+item.w)-Math.max(a.x,item.x));const iy=Math.max(0,Math.min(a.y+a.h,item.y+item.h)-Math.max(a.y,item.y));const overlap=ix*iy/Math.min(area,a.w*a.h);return overlap>0.6&&(a.original||a.text).trim().toLowerCase().replace(/\s+/g,' ')===(item.original||item.text).trim().toLowerCase().replace(/\s+/g,' ');});if(same<0)all.push(item);else {matched.add(same);if(area>all[same].w*all[same].h)all[same]=item;}}}return all;}
// Measure the wrapped label with the same font and padding that readers see.
function fitLabel(label, height, neighbors) {
  for (let size = 19; size >= 12; size--) {
    label.style.fontSize = size + 'px';
    if (label.scrollWidth > label.clientWidth || label.offsetHeight > height) continue;
    const box = label.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    const clear = neighbors.every(other => box.right + 2 <= other.left || other.right + 2 <= box.left ||
      box.bottom + 2 <= other.top || other.bottom + 2 <= box.top);
    if (clear) return true;
  }
  return false;
}
function translationDetails(trace) {
  const details = el('details', {margin: '6px 0', font: '13px Arial'});
  details.append(el('summary', {}, t('Diagnóstico de Ollama')));
  const states = {off: t('Desactivada'), applied: t('Aplicada'), skipped: t('Se conservó el borrador')};
  for (const [label, value] of [
    [t('Escena descrita por el modelo'), trace.scene || t('Sin descripción')],
    [t('Japonés o texto de origen enviado'), trace.source],
    [t('Borrador'), trace.draft], [t('Revisión'), states[trace.review]], [t('Resultado completo'), trace.final]
  ]) {
    details.append(el('strong', {}, label), el('div', {whiteSpace: 'pre-wrap', marginBottom: '5px'}, value));
  }
  return details;
}
function render(r,blocks,targetLabel){for(const o of overlays)discardOverlay(o);overlays=[];const root=el('div',{all:'initial',display:'block',position:'absolute',left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px',zIndex:'2147483646',pointerEvents:'none'});const shadow=root.attachShadow({mode:'closed'});overlayContents.set(root,shadow);const body=el('div',{position:'absolute',inset:'0'});shadow.append(body);document.body.append(root);const nodes=new Map();const missing=new Set();let currentPanel,placing=false;function valid(b){return [b.x,b.y,b.w,b.h].every(Number.isFinite)&&b.x>=0&&b.y>=0&&b.w*r.w/1000>=4&&b.h*r.h/1000>=4&&b.x+b.w<=1000.01&&b.y+b.h<=1000.01&&b.w*b.h<=350000;}function add(i, box, manual=false) {
  const block = blocks[i];
  const sourceWidth = r.w * box.w / 1000;
  const sourceHeight = r.h * box.h / 1000;
  // Tall source columns often need a little horizontal room in translation.
  const minWidth = Math.min(112,Math.max(72,sourceHeight * 0.65));
  const width = Math.min(r.w, manual || block.anchored ? sourceWidth : Math.max(minWidth, sourceWidth));
  const height = Math.min(r.h, manual || block.anchored ? sourceHeight : Math.max(36, sourceHeight));
  const left = Math.max(0, Math.min(r.w - width, r.w * box.x / 1000 + (sourceWidth - width) / 2));
  const top = Math.max(0, Math.min(r.h - height, r.h * box.y / 1000 + (sourceHeight - height) / 2));
  const node = el('div', {
    position: 'absolute', left: left+'px', top: top+'px', width: width+'px', height: height+'px',
    display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none'
  });
  const span = el('span', {
    color: '#171717', boxSizing: 'border-box', padding: '1px 3px',
    maxWidth: 'min(100%, 24ch)', minWidth: '0', font: '500 19px Arial, sans-serif', lineHeight: '1.22',
    textAlign: 'center', whiteSpace: 'normal', textWrap: 'balance', wordBreak: 'normal', overflowWrap: 'normal'
  });
  // Paint individual lines so a short final line leaves the surrounding artwork visible.
  const lettering = el('span', {
    backgroundColor: 'rgba(252, 250, 246, 0.84)', borderRadius: '0.28em',
    padding: '0 0.12em', boxDecorationBreak: 'clone', webkitBoxDecorationBreak: 'clone'
  }, block.text);
  span.append(lettering);
  span.dir = 'auto';
  node.append(span);
  if (!manual && block.anchored && block.textBox && valid(block.textBox)) {
    const source=block.textBox;
    span.style.position='relative';
    span.style.zIndex='1';
    const maskStyle = {
      position:'absolute', zIndex:'0',
      left:(source.x*r.w/1000-left)+'px',top:(source.y*r.h/1000-top)+'px',
      width:(source.w*r.w/1000)+'px',height:(source.h*r.h/1000)+'px'
    };
    if (block.repair) {
      const patch = el('canvas',maskStyle);
      patch.width = block.repair.width;
      patch.height = block.repair.height;
      const bytes = Uint8ClampedArray.from(atob(block.repair.pixels),ch=>ch.charCodeAt(0));
      patch.getContext('2d').putImageData(new ImageData(bytes,patch.width,patch.height),0,0);
      node.append(patch);
    } else if(block.kind!=='caption') {
      node.append(el('div', {...maskStyle,background:'rgba(250, 248, 244, 0.2)',
        backdropFilter:'blur(3px)',borderRadius:'0.4em'}));
    }
  }
  body.append(node);
  const wasHidden = body.hidden;
  body.hidden = false;
  const neighbors = [];
  for (const [other,placed] of nodes) {
    if (other !== i) neighbors.push(placed.firstElementChild.getBoundingClientRect());
  }
  const fits = fitLabel(span, height, neighbors);
  body.hidden = wasHidden;
  if (!fits) {
    node.remove();
    if (!nodes.has(i)) missing.add(i);
    return false;
  }
  nodes.get(i)?.remove();
  nodes.set(i, node);
  missing.delete(i);
  return true;
}
// Give verified dialogue priority over floating labels when space is tight.
const order=blocks.map((_,i)=>i).sort((a,b)=>Number(!!blocks[b].verified)-Number(!!blocks[a].verified));
let noLocation=0;
for (const i of order) {
  if(valid(blocks[i])) add(i,blocks[i]);
  else { missing.add(i); noLocation++; }
}
if (report) report.placement={unlocated:noLocation,space:missing.size-noLocation};
const controls=el('div',{position:'sticky',top:'0',right:'0',marginLeft:'auto',display:'flex',justifyContent:'flex-end',gap:'3px',pointerEvents:'auto'});const button=t=>el('button',{cursor:'pointer',font:'12px Arial',padding:'4px 6px'},t);const toggle=button('Original');function showOriginal(v){body.hidden=v;toggle.textContent=v?(targetLabel||t('Ver traducción')):'Original';}toggle.onclick=()=>showOriginal(!body.hidden);const close=button('×');close.onclick=()=>{if(placing)return;discardOverlay(root);overlays=overlays.filter(o=>o!==root);};const read=button(t('Leer texto'));
function updateReadLabel() {
  const count = missing.size;
  read.textContent = t('Leer texto') + (count ? ' (' + count + t(' por colocar') + ')' : '');
}
updateReadLabel();
function openPanel(){if(currentPanel?.isConnected)currentPanel.remove();const panel=el('div',{position:'fixed',top:'10%',right:'10px',width:'min(330px,85vw)',maxHeight:'75vh',overflow:'auto',background:'white',color:'black',padding:'14px',boxShadow:'0 2px 15px #555',font:'15px Arial',pointerEvents:'auto',borderRadius:'8px'});const c=button(t('Cerrar'));c.onclick=()=>panel.remove();panel.append(c,el('div',{margin:'8px 0',fontSize:'12px',color:'#555'},t('Pulsa Colocar y arrastra sobre el globo original. No requiere volver a traducir.')));blocks.forEach((b,i)=>{const row=el('div',{borderTop:'1px solid #ddd',padding:'9px 0'});const text=el('div',{whiteSpace:'pre-wrap',marginBottom:'5px'},b.text);text.dir='auto';if(b.original&&b.original!==b.text){const original=el('details',{fontSize:'12px',color:'#555',marginBottom:'5px'});original.open=missing.has(i);original.append(el('summary',{},t('Ver texto original')+(b.regionId?' · #'+b.regionId:' · '+t('Adicional'))),el('div',{whiteSpace:'pre-wrap'},b.original));row.append(original);}const move=button(missing.has(i)?t('Colocar'):t('Reubicar'));move.onclick=async()=>{if(placing)return;placing=true;panel.style.display='none';body.style.visibility='hidden';controls.style.visibility='hidden';const hint=toast(t('Marca el globo original con el ratón. Esc para cancelar.'),true);try{const rect=await select();if(rect&&rect.w>=10&&rect.h>=10){const x=(rect.x+scrollX-r.x)/r.w*1000,y=(rect.y+scrollY-r.y)/r.h*1000;const box={x,y,w:rect.w/r.w*1000,h:rect.h/r.h*1000};
if (x<0 || y<0 || x+box.w>1000.01 || y+box.h>1000.01 || !add(i,box,true)) {
  toast(t('Marca una zona libre dentro de la imagen con espacio para el texto.'));
  return;
}
updateReadLabel();showOriginal(false);move.textContent=t('Reubicar');if(!missing.size){panel.remove();toast(t('Traducción colocada.'));return;}}}finally{hint.remove();body.style.visibility='';controls.style.visibility='';panel.style.display='';placing=false;}};row.append(text);if(b.trace)row.append(translationDetails(b.trace));row.append(move);panel.append(row);});shadow.append(panel);currentPanel=panel;}read.onclick=()=>{if(currentPanel?.isConnected){currentPanel.remove();return;}openPanel();};controls.append(toggle,read,close);shadow.append(controls);overlays.push(root);return missing.size;}
let busy=false;async function start(src,auto=false,privateMode=true){if(busy)return;clearPage();const token=epoch;bindView(null);busy=true;let status;const previous=overlays.slice();try{let r,tiles,inputSize,inputKind='region';const visible=i=>{const a=i.getBoundingClientRect();return a.width>100&&a.height>100&&a.bottom>0&&a.right>0&&a.top<innerHeight&&a.left<innerWidth;};const score=i=>{const a=i.getBoundingClientRect();return Math.max(0,Math.min(innerWidth,a.right)-Math.max(0,a.left))*Math.max(0,Math.min(innerHeight,a.bottom)-Math.max(0,a.top));};const img=src?Array.from(document.images).filter(i=>i.currentSrc===src||i.src===src).sort((a,b)=>score(b)-score(a))[0]:auto?Array.from(document.images).filter(i=>i.naturalWidth>0&&i.naturalHeight>0&&visible(i)).sort((a,b)=>score(b)-score(a))[0]:null;for(const o of previous)o.style.visibility='hidden';if(img){bindView(img);r=documentRect(img);try{tiles=await directTiles(img,token);inputKind='original';check(token);}catch(e){check(token);status=toast(t('Capturando automáticamente toda la imagen. No cambies de pestaña. Esc para cancelar.'),true);await pause(1100);check(token);status.remove();status=null;const fixed=await fixedCapture(img,token);check(token);
if(fixed){inputKind='fixed';tiles=fixed.tiles;inputSize=fixed.size;}
else{inputKind='screen';tiles=await scrollTiles(img,r,token);check(token);tiles=await assemblePage(tiles,r,token);}}}else{if(auto||src)throw Error(t('No se encontró una imagen compatible. Usa Seleccionar región visible.'));const hint=toast(t('Arrastra sobre la región visible. Esc para cancelar.'),true);let v;try{v=await select();}finally{hint.remove();}check(token);if(!v||v.w<10||v.h<10)return;const anchor=Array.from(document.images).find(i=>{const a=i.getBoundingClientRect();return v.x+v.w/2>=a.left&&v.x+v.w/2<=a.right&&v.y+v.h/2>=a.top&&v.y+v.h/2<=a.bottom;});if(anchor)bindView(anchor);r={x:v.x+scrollX,y:v.y+scrollY,w:v.w,h:v.h};tiles=[{image:await cropVisible(v,token),y:0,height:1}];}for(const o of previous)o.style.visibility='visible';check(token);const startedAt=Date.now();const sets=[];const failed=[];let targetLabel,context=[],reviewSkipped=false;status=toast(t('Preparando traducción…'),true);for(let k=0;k<tiles.length;k++){check(token);status.textContent=t('Traduciendo sección ')+(k+1)+t(' de ')+tiles.length+'…';try{const result=await job('translate',tiles[k].image,token,context,privateMode,k+1<tiles.length);if(!result||!Array.isArray(result.blocks))throw Error(t('Respuesta inválida.'));addMetrics(result.metrics);sets.push({tile:tiles[k],blocks:result.blocks});targetLabel=result.targetLabel;context=[...context,...result.blocks.filter(b=>b.original).map(({original,text})=>({original,text}))].slice(-8);reviewSkipped=reviewSkipped||!!result.reviewSkipped;}catch(e){check(token);failed.push({n:k+1,error:e.message});if(!sets.length&&/403|Failed to fetch|no instalado|not installed|cuota|quota/i.test(e.message))throw e;}tiles[k].image=null;}check(token);status.remove();status=null;if(!sets.length)throw Error(failed[0]?.error||t('No se pudo traducir la imagen.'));if(img){const now=documentRect(img);if(!img.isConnected||Math.abs(now.w-r.w)>3||Math.abs(now.h-r.h)>3)throw Error(t('La imagen cambió de tamaño. Vuelve a traducir.'));r=now;}const blocks=mergeTileBlocks(sets);
const unplaced=blocks.length ? render(r,blocks,targetLabel) : 0;
let message;
if (failed.length) message=t('Traducción parcial: fallaron las secciones ')+failed.map(f=>f.n).join(', ')+'. '+failed[0].error;
else if (!blocks.length) message=t('No se detectó texto legible.');
else if (!unplaced) message=t('Imagen procesada: ')+tiles.length+t(' sección(es).');
if(report?.untranslated) message=(message?message+' ':'')+t('Bloques sin traducir')+' '+report.untranslated+'.';
if (unplaced) message=(message ? message+' ' : '')+t('Abre Leer texto para colocar los bloques pendientes.');
if (reviewSkipped) message+=t(' Alguna revisión adicional no estuvo disponible.');
if(report){report.inputKind=inputKind;if(inputSize) report.inputSize=inputSize;report.elapsed=Date.now()-startedAt;report.partial=!!failed.length || !!report.partial;}
toast(message+' · '+((Date.now()-startedAt)/1000).toFixed(1)+' s');}catch(e){if(token===epoch)toast(t(e.message));}finally{status?.remove();for(const o of previous)o.style.visibility='visible';busy=false;}}chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(m.type==='performance' && sender?.id===chrome.runtime.id && sender.url===chrome.runtime.getURL('popup.html')) {
    inspectView();
    reply({report:report?.elapsed!=null ? report : null,busy});
    return;
  }
  if(m.type==='start'){uiLang=m.uiLang||'es';start(m.src,m.auto,m.privateMode!==false);}if(m.type==='clear')clearPage();});})();