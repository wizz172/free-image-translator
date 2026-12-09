const jobs=new Map();
const worker=new Worker('engine.js');
worker.onmessage=({data:m})=>{if(jobs.has(m.id))jobs.set(m.id,{...m,done:true,at:Date.now()});};
worker.onerror=e=>{for(const [id,j] of jobs)if(!j.done)jobs.set(id,{done:true,error:'Error del motor: '+e.message,at:Date.now()});};
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(m.target!=='offscreen')return;
if(m.type==='submit'){for(const [id,j] of jobs)if(Date.now()-j.at>960000)jobs.delete(id);jobs.set(m.id,{done:false,at:Date.now()});worker.postMessage(m);reply({ok:true});}
if(m.type==='poll'){const j=jobs.get(m.id);reply(j||{done:true,error:'Se perdió la tarea. Intenta de nuevo.'});if(j?.done)jobs.delete(m.id);}
});