/* eslint-disable no-restricted-globals */
// Cuts the LED holes out of the model off the main thread, so the page stays smooth on big models.
import { THREE, add, subtract, intersect, volume } from '../lib/geo.js';
import { cutterGeometry } from './cutters.js';

self.onmessage = (e) => {
  const { id, positions, specs, check } = e.data;
  try {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.computeVertexNormals();
    const cutters = specs.map(cutterGeometry).filter(Boolean);
    const all = cutters.length > 1 ? add(...cutters) : cutters[0];
    const out = all ? subtract(g, all) : g;
    // does the pocket from the bottom stay inside the model? (part of it outside → a hole in the side)
    let outside = 0;
    for (const ch of check || []) {
      const c = cutterGeometry(ch);
      const v = Math.abs(volume(c));
      const inside = intersect(c, g);
      outside = Math.max(outside, v > 0 ? 1 - (inside ? Math.abs(volume(inside)) : 0) / v : 0);
    }
    const arr = out.attributes.position.array;
    self.postMessage({ id, positions: arr, outside }, [arr.buffer]);
  } catch (err) {
    self.postMessage({ id, error: 'failed', message: String(err?.message || err) });
  }
};
