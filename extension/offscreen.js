// Only translations outside private mode and popup connection tests use the shared worker.
const jobs = new Map();
let worker;
function engine() {
  if (worker) return worker;
  const current = worker = new Worker('engine.js');
  current.onmessage = ({data}) => {
    const job = jobs.get(data.id);
    if (job && worker === current) Object.assign(job,{result:data.result,error:data.error,done:true});
  };
  current.onerror = () => {
    if (worker !== current) return;
    for (const job of jobs.values())
      if (!job.done) Object.assign(job,{done:true,error:'Error del motor de traducción.'});
    current.terminate();
    worker = undefined;
  };
  return current;
}
const privateSessions = new Map();
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'fit-private') return;
  if (!readingDocument(port.sender)) { port.disconnect(); return; }
  const owner = port.sender.tab.id;
  privateSessions.get(owner)?.();
  let active = true, started = false, dedicated;
  const stop = () => {
    if (!active) return;
    active = false;
    dedicated?.terminate();
    dedicated = null;
    privateSessions.delete(owner);
    port.disconnect();
  };
  const finish = result => {
    if (!active) return;
    // The sender closes its port after reading this reply. Drop inference state now.
    dedicated?.terminate();
    dedicated = null;
    try { port.postMessage(result); } catch { stop(); }
  };
  privateSessions.set(owner, stop);
  port.onDisconnect.addListener(stop);
  port.onMessage.addListener(async message => {
    if (!active || started) return;
    started = true;
    try {
      const input = translationInput(message);
      const config = await chrome.runtime.sendMessage({type:'privateConfig'});
      if (!active) return;
      if (config?.privateMode !== true || config.provider !== 'local')
        throw Error('El modo privado requiere una sesión local.');
      dedicated = new Worker('engine.js');
      dedicated.onmessage = ({data}) => finish(data.error ? {error:data.error} : {result:data.result});
      dedicated.onerror = () => finish({error:'Error del motor de traducción.'});
      // Only a boolean hint about the next section, never a caller-supplied timeout.
      dedicated.postMessage({op:'translate',config:{...config,moreTiles:message.moreTiles===true},...input});
    } catch (e) { finish({error:e.message}); }
  });
});
chrome.runtime.onMessage.addListener((message,sender,reply) => {
  if (message?.target !== 'offscreen' || sender.id !== chrome.runtime.id || sender.tab ||
      (sender.url && sender.url !== chrome.runtime.getURL('background.js'))) return;
  if (message.type === 'purge') {
    for (const stop of privateSessions.values()) stop();
    worker?.terminate();
    worker = undefined;
    jobs.clear();
    reply({ok:true});
  } else if (message.type === 'submit') {
    if (!['translate','test','models'].includes(message.op) || (message.config?.privateMode !== false && message.op === 'translate')) {
      reply({error:'Operación inválida'}); return;
    }
    for (const [id,job] of jobs) if (Date.now()-job.at > 960000) jobs.delete(id);
    jobs.set(message.id,{owner:message.owner,done:false,at:Date.now()});
    try { engine().postMessage(message); reply({ok:true}); }
    catch (e) { jobs.delete(message.id); reply({error:e.message}); }
  } else if (message.type === 'poll') {
    const job = jobs.get(message.id);
    if (!job || job.owner !== message.owner) { reply({done:true,error:'Se perdió la tarea. Intenta de nuevo.'}); return; }
    reply(job.done ? {done:true,result:job.result,error:job.error} : {done:false});
    if (job.done) jobs.delete(message.id);
  }
});
