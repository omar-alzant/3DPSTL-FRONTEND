// Run the LED cut in a Web Worker (or on the main thread if workers are not available).
import { THREE, add, subtract, intersect, volume, clean } from '../lib/geo.js';
import { cutterGeometry } from './cutters.js';
import { dropDegenerate } from '../split/load.js';

let worker = null;
let seq = 0;
const waiting = new Map();
function getWorker() {
  if (worker !== null) return worker;
  try {
    worker = new Worker(new URL('./led.worker.js', import.meta.url));
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (w) { waiting.delete(e.data.id); w(e.data); }
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w({ error: 'failed' });
      waiting.clear();
      worker.terminate();
      worker = false;
    };
  } catch {
    worker = false;
  }
  return worker;
}

/** → { geometry, outside } or { error } */
export async function runLedCut(geometry, specs, check) {
  const w = getWorker();
  if (!w) {
    await new Promise((r) => setTimeout(r, 30));
    try {
      const cutters = specs.map(cutterGeometry).filter(Boolean);
      const all = cutters.length > 1 ? add(...cutters) : cutters[0];
      const base = clean(geometry.clone());
      const out = all ? subtract(base, all) : base;
      let outside = 0;
      for (const ch of check || []) {
        const c = cutterGeometry(ch);
        const v = Math.abs(volume(c));
        const ins = intersect(c, base);
        outside = Math.max(outside, v > 0 ? 1 - (ins ? Math.abs(volume(ins)) : 0) / v : 0);
      }
      return { geometry: dropDegenerate(out), outside };
    } catch {
      return { error: 'failed' };
    }
  }
  const id = ++seq;
  const positions = geometry.attributes.position.array.slice();
  const res = await new Promise((resolve) => {
    waiting.set(id, resolve);
    w.postMessage({ id, positions, specs, check }, [positions.buffer]);
  });
  if (res.error) return res;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
  g.computeVertexNormals();
  return { geometry: dropDegenerate(g), outside: res.outside };
}
