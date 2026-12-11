importScripts('ui.js', 'privacy.js');

const defaults = {uiLang:'es',format:'auto',direction:'default',provider:'local',
  geminiModel:'gemini-3.1-flash-lite',localModel:'qwen3-vl:4b-instruct',
  sourceLang:'ja',targetLang:'es',textFirst:true,reviewQuality:true,translationMode:null,privateMode:true};
async function config() {
  const c = {...defaults, ...await chrome.storage.local.get(Object.keys(defaults))};
  c.privateMode = c.privateMode !== false;
  if (c.privateMode) c.provider = 'local';
  else if (c.provider === 'gemini') Object.assign(c, await chrome.storage.session.get('geminiKey'));
  return c;
}
chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
// Apply changes in order so a slow icon load cannot restore a previous mode.
let toolbarUpdate = Promise.resolve();
function refreshToolbar() {
  toolbarUpdate = toolbarUpdate.catch(() => {}).then(async () => {
    const {privateMode,uiLang} = await chrome.storage.local.get(['privateMode','uiLang']);
    const isPrivate = privateMode !== false;
    const mode = isPrivate ? 'private' : 'standard';
    const path = Object.fromEntries([16,24,32,48].map(size => [size, 'icons/' + mode + '-' + size + '.png']));
    const label = fitText(uiLang, isPrivate ? 'Modo privado' : 'Modo estándar');
    await Promise.all([
      chrome.action.setIcon({path}),
      chrome.action.setTitle({title:'Free Image Translator · ' + label})
    ]);
  });
  return toolbarUpdate;
}
chrome.runtime.onStartup.addListener(refreshToolbar);
chrome.runtime.onInstalled.addListener(async () => {
  const {uiLang} = await chrome.storage.local.get('uiLang');
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id:'translate', title:fitText(uiLang,'Traducir imagen completa'), contexts:['image']
  }));
  await refreshToolbar();
});
let generation = 0;
const offscreenURL = chrome.runtime.getURL('offscreen.html');
function offscreenContexts() {
  return chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'], documentUrls:[offscreenURL]});
}
async function resetSessions() {
  const purge = async () => {
    if ((await offscreenContexts()).length)
      await chrome.runtime.sendMessage({target:'offscreen', type:'purge'});
  };
  const clearViews = async () => {
    const tabs = await chrome.tabs.query({});
    await Promise.allSettled(tabs.map(tab => chrome.tabs.sendMessage(tab.id,{type:'clear'}, {frameId:0})));
  };
  await Promise.all([purge(), clearViews()]);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.uiLang)
    chrome.contextMenus.update('translate', {title:fitText(changes.uiLang.newValue,'Traducir imagen completa')});
  const toolbar = (changes.privateMode || changes.uiLang) ? refreshToolbar() : undefined;
  if (changes.privateMode && (changes.privateMode.oldValue !== false) !== (changes.privateMode.newValue !== false)) {
    generation++;
    return Promise.all([resetSessions(),toolbar]);
  }
  return toolbar;
});
async function start(tab,src,auto=false) {
  if (tab?.id == null) throw Error('No hay pestaña de lectura.');
  const [injected] = await chrome.scripting.executeScript({target:{tabId:tab.id},files:['ui.js','page.js']});
  const {uiLang, privateMode} = await config();
  await chrome.tabs.sendMessage(tab.id,{type:'start',src,auto,uiLang,privateMode},{documentId:injected.documentId});
}
chrome.contextMenus.onClicked.addListener((info,tab) => {
  if (info.menuItemId === 'translate') start(tab,info.srcUrl).catch(()=>{});
});
let creating;
async function offscreen() {
  if ((await offscreenContexts()).length) return;
  if (!creating) creating = chrome.offscreen.createDocument({url:'offscreen.html',reasons:['WORKERS'],
    justification:'Run the translation worker and cancel private work when its reading document disconnects.'
  }).finally(()=>{creating=null;});
  await creating;
}
async function submit(m, owner) {
  const current = generation;
  const c = await config();
  if (m.op === 'translate' && c.privateMode) throw Error('El modo privado requiere una sesión local.');
  await offscreen();
  if (current !== generation) throw Error('La configuración cambió. Vuelve a traducir.');
  const id = crypto.randomUUID();
  const ack = await chrome.runtime.sendMessage({target:'offscreen',type:'submit',id,op:m.op,owner,config:c,
    ...(m.op === 'translate' ? translationInput(m) : {})});
  if (!ack?.ok) throw Error(ack?.error || 'Sin respuesta de la extensión.');
  return {id};
}
async function handle(m,s) {
  if (s.id !== chrome.runtime.id) throw Error('Operación inválida');
  const popup = s.url === chrome.runtime.getURL('popup.html');
  const page = readingDocument(s);
  const owner = page ? s.tab.id + ':' + s.documentId : 'popup';
  if (m.type === 'privateConfig' && !s.tab && s.url === offscreenURL) {
    const c = await config();
    if (!c.privateMode) throw Error('La configuración cambió. Vuelve a traducir.');
    return c;
  }
  if (m.type === 'preparePrivate' && page) {
    if (!(await config()).privateMode) throw Error('La configuración cambió. Vuelve a traducir.');
    await offscreen();
    return {ok:true};
  }
  if (m.type === 'startTab' && popup) {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    await start(tab,null,m.auto);
    return {ok:true};
  }
  if (m.type === 'clearTab' && popup) {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (tab?.id == null) throw Error('No hay pestaña.');
    try { await chrome.tabs.sendMessage(tab.id,{type:'clear'},{frameId:0}); }
    catch(e) { if (!/Receiving end does not exist|Could not establish connection/i.test(e.message)) throw e; }
    return {ok:true};
  }
  if (m.type === 'capture' && page) {
    const active = async () => (await chrome.tabs.query({active:true,windowId:s.tab.windowId}))[0]?.id === s.tab.id;
    if (!await active()) throw Error('Vuelve a la pestaña de lectura.');
    const data = await chrome.tabs.captureVisibleTab(s.tab.windowId,{format:'png'});
    if (!await active()) throw Error('Vuelve a la pestaña de lectura.');
    return {data};
  }
  if (m.type === 'job' && ((page && m.op === 'translate') || (popup && ['test','models'].includes(m.op))))
    return submit(m,owner);
  if (m.type === 'poll' && (page || popup) && typeof m.id === 'string')
    return chrome.runtime.sendMessage({target:'offscreen',type:'poll',id:m.id,owner});
  throw Error('Operación inválida');
}
chrome.runtime.onMessage.addListener((m,s,reply) => {
  if (!m || m.target || !['startTab','clearTab','capture','job','poll','preparePrivate','privateConfig'].includes(m.type)) return;
  handle(m,s).then(reply).catch(e=>reply({error:e.message}));
  return true;
});

refreshToolbar();
