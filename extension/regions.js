// Local pixel analysis supplies anchors for vertical text before the vision model reads it.
// All buffers and crops live only in the current worker request.
function connectedPixels(mask, width, height, visit) {
  const seen = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let head = 0, tail = 1, left = width, top = height, right = 0, bottom = 0;
    queue[0] = start;
    seen[start] = 1;
    while (head < tail) {
      const p = queue[head++], x = p % width, y = Math.floor(p / width);
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,y); bottom = Math.max(bottom,y);
      const neighbors = [x > 0 ? p-1 : -1, x+1 < width ? p+1 : -1, p-width, p+width];
      for (const n of neighbors) {
        if (n >= 0 && n < mask.length && mask[n] && !seen[n]) {
          seen[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    visit({x:left,y:top,w:right-left+1,h:bottom-top+1,area:tail},queue.subarray(0,tail));
  }
}
function regionUnion(boxes) {
  const x = Math.min(...boxes.map(b=>b.x)), y = Math.min(...boxes.map(b=>b.y));
  return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
}
function groupRegions(boxes, adjacent) {
  const parents = boxes.map((_,i)=>i);
  function root(i) {
    while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; }
    return i;
  }
  for (let i=0;i<boxes.length;i++) for (let j=0;j<i;j++) {
    if (adjacent(boxes[i],boxes[j])) parents[root(i)] = root(j);
  }
  const groups = new Map();
  boxes.forEach((b,i)=>{
    const key = root(i);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(b);
  });
  return Array.from(groups.values());
}
function overlapArea(a,b) {
  return Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)) *
    Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
}
function paddedRegion(b, horizontal, vertical, width, height) {
  const x=Math.max(0,b.x-horizontal),y=Math.max(0,b.y-vertical);
  return {x,y,w:Math.min(width,b.x+b.w+horizontal)-x,h:Math.min(height,b.y+b.h+vertical)-y};
}
// Restore only stroke pixels and their antialiased edges. Sample both sides of
// the stroke on the same row so horizontal gradients survive the overlay.
function restoreInk(image, bounds, ink) {
  const {data, width} = image;
  const {x, y, w, h} = bounds;
  if (w*h > 120000) return null;
  const rgba = new Uint8ClampedArray(w*h*4);
  let painted = 0;
  for (let row=0; row<h; row++) {
    const offset = (y+row)*width+x;
    for (let col=0; col<w; col++) {
      if (!ink[offset+col]) continue;
      const start = col;
      while (col+1<w && ink[offset+col+1]) col++;
      if (col-start>36) continue;
      const sides = [start-1, col+1].filter(i => {
        if (i<0 || i>=w) return false;
        const p = (offset+i)*4;
        return Math.min(data[p],data[p+1],data[p+2])>155;
      });
      if (!sides.length) continue;
      const left = (offset+sides[0])*4;
      const right = (offset+sides[sides.length-1])*4;
      for (let i=start;i<=col;i++) {
        const t = (i-start+1)/(col-start+2);
        const p = (row*w+i)*4;
        for (let channel=0;channel<3;channel++) {
          rgba[p+channel] = data[left+channel]*(1-t)+data[right+channel]*t;
        }
        rgba[p+3] = 255;
        painted++;
      }
    }
  }
  if (!painted || painted>w*h*0.65) return null;
  let binary = '';
  for (let i=0;i<rgba.length;i+=8192) binary+=String.fromCharCode(...rgba.subarray(i,i+8192));
  return {width:w,height:h,pixels:btoa(binary)};
}
// A missed character can split one vertical line inside a multi-column
// dialogue. Require a unique aligned continuation and an unobstructed gap.
function recoverColumnTails(clusters,parts,size,dark,width) {
  const loose=parts.filter(p=>p.glyphCount===1 || clusters.some(g=>g.length===1 && g[0]===p));
  for(const group of clusters) {
    if(group.length<2) continue;
    const box=regionUnion(group);
    for(const a of group) {
      if(a.w>1.7*size || a.h<size || a.h<2*size && box.h<4*size) continue;
      const matches=loose.filter(b=>{
        const gap=b.y-a.y-a.h;
        return !b.consumed && gap>size*1.1 && gap<=size*2.25 &&
          b.w>=size*0.55 && b.w<=size*1.7 && b.h>=size*0.65 &&
          Math.abs(b.x+b.w/2-a.x-a.w/2)<=size*0.42 &&
          (b.y<box.y+box.h || b.h<=size*1.7 && a.h>=size*4);
      });
      if(matches.length!==1) continue;
      const b=matches[0];
      const left=Math.max(0,Math.floor(a.x-size/2)),right=Math.min(width,Math.ceil(a.x+a.w+size/2));
      let divider=false;
      for(let y=a.y+a.h;y<b.y;y++) {
        let count=0;
        for(let x=left;x<right;x++) count+=dark[y*width+x];
        if(count>=(right-left)*0.85){divider=true;break;}
      }
      if(divider) continue;
      Object.assign(a,regionUnion([a,b]),{glyphCount:a.glyphCount+b.glyphCount});
      b.consumed=true;
    }
  }
  for(let i=clusters.length-1;i>=0;i--)
    if(clusters[i].length===1 && clusters[i][0].consumed) clusters.splice(i,1);
}

// Oversized outlined vertical lettering often spans several panels.
// Its white rims form a regular stack well beyond the normal glyph scale.
function sideTitles(white,width,height) {
  const rims=[];
  connectedPixels(white,width,height,b=>{
    if((b.x+b.w<width*.32 || b.x>width*.68) && b.w>=width*.065 && b.w<=width*.22 &&
       b.h>=b.w*.7 && b.h<=b.w*3.6 && b.area>=b.w*b.h*.09 && b.area<=b.w*b.h*.6) rims.push(b);
  });
  if(rims.length>80) return [];
  return groupRegions(rims,(a,b)=>{
    const unit=Math.min(a.w,b.w);
    return Math.abs(a.x+a.w/2-b.x-b.w/2)<unit*.25 && Math.max(a.w,b.w)<=unit*1.6 &&
      Math.max(a.y,b.y)-Math.min(a.y+a.h,b.y+b.h)<=unit*.32;
  }).filter(g=>g.length>=3).map(regionUnion).filter(b=>b.h>height*.45 && b.h>b.w*4);
}

// Thin breaks in outlined balloons can connect their white interior to
// the page. Shrink the paper mask twice, then recover only compact ink
// components surrounded by that same connected interior.
function refinePaperGroups(candidates,white,dark,width,height,size,ink) {
  let paper=white;
  for(let k=0;k<2;k++) {
    const next=new Uint8Array(paper.length);
    for(let p=width+1;p<paper.length-width-1;p++)
      next[p]=paper[p] && paper[p-1] && paper[p+1] && paper[p-width] && paper[p+width];
    paper=next;
  }
  const outlines=[];
  const labels=new Uint16Array(paper.length);
  connectedPixels(paper,width,height,(b,pixels)=>{
    if(b.w>=size*3 && b.w<=width*.32 && b.h>=size*4 && b.h<height*.45 &&
        b.x>2 && b.y>2 && b.x+b.w<width-2 && b.y+b.h<height-2 &&
        b.area>b.w*b.h*.36 && b.area<b.w*b.h*.88) {
      const inside=candidates.filter(c=>overlapArea(c,b)>=c.w*c.h*.86);
      if(inside.length) {
        const id=outlines.length+1;
        for(const p of pixels) labels[p]=id;
        outlines.push({id,box:b,inside,parts:[]});
      }
    }
  });
  if(!outlines.length || outlines.length>24) return;
  connectedPixels(dark,width,height,(b,pixels)=>{
    if(b.area<4 || b.w>size*2.4 || b.h>size*2.4) return;
    for(const o of outlines) {
      const a=o.box;
      if(b.x<a.x+2 || b.y<a.y+2 || b.x+b.w>a.x+a.w-2 || b.y+b.h>a.y+a.h-2) continue;
      const cx=b.x+Math.floor(b.w/2),cy=b.y+Math.floor(b.h/2);
      const margin=4;
      const probes=[cy*width+b.x-margin,cy*width+b.x+b.w+margin,
        (b.y-margin)*width+cx,(b.y+b.h+margin)*width+cx];
      if(probes.filter(p=>labels[p]===o.id).length<2 || probes.filter(p=>white[p]).length<3) continue;
      o.parts.push(b);
      if(ink && probes.every(p=>labels[p]===o.id)) for(const p of pixels) ink[p]=1;
    }
  });
  for(const {inside,parts} of outlines) {
    if(parts.length<8 || inside.some(c=>!candidates.includes(c))) continue;
    const bounds=regionUnion([...inside,...parts]);
    if(candidates.some(b=>!inside.includes(b) && overlapArea(bounds,b)>0.2*b.w*b.h)) continue;
    if(bounds.w>width*.32 || bounds.h>height*.45) continue;
    const first=inside[0];
    Object.assign(first,bounds,{estimatedChars:inside.reduce((n,b)=>n+b.estimatedChars,0)});
    for(const b of inside.slice(1)) candidates.splice(candidates.indexOf(b),1);
  }
}

function findVerticalRegions(image, restore=false, textFirst=false) {
  const {data,width,height} = image;
  if (width*height>1600000 || width<80 || height<80) return [];
  // Downsampling softens glyph edges and their white surround.
  const small=textFirst && width<600;
  const ink = restore ? new Uint8Array(width*height) : null;
  const dark = new Uint8Array(width*height), white = new Uint8Array(dark.length);
  for (let p=0;p<dark.length;p++) {
    const r=data[p*4],g=data[p*4+1],b=data[p*4+2];
    const lo=Math.min(r,g,b),hi=Math.max(r,g,b);
    dark[p]=hi<(small?145:125);
    white[p]=lo>(small?180:195) && hi-lo<45;
  }
  const minGlyph=Math.max(2,Math.round(width/200));
  const minArea=Math.max(3,Math.round(8*(width/800)**2));
  const halo=Math.max(small?2:1,Math.round(width/400));
  const glyphs=[], marks=[], maxSize=Math.max(18,Math.min(width,height)*(textFirst?0.055:0.045));
  connectedPixels(dark,width,height,(box,pixels)=>{
    if (box.w>maxSize || box.h>maxSize || box.area<2) return;
    // Dark letters on pale paper or a pale outline. Long drawing strokes are excluded.
    const surrounding=new Set();
    for (const p of pixels) {
      const x=p%width,y=Math.floor(p/width);
      for (let dy=-halo;dy<=halo;dy++) for (let dx=-halo;dx<=halo;dx++) {
        if (Math.abs(dx)+Math.abs(dy)>halo || x+dx<0 || x+dx>=width || y+dy<0 || y+dy>=height) continue;
        const n=p+dy*width+dx;
        if (!dark[n]) surrounding.add(n);
      }
    }
    let light=0;
    for (const n of surrounding) light+=white[n];
    if (surrounding.size && light/surrounding.size>=0.6) {
      if (box.w>=minGlyph && box.h>=minGlyph && box.area>=minArea) glyphs.push(box);
      else marks.push(box);
      if (ink) {
        for (const p of pixels) {
          ink[p] = 1;
          if (p%width) ink[p-1] = 1;
          if (p%width<width-1) ink[p+1] = 1;
          if (p>=width) ink[p-width] = 1;
          if (p+width<ink.length) ink[p+width] = 1;
        }
      }
    }
  });
  if (glyphs.length<6 || glyphs.length>1200) return [];
  const sizes=glyphs.map(g=>Math.max(g.w,g.h)).sort((a,b)=>a-b);
  const size=sizes[Math.floor(sizes.length*0.7)];
  if (size<10) return []; // Very small glyphs fragment after resampling; use ordinary visual OCR.
  const parts=groupRegions(glyphs,(a,b)=>{
    const gapX=Math.max(a.x,b.x)-Math.min(a.x+a.w,b.x+b.w);
    const gapY=Math.max(a.y,b.y)-Math.min(a.y+a.h,b.y+b.h);
    return gapX<=Math.max(3,size*0.25) && gapY<=size*1.1;
  }).map(g=>({...regionUnion(g),glyphCount:g.length}));
  const columns=parts.filter(g=>g.glyphCount>=2);
  function dividerBetween(a,b) {
    const left=a.x<b.x?a:b, right=a.x<b.x?b:a;
    const top=Math.max(a.y,b.y), bottom=Math.min(a.y+a.h,b.y+b.h);
    if (bottom-top<size*1.2) return false;
    let covered=0;
    for(let y=top;y<bottom;y++) {
      for(let x=left.x+left.w;x<right.x;x++) {
        if(dark[y*width+x]) { covered++; break; }
      }
    }
    return covered/(bottom-top)>0.65;
  }
  const clusters=groupRegions(columns,(a,b)=>{
    const gap=Math.max(a.x,b.x)-Math.min(a.x+a.w,b.x+b.w);
    const shared=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
    // An isolated horizontal mark can widen the bounding rectangle of a
    // vertical column. Merge only physically overlapping, aligned columns.
    if (textFirst && gap<0 && Math.abs(a.y-b.y)<=size &&
        shared>=0.75*Math.min(a.h,b.h) && Math.min(a.h,b.h)>=size*2.5 &&
        Math.min(a.w,b.w)<=size*1.7 && Math.max(a.w,b.w)<=size*4.25 &&
        a.glyphCount>=3 && b.glyphCount>=3) return true;
    // Allow a missed leading glyph in one of two substantially aligned columns.
    const staggered=textFirst && gap<=size && Math.abs(a.y-b.y)<=size*2.1 &&
      shared>=0.7*Math.min(a.h,b.h) && Math.min(a.h,b.h)>=size*2 && Math.max(a.w,b.w)<=size*1.8;
    return gap>=0 && ((gap<=size*1.1 && Math.abs(a.y-b.y)<=size*1.25) || staggered) && !dividerBetween(a,b);
  });
  if(textFirst) recoverColumnTails(clusters,parts,size,dark,width);
  const regions=clusters.filter(g=>g.some(c=>c.h>=c.w*1.6 && c.h>=size*1.8)).map(g=>({...regionUnion(g),glyphCount:g.reduce((n,b)=>n+b.glyphCount,0),
    estimatedChars:g.reduce((n,b)=>n+Math.max(1,Math.round(b.h/(size*1.5))),0)}));
  for (const region of regions) {
    const punctuation=marks.filter(m=>m.x>=region.x-1 && m.x+m.w<=region.x+region.w+1 &&
      m.y>=region.y-size*0.4 && m.y+m.h<=region.y+region.h+size*1.6);
    Object.assign(region,regionUnion([region,...punctuation]));
  }
  // Leave tiny fragments to the full page pass when larger lines exist.
  const substantial=small && regions.filter(b=>b.h>=size*5 && b.glyphCount>=4).length>=3;
  const candidates=regions.filter(b=>(!substantial || b.h>=size*3.2 || b.w>=size*1.6) && b.w<width*0.45 && b.h<height*0.65 && b.glyphCount>=4);
  if (candidates.length>24) return [];
  // A narrow column already covered by a wider crop needs no second ID.
  if(textFirst) for(let i=candidates.length-1;i>=0;i--) {
    const b=candidates[i];
    if(candidates.some(a=>a.w>=b.w*1.6 && a.h>=b.h &&
        overlapArea(a,b)>=b.w*b.h*0.95)) candidates.splice(i,1);
  }
  if(textFirst && candidates.length) refinePaperGroups(candidates,white,dark,width,height,size,ink);
  // A closed pale region can provide extra horizontal room inside an outlined balloon.
  if(textFirst) for(const title of sideTitles(white,width,height)) {
    for(let i=candidates.length-1;i>=0;i--) {
      const b=candidates[i];
      const end=title.y+title.h;
      const tail=Math.abs(b.x+b.w/2-title.x-title.w/2)<title.w*.3 &&
        b.y>=end-title.w && b.y<=end+title.w*.3 && b.w<title.w &&
        b.y+b.h<=end+title.w*1.7;
      if(tail || overlapArea(title,b)>0.5*b.w*b.h) {
        if(tail) title.h=Math.max(title.h,b.y+b.h-title.y);
        candidates.splice(i,1);
      }
    }
    candidates.push({...title,sideTitle:true,estimatedChars:Math.round(title.h/title.w)});
  }
  const barrier = new Uint8Array(dark.length);
  for(let p=0;p<barrier.length;p++) barrier[p]=Math.min(data[p*4],data[p*4+1],data[p*4+2])<140;
  const dilated = new Uint8Array(barrier.length), background = new Uint8Array(barrier.length);
  for(let y=1;y<height-1;y++) for(let x=1;x<width-1;x++) {
    const p=y*width+x;
    dilated[p]=barrier[p] || barrier[p-1] || barrier[p+1] || barrier[p-width] || barrier[p+width];
  }
  for(let y=1;y<height-1;y++) for(let x=1;x<width-1;x++) {
    const p=y*width+x;
    background[p]=!(dilated[p] && dilated[p-1] && dilated[p+1] && dilated[p-width] && dilated[p+width]);
  }
  const balloons=[];
  connectedPixels(background,width,height,box=>{
    if (box.x<=1 || box.y<=1 || box.x+box.w>=width-1 || box.y+box.h>=height-1 ||
        box.w<30 || box.h<40 || box.w>width*0.45 || box.area/(box.w*box.h)<0.67) return;
    const inside=candidates.filter(c=>overlapArea(c,box)>=c.w*c.h*0.95);
    if (inside.length===1) balloons.push({box,text:inside[0]});
  });
  return candidates.sort((a,b)=>a.y-b.y || b.x-a.x).map((text,index)=>{
    const balloon=balloons.filter(b=>b.text===text).sort((a,b)=>a.box.area-b.box.area)[0]?.box;
    const crop=paddedRegion(text,size*0.45,size*0.45,width,height);
    let layout;
    if (textFirst) {
      // Grow symmetrically around the ink. A pale enclosure may limit
      // the margins, but its centre never determines the text position.
      const cx=text.x+text.w/2,cy=text.y+text.h/2;
      let dx=Math.min(Math.max(size*0.55,(size*4.8-text.w)/2),text.x,width-text.x-text.w);
      let dy=Math.min(size*0.6,text.y,height-text.y-text.h);
      if (balloon) {
        dx=Math.min(dx,Math.max(2,Math.min(cx-balloon.x,balloon.x+balloon.w-cx)-text.w/2-3));
        dy=Math.min(dy,Math.max(2,Math.min(cy-balloon.y,balloon.y+balloon.h-cy)-text.h/2-3));
      }
      for (const other of candidates) {
        if (other===text) continue;
        const gapX=Math.max(text.x,other.x)-Math.min(text.x+text.w,other.x+other.w);
        const gapY=Math.max(text.y,other.y)-Math.min(text.y+text.h,other.y+other.h);
        if (gapX>=0 && gapY<size*1.2) dx=Math.min(dx,Math.max(2,gapX/2-2));
        if (gapY>=0 && gapX<0) dy=Math.min(dy,Math.max(2,gapY/2-2));
      }
      layout=paddedRegion(text,dx,dy,width,height);
    } else if (balloon) {
      layout={x:balloon.x+balloon.w*0.17,y:balloon.y+balloon.h*0.14,w:balloon.w*0.66,h:balloon.h*0.72};
    } else {
      layout=paddedRegion(text,Math.max(size*0.5,(size*4.6-text.w)/2),size*0.5,width,height);
    }
    // Preserve the original glyph footprint. Limit expansion when another group is nearby.
    layout=regionUnion([layout,paddedRegion(text,2,2,width,height)]);
    if (!textFirst) for (const other of candidates) {
      if (other===text || other.y+other.h<layout.y || other.y>layout.y+layout.h) continue;
      if(other.x>=text.x+text.w) layout.w=Math.min(layout.w,(text.x+text.w+other.x)/2-layout.x-2);
      if(other.x+other.w<=text.x) {
        const left=Math.max(layout.x,(other.x+other.w+text.x)/2+2);
        layout.w-=left-layout.x;layout.x=left;
      }
    }
    const normalized=b=>({x:1000*b.x/width,y:1000*b.y/height,w:1000*b.w/width,h:1000*b.h/height});
    const bounds = paddedRegion(text,2,2,width,height);
    const repair = ink && !text.sideTitle ? restoreInk(image,bounds,ink) : null;
    return {id:index+1,crop,...(text.sideTitle?{sideTitle:true}:{}),textBox:normalized(bounds),estimatedChars:text.estimatedChars,repair,...normalized(layout)};
  });
}
// Columns can start at different heights within one row of dialogue.
function orderCrops(regions, config) {
  if (config.direction==='vertical' || (config.format==='manhua' && config.direction!=='rtl' && config.direction!=='ltr')) return regions;
  const pending=regions.slice().sort((a,b)=>a.textBox.y-b.textBox.y);
  const ordered=[];
  while (pending.length) {
    const row=[pending.shift()];
    for (let i=0;i<pending.length;) {
      const b=pending[i].textBox;
      const sameRow=row.every(({textBox:a})=>{
        const overlap=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
        return overlap>=0.45*Math.min(a.h,b.h) && (a.x+a.w<=b.x || b.x+b.w<=a.x);
      });
      if (sameRow) row.push(pending.splice(i,1)[0]);
      else i++;
    }
    row.sort((a,b)=>config.direction==='ltr' ? a.x-b.x : b.x-a.x);
    ordered.push(...row);
  }
  return ordered.map((region,i)=>({...region,id:i+1}));
}
async function canvasBase64(canvas) {
  const blob=await canvas.convertToBlob({type:'image/png'});
  const bytes=new Uint8Array(await blob.arrayBuffer());
  let binary='';
  for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
// Only the extra OCR pass sees this reduced copy. Never edit the source,
// crop sheet, translation image or on-page artwork.
async function supplementalPage(canvas,anchors) {
  const copy=new OffscreenCanvas(canvas.width,canvas.height);
  const ctx=copy.getContext('2d');
  ctx.drawImage(canvas,0,0);
  ctx.fillStyle='white';
  for (const {textBox:b} of anchors) {
    const x=Math.round(b.x*canvas.width/1000),y=Math.round(b.y*canvas.height/1000);
    ctx.fillRect(x,y,Math.round(b.w*canvas.width/1000),Math.round(b.h*canvas.height/1000));
  }
  return canvasBase64(copy);
}
async function prepareRegionCrops(image, config, needsSheet=true) {
  if (!['ja','zh-Hans','zh-Hant'].includes(config.sourceLang ?? 'ja') || config.format==='webcomic' || typeof OffscreenCanvas==='undefined' || typeof createImageBitmap==='undefined') return null;
  let bitmap;
  try {
    const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0));
    bitmap=await createImageBitmap(new Blob([bytes]));
    const scale=Math.min(1,800/bitmap.width,1600/bitmap.height);
    const canvas=new OffscreenCanvas(Math.round(bitmap.width*scale),Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const textFirst=config.textFirst===true && ['auto','manga'].includes(config.format||'auto') && config.translationMode!=='fast';
    const regions=orderCrops(findVerticalRegions(ctx.getImageData(0,0,canvas.width,canvas.height),true,textFirst),config);
    if (!regions.length) return null;
    if (!needsSheet) return {regions};
    // Fixed cells keep labels out of the artwork and make source regions unambiguous.
    const cols=Math.min(4,regions.length),cellW=200,cellH=280;
    const sheet=new OffscreenCanvas(cols*cellW,Math.ceil(regions.length/cols)*cellH);
    const draw=sheet.getContext('2d');
    draw.fillStyle='white';draw.fillRect(0,0,sheet.width,sheet.height);
    regions.forEach((region,i)=>{
      const x=(i%cols)*cellW,y=Math.floor(i/cols)*cellH,c=region.crop;
      draw.fillStyle='black';draw.font='bold 20px sans-serif';draw.fillText('#'+region.id,x+10,y+24);
      const zoom=Math.min((cellW-20)/c.w,(cellH-45)/c.h,3);
      // Detect on a small canvas but read the original pixels of fine strokes.
      const pixels=textFirst?bitmap:canvas;
      const sx=pixels.width/canvas.width,sy=pixels.height/canvas.height;
      draw.drawImage(pixels,c.x*sx,c.y*sy,c.w*sx,c.h*sy,x+(cellW-c.w*zoom)/2,y+35,c.w*zoom,c.h*zoom);
    });
    const prepared={regions,image:await canvasBase64(sheet)};
    if (textFirst) prepared.supplement=anchors=>supplementalPage(canvas,anchors);
    return prepared;
  } catch {
    return null; // Ordinary visual OCR still works when pixel analysis is unavailable.
  } finally { bitmap?.close(); }
}
