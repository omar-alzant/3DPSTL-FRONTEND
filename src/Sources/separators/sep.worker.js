/* eslint-disable no-restricted-globals */
// Separator editor: all the mesh work runs here so the page stays smooth on 500k-triangle scans.
// The worker keeps the current mesh and the undo history; the page gets back positions + triangles to draw.
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import * as E from './engine.js';

const UNDO_STEPS = 8;
let mesh = null;
let history = [];
let thick = null; // thickness per vertex, cached until the shape changes
let nb = null; // neighbour lists, cached until the triangles change

const copy = (m) => ({ pos: m.pos.slice(), idx: m.idx.slice() });

function stats() {
  const b = E.bounds(mesh);
  const { open, bad } = E.openEdges(mesh);
  return { size: b.size, min: b.min, max: b.max, triangles: mesh.idx.length / 3, vertices: mesh.pos.length / 3, volume: E.volume(mesh), open, bad, canUndo: history.length > 0 };
}

function reply(id, extra = {}, transfer = []) {
  const positions = mesh.pos.slice();
  const index = mesh.idx.slice();
  self.postMessage({ id, positions, index, stats: stats(), ...extra }, [positions.buffer, index.buffer, ...transfer]);
}

function parse(buffer, ext) {
  if (ext === 'stl') return new STLLoader().parse(buffer).attributes.position.array;
  if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    const group = new OBJLoader().parse(text);
    group.updateMatrixWorld(true);
    const parts = [];
    group.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      g = g.clone();
      g.applyMatrix4(o.matrixWorld);
      parts.push(g.attributes.position.array);
    });
    const total = parts.reduce((s, a) => s + a.length, 0);
    const out = new Float32Array(total);
    let o = 0;
    for (const a of parts) { out.set(a, o); o += a.length; }
    return out;
  }
  throw new Error('type');
}

function remember() {
  history.push(copy(mesh));
  if (history.length > UNDO_STEPS) history.shift();
}

self.onmessage = (e) => {
  const { id, type } = e.data;
  try {
    if (type === 'load') {
      const { buffer, ext, orient = true } = e.data;
      const soup = parse(buffer, ext);
      if (soup.length < 36) throw new Error('empty');
      let m = E.weld(soup);
      const r = E.removeSmallPieces(m);
      m = r.mesh;
      mesh = orient ? E.autoOrient(m) : E.place(m);
      history = []; thick = null; nb = null;
      reply(id, { removedPieces: r.removed });
      return;
    }
    if (!mesh) throw new Error('no model');

    if (type === 'undo') {
      if (history.length) { mesh = history.pop(); thick = null; nb = null; }
      reply(id);
      return;
    }

    if (type === 'thickness') {
      if (!thick) thick = E.thickness(mesh);
      const t = thick.slice();
      self.postMessage({ id, thickness: t }, [t.buffer]);
      return;
    }

    if (type === 'parting') {
      self.postMessage({ id, scores: E.partingScores(mesh) });
      return;
    }

    if (type === 'export') {
      const { format, name } = e.data;
      if (format === 'obj') self.postMessage({ id, text: E.toOBJ(mesh, name) });
      else { const data = E.toSTL(mesh); self.postMessage({ id, data }, [data]); }
      return;
    }

    if (type === 'op') {
      const { op, params = {} } = e.data;
      const extra = {};
      remember();
      if (op === 'orient') mesh = E.autoOrient(mesh);
      else if (op === 'rotate') mesh = E.rotate90(mesh, params.axis);
      else if (op === 'size') {
        const s = E.bounds(mesh).size;
        mesh = E.scale(mesh, params.x / s[0], params.y / s[1], params.z / s[2]);
      } else if (op === 'offset') {
        const needLimit = params.delta < 0;
        if (needLimit && !thick) thick = E.thickness(mesh);
        const r = E.offset(mesh, params.delta, { mask: params.mask || null, thick: needLimit ? thick : null, minWall: params.minWall ?? 1.5 });
        mesh = r.mesh;
        extra.limited = r.limited;
      } else if (op === 'smooth') {
        if (!nb) nb = E.neighbours(mesh);
        mesh = E.smooth(mesh, { iterations: params.iterations, strength: params.strength, mode: params.mode, mask: params.mask || null, nb });
      } else if (op === 'cut') {
        const { n, d } = E.planeAt(E.bounds(mesh), params.axis, params.side, params.tilt, params.at);
        const r = E.cut(mesh, n, d);
        if (!r.removed) { history.pop(); throw new Error('nothing-to-cut'); }
        mesh = r.mesh;
        extra.capped = r.capped;
        nb = null;
      } else if (op === 'clean') {
        const r = E.removeSmallPieces(mesh);
        mesh = r.mesh; extra.removedPieces = r.removed; nb = null;
      } else throw new Error('unknown op');
      thick = null;
      if (op === 'size' || op === 'rotate' || op === 'orient') { /* neighbours unchanged */ }
      reply(id, extra);
    }
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
