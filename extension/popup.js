const $ = id => document.getElementById(id);
const t = message => fitText($('uiLang').value, message);
const labels = Array.from(document.querySelectorAll('[data-ui]'), el => [el, el.textContent]);
const fields = ['provider','localModel','geminiModel','sourceLang','targetLang','uiLang','format','direction','translationMode'];
let hasKey = false;

function localize() {
  document.documentElement.lang = $('uiLang').value;
  $('setup').href = 'configurar-ollama.html?lang=' + $('uiLang').value;
  for (const [el, original] of labels) el.textContent = t(original);
  for (const id of ['sourceLang','targetLang']) {
    const select = $(id);
    const current = select.value || (id === 'sourceLang' ? 'ja' : 'es');
    select.replaceChildren();
    if (id === 'sourceLang') select.add(new Option(t('Automático'), 'auto'));
    for (const [code, names] of Object.entries(LANGUAGES)) {
      select.add(new Option(names[$('uiLang').value === 'en' ? 1 : 0], code));
    }
    select.value = current;
  }
  $('key').placeholder = t(hasKey ? 'Clave guardada en esta sesión' : 'Clave de Google AI Studio');
}
function showProvider() {
  const privateMode = $('privateMode').checked;
  $('privacyHint').hidden=!privateMode;
  $('modeIcon').src = privateMode ? 'icons/private-48.png' : 'icons/standard-48.png';
  $('provider').disabled = privateMode;
  if (privateMode) $('provider').value = 'local';
  $('local').hidden = $('provider').value !== 'local';
  engineLabel();
  $('mode').hidden=$('local').hidden;
  $('gemini').hidden = $('provider').value !== 'gemini';
}
async function load() {
  const saved = await chrome.storage.local.get([...fields, 'reviewQuality', 'privateMode', 'textFirst']);
  $('textFirst').checked = saved.textFirst !== false;
  $('privateMode').checked = saved.privateMode !== false;
  hasKey = !$('privateMode').checked && Boolean((await chrome.storage.session.get('geminiKey')).geminiKey);
  $('uiLang').value = saved.uiLang === 'en' ? 'en' : 'es';
  localize();
  for (const id of fields) if (id !== 'uiLang' && saved[id] != null) $(id).value = saved[id];
  if (!$('translationMode').value || !saved.translationMode) {
    $('translationMode').value = saved.reviewQuality === false ? 'balanced' : 'quality';
  }
  $('origin').textContent = 'chrome-extension://' + chrome.runtime.id;
  showProvider();
}
async function save() {
  const values = Object.fromEntries(fields.map(id => [id, $(id).value.trim()]));
  languagePair(values);
  if (!values.localModel || !values.geminiModel) throw Error(t('Completa los nombres de modelos.'));
  await chrome.storage.local.set({...values, textFirst:$('textFirst').checked, reviewQuality:values.translationMode === 'quality',privateMode:$('privateMode').checked});
  const key = $('key').value.trim();
  if (key && !$('privateMode').checked && values.provider === 'gemini') {
    await chrome.storage.session.set({geminiKey:key});
    hasKey = true;
    $('key').value = '';
    localize();
  }
}
async function send(message) {
  const reply = await chrome.runtime.sendMessage(message);
  if (!reply || reply.error) throw Error(t(reply?.error || 'Sin respuesta de la extensión.'));
  return reply;
}
async function job(op) {
  const {id} = await send({type:'job', op});
  for (let n = 0; n < 330; n++) {
    await new Promise(resolve => setTimeout(resolve, 2000));
    const reply = await send({type:'poll',id});
    if (reply.done) return reply.result;
  }
  throw Error(t('El procesamiento superó el límite. Prueba un recorte más pequeño.'));
}
function status(text) { $('status').textContent = t(text); }
function action(id, task) {
  $(id).onclick = async () => {
    try { await ready; await task(); } catch (error) { status(error.message); }
  };
}
const ready = load();
ready.catch(error => status(error.message));
$('uiLang').onchange = async () => {
  localize();
  status('');
  try { await chrome.storage.local.set({uiLang:$('uiLang').value}); }
  catch (error) { status(error.message); }
};
$('provider').onchange = showProvider;
$('privateMode').onchange = async () => {
  const enabled = $('privateMode').checked;
  showProvider();
  try {
    await chrome.storage.local.set({privateMode:enabled,provider:$('provider').value});
    if (enabled) {
      $('key').value = '';
      hasKey = false;
      localize();
      await chrome.storage.session.remove('geminiKey');
    }
    status('Configuración guardada.');
  } catch (e) { await load(); status(e.message); }
};
action('save', async () => { await save(); status('Configuración guardada.'); });
action('test', async () => { await save(); status('Probando conexión…'); status(await job('test')); });
action('clear', async () => {
  await chrome.storage.session.remove('geminiKey');
  $('key').value = ''; hasKey = false; localize(); status('Clave borrada.');
});
action('detect', async () => {
  status('Buscando modelos…');
  const names = await job('models');
  $('localModels').replaceChildren(...names.map(n => new Option(n,n)));
  const current = $('localModel').value.trim();
  const preferred = [current,'qwen3-vl:4b-instruct','qwen3-vl:8b-instruct'].find(n => names.includes(n))
    || names.find(n => /qwen3-vl|gemma3|llava|moondream|qwen2.5vl/i.test(n));
  if (preferred) { $('localModel').value = preferred; engineLabel(); await save(); }
  status(names.length ? t('Detectados: ') + names.join(', ') + (preferred ? t(' · Seleccionado: ') + preferred :
    t(' · Elige un modelo que admita imágenes.')) : 'No hay modelos locales instalados.');
});
for (const id of ['auto','start']) action(id, async () => {
  await save();
  await send({type:'startTab', auto:id === 'auto'});
  window.close();
});
action('clearPage', async () => { await send({type:'clearTab'}); window.close(); });

function engineLabel() {
  $('quickTip').hidden=$('provider').value!=='local' || $('translationMode').value!=='fast';
  $('engineName').textContent=$('provider').value==='local'
    ? 'Ollama · '+$('localModel').value : 'Gemini · '+$('geminiModel').value;
}
$('translationMode').onchange=engineLabel;
for(const id of ['localModel','geminiModel']) $(id).oninput=engineLabel;
function displayReport(report,busy) {
  $('empty').hidden=!!report;
  $('summary').hidden=!report;
  if(!report) {
    $('summary').querySelectorAll('#run,#elapsed,#rate,#size,#gpu,#cpu,#phases').forEach(el=>el.textContent='');
    $('empty').textContent=t(busy?'Traduciendo… Los tiempos aparecerán al terminar.':
      'Traduce con Ollama y vuelve aquí en la misma pestaña. Los datos se borran al cambiar de página.');
    return;
  }
  const number=n=>n.toLocaleString($('uiLang').value,{maximumFractionDigits:1,minimumFractionDigits:1});
  const time=ms=>ms==null?'—':number(ms/1000)+' s';
  const modes={agile:'Ágil',balanced:'Equilibrado',quality:'Máxima calidad',fast:'Rápido'};
  $('run').textContent=(report.mixed?t('Varios modelos o modos'):report.model+' · '+t(modes[report.mode]||'Ollama'))+
    (report.partial?' · '+t('Parcial'):'');
  $('elapsed').textContent=time(report.elapsed);
  $('rate').textContent=report.seconds>0?number(report.tokens/report.seconds)+' tok/s':'—';
  const memory=report.mixed?null:report.memory;
  $('track').hidden=!memory;
  $('size').textContent=memory?number(memory.size/1073741824)+' GiB':t('Sin datos');
  $('gpu').textContent=$('cpu').textContent='';
  if(memory) {
    const percent=100*memory.vram/memory.size;
    $('track').firstElementChild.style.width=percent+'%';
    $('gpu').textContent='GPU '+number(percent)+' %';
    $('cpu').textContent='CPU '+number(100-percent)+' %';
  }
  $('phases').replaceChildren();
  if(report.inputKind) {
    const input=document.createElement('small');
    input.textContent=t(report.inputKind==='fixed'?'Captura a escala fija':report.inputKind==='original'?'Imagen original':report.inputKind==='screen'?'Captura de pantalla':'Región seleccionada');
    if(report.inputSize) input.textContent+=' · '+report.inputSize.join(' × ')+' px';
    $('phases').append(input);
  }
  if(report.groups) {
    const line=document.createElement('small');
    line.textContent=t('Grupos de texto leídos')+' '+report.recognized+' / '+report.groups+(report.extras!=null?' · '+t('Adicionales')+' '+report.extras:'');
    $('phases').append(line);
    const notes=[];
    if(report.ocrLimited) notes.push(t('OCR alcanzó el límite de salida'));
    if(report.sheetIncomplete) notes.push(t('Respuesta de recortes incompleta'));
    if(report.sheetFailed) notes.push(t('Error al leer recortes'));
    if(report.pageFallback) notes.push(t('Se usó la página completa'));
    if(notes.length) {
      const note=document.createElement('small');
      note.textContent=notes.join(' · ');
      $('phases').append(note);
    }
  }
  if(report.retried || report.untranslated) {
    const note=document.createElement('small');
    note.textContent=t('Bloques reintentados')+' '+(report.retried||0)+' · '+t('Bloques sin traducir')+' '+(report.untranslated||0);
    $('phases').append(note);
  }
  const placement=report.placement;
  if (placement && (placement.unlocated || placement.space)) {
    const note=document.createElement('small');
    note.textContent=t('Sin ubicación')+' '+placement.unlocated+' · '+t('Sin espacio')+' '+placement.space;
    $('phases').append(note);
  }
  const names={combined:'Lectura y traducción',ocr:'Lectura de texto',check:'Verificación de globos',translate:'Traducción',review:'Revisión',load:'Carga del modelo'};
  for(const [key,label] of Object.entries(names)) {
    const ms=key==='load'?report.load:report.phases[key];
    if(ms==null && key!=='load') continue;
    const row=document.createElement('div'),name=document.createElement('span'),value=document.createElement('b');
    row.className='line';
    name.textContent=t(key==='check' && report.groups?'Lectura de recortes':label);
    if (key==='ocr' && report.reads) name.textContent+=' · '+report.reads+'× / '+report.sections+' '+t('secc.');
    value.textContent=time(ms);
    row.append(name,value);
    $('phases').append(row);
    if(key==='ocr' && report.ocrInput!=null && report.ocrOutput!=null) {
      const detail=document.createElement('small');
      detail.textContent=t('Entrada OCR')+' '+time(report.ocrInput)+' · '+t('Salida OCR')+' '+time(report.ocrOutput);
      $('phases').append(detail);
    }
  }
}
let pollTimer,revision=0;
async function refreshReport() {
  const version=++revision;
  clearTimeout(pollTimer);
  let data;
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(tab?.id!=null) data=await chrome.tabs.sendMessage(tab.id,{type:'performance'},{frameId:0});
  } catch { /* No translation on this page. */ }
  if(version!==revision || $('speed').hidden) return;
  displayReport(data?.report,data?.busy);
  pollTimer=setTimeout(refreshReport,1000);
}
for(const button of document.querySelectorAll('nav button')) button.onclick=async()=>{
  await ready;
  const target=button.getAttribute('aria-controls');
  for(const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed',String(b===button));
  for(const panel of document.querySelectorAll('main')) panel.hidden=panel.id!==target;
  document.querySelector('footer').hidden=target==='speed';
  status('');
  clearTimeout(pollTimer);
  revision++;
  if(target==='speed') refreshReport();
  else displayReport(null,false);
};
