// Talks to sep.worker.js. Every call returns a promise with the worker's answer.
let worker = null;
let seq = 0;
const waiting = new Map();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./sep.worker.js', import.meta.url));
  worker.onmessage = (e) => {
    const w = waiting.get(e.data.id);
    if (w) { waiting.delete(e.data.id); w(e.data); }
  };
  worker.onerror = (ev) => {
    console.warn('[separators] worker error', ev?.message || ev);
    for (const w of waiting.values()) w({ error: 'failed' });
    waiting.clear();
    worker.terminate();
    worker = null;
  };
  return worker;
}

export function call(msg, transfer = []) {
  const w = getWorker();
  const id = ++seq;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    w.postMessage({ ...msg, id }, transfer);
  });
}

export function stopWorker() {
  if (worker) { worker.terminate(); worker = null; }
  waiting.clear();
}
