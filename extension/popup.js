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
    if (id === 'sourceLang') select.add(new Option(t('Detectar automáticamente'), 'auto'));
    for (const [code, names] of Object.entries(LANGUAGES)) {
      select.add(new Option(names[$('uiLang').value === 'en' ? 1 : 0], code));
    }
    select.value = current;
  }
  $('key').placeholder = t(hasKey ? 'Clave guardada en esta sesión' : 'Clave de Google AI Studio');
}
function showProvider() {
  const privateMode = $('privateMode').checked;
  $('modeIcon').src = privateMode ? 'icons/private-48.png' : 'icons/standard-48.png';
  $('provider').disabled = privateMode;
  if (privateMode) $('provider').value = 'local';
  $('local').hidden = $('provider').value !== 'local';
  $('gemini').hidden = $('provider').value !== 'gemini';
}
async function load() {
  const saved = await chrome.storage.local.get([...fields, 'reviewQuality', 'privateMode']);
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
  await chrome.storage.local.set({...values, reviewQuality:values.translationMode === 'quality',privateMode:$('privateMode').checked});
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
  if (preferred) { $('localModel').value = preferred; await save(); }
  status(names.length ? t('Detectados: ') + names.join(', ') + (preferred ? t(' · Seleccionado: ') + preferred :
    t(' · Elige un modelo que admita imágenes.')) : 'No hay modelos locales instalados.');
});
for (const id of ['auto','start']) action(id, async () => {
  await save();
  await send({type:'startTab', auto:id === 'auto'});
  window.close();
});
action('clearPage', async () => { await send({type:'clearTab'}); window.close(); });
