importScripts('ui.js');
const defaults={uiLang:'es',format:'auto',direction:'default',provider:'local',geminiModel:'gemini-3.1-flash-lite',localModel:'qwen3-vl:4b-instruct',sourceLang:'ja',targetLang:'es',reviewQuality:true};
async function config(){return {...defaults,...await chrome.storage.local.get(Object.keys(defaults)),...await chrome.storage.session.get('geminiKey')};}
function menuTitle(locale) { return fitText(locale,'Traducir imagen completa'); }
chrome.runtime.onInstalled.addListener(async () => {
  const {uiLang} = await chrome.storage.local.get('uiLang');
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id:'translate', title:menuTitle(uiLang), contexts:['image']
  }));
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.uiLang)
    chrome.contextMenus.update('translate', {title:menuTitle(changes.uiLang.newValue)});
});
async function start(tab,src,auto=false){if(!tab?.id)throw Error('No hay pestaña de lectura.');await chrome.scripting.executeScript({target:{tabId:tab.id},files:['ui.js','page.js']});const {uiLang} = await chrome.storage.local.get('uiLang');await chrome.tabs.sendMessage(tab.id,{type:'start',src,auto,uiLang});}
chrome.contextMenus.onClicked.addListener((info,tab)=>{if(info.menuItemId==='translate')start(tab,info.srcUrl).catch(e=>console.error(e));});
let creating;async function offscreen(){if((await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')]})).length)return;if(!creating)creating=chrome.offscreen.createDocument({url:'offscreen.html',reasons:['WORKERS'],justification:'Ejecutar el motor de traducción en un trabajador dedicado para no interrumpir inferencias locales largas.'}).finally(()=>creating=null);await creating;}
async function submit(m){await offscreen();const id=crypto.randomUUID();const c=await config();const ack=await chrome.runtime.sendMessage({target:'offscreen',type:'submit',id,op:m.op,config:c,image:m.image,context:m.context});if(!ack?.ok)throw Error(ack?.error||'Sin respuesta de la extensión.');return {id};}
async function handle(m,s){if(m.type==='startTab'){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});await start(tab,null,m.auto);return {ok:true};}
if(m.type==='clearTab'){const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id)throw Error('No hay pestaña.');try{await chrome.tabs.sendMessage(tab.id,{type:'clear'});}catch(e){if(!/Receiving end does not exist|Could not establish connection/i.test(e.message))throw e;}return {ok:true};}
if(m.type==='capture'){const tab=s.tab;if(!tab)throw Error('Pestaña no disponible');const [active]=await chrome.tabs.query({active:true,windowId:tab.windowId});if(active?.id!==tab.id)throw Error('Vuelve a la pestaña de lectura.');return {data:await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'})};}
if(m.type==='job'){if(!['translate','test','models'].includes(m.op))throw Error('Operación inválida');if(m.op==='translate'&&!s.tab)throw Error('No hay página de lectura.');return submit(m);}
if(m.type==='poll'){return await chrome.runtime.sendMessage({target:'offscreen',type:'poll',id:m.id});}}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(m.target||!['startTab','clearTab','capture','job','poll'].includes(m.type))return;handle(m,s).then(reply).catch(e=>reply({error:e.message}));return true;});