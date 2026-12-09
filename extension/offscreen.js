const jobs = new Map();
let worker;
function engine() {
  if (worker) return worker;
  worker = new Worker('engine.js');
  worker.onmessage = ({data}) => {
    if (jobs.has(data.id)) jobs.set(data.id, {...data, done:true, at:Date.now()});
  };
  worker.onerror = event => {
    for (const [id, job] of jobs) {
      if (!job.done) jobs.set(id, {done:true, error:'Error del motor: ' + event.message, at:Date.now()});
    }
    worker.terminate();
    worker = undefined;
  };
  return worker;
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.target !== 'offscreen') return;
  if (message.type === 'submit') {
    for (const [id, job] of jobs) if (Date.now() - job.at > 960000) jobs.delete(id);
    jobs.set(message.id, {done:false, at:Date.now()});
    try {
      engine().postMessage(message);
      reply({ok:true});
    } catch (error) {
      jobs.delete(message.id);
      reply({error:error.message});
    }
  } else if (message.type === 'poll') {
    const job = jobs.get(message.id);
    reply(job || {done:true, error:'Se perdió la tarea. Intenta de nuevo.'});
    if (job?.done) jobs.delete(message.id);
  }
});
