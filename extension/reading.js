// Directions describe the original artwork. Translated strings retain their own script direction.
function readingGuide(format = 'auto', direction = 'default') {
  const formats = {
    auto: 'Infer the publication layout from the artwork.',
    manga: 'This is manga. By default follow panels and bubbles right to left within a tier, tiers top to bottom.',
    webcomic: 'This is a scrolling webcomic. By default follow panels down the strip; use artwork cues for dialogue within a panel.',
    manhua: 'This is manhua. Infer the original edition’s direction from panel borders, text and visual cues; editions vary.'
  };
  const directions = {
    default: 'Use the layout described above.',
    rtl: 'Explicit override: within each tier read panels right to left, and within each panel follow right-to-left dialogue. Read successive tiers top to bottom.',
    ltr: 'Explicit override: within each tier read panels left to right, and within each panel follow left-to-right dialogue. Read successive tiers top to bottom.',
    vertical: 'Explicit override: follow the strip top to bottom, completing each panel before the next. Use visual cues when bubbles share a height.'
  };
  return [formats[format] || formats.auto, directions[direction] || directions.default,
    'Keep original coordinates. Never mirror the image or derive reading order from the target language. Finish each panel before the next. Number panels and bubbles in narrative order using panel and sequence, starting at 1; same-panel bubbles share their panel number.'].join(' ');
}

function applyReadingOrder(blocks, layout = {}) {
  // Preserve model array order on missing or conflicting indices, rather than guessing from geometry.
  const keys = new Set();
  for (const block of blocks) {
    const key = block.panel + '/' + block.sequence;
    if (!Number.isInteger(block.panel) || block.panel < 1 ||
        !Number.isInteger(block.sequence) || block.sequence < 1 || keys.has(key)) return blocks;
    keys.add(key);
  }
  const ordered = blocks.slice().sort((a,b)=>a.panel-b.panel || a.sequence-b.sequence);
  const direction = layout.direction === 'default' || !layout.direction
    ? (layout.format === 'manga' ? 'rtl' : null) : layout.direction;
  if (direction !== 'rtl' && direction !== 'ltr') return ordered;
  // Correct only adjacent balloons in the same panel that clearly share a tier.
  // Keep the model order for captions, overlapping columns and staggered tiers.
  const dialogue = b => (b.kind==='speech' || b.kind==='thought') && b.w>0 && b.h>0;
  function sameTier(a,b) {
    const sharedHeight = Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
    return a.panel===b.panel && (a.x+a.w<=b.x || b.x+b.w<=a.x) &&
      sharedHeight >= Math.min(a.h,b.h)/2;
  }
  const result=[];
  for (let i=0;i<ordered.length;) {
    const tier=[ordered[i++]];
    while (dialogue(tier[0]) && i<ordered.length && dialogue(ordered[i]) &&
        tier.every(b=>sameTier(b,ordered[i]))) tier.push(ordered[i++]);
    const byPosition=tier.slice().sort((a,b)=>direction==='rtl' ? b.x-a.x : a.x-b.x);
    result.push(...byPosition);
  }
  const previous = new Map(ordered.map((b,i)=>[b,ordered[i-1]]));
  return result.map((b,i)=>({...b,sequence:ordered[i].sequence,
    continuesPrevious:!!b.continuesPrevious && i>0 && b.panel===result[i-1].panel && previous.get(b)===result[i-1]}));
}
