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

function applyReadingOrder(blocks) {
  // Preserve model array order on missing or conflicting indices, rather than guessing from geometry.
  const keys = new Set();
  for (const block of blocks) {
    const key = block.panel + '/' + block.sequence;
    if (!Number.isInteger(block.panel) || block.panel < 1 ||
        !Number.isInteger(block.sequence) || block.sequence < 1 || keys.has(key)) return blocks;
    keys.add(key);
  }
  return blocks.slice().sort((a, b) => a.panel - b.panel || a.sequence - b.sequence);
}
