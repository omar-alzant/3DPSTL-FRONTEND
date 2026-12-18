// Studio → "Edit & combine your files": upload several STL / 3MF / OBJ files, put them on one print bed,
// change their size, turn them, mirror them, copy them, give every part a colour, then download
// one multicolour 3MF (each file stays its own object in Bambu Studio / Orca) or STL. Like a light slicer.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import { useAuth } from '../../context/AuthContext';
import { useCredits } from '../../context/CreditsContext';
import { useLang } from '../../i18n/LanguageContext';
import { toolCredits } from '../lib/pricing.js';
import { spendCredits, designHash } from '../lib/credits.js';
import { exportBambu3MF, exportSTL, exportSTLParts } from '../lib/export.js';
import { merge, volume } from '../lib/geo.js';
import { loadPalette } from '../lib/palette.js';
import { ColorSelect } from '../components/ParamPanel.jsx';
import { loadModelFile, MAX_BYTES } from '../split/load.js';
import { runSplit } from '../split/run.js';
import PlateViewer, { CUT_UP, CUT_LOW } from './PlateViewer.jsx';
import { PLATE_TOOL } from './meta.js';

export { PLATE_TOOL };

const FALLBACK_COLORS = ['#f2f0ea', '#1e1e1e', '#d9a066', '#6a4dff', '#d63031', '#2e86de', '#20bf6b', '#f7b731'];
const BEDS = [
  { value: 256, en: 'Bambu A1 / P1 / X1 (256 mm)', ar: 'Bambu A1 / P1 / X1 (256 مم)' },
  { value: 220, en: 'Ender-3 V3 / small (220 mm)', ar: 'Ender-3 V3 / صغيرة (220 مم)' },
  { value: 300, en: 'K1 Max / large (300 mm)', ar: 'K1 Max / كبيرة (300 مم)' },
  { value: 180, en: 'A1 mini (180 mm)', ar: 'A1 mini (180 مم)' },
];
const MAX_OBJECTS = 30;
const TOOLS = [
  { id: 'move', key: 'M', icon: '✥', en: 'Move', ar: 'تحريك' },
  { id: 'rotate', key: 'R', icon: '⟳', en: 'Rotate', ar: 'تدوير' },
  { id: 'scale', key: 'S', icon: '⤢', en: 'Scale', ar: 'تكبير' },
  { id: 'cut', key: 'C', icon: '✂', en: 'Cut', ar: 'قصّ' },
  { id: 'measure', key: 'U', icon: '📏', en: 'Measure', ar: 'قياس' },
];
const GAP = 6;
let nextId = 1;
const r2 = (v) => Math.round(v * 100) / 100;
const D2R = Math.PI / 180;

// ---------- transforms ----------
// object matrix = move on the bed · scale (along the bed axes, so sizes are what you see) · spin · 90° turns · centre the model
function baseMatrix(o) {
  const m = new THREE.Matrix4().makeScale(o.sx * (o.mirror ? -1 : 1), o.sy, o.sz);
  m.multiply(new THREE.Matrix4().makeRotationZ(o.rz * D2R));
  m.multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...o.q)));
  m.multiply(new THREE.Matrix4().makeTranslation(-o.c[0], -o.c[1], -o.c[2]));
  return m;
}
/** the box of the turned / scaled object before it is moved (exact: goes through every point) */
function shapeBox(o) {
  const e = baseMatrix(o).elements;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of o.parts) {
    const a = p.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      const x = a[i], y = a[i + 1], z = a[i + 2];
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (X < min[0]) min[0] = X; if (X > max[0]) max[0] = X;
      if (Y < min[1]) min[1] = Y; if (Y > max[1]) max[1] = Y;
      if (Z < min[2]) min[2] = Z; if (Z > max[2]) max[2] = Z;
    }
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}
/** full matrix: the object's middle at (x, y), sitting on the bed */
function fullMatrix(o, box) {
  const cx = (box.min[0] + box.max[0]) / 2, cy = (box.min[1] + box.max[1]) / 2;
  return new THREE.Matrix4().makeTranslation(o.x - cx, o.y - cy, -box.min[2]).multiply(baseMatrix(o));
}
/** bake an object into world-space parts for export (mirrored objects get their triangles turned back outward) */
function bake(o, box) {
  const m = fullMatrix(o, box);
  const flip = m.determinant() < 0;
  return o.parts.map((p) => {
    const g = p.geometry.clone();
    g.applyMatrix4(m);
    if (flip) {
      const a = g.attributes.position.array;
      for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
      g.attributes.position.needsUpdate = true;
    }
    g.computeVertexNormals();
    return { name: p.name, color: p.color, geometry: g, group: o.id, groupName: o.name };
  });
}

/** simple shelf packing, biggest first, centred on the bed */
function arrange(objects, boxes, bed) {
  const items = objects.map((o) => ({ id: o.id, w: boxes[o.id].size[0], d: boxes[o.id].size[1] }))
    .sort((a, b) => b.d * b.w - a.d * a.w);
  const rows = [];
  let row = null;
  for (const it of items) {
    if (!row || row.w + GAP + it.w > bed - 4) {
      row = { items: [], w: -GAP, d: 0 };
      rows.push(row);
    }
    row.items.push(it);
    row.w += GAP + it.w;
    row.d = Math.max(row.d, it.d);
  }
  const totalD = rows.reduce((s, r) => s + r.d, 0) + GAP * (rows.length - 1);
  const pos = {};
  let y = totalD / 2;
  for (const r of rows) {
    let x = -r.w / 2;
    for (const it of r.items) {
      pos[it.id] = { x: x + it.w / 2, y: y - r.d / 2 };
      x += it.w + GAP;
    }
    y -= r.d + GAP;
  }
  return pos;
}

export default function PlateEditor({ config }) {
  const { token, isAdmin } = useAuth();
  const { tx } = useLang();
  const { balance, setBalance } = useCredits();

  const [objects, setObjects] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [bed, setBed] = useState(256);
  const [lock, setLock] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const [palette, setPalette] = useState([]);
  const fileRef = useRef(null);
  const apiRef = useRef(null);
  // tools: null (select & drag) | move | rotate | scale | cut | measure — also from the keyboard (M R S C U)
  const [mode, setMode] = useState(null);
  const [cutZ, setCutZ] = useState(10);
  // after the cut: keep each piece? lay it on its cut face? or keep both as two parts of one model (for 2 colours)
  const [cutOpt, setCutOpt] = useState({ keepUp: true, keepLow: true, flipUp: true, flipLow: false, asParts: false });
  const setOpt = (k, v) => setCutOpt((o) => ({ ...o, [k]: v }));
  const [measure, setMeasure] = useState([]);
  const [undoStack, setUndoStack] = useState([]); // objects before each cut

  useEffect(() => { loadPalette().then(setPalette); }, []);
  const colorList = useMemo(() => palette.filter((c) => !/tpu/i.test(c.material || '')), [palette]);
  const pickColor = (used) => {
    const pool = colorList.length ? colorList.map((c) => c.hex) : FALLBACK_COLORS;
    return pool.find((c) => !used.includes(c)) || pool[used.length % pool.length];
  };

  // boxes only change when the shape changes (not when the object is moved)
  const shapeKeys = objects.map((o) => `${o.id}:${o.sx},${o.sy},${o.sz},${o.rz},${o.q.join(',')},${o.mirror}`).join('|');
  const boxes = useMemo(() => {
    const out = {};
    for (const o of objects) out[o.id] = shapeBox(o);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeKeys]);
  const matrices = useMemo(() => {
    const out = {};
    for (const o of objects) if (boxes[o.id]) out[o.id] = fullMatrix(o, boxes[o.id]);
    return out;
  }, [objects, boxes]);
  const outside = useMemo(() => {
    const s = new Set();
    const h = bed / 2;
    for (const o of objects) {
      const b = boxes[o.id];
      if (!b) continue;
      if (Math.abs(o.x) + b.size[0] / 2 > h + 0.01 || Math.abs(o.y) + b.size[1] / 2 > h + 0.01 || b.size[2] > bed + 0.01) s.add(o.id);
    }
    return s;
  }, [objects, boxes, bed]);

  const sel = objects.find((o) => o.id === selectedId) || null;
  const selBox = sel ? boxes[sel.id] : null;
  const update = (id, patch) => setObjects((os) => os.map((o) => (o.id === id ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)));

  // ---------- load ----------
  const openFiles = async (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    setError('');
    const bad = list.find((f) => !/\.(stl|3mf|obj)$/i.test(f.name));
    if (bad) return setError(tx('Only .stl, .3mf and .obj files can be added.', 'يمكن إضافة ملفات ‎.stl و‎.3mf و‎.obj فقط.'));
    if (list.some((f) => f.size > MAX_BYTES)) return setError(tx('One of the files is too big (over 120 MB).', 'أحد الملفات كبير جداً (أكثر من 120 MB).'));
    if (objects.length + list.length > MAX_OBJECTS) return setError(tx(`Up to ${MAX_OBJECTS} files on one bed.`, `حتى ${MAX_OBJECTS} ملفاً على السرير الواحد.`));
    setBusy('loading');
    const added = [];
    const used = objects.flatMap((o) => o.parts.map((p) => p.color));
    const failed = [];
    for (const f of list) {
      try {
        const m = await loadModelFile(f);
        const parts = m.parts.map((p) => {
          const color = p.color && /^#[0-9a-f]{6}$/i.test(p.color) && !/^#(ffffff|cccccc|888888|808080)$/i.test(p.color) ? p.color : pickColor(used);
          used.push(color);
          return { name: m.parts.length > 1 ? p.name : m.name, color, geometry: p.geometry };
        });
        const box = new THREE.Box3();
        for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
        const c = box.getCenter(new THREE.Vector3());
        added.push({
          id: nextId++, name: m.name, hash: m.hash, parts, c: [c.x, c.y, c.z],
          vol0: parts.reduce((s, p) => s + Math.abs(volume(p.geometry)), 0),
          x: 0, y: 0, sx: 1, sy: 1, sz: 1, rz: 0, q: [0, 0, 0, 1], mirror: false,
        });
      } catch {
        failed.push(f.name);
      }
    }
    if (failed.length) setError(tx(`Couldn’t read: ${failed.join(', ')}`, `تعذّرت قراءة: ${failed.join('، ')}`));
    if (added.length) {
      const all = [...objects, ...added];
      const bx = {};
      for (const o of all) bx[o.id] = boxes[o.id] || shapeBox(o);
      if (!objects.length) {
        const pos = arrange(all, bx, bed);
        setObjects(all.map((o) => ({ ...o, ...pos[o.id] })));
      } else {
        // keep what is already placed; put the new ones to the right (press "Arrange" to tidy up)
        let right = Math.max(...objects.map((o) => o.x + bx[o.id].size[0] / 2));
        for (const o of added) { o.x = right + GAP + bx[o.id].size[0] / 2; o.y = 0; right = o.x + bx[o.id].size[0] / 2; }
        setObjects(all);
      }
      setSelectedId(added[added.length - 1].id);
      setFitKey((k) => k + 1);
    }
    setBusy(null);
  };
  const onPick = (e) => { const fs = e.target.files; openFiles(fs); e.target.value = ''; };

  // ---------- edits ----------
  const onMove = useCallback((id, x, y) => {
    const lim = 400;
    setObjects((os) => os.map((o) => (o.id === id ? { ...o, x: Math.max(-lim, Math.min(lim, x)), y: Math.max(-lim, Math.min(lim, y)) } : o)));
  }, []);
  const setSize = (axis, mm) => {
    if (!sel || !selBox || !(mm > 0)) return;
    const k = mm / selBox.size[axis];
    if (!Number.isFinite(k) || k <= 0) return;
    if (lock) update(sel.id, (o) => ({ sx: o.sx * k, sy: o.sy * k, sz: o.sz * k }));
    else update(sel.id, (o) => ({ [['sx', 'sy', 'sz'][axis]]: o[['sx', 'sy', 'sz'][axis]] * k }));
  };
  const setPercent = (pct) => {
    if (!sel || !(pct > 0)) return;
    const base = Math.cbrt(sel.sx * sel.sy * sel.sz) || 1;
    const k = pct / 100 / base;
    update(sel.id, (o) => ({ sx: o.sx * k, sy: o.sy * k, sz: o.sz * k }));
  };
  const turn = (axis) => {
    if (!sel) return;
    const v = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, 0);
    // the turn is around the bed axis as the object looks now (after its spin)
    v.applyAxisAngle(new THREE.Vector3(0, 0, 1), -sel.rz * D2R);
    const q = new THREE.Quaternion().setFromAxisAngle(v, Math.PI / 2).multiply(new THREE.Quaternion(...sel.q)).normalize();
    update(sel.id, { q: [q.x, q.y, q.z, q.w] });
  };
  const duplicate = () => {
    if (!sel || objects.length >= MAX_OBJECTS) return;
    const copy = { ...sel, id: nextId++, x: sel.x + (selBox ? selBox.size[0] + GAP : 20), parts: sel.parts.map((p) => ({ ...p })) };
    setObjects((os) => [...os, copy]);
    setSelectedId(copy.id);
  };
  const remove = (id) => {
    setObjects((os) => os.filter((o) => o.id !== id));
    if (selectedId === id) setSelectedId(null);
  };
  const doArrange = () => {
    const pos = arrange(objects, boxes, bed);
    setObjects((os) => os.map((o) => ({ ...o, ...pos[o.id] })));
  };
  const resetObj = () => sel && update(sel.id, { sx: 1, sy: 1, sz: 1, rz: 0, q: [0, 0, 0, 1], mirror: false });
  // ---------- tools ----------
  const selRef = useRef(null);
  selRef.current = sel;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const lockRef = useRef(lock);
  lockRef.current = lock;
  const pickMode = (m) => {
    setError('');
    setMode((cur) => (cur === m ? null : m));
    // only one model on the bed: pick it, so the handles show straight away
    if (!selRef.current && objects.length === 1 && m !== 'measure') setSelectedId(objects[0].id);
    if (m === 'cut' && selRef.current && boxes[selRef.current.id]) setCutZ(Math.round(boxes[selRef.current.id].size[2] * 5) / 10);
    if (m === 'measure') setMeasure([]);
  };
  const gz = useRef(null);
  const gizmo = useMemo(() => ({
    start: () => {
      const o = selRef.current;
      if (!o) return;
      const q0 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), o.rz * D2R).multiply(new THREE.Quaternion(...o.q)).normalize();
      gz.current = { id: o.id, sx: o.sx, sy: o.sy, sz: o.sz, q0 };
      if (modeRef.current === 'rotate') setObjects((os) => os.map((x) => (x.id === o.id ? { ...x, rz: 0, q: q0.toArray() } : x)));
    },
    change: (proxy) => {
      const g = gz.current;
      if (!g) return;
      const m = modeRef.current;
      let patch = null;
      if (m === 'move') patch = { x: proxy.position.x, y: proxy.position.y };
      else if (m === 'rotate') patch = { q: proxy.quaternion.clone().multiply(g.q0).normalize().toArray() };
      else if (m === 'scale') {
        let { x: kx, y: ky, z: kz } = proxy.scale;
        if (lockRef.current) { const k = [kx, ky, kz].reduce((a, b) => (Math.abs(b - 1) > Math.abs(a - 1) ? b : a), 1); kx = ky = kz = k; }
        const c = (v) => Math.max(0.02, Math.abs(v));
        patch = { sx: g.sx * c(kx), sy: g.sy * c(ky), sz: g.sz * c(kz) };
      }
      if (patch) setObjects((os) => os.map((x) => (x.id === g.id ? { ...x, ...patch } : x)));
    },
    end: () => { gz.current = null; },
  }), []);
  const onMeasure = useCallback((p) => setMeasure((ms) => (ms.length >= 2 ? [p] : [...ms, p])), []);

  const makeObj = (src, parts, suffix, flip) => {
    const box = new THREE.Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
    const c = box.getCenter(new THREE.Vector3());
    return {
      id: nextId++, name: `${src.name} ${suffix}`, hash: `${src.hash}|${suffix}|${r2(cutZ)}|${r2(src.sx)},${r2(src.sy)},${r2(src.sz)}`,
      parts: parts.map((p) => ({ name: p.name, color: p.color, geometry: p.geometry })), c: [c.x, c.y, c.z],
      vol0: parts.reduce((s, p) => s + Math.abs(volume(p.geometry)), 0),
      x: c.x, y: c.y, sx: 1, sy: 1, sz: 1, rz: 0, q: flip ? [1, 0, 0, 0] : [0, 0, 0, 1], mirror: false,
    };
  };
  const doCut = async () => {
    const o = sel, b = selBox;
    if (!o || !b || busy) return;
    const z = Number(cutZ);
    if (!cutOpt.asParts && !cutOpt.keepUp && !cutOpt.keepLow) return setError(tx('Keep at least one of the two pieces.', 'احتفظ بإحدى القطعتين على الأقل.'));
    if (!(z > 0.3 && z < b.size[2] - 0.3)) return setError(tx('Put the cut inside the model (not at its very bottom or top).', 'ضع القصّ داخل المجسّم (وليس في أسفله أو أعلاه تماماً).'));
    setBusy('cutting');
    setError('');
    try {
      const world = bake(o, b);
      const top = [], bottom = [];
      for (const p of world) {
        p.geometry.computeBoundingBox();
        const bb = p.geometry.boundingBox;
        if (bb.min.z >= z - 0.01) { top.push(p); continue; }
        if (bb.max.z <= z + 0.01) { bottom.push(p); continue; }
        const r = await runSplit(p.geometry, { kind: 'line', a: { x: 0, y: 0, z }, b: { x: 1, y: 0, z }, dir: { x: 0, y: 1, z: 0 }, connector: 'none', tolerance: 0 });
        if (r.error) throw new Error(r.error);
        top.push({ ...p, geometry: r.piece });
        bottom.push({ ...p, geometry: r.rest });
      }
      if (!top.length || !bottom.length) throw new Error('missed');
      let made;
      if (cutOpt.asParts) {
        // one model, two parts in place: give the top its own colour when the model had one colour
        const oneColour = new Set(world.map((p) => p.color)).size === 1;
        const used = objects.flatMap((x) => x.parts.map((p) => p.color));
        const upColour = oneColour ? pickColor(used) : null;
        const both = [
          ...bottom.map((p) => ({ ...p, name: `${p.name} ${tx('(bottom)', '(أسفل)')}` })),
          ...top.map((p) => ({ ...p, name: `${p.name} ${tx('(top)', '(أعلى)')}`, color: upColour || p.color })),
        ];
        made = [makeObj(o, both, tx('(cut)', '(مقصوص)'), false)];
      } else {
        const lower = cutOpt.keepLow ? makeObj(o, bottom, tx('(bottom)', '(أسفل)'), cutOpt.flipLow) : null;
        const upper = cutOpt.keepUp ? makeObj(o, top, tx('(top)', '(أعلى)'), cutOpt.flipUp) : null;
        if (lower && upper) {
          const wl = b.size[0];
          upper.x = lower.x + wl + GAP;
          if (upper.x + wl / 2 > bed / 2) upper.x = lower.x - wl - GAP; // no room on the right: put it on the left
        }
        made = [lower, upper].filter(Boolean);
      }
      setUndoStack((u) => [...u.slice(-9), objects]);
      setObjects((os) => os.flatMap((x) => (x.id === o.id ? made : [x])));
      setSelectedId(made[made.length - 1].id);
      setMode(null);
    } catch {
      setError(tx('The cut failed. Try a slightly different height.', 'لم ينجح القصّ. جرّب ارتفاعاً مختلفاً قليلاً.'));
    } finally {
      setBusy(null);
    }
  };
  const undoCut = useCallback(() => {
    setUndoStack((u) => {
      if (!u.length) return u;
      setObjects(u[u.length - 1]);
      setSelectedId(null);
      return u.slice(0, -1);
    });
  }, []);

  // keyboard shortcuts (by key position, so they also work with an Arabic keyboard)
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); undoCut(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const m = { KeyM: 'move', KeyR: 'rotate', KeyS: 'scale', KeyC: 'cut', KeyU: 'measure' }[e.code];
      if (m) { e.preventDefault(); pickMode(m); return; }
      if (e.key === 'Escape') { setMode(null); setMeasure([]); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selRef.current) { e.preventDefault(); remove(selRef.current.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const setPartColor = (oid, i, color) => update(oid, (o) => ({ parts: o.parts.map((p, k) => (k === i ? { ...p, color } : p)) }));

  // ---------- stats ----------
  const st = useMemo(() => {
    if (!objects.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = 0, vol = 0;
    const colors = new Set();
    for (const o of objects) {
      const b = boxes[o.id];
      if (!b) continue;
      minX = Math.min(minX, o.x - b.size[0] / 2); maxX = Math.max(maxX, o.x + b.size[0] / 2);
      minY = Math.min(minY, o.y - b.size[1] / 2); maxY = Math.max(maxY, o.y + b.size[1] / 2);
      maxZ = Math.max(maxZ, b.size[2]);
      vol += o.vol0 * Math.abs(o.sx * o.sy * o.sz);
      o.parts.forEach((p) => colors.add(p.color));
    }
    return { size: [maxX - minX, maxY - minY, maxZ], grams: (vol * 0.75 / 1000) * 1.24, colors: colors.size };
  }, [objects, boxes]);

  // ---------- download (credits, like every Studio tool) ----------
  const cost = isAdmin ? 0 : toolCredits(config, PLATE_TOOL.id);
  // the same files at the same sizes download again for free (colours, places and turns are free to change)
  const params = useMemo(() => (objects.length
    ? { files: objects.map((o) => `${o.hash}@${r2(o.sx)},${r2(o.sy)},${r2(o.sz)}`).sort() }
    : null), [objects]);
  const [paid, setPaid] = useState(() => new Set());
  const [gate, setGate] = useState(null);
  const toolName = tx(PLATE_TOOL.name, PLATE_TOOL.nameAr);
  const label = objects.map((o) => o.name).join(', ').slice(0, 80);
  const body = (hash) => ({ toolId: PLATE_TOOL.id, hash, params, toolName, label });
  const download = async (run) => {
    if (!params) return;
    if (isAdmin) return run();
    const hash = await designHash(PLATE_TOOL.id, params);
    if (paid.has(hash)) return run();
    if (!token) return cost === 0 ? run() : setGate({ step: 'login', run, hash });
    if (cost > 0) {
      try {
        const chk = await spendCredits({ ...body(hash), dry: true });
        if (!chk.already) {
          if (typeof chk.balance === 'number') setBalance(chk.balance);
          return setGate({ step: chk.balance < cost ? 'low' : 'confirm', run, hash });
        }
      } catch (e) {
        return setGate({ step: 'confirm', run, hash, error: e.message });
      }
    }
    try {
      const r = await spendCredits(body(hash));
      if (typeof r.balance === 'number') setBalance(r.balance);
      setPaid((s) => new Set(s).add(hash));
      run();
    } catch (e) {
      if (cost === 0) return run();
      setGate({ step: e.status === 402 ? 'low' : 'confirm', run, hash, error: e.status === 402 ? null : e.message });
    }
  };
  const confirmDownload = async () => {
    const g = gate;
    setGate({ ...g, step: 'busy', error: null });
    try {
      const r = await spendCredits(body(g.hash));
      if (typeof r.balance === 'number') setBalance(r.balance);
      setPaid((s) => new Set(s).add(g.hash));
      setGate(null);
      g.run();
    } catch (e) {
      if (e.status === 402) setGate({ ...g, step: 'low' });
      else setGate({ ...g, step: 'confirm', error: e.message });
    }
  };
  const baked = () => objects.flatMap((o) => bake(o, boxes[o.id]));
  const fileName = objects.length === 1 ? objects[0].name : 'plate';
  const get3MF = () => download(() => exportBambu3MF(baked(), fileName));
  const getSTL = () => download(() => exportSTL(baked(), fileName));
  const getSTLZip = () => download(() => exportSTLParts(
    objects.map((o) => { const ps = bake(o, boxes[o.id]); return { name: o.name, color: ps[0].color, geometry: merge(ps.map((p) => p.geometry)) }; }), fileName));
  const tag = cost > 0 ? <small className="sd-cost"> · {cost} {tx('credits', 'كريدت')}</small> : null;

  const num = (v, d = 1) => (Number.isFinite(v) ? Number(v.toFixed(d)) : '');
  const pct = sel ? Math.round(Math.cbrt(sel.sx * sel.sy * sel.sz) * 1000) / 10 : 100;

  // ---------- view ----------
  return (
    <div className="sd-editor">
      <aside className="sd-panel">
        <Link className="sd-back" to="/studio">{tx('← All templates', '→ كل الأدوات')}</Link>
        <h1>{toolName}</h1>
        <p className="sd-muted">
          {tx('Add one or more STL, 3MF or OBJ files, place them on the bed, change their size and colours, turn or mirror them, then download one ready file.',
            'أضف ملفاً أو أكثر بصيغة STL أو 3MF أو OBJ، ورتّبها على سرير الطباعة، وغيّر مقاساتها وألوانها، وأدِرها أو اعكسها، ثم نزّل ملفاً واحداً جاهزاً.')}
        </p>
        <button type="button" className="sd-btn sd-primary" disabled={!!busy} onClick={() => fileRef.current?.click()}>
          {busy === 'loading' ? tx('Opening…', 'جارٍ الفتح…') : tx('+ Add files', '+ أضف ملفات')}
        </button>
        <input ref={fileRef} type="file" multiple accept=".stl,.3mf,.obj,model/stl,model/3mf" hidden onChange={onPick} />

        {objects.length > 0 && (
          <>
            {mode && (
              <fieldset className="sd-plate-mode">
                <legend>{tx(TOOLS.find((t) => t.id === mode).en, TOOLS.find((t) => t.id === mode).ar)} <kbd>{TOOLS.find((t) => t.id === mode).key}</kbd></legend>
                {mode === 'measure' ? (
                  <>
                    <p className="sd-help">{tx('Click two points on the models or the bed. Esc to stop.', 'اضغط نقطتين على المجسّمات أو على السرير. Esc للخروج.')}</p>
                    {measure.length === 2 && (() => {
                      const [a, b2] = measure;
                      const d = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]];
                      return (
                        <dl className="sd-stats">
                          <div><dt>{tx('Distance', 'المسافة')}</dt><dd dir="ltr">{Math.hypot(...d).toFixed(1)} mm</dd></div>
                          <div><dt>X / Y / Z</dt><dd dir="ltr">{d.map((v) => Math.abs(v).toFixed(1)).join(' / ')}</dd></div>
                        </dl>
                      );
                    })()}
                    {measure.length > 0 && <button type="button" className="sd-btn sd-link" onClick={() => setMeasure([])}>{tx('Clear', 'امسح')}</button>}
                  </>
                ) : !sel || !selBox ? (
                  <p className="sd-help">{tx('Click a model first.', 'اضغط على مجسّم أولاً.')}</p>
                ) : mode === 'cut' ? (
                  <>
                    <p className="sd-help">{tx('Drag the arrow or type the height. The top piece shows in blue, the bottom one in pink.', 'اسحب السهم أو اكتب الارتفاع. القطعة العليا تظهر بالأزرق والسفلى بالوردي.')}</p>
                    <div className="sd-field">
                      <label htmlFor="plate-cut">{tx('Cut height', 'ارتفاع القصّ')}</label>
                      <div className="sd-range">
                        <input id="plate-cut" type="range" min="0" max={selBox.size[2]} step="0.1" value={cutZ} onChange={(e) => setCutZ(e.target.value)} />
                        <input type="number" min="0" max={num(selBox.size[2])} step="0.1" value={cutZ} onChange={(e) => setCutZ(e.target.value)} aria-label={tx('Cut height in mm', 'ارتفاع القصّ بالمم')} />
                        <span className="sd-unit">mm</span>
                      </div>
                    </div>
                    <div className="sd-plate-cut">
                      <span className="sd-plate-cut-h">{tx('After the cut', 'بعد القصّ')}</span>
                      {[
                        { k: 'Up', color: CUT_UP, en: 'Top piece', ar: 'القطعة العليا' },
                        { k: 'Low', color: CUT_LOW, en: 'Bottom piece', ar: 'القطعة السفلى' },
                      ].map((r) => (
                        <div key={r.k} className={`sd-plate-cut-row ${cutOpt.asParts ? 'is-off' : ''}`}>
                          <span className="sd-plate-cut-name"><i style={{ background: r.color }} />{tx(r.en, r.ar)}</span>
                          <label><input type="checkbox" disabled={cutOpt.asParts} checked={cutOpt[`keep${r.k}`]} onChange={(e) => setOpt(`keep${r.k}`, e.target.checked)} /> {tx('Keep', 'احتفظ')}</label>
                          <label title={tx('Turn it so the flat cut face sits on the bed', 'اقلبها ليصبح وجه القصّ المسطّح على السرير')}>
                            <input type="checkbox" disabled={cutOpt.asParts || !cutOpt[`keep${r.k}`]} checked={cutOpt[`flip${r.k}`]} onChange={(e) => setOpt(`flip${r.k}`, e.target.checked)} /> {tx('On the cut face', 'على وجه القصّ')}
                          </label>
                        </div>
                      ))}
                      <label className="sd-check">
                        <input type="checkbox" checked={cutOpt.asParts} onChange={(e) => setOpt('asParts', e.target.checked)} />
                        <span>{tx('Cut into parts (one model, two colours, nothing moves)', 'قصّ إلى أجزاء (مجسّم واحد بلونين، دون تحريك)')}</span>
                      </label>
                    </div>
                    <div className="sd-actions mt-2">
                      <button type="button" className="sd-btn sd-primary" disabled={!!busy} onClick={doCut}>{busy === 'cutting' ? tx('Cutting…', 'جارٍ القصّ…') : tx('Cut', 'قصّ')}</button>
                    </div>
                  </>
                ) : (
                  <p className="sd-help">{{
                    move: tx('Drag the arrows (or the model itself) to move it on the bed.', 'اسحب الأسهم (أو المجسّم نفسه) لتحريكه على السرير.'),
                    rotate: tx('Drag a ring to turn the model around that axis. It always stays on the bed.', 'اسحب إحدى الحلقات لتدوير المجسّم حول ذلك المحور. يبقى دائماً على السرير.'),
                    scale: tx('Drag a handle to change the size (with “Keep proportions” all sides change together).', 'اسحب أحد المقابض لتغيير المقاس (مع «حافظ على النِّسَب» تتغيّر كل الجهات معاً).'),
                  }[mode]}</p>
                )}
              </fieldset>
            )}
            {undoStack.length > 0 && (
              <button type="button" className="sd-btn sd-link" onClick={undoCut}>{tx('Undo the last cut (Ctrl+Z)', 'تراجع عن آخر قصّ (Ctrl+Z)')}</button>
            )}
            <fieldset>
              <legend>{tx(`On the bed (${objects.length})`, `على السرير (${objects.length})`)}</legend>
              <ul className="sd-split-parts">
                {objects.map((o) => (
                  <li key={o.id} className={o.id === selectedId ? 'on' : ''}>
                    <div className="sd-split-row">
                      <button type="button" className="sd-split-name" style={{ flex: 1, minWidth: 0, paddingBottom: 0 }} onClick={() => setSelectedId(o.id)} aria-pressed={o.id === selectedId}>
                        <span className="sd-csel-dot" style={{ background: o.parts[0].color }} />
                        <span className="sd-plate-name">{o.name}</span>
                        {outside.has(o.id) && <span className="sd-plate-warn" title={tx('Outside the bed', 'خارج السرير')}>!</span>}
                      </button>
                      <button type="button" className="sd-btn sd-split-eye" onClick={() => remove(o.id)} title={tx('Remove', 'احذف')} aria-label={tx(`Remove ${o.name}`, `احذف ${o.name}`)}>×</button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="sd-actions mt-2">
                <button type="button" className="sd-btn" onClick={doArrange}>{tx('Arrange on the bed', 'رتّب على السرير')}</button>
              </div>
              <div className="sd-field">
                <label htmlFor="plate-bed">{tx('Printer bed', 'سرير الطابعة')}</label>
                <select id="plate-bed" value={bed} onChange={(e) => setBed(Number(e.target.value))}>
                  {BEDS.map((b) => <option key={b.value} value={b.value}>{tx(b.en, b.ar)}</option>)}
                </select>
              </div>
            </fieldset>

            {sel && selBox ? (
              <fieldset>
                <legend>{sel.name}</legend>
                <div className="sd-field">
                  <label>{tx('Size (mm)', 'المقاس (مم)')}</label>
                  <div className="sd-plate-xyz">
                    {['X', 'Y', 'Z'].map((a, i) => (
                      <label key={a}>
                        <span>{a}</span>
                        <input type="number" min="0.5" step="0.5" value={num(selBox.size[i])} onChange={(e) => setSize(i, Number(e.target.value))} aria-label={tx(`Size ${a} in mm`, `المقاس ${a} بالمم`)} />
                      </label>
                    ))}
                  </div>
                  <label className="sd-check">
                    <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />
                    <span>{tx('Keep proportions', 'حافظ على النِّسَب')}</span>
                  </label>
                </div>
                <div className="sd-field">
                  <label htmlFor="plate-pct">{tx('Scale', 'التكبير')}</label>
                  <div className="sd-range">
                    <input id="plate-pct" type="range" min="10" max="300" step="1" value={Math.min(300, Math.max(10, pct))} onChange={(e) => setPercent(Number(e.target.value))} />
                    <input type="number" min="1" max="2000" step="1" value={pct} onChange={(e) => setPercent(Number(e.target.value))} aria-label={tx('Scale in percent', 'التكبير بالنسبة المئوية')} />
                    <span className="sd-unit">%</span>
                  </div>
                </div>
                <div className="sd-field">
                  <label htmlFor="plate-rz">{tx('Turn on the bed', 'التدوير على السرير')}</label>
                  <div className="sd-range">
                    <input id="plate-rz" type="range" min="-180" max="180" step="1" value={sel.rz} onChange={(e) => update(sel.id, { rz: Number(e.target.value) })} />
                    <input type="number" min="-180" max="180" step="1" value={sel.rz} onChange={(e) => update(sel.id, { rz: Number(e.target.value) || 0 })} aria-label={tx('Angle in degrees', 'الزاوية بالدرجات')} />
                    <span className="sd-unit">°</span>
                  </div>
                </div>
                <div className="sd-field">
                  <label>{tx('Lay it on another side', 'أدِره على جهة أخرى')}</label>
                  <div className="sd-actions">
                    <button type="button" className="sd-btn" onClick={() => turn('x')}>{tx('↻ 90° forward', '↻ ٩٠° للأمام')}</button>
                    <button type="button" className="sd-btn" onClick={() => turn('y')}>{tx('↻ 90° sideways', '↻ ٩٠° للجانب')}</button>
                    <button type="button" className={`sd-btn ${sel.mirror ? 'sd-primary' : ''}`} aria-pressed={sel.mirror} onClick={() => update(sel.id, { mirror: !sel.mirror })}>{tx('Mirror', 'اعكس (مرآة)')}</button>
                  </div>
                </div>
                <div className="sd-field">
                  <label>{tx('Colours', 'الألوان')}</label>
                  <ul className="sd-split-parts">
                    {sel.parts.map((p, i) => (
                      <li key={i}>
                        {sel.parts.length > 1 && <span className="sd-hint" style={{ margin: '0 0 4px' }}>{p.name}</span>}
                        <div className="sd-split-row">
                          {colorList.length ? (
                            <ColorSelect list={colorList} value={p.color} onChange={(c) => setPartColor(sel.id, i, c)} label={p.name} isAdmin={isAdmin} />
                          ) : (
                            <input type="color" value={p.color} onChange={(e) => setPartColor(sel.id, i, e.target.value)} aria-label={p.name} />
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="sd-actions">
                  <button type="button" className="sd-btn" disabled={objects.length >= MAX_OBJECTS} onClick={duplicate}>{tx('Copy', 'انسخ')}</button>
                  <button type="button" className="sd-btn" onClick={resetObj}>{tx('Undo the changes', 'ألغِ التعديلات')}</button>
                  <button type="button" className="sd-btn sd-link" onClick={() => remove(sel.id)}>{tx('Remove', 'احذف')}</button>
                </div>
              </fieldset>
            ) : (
              <p className="sd-hint">{tx('Click a model to change it. Drag it to move it on the bed.', 'اضغط على مجسّم لتعديله، واسحبه لتحريكه على السرير.')}</p>
            )}
          </>
        )}
      </aside>

      <section className="sd-stage">
        <div className="sd-canvas-wrap"
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); openFiles(e.dataTransfer.files); }}
        >
          {objects.length ? (
            <PlateViewer objects={objects} matrices={matrices} boxes={boxes} outside={outside} selectedId={selectedId} onSelect={setSelectedId} onMove={onMove} bed={bed} fitKey={fitKey} apiRef={apiRef}
              mode={mode} gizmo={gizmo} cut={{ z: Number(cutZ) || 0 }} measure={measure} onMeasure={onMeasure} onCutZ={setCutZ} />
          ) : (
            <div className="sd-split-empty">
              <div
                className={`photo-drop ${dragOver ? 'is-over' : ''} ${busy ? 'is-busy' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => !busy && fileRef.current?.click()}
                onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !busy) { e.preventDefault(); fileRef.current?.click(); } }}
              >
                <span className="photo-drop-icon" aria-hidden="true">⬡</span>
                <div className="photo-drop-text">
                  {busy === 'loading' ? tx('Opening your files…', 'جارٍ فتح الملفات…') : (
                    <>
                      {tx('Drag your STL, 3MF or OBJ files here, or', 'اسحب ملفات STL أو 3MF أو OBJ إلى هنا، أو')}{' '}
                      <span className="photo-drop-link">{tx('choose files', 'اختر ملفات')}</span>
                    </>
                  )}
                </div>
                <small className="sd-muted">{tx('Several files at once, up to 120 MB each. Your files stay on your device.', 'عدّة ملفات معاً، حتى 120 MB لكل ملف. ملفاتك تبقى على جهازك ولا تُرفع.')}</small>
              </div>
            </div>
          )}
          {objects.length > 0 && (
            <div className="sd-plate-tools" role="toolbar" aria-label={tx('Tools', 'الأدوات')}>
              {TOOLS.map((t) => (
                <button key={t.id} type="button" className={mode === t.id ? 'on' : ''} aria-pressed={mode === t.id} onClick={() => pickMode(t.id)}
                  title={`${tx(t.en, t.ar)} (${t.key})`}>
                  <span aria-hidden="true">{t.icon}</span><b>{t.key}</b><span className="sd-plate-tool-name">{tx(t.en, t.ar)}</span>
                </button>
              ))}
            </div>
          )}
          {busy === 'cutting' && <div className="sd-badge">{tx('Cutting…', 'جارٍ القصّ…')}</div>}
          {error && <div className="sd-badge sd-err" role="alert">{error}</div>}
          {!error && outside.size > 0 && (
            <div className="sd-badge sd-err">{tx('A model (in red) is outside the bed or too big. Move it, make it smaller, or press “Arrange”.', 'مجسّم (باللون الأحمر) خارج السرير أو أكبر منه. حرّكه أو صغّره أو اضغط «رتّب على السرير».')}</div>
          )}
        </div>
        {objects.length > 0 && (
          <div className="sd-bar">
            {st && (
              <dl className="sd-stats">
                <div><dt>{tx('Plate size', 'مساحة القطع')}</dt><dd dir="ltr">{st.size[0].toFixed(0)} × {st.size[1].toFixed(0)} × {st.size[2].toFixed(0)} mm</dd></div>
                <div><dt>{tx('Models', 'المجسّمات')}</dt><dd>{objects.length}</dd></div>
                <div><dt>{tx('Colours', 'الألوان')}</dt><dd>{st.colors}</dd></div>
                <div><dt>{tx('Approx. weight', 'الوزن التقريبي')}</dt><dd>{st.grams.toFixed(0)} {tx('g', 'غ')}</dd></div>
              </dl>
            )}
            <div className="sd-actions">
              <button className="sd-btn sd-primary" disabled={!!busy} onClick={get3MF}
                title={tx('One file for Bambu Studio / Orca: every model stays its own object, in its place and colours', 'ملف واحد لـ Bambu Studio / Orca: كل مجسّم يبقى قطعة مستقلة في مكانه وبألوانه')}>
                {tx('3MF (colours)', '3MF بالألوان')}{tag}
              </button>
              <button className="sd-btn" disabled={!!busy} onClick={getSTL} title={tx('Everything in one STL file', 'كل المجسّمات في ملف STL واحد')}>
                {tx('One STL', 'STL واحد')}{tag}
              </button>
              {objects.length > 1 && (
                <button className="sd-btn" disabled={!!busy} onClick={getSTLZip} title={tx('A ZIP with one STL per model', 'ZIP فيه STL لكل مجسّم')}>
                  {tx('STL per model (ZIP)', 'STL لكل مجسّم (ZIP)')}{tag}
                </button>
              )}
            </div>
            {cost > 0 && (
              <p className="sd-credit-line">
                {tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b> {tx('(once for all formats). Changing colours, places or turns afterwards is free.', '(مرة واحدة لكل الصيغ). تغيير الألوان أو الأماكن أو التدوير بعدها مجاني.')}
                {token && balance !== null && <> {tx('Your balance:', 'رصيدك:')} <b>{balance}</b>.</>} <Link to="/credits">{tx('Top up', 'اشحن رصيدك')}</Link>
              </p>
            )}
          </div>
        )}
      </section>

      {gate && (
        <div className="sd-modal-bg" onClick={() => gate.step !== 'busy' && setGate(null)}>
          <div className="sd-modal sd-gate" onClick={(e) => e.stopPropagation()}>
            <button className="sd-x" onClick={() => setGate(null)} aria-label={tx('Close', 'إغلاق')}>×</button>
            {gate.step === 'login' ? (
              <>
                <h3>{tx('Log in to download the files', 'سجّل الدخول لتنزيل الملفات')}</h3>
                <p className="sd-muted">{tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b>. {tx('Your changes are lost if you leave this page, so log in in a new tab, then come back and download.', 'تضيع تعديلاتك إذا غادرت الصفحة، لذا سجّل الدخول في تبويب جديد ثم عُد ونزّل.')}</p>
                <div className="sd-row">
                  <a className="sd-btn sd-primary" href="/login" target="_blank" rel="noreferrer">{tx('Log in (new tab)', 'تسجيل الدخول (تبويب جديد)')}</a>
                </div>
              </>
            ) : gate.step === 'low' ? (
              <>
                <h3>{tx('Not enough credits', 'رصيدك لا يكفي')}</h3>
                <p className="sd-muted">{tx('Downloading needs', 'التنزيل يحتاج')} <b>{cost} {tx('credits', 'كريدت')}</b>{tx(', and you have', '، ورصيدك')} <b>{balance ?? 0}</b>.</p>
                <div className="sd-row">
                  <a className="sd-btn sd-primary" href="/credits" target="_blank" rel="noreferrer">{tx('Top up (new tab)', 'اشحن رصيدك (تبويب جديد)')}</a>
                  <button className="sd-btn" onClick={() => setGate(null)}>{tx('Later', 'لاحقاً')}</button>
                </div>
              </>
            ) : (
              <>
                <h3>{tx('Download the files', 'تنزيل الملفات')}</h3>
                <p>{tx('This uses', 'سيُخصم')} <b>{cost} {tx('credits', 'كريدت')}</b> {tx('from your balance', 'من رصيدك')}{balance !== null && <> (<span dir="ltr">{balance} → {Math.max(0, balance - cost)}</span>)</>}.</p>
                <p className="sd-muted small">{tx('After that, all formats of these same files at these sizes download free, even after you change colours or places.', 'بعدها تُنزَّل كل الصيغ لنفس الملفات بنفس المقاسات مجاناً، حتى لو غيّرت الألوان أو الأماكن.')}</p>
                {gate.error && <p className="sd-error">{gate.error}</p>}
                <div className="sd-row">
                  <button className="sd-btn sd-primary" disabled={gate.step === 'busy'} onClick={confirmDownload}>
                    {gate.step === 'busy' ? tx('Working…', 'جارٍ…') : tx('Confirm & download', 'تأكيد وتنزيل')}
                  </button>
                  <button className="sd-btn" disabled={gate.step === 'busy'} onClick={() => setGate(null)}>{tx('Cancel', 'إلغاء')}</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
