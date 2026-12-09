// Shared configuration for popup and translation worker.
const LANGUAGES = Object.freeze({
  ja: ['Japonés','Japanese','japanese'], es: ['Español','Spanish','latin'],
  en: ['Inglés','English','latin'], 'zh-Hans': ['Chino simplificado','Simplified Chinese','han'],
  'zh-Hant': ['Chino tradicional','Traditional Chinese','han'], ko: ['Coreano','Korean','hangul'],
  fr: ['Francés','French','latin'], pt: ['Portugués','Portuguese','latin'],
  de: ['Alemán','German','latin'], it: ['Italiano','Italian','latin'],
  ru: ['Ruso','Russian','cyrillic'], uk: ['Ucraniano','Ukrainian','cyrillic'],
  ar: ['Árabe','Arabic','arabic'], hi: ['Hindi','Hindi','devanagari'],
  th: ['Tailandés','Thai','thai'], vi: ['Vietnamita','Vietnamese','latin'],
  id: ['Indonesio','Indonesian','latin'], tr: ['Turco','Turkish','latin'],
  nl: ['Neerlandés','Dutch','latin'], pl: ['Polaco','Polish','latin'],
  el: ['Griego','Greek','greek'], he: ['Hebreo','Hebrew','hebrew'],
  sv: ['Sueco','Swedish','latin'], ro: ['Rumano','Romanian','latin']
});
function languagePair(c){
  const from=c.sourceLang??'ja', to=c.targetLang??'es';
  if((from!=='auto'&&!Object.hasOwn(LANGUAGES,from))||!Object.hasOwn(LANGUAGES,to))throw Error('Selecciona idiomas válidos.');
  if(from===to)throw Error('Selecciona idiomas de origen y destino diferentes.');
  return {from,to,source:from==='auto'?'automatically detected source language(s)':LANGUAGES[from][1],target:LANGUAGES[to][1],label:LANGUAGES[to][0],script:LANGUAGES[to][2]};
}
const SCRIPT_RE={latin:/\p{Script=Latin}/u,japanese:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,han:/\p{Script=Han}/u,hangul:/\p{Script=Hangul}/u,cyrillic:/\p{Script=Cyrillic}/u,arabic:/\p{Script=Arabic}/u,devanagari:/\p{Script=Devanagari}/u,thai:/\p{Script=Thai}/u,greek:/\p{Script=Greek}/u,hebrew:/\p{Script=Hebrew}/u};
function validTarget(text,pair,original=''){
  if(typeof text!=='string'||!text.trim())return false;
  if(!/\p{L}/u.test(text))return !/\p{L}/u.test(original);
  if(pair.script==='latin')return SCRIPT_RE.latin.test(text)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Thai}\p{Script=Greek}\p{Script=Hebrew}]/u.test(text);
  if(pair.script==='han'&&/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text))return false;
  // Allow standalone Latin names/acronyms, which may legitimately be retained.
  return SCRIPT_RE[pair.script].test(text)||(/^[A-Z][A-Za-z0-9 .&_-]{0,25}$/.test(text)&&text===original.trim());
}
