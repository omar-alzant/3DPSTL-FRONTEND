// Private tool → Toe separator editor: open a scanned STL / OBJ, change its size, wall thickness, edges and tab,
// paint an area to change only there, and download the result as STL or OBJ.
// Everything runs in the browser (a Web Worker); the files never leave the computer.
import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Link } from 'react-router-dom';
import { useLang } from '../i18n/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useCredits } from '../context/CreditsContext';
import { getConfig, cachedConfig, DEFAULT_CONFIG } from '../studio/lib/api.js';
import { toolCredits } from '../studio/lib/pricing.js';
import { spendCredits, designHash } from '../studio/lib/credits.js';
import { SEPARATOR_TOOL } from './meta.js';
import { download, slug, exportSTLParts, export3MF } from '../studio/lib/export.js';
import moldMaker from '../studio/tools/moldMaker.js';
import { putModel } from '../studio/lib/modelStore.js';
import { planeAt } from './engine.js';
import { call } from './run.js';
import SeparatorViewer from './SeparatorViewer.jsx';

const MAX_BYTES = 150 * 1024 * 1024;
const AXES = ['x', 'y', 'z'];
const SILICONE_DENSITY = 1.1; // g/cm³, typical platinum silicone
const LEVELS = { light: { iterations: 4, strength: 0.5 }, medium: { iterations: 10, strength: 0.6 }, strong: { iterations: 24, strength: 0.7 } };
const r1 = (v) => Math.round(v * 10) / 10;

async function fileHash(buffer) {
  try {
    const h = await crypto.subtle.digest('SHA-256', buffer);
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return `${buffer.byteLength}`;
  }
}

/** one edit step, small enough to store with the download (the painted area becomes a fingerprint) */
function describe({ op, params = {} }) {
  const { mask, ...rest } = params;
  if (!mask) return { op, ...rest };
  let n = 0, sum = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] > 0) { n++; sum += mask[i] * ((i % 997) + 1); }
  return { op, ...rest, mask: `${n}:${Math.round(sum)}` };
}

// thickness colour: red (too thin) → orange → green → blue (thick)
const HEAT = [[0, [0.95, 0.25, 0.3]], [1.5, [0.95, 0.25, 0.3]], [2.5, [1, 0.65, 0.2]], [4, [0.35, 0.8, 0.35]], [10, [0.3, 0.55, 1]]];
function heat(t) {
  if (!Number.isFinite(t)) return [0.6, 0.6, 0.6];
  for (let i = 1; i < HEAT.length; i++) {
    if (t <= HEAT[i][0]) {
      const [t0, c0] = HEAT[i - 1], [t1, c1] = HEAT[i];
      const f = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * f, c0[1] + (c1[1] - c0[1]) * f, c0[2] + (c1[2] - c0[2]) * f];
    }
  }
  return HEAT[HEAT.length - 1][1];
}

function NumberRange({ id, label, value, onChange, min, max, step, unit = 'mm', help }) {
  return (
    <div className="sd-field">
      <label htmlFor={id}>{label}</label>
      <div className="sd-range">
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <input type="number" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
        <span className="sd-unit">{unit}</span>
      </div>
      {help && <small>{help}</small>}
    </div>
  );
}

function Seg({ value, onChange, options, label }) {
  return (
    <div className="sd-seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

export default function SeparatorEditor() {
  const { tx } = useLang();
  const light = useTheme().theme === 'light';
  const { isAdmin, token } = useAuth();
  const { balance, setBalance } = useCredits();
  const [config, setConfig] = useState(() => cachedConfig() || DEFAULT_CONFIG);
  useEffect(() => { getConfig().then(setConfig); }, []);

  const [model, setModel] = useState(null); // { name, hash }
  const [edits, setEdits] = useState([]); // the steps done since opening (undo removes the last) — the paid design
  const [stats, setStats] = useState(null);
  const [geometry, setGeometry] = useState(null);
  const [fitKey, setFitKey] = useState(0);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [dragOver, setDragOver] = useState(false);

  // size
  const [dims, setDims] = useState({ x: 0, y: 0, z: 0 });
  const [lock, setLock] = useState(true);
  // thickness
  const [delta, setDelta] = useState(0.5);
  const [thickWhere, setThickWhere] = useState('all');
  const [minWall, setMinWall] = useState(1.5);
  const [showHeat, setShowHeat] = useState(false);
  const [thick, setThick] = useState(null);
  // paint
  const [paint, setPaint] = useState(false);
  const [brush, setBrush] = useState(6);
  const [painted, setPainted] = useState(0);
  // edges
  const [smoothMode, setSmoothMode] = useState('edges');
  const [level, setLevel] = useState('medium');
  // cut
  const [cutOn, setCutOn] = useState(false);
  const [cut, setCut] = useState({ axis: 'z', side: 1, tilt: 0, at: 0 });
  // mold
  const [mold, setMold] = useState({ parting: 'auto', parts: '2', wall: 10, pourD: 10, vent: true, pins: true });
  const [moldParts, setMoldParts] = useState(null); // built mold pieces (laid out flat)
  const [moldBuilt, setMoldBuilt] = useState(null); // the settings it was built with (what a mold download pays for)
  const [showMold, setShowMold] = useState(false);

  const fileRef = useRef(null);
  const maskRef = useRef(null);
  const geomRef = useRef(null);
  const frame = useRef(0);
  const view = useRef({});
  view.current = { showHeat, thick, cutOn, cut, stats, light };

  const plane = cutOn && stats ? planeAt(stats, cut.axis, cut.side, cut.tilt, cut.at) : null;

  // ---------- colours: base · thickness map · painted area · part that a cut removes
  const recolor = useCallback(() => {
    const g = geomRef.current;
    if (!g) return;
    const { showHeat: h, thick: th, cutOn: co, cut: c, stats: st, light: lt } = view.current;
    const P = g.attributes.position.array;
    const C = g.attributes.color.array;
    const mask = maskRef.current;
    const n = P.length / 3;
    const base = lt ? [0.84, 0.82, 0.96] : [0.9, 0.88, 1];
    const pl = co && st ? planeAt(st, c.axis, c.side, c.tilt, c.at) : null;
    for (let v = 0; v < n; v++) {
      let col = h && th && th.length === n ? heat(th[v]) : base;
      let r = col[0], gg = col[1], b = col[2];
      const m = mask ? mask[v] : 0;
      if (m > 0) { const f = 0.85 * m; r += (0.4 - r) * f; gg += (0.22 - gg) * f; b += (0.95 - b) * f; }
      if (pl && P[3 * v] * pl.n[0] + P[3 * v + 1] * pl.n[1] + P[3 * v + 2] * pl.n[2] - pl.d > 0) { r = r * 0.35 + 0.65; gg *= 0.35; b *= 0.4; }
      C[3 * v] = r; C[3 * v + 1] = gg; C[3 * v + 2] = b;
    }
    g.attributes.color.needsUpdate = true;
  }, []);

  useEffect(() => { recolor(); }, [showHeat, thick, cutOn, cut, stats, light, recolor]);
  useEffect(() => { setMoldParts(null); setMoldBuilt(null); setShowMold(false); }, [edits, model]);

  // ---------- results from the worker
  const apply = useCallback((res, { fit = false } = {}) => {
    if (res.error) {
      setError(res.error === 'nothing-to-cut'
        ? tx('The plane does not touch the piece — move it until part of the piece turns red.', 'المستوى لا يلمس القطعة — حرّكه حتى يصبح جزء منها أحمر.')
        : tx('Something went wrong with this step. Try again, or undo.', 'حدث خطأ في هذه الخطوة. حاول مجدداً أو تراجع.'));
      return false;
    }
    const n = res.positions.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
    g.setIndex(new THREE.BufferAttribute(res.index, 1));
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const old = geomRef.current;
    if (old) { old.disposeBoundsTree?.(); old.dispose(); }
    geomRef.current = g;
    if (!maskRef.current || maskRef.current.length !== n) { maskRef.current = new Float32Array(n); setPainted(0); }
    setThick(null);
    setStats(res.stats);
    setDims({ x: r1(res.stats.size[0]), y: r1(res.stats.size[1]), z: r1(res.stats.size[2]) });
    setGeometry(g);
    if (fit) setFitKey((k) => k + 1);
    recolor();
    return true;
  }, [recolor, tx]);

  // the thickness map follows the shape: recompute it whenever it is on and the shape changed
  useEffect(() => {
    if (!showHeat || thick || !geometry || busy) return;
    let alive = true;
    setBusy('measuring');
    call({ type: 'thickness' }).then((r) => {
      if (!alive) return;
      setBusy(null);
      if (r.thickness) setThick(r.thickness);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showHeat, thick, geometry]);

  async function run(msg, okNote) {
    setError(''); setNote('');
    setBusy('working');
    await new Promise((r) => setTimeout(r, 30)); // let the badge paint
    const res = await call(msg);
    setBusy(null);
    if (!apply(res)) return;
    if (msg.type === 'undo') setEdits((e) => e.slice(0, -1));
    else if (msg.type === 'op') setEdits((e) => [...e, describe(msg)]);
    if (okNote) setNote(typeof okNote === 'function' ? okNote(res) : okNote);
  }

  // ---------- open a file
  async function openFile(file) {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!['stl', 'obj'].includes(ext)) { setError(tx('Please choose an STL or OBJ file.', 'اختر ملف STL أو OBJ.')); return; }
    if (file.size > MAX_BYTES) { setError(tx('This file is too big (over 150 MB).', 'الملف كبير جداً (أكثر من 150 MB).')); return; }
    setError(''); setNote(''); setBusy('loading');
    setPaint(false); setCutOn(false); setShowHeat(false);
    const buffer = await file.arrayBuffer();
    const hash = await fileHash(buffer); // before the buffer goes to the worker
    const res = await call({ type: 'load', buffer, ext }, [buffer]);
    setBusy(null);
    if (res.error) { setError(tx('Could not read this file. Is it a valid STL / OBJ?', 'تعذّرت قراءة الملف. هل هو STL / OBJ صالح؟')); return; }
    maskRef.current = null;
    setModel({ name: file.name.replace(/\.(stl|obj)$/i, ''), hash });
    setEdits([]);
    apply(res, { fit: true });
    const s = res.stats;
    setCut({ axis: 'z', side: 1, tilt: 0, at: r1(s.min[2] + s.size[2] * 0.75) });
    const parts = [];
    if (res.removedPieces) parts.push(tx(`Removed ${res.removedPieces} loose scan fragment(s).`, `حُذفت ${res.removedPieces} قطعة صغيرة زائدة من المسح.`));
    if (s.open) parts.push(tx(`The scan has holes (${s.open} open edges): cuts may not close fully.`, `في المسح ثقوب (${s.open} حافة مفتوحة): قد لا يُغلق القص بالكامل.`));
    else parts.push(tx('The piece is closed and ready to edit.', 'القطعة مغلقة وجاهزة للتعديل.'));
    setNote(parts.join(' '));
  }
  const onPick = (e) => { openFile(e.target.files?.[0]); e.target.value = ''; };

  // ---------- painting an area
  const onPaint = useCallback((point, erase) => {
    const g = geomRef.current, mask = maskRef.current;
    if (!g || !mask) return;
    const P = g.attributes.position.array;
    const r = brush, r2 = r * r;
    const { x, y, z } = point;
    for (let v = 0, n = mask.length; v < n; v++) {
      const dx = P[3 * v] - x, dy = P[3 * v + 1] - y, dz = P[3 * v + 2] - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r2) continue;
      const f = 1 - Math.sqrt(d2) / r;
      const w = f * f * (3 - 2 * f);
      mask[v] = erase ? Math.min(mask[v], 1 - w) : Math.max(mask[v], w);
    }
    if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        recolor();
        let c = 0;
        for (let v = 0; v < mask.length; v++) if (mask[v] > 0.05) c++;
        setPainted(c);
      });
    }
  }, [brush, recolor]);

  const clearPaint = () => { if (maskRef.current) maskRef.current.fill(0); setPainted(0); recolor(); };
  const maskCopy = () => (maskRef.current ? maskRef.current.slice() : null);

  // ---------- actions
  const setDim = (k, v) => {
    if (!stats) return;
    if (!lock || !v) { setDims((d) => ({ ...d, [k]: v })); return; }
    const f = v / stats.size[AXES.indexOf(k)];
    setDims({ x: r1(stats.size[0] * f), y: r1(stats.size[1] * f), z: r1(stats.size[2] * f), [k]: v });
  };
  const sizeChanged = stats && AXES.some((k, i) => Math.abs(dims[k] - stats.size[i]) > 0.05);
  const applySize = () => {
    if (!AXES.every((k) => dims[k] > 1 && dims[k] < 400)) { setError(tx('Sizes must be between 1 and 400 mm.', 'يجب أن تكون المقاسات بين 1 و400 مم.')); return; }
    run({ type: 'op', op: 'size', params: dims }, tx('Size changed. Check the toe pockets still sit where the toes are.', 'تغيّر المقاس. تأكد أن التجاويف ما زالت في مكان الأصابع.'));
  };

  const applyThickness = () => {
    if (!delta) return;
    const onlyPainted = thickWhere === 'mask';
    if (onlyPainted && !painted) { setError(tx('Paint the area first (section 3).', 'لوّن المنطقة أولاً (القسم ٣).')); return; }
    run(
      { type: 'op', op: 'offset', params: { delta, minWall, mask: onlyPainted ? maskCopy() : null } },
      (res) => (res.limited
        ? tx(`Done. ${res.limited.toLocaleString()} points were held back so no wall goes under ${minWall} mm.`, `تم. أُوقفت ${res.limited.toLocaleString()} نقطة حتى لا ينزل أي جدار تحت ${minWall} مم.`)
        : tx('Thickness changed.', 'تغيّرت السماكة.')),
    );
  };

  const applySmooth = () => {
    if (smoothMode === 'mask' && !painted) { setError(tx('Paint the area first (section 3).', 'لوّن المنطقة أولاً (القسم ٣).')); return; }
    run({ type: 'op', op: 'smooth', params: { ...LEVELS[level], mode: smoothMode, mask: smoothMode === 'mask' ? maskCopy() : null } },
      tx('Smoothed. Apply again for softer edges.', 'تم التنعيم. كرّر للحصول على حواف أنعم.'));
  };

  const applyCut = () => {
    run({ type: 'op', op: 'cut', params: cut }, (res) => {
      setCutOn(false);
      return res.capped
        ? tx('Cut and closed. Now round the new edge in section 4 (Edges only).', 'تم القص والإغلاق. الآن نعّم الحافة الجديدة في القسم ٤ (الحواف فقط).')
        : tx('Cut done, but the opening could not be closed completely (the scan has holes).', 'تم القص، لكن تعذّر إغلاق الفتحة بالكامل (في المسح ثقوب).');
    });
  };

  const undo = () => run({ type: 'undo' }, tx('Undone.', 'تم التراجع.'));

  async function buildMold() {
    setError(''); setNote('');
    setBusy('mold');
    await new Promise((r) => setTimeout(r, 30));
    try {
      const res = await call({ type: 'export', format: 'stl' });
      if (res.error) throw new Error(res.error);
      const ref = await putModel(res.data, `${slug(model?.name || 'separator')}.stl`);
      const size = Math.max(...stats.size); // the mold maker sizes by the longest side: keep the real size
      // which way the mold opens: the axis the split plane faces (auto = the one that shows most of the outline on the split)
      let axis = mold.parting;
      if (axis === 'auto') {
        const r = await call({ type: 'parting' });
        axis = r.scores ? Object.entries(r.scores).sort((a, b) => b[1] - a[1])[0][0] : 'y';
      }
      const settings = { ...mold, parting: axis };
      // the mold maker splits on its own X = 0 plane and pours from the top, so turn the piece first:
      //   y → front / back halves (pour on top) · z → top / bottom halves (pour at one end) · x → split across the length
      const turn = { x: { orient: 'up', spin: 0 }, y: { orient: 'up', spin: 90 }, z: { orient: 'side', spin: 0 } }[axis];
      const parts = await moldMaker.build({
        model: ref, size, ...turn,
        mode: 'cast', parts: settings.parts, shape: 'box', wall: settings.wall, pourD: settings.pourD,
        vent: settings.vent, pins: settings.pins, moldColor: '#7fd88f', pinColor: '#f5f5f5',
      });
      setMoldParts(parts);
      setMoldBuilt(settings);
      setShowMold(true);
      setPaint(false); setCutOn(false);
      setFitKey((k) => k + 1);
      const pins = parts.filter((q) => q.name === 'مسمار تثبيت').length;
      const how = { x: tx('across the length', 'عرضياً'), y: tx('front / back', 'أمام / خلف'), z: tx('top / bottom', 'أعلى / أسفل') }[axis];
      setNote(tx(`Mold ready: ${parts.length - pins} parts + ${pins} pins, opens ${how}.`, `القالب جاهز: ${parts.length - pins} قطع + ${pins} مسامير، ينفتح ${how}.`));
    } catch (e) {
      setError(e.message || tx('Could not make the mold.', 'تعذّر صنع القالب.'));
    } finally {
      setBusy(null);
    }
  }

  // ---------- download: credits like every Studio tool (admins never pay; the server sets the price)
  const cost = isAdmin ? 0 : toolCredits(config, SEPARATOR_TOOL.id);
  const paramsFor = (kind) => (!model ? null : kind.startsWith('mold') ? { file: model.hash, edits, mold: moldBuilt } : { file: model.hash, edits });
  const [paid, setPaid] = useState(() => new Set());
  const [gate, setGate] = useState(null); // { step: login | low | confirm | busy, format, hash, error }
  const toolName = tx(SEPARATOR_TOOL.name, SEPARATOR_TOOL.nameAr);
  const body = (hash, params, kind) => ({
    toolId: SEPARATOR_TOOL.id, hash, params, toolName,
    label: `${(model?.name || '').slice(0, 64)}${kind.startsWith('mold') ? ' — mold' : ''}`,
  });

  async function download(format) {
    const params = paramsFor(format);
    if (!params) return;
    if (isAdmin) return save(format);
    const hash = await designHash(SEPARATOR_TOOL.id, params);
    if (paid.has(hash)) return save(format);
    if (!token) return cost === 0 ? save(format) : setGate({ step: 'login', format, hash, params });
    if (cost > 0) {
      try {
        const chk = await spendCredits({ ...body(hash, params, format), dry: true });
        if (!chk.already) {
          if (typeof chk.balance === 'number') setBalance(chk.balance);
          return setGate({ step: chk.balance < (chk.cost ?? cost) ? 'low' : 'confirm', format, hash, params });
        }
      } catch (e) {
        return setGate({ step: 'confirm', format, hash, params, error: e.message });
      }
    }
    try {
      const r = await spendCredits(body(hash, params, format));
      if (typeof r.balance === 'number') setBalance(r.balance);
      setPaid((s) => new Set(s).add(hash));
      save(format);
    } catch (e) {
      if (cost === 0) return save(format);
      setGate({ step: e.status === 402 ? 'low' : 'confirm', format, hash, params, error: e.status === 402 ? null : e.message });
    }
  }

  async function confirmDownload() {
    const g = gate;
    setGate({ ...g, step: 'busy', error: null });
    try {
      const r = await spendCredits(body(g.hash, g.params, g.format));
      if (typeof r.balance === 'number') setBalance(r.balance);
      setPaid((s) => new Set(s).add(g.hash));
      setGate(null);
      save(g.format);
    } catch (e) {
      if (e.status === 402) setGate({ ...g, step: 'low' });
      else setGate({ ...g, step: 'confirm', error: e.message });
    }
  }

  async function save(format) {
    if (format === 'mold-zip' || format === 'mold-3mf') {
      if (!moldParts) return;
      const name = `${slug(model?.name || 'separator')}-mold`;
      if (format === 'mold-zip') exportSTLParts(moldParts, name); else export3MF(moldParts, name);
      return;
    }
    setBusy('export');
    const name = `${slug(model?.name || 'separator')}-edited`;
    const res = await call({ type: 'export', format, name });
    setBusy(null);
    if (res.error) { setError(tx('Could not make the file.', 'تعذّر تجهيز الملف.')); return; }
    if (format === 'obj') download(new Blob([res.text], { type: 'text/plain' }), `${name}.obj`);
    else download(res.data, `${name}.stl`, 'model/stl');
  }

  // cut slider follows the chosen axis
  const axisIdx = AXES.indexOf(cut.axis);
  const cutMin = stats ? r1(stats.min[axisIdx]) : 0;
  const cutMax = stats ? r1(stats.max[axisIdx]) : 100;
  const setAxis = (axis) => {
    const k = AXES.indexOf(axis);
    setCut((c) => ({ ...c, axis, at: stats ? r1(stats.min[k] + stats.size[k] * (c.side > 0 ? 0.75 : 0.25)) : c.at }));
  };
  // thinnest wall, ignoring the 0.5 % of points sitting in tiny scan creases
  const minThick = (() => {
    if (!thick) return null;
    const v = Array.from(thick).filter((t) => Number.isFinite(t) && t > 0.05).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length * 0.005)] : null;
  })();
  const disabled = !!busy;
  const tag = cost > 0 ? <small className="sd-cost"> · {cost} {tx('credits', 'كريدت')}</small> : null;
  const axisName = { x: tx('Length (X)', 'الطول (X)'), y: tx('Width (Y)', 'العرض (Y)'), z: tx('Height (Z)', 'الارتفاع (Z)') };

  return (
    <div className="sd-editor sep-editor">
      <aside className="sd-panel">
        {isAdmin
          ? <Link className="sd-back" to="/admin/private-access">{tx('← Private tools', '→ الأدوات الخاصة')}</Link>
          : <Link className="sd-back" to="/studio">{tx('← Studio', '→ الاستوديو')}</Link>}
        <h1>{tx('Toe separator editor', 'محرّر فواصل الأصابع')}</h1>
        <p className="sd-muted">
          {tx('Open a scanned separator (STL or OBJ), change its size, thickness, edges and tab, then download it. Your files stay on this computer.',
            'افتح فاصل أصابع ممسوحاً (STL أو OBJ)، وغيّر مقاسه وسماكته وحوافه ولسانه، ثم نزّله. ملفاتك تبقى على هذا الجهاز.')}
        </p>

        {model && stats && (
          <>
            <fieldset>
              <legend>{tx('1 · Size', '١ · المقاس')}</legend>
              {AXES.map((k) => (
                <div className="sd-field sep-dim" key={k}>
                  <label htmlFor={`sep-${k}`}>{axisName[k]}</label>
                  <div className="sd-range">
                    <input id={`sep-${k}`} type="number" min="1" max="400" step="0.5" value={dims[k]} onChange={(e) => setDim(k, Number(e.target.value))} />
                    <span className="sd-unit">mm</span>
                    <small className="sd-muted" dir="ltr">{tx('now', 'الآن')} {r1(stats.size[AXES.indexOf(k)])}</small>
                  </div>
                </div>
              ))}
              <label className="sep-check"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {tx('Keep proportions', 'حافظ على النِّسَب')}</label>
              <div className="sd-actions">
                <button type="button" className="sd-btn sd-primary" disabled={disabled || !sizeChanged} onClick={applySize}>{tx('Apply size', 'طبّق المقاس')}</button>
              </div>
              <small className="sd-hint">{tx('Turn the piece so length / width / height match what you measure:', 'أدِر القطعة حتى يطابق الطول والعرض والارتفاع ما تقيسه:')}</small>
              <div className="sd-actions">
                {AXES.map((a) => (
                  <button key={a} type="button" className="sd-btn" disabled={disabled} onClick={() => run({ type: 'op', op: 'rotate', params: { axis: a } })}>↻ {a.toUpperCase()} 90°</button>
                ))}
                <button type="button" className="sd-btn sd-link" disabled={disabled} onClick={() => run({ type: 'op', op: 'orient' })}>{tx('Auto-straighten', 'تقويم تلقائي')}</button>
              </div>
            </fieldset>

            <fieldset>
              <legend>{tx('2 · Thickness', '٢ · السماكة')}</legend>
              <NumberRange id="sep-delta" label={tx('Change (total, through the wall)', 'التغيير (الكلي، عبر الجدار)')} value={delta} onChange={setDelta} min={-3} max={3} step={0.1}
                help={tx('+ makes it thicker, − thinner. Every surface moves half of this.', '+ يجعلها أسمك، − أرق. كل سطح يتحرك نصف هذه القيمة.')} />
              <Seg label={tx('Where', 'أين')} value={thickWhere} onChange={setThickWhere}
                options={[['all', tx('Whole piece', 'القطعة كلها')], ['mask', tx(`Painted area${painted ? '' : ' (none yet)'}`, `المنطقة الملوّنة${painted ? '' : ' (لا يوجد)'}`)]]} />
              {delta < 0 && (
                <NumberRange id="sep-min" label={tx('Never thinner than', 'لا تقل السماكة عن')} value={minWall} onChange={setMinWall} min={0.8} max={4} step={0.1} />
              )}
              <div className="sd-actions">
                <button type="button" className="sd-btn sd-primary" disabled={disabled || !delta} onClick={applyThickness}>
                  {delta > 0 ? tx(`Make ${delta} mm thicker`, `أسمك بـ ${delta} مم`) : tx(`Make ${-delta} mm thinner`, `أرق بـ ${-delta} مم`)}
                </button>
              </div>
              <label className="sep-check">
                <input type="checkbox" checked={showHeat} onChange={(e) => setShowHeat(e.target.checked)} /> {tx('Show the thickness map', 'أظهر خريطة السماكة')}
              </label>
              {showHeat && (
                <div className="sep-legend">
                  <span><i style={{ background: '#f2404d' }} /> {'< 1.5'}</span>
                  <span><i style={{ background: '#ffa633' }} /> 2.5</span>
                  <span><i style={{ background: '#59cc59' }} /> 4</span>
                  <span><i style={{ background: '#4d8cff' }} /> {'10+'} mm</span>
                  {minThick !== null && <small className="sd-muted">{tx('Thinnest:', 'الأرق:')} <b dir="ltr">{minThick.toFixed(1)} mm</b></small>}
                </div>
              )}
            </fieldset>

            <fieldset>
              <legend>{tx('3 · Paint an area (wedge, pockets, tab)', '٣ · لوّن منطقة (الإسفين، التجاويف، اللسان)')}</legend>
              <p className="sd-help">
                {tx('Turn painting on, then drag over the piece. Shift + drag erases. Right-drag turns the view while painting. Then use “Painted area” in sections 2 and 4 — e.g. thinner on the wedge only, or deeper toe pockets (− thickness on a pocket).',
                  'شغّل التلوين ثم اسحب فوق القطعة. Shift + سحب يمسح. السحب بالزر الأيمن يدير المنظر أثناء التلوين. ثم اختر «المنطقة الملوّنة» في القسمين ٢ و٤ — مثلاً ترقيق الإسفين فقط، أو تعميق تجويف إصبع (سماكة −).')}
              </p>
              <div className="sd-actions">
                <button type="button" className={`sd-btn ${paint ? 'sd-primary' : ''}`} aria-pressed={paint} disabled={disabled} onClick={() => setPaint((p) => !p)}>
                  {paint ? tx('Painting: on', 'التلوين: يعمل') : tx('Painting: off', 'التلوين: متوقف')}
                </button>
                <button type="button" className="sd-btn" disabled={!painted} onClick={clearPaint}>{tx('Clear paint', 'امسح التلوين')}</button>
              </div>
              <NumberRange id="sep-brush" label={tx('Brush size', 'حجم الفرشاة')} value={brush} onChange={setBrush} min={1} max={25} step={0.5} />
            </fieldset>

            <fieldset>
              <legend>{tx('4 · Edges & smoothing', '٤ · الحواف والتنعيم')}</legend>
              <Seg label={tx('Where', 'أين')} value={smoothMode} onChange={setSmoothMode}
                options={[['edges', tx('Edges only', 'الحواف فقط')], ['all', tx('Whole piece', 'القطعة كلها')], ['mask', tx('Painted area', 'المنطقة الملوّنة')]]} />
              <small className="sd-hint">{tx('“Edges only” rounds the rims and sharp spots so nothing rubs in the sock, and keeps the rest of the shape.', '«الحواف فقط» تدوّر الأطراف والزوايا الحادة حتى لا تحتك بالجورب، وتحافظ على باقي الشكل.')}</small>
              <Seg label={tx('Strength', 'القوة')} value={level} onChange={setLevel}
                options={[['light', tx('Light', 'خفيف')], ['medium', tx('Medium', 'متوسط')], ['strong', tx('Strong', 'قوي')]]} />
              <div className="sd-actions">
                <button type="button" className="sd-btn sd-primary" disabled={disabled} onClick={applySmooth}>{tx('Smooth', 'نعّم')}</button>
              </div>
            </fieldset>

            <fieldset>
              <legend>{tx('5 · Cut (shorten or remove the tab)', '٥ · القص (تقصير اللسان أو إزالته)')}</legend>
              <label className="sep-check"><input type="checkbox" checked={cutOn} onChange={(e) => setCutOn(e.target.checked)} /> {tx('Show the cut — the red part will be removed', 'أظهر القص — الجزء الأحمر سيُزال')}</label>
              {cutOn && (
                <>
                  <Seg label={tx('Direction', 'الاتجاه')} value={cut.axis} onChange={setAxis} options={AXES.map((a) => [a, a.toUpperCase()])} />
                  <Seg label={tx('Side', 'الجهة')} value={cut.side} onChange={(side) => setCut((c) => ({ ...c, side }))}
                    options={[[1, tx('Remove + side', 'أزل جهة +')], [-1, tx('Remove − side', 'أزل جهة −')]]} />
                  <NumberRange id="sep-at" label={tx('Position', 'الموضع')} value={cut.at} onChange={(at) => setCut((c) => ({ ...c, at }))} min={cutMin} max={cutMax} step={0.5} />
                  <NumberRange id="sep-tilt" label={tx('Angle', 'الزاوية')} value={cut.tilt} onChange={(tilt) => setCut((c) => ({ ...c, tilt }))} min={-60} max={60} step={1} unit="°" />
                  <div className="sd-actions">
                    <button type="button" className="sd-btn sd-primary" disabled={disabled} onClick={applyCut}>{tx('Cut', 'قصّ')}</button>
                  </div>
                </>
              )}
            </fieldset>

            <fieldset>
              <legend>{tx('6 · Mold to cast silicone', '٦ · قالب لصبّ السيليكون')}</legend>
              <p className="sd-help">
                {tx('A printable mold around the piece as it is now, with a pour hole, an air vent and pins so the parts line up. Print it in PLA or PETG — resin prints can stop platinum silicone from curing.',
                  'قالب للطباعة حول القطعة كما هي الآن، فيه فتحة صبّ وفتحة هواء ومسامير لتركيب الأجزاء. اطبعه PLA أو PETG — قوالب الريزن قد تمنع سيليكون البلاتين من التصلّب.')}
              </p>
              <div className="sd-field">
                <label>{tx('Where the mold opens', 'أين ينفتح القالب')}</label>
                <Seg label={tx('Where the mold opens', 'أين ينفتح القالب')} value={mold.parting} onChange={(parting) => setMold((m) => ({ ...m, parting }))}
                  options={[['auto', tx('Automatic', 'تلقائي')], ['y', tx('Front / back', 'أمام / خلف')], ['z', tx('Top / bottom', 'أعلى / أسفل')], ['x', tx('Ends', 'الطرفان')]]} />
                <small>{tx('Automatic picks the split that puts the whole outline on the seam, so nothing stays trapped inside one half.', '«تلقائي» يختار القسمة التي تضع حدود القطعة كلها على خط الالتقاء، فلا يبقى جزء محبوس داخل نصف واحد.')}</small>
              </div>
              <Seg label={tx('Parts', 'القطع')} value={mold.parts} onChange={(parts) => setMold((m) => ({ ...m, parts }))}
                options={[['2', tx('2 parts', 'قطعتان')], ['4', tx('4 parts (+ lid & base)', '4 قطع (+ غطاء وقاعدة)')]]} />
              <NumberRange id="sep-wall" label={tx('Mold wall', 'جدار القالب')} value={mold.wall} onChange={(wall) => setMold((m) => ({ ...m, wall }))} min={6} max={25} step={1} />
              <NumberRange id="sep-pour" label={tx('Pour hole', 'فتحة الصبّ')} value={mold.pourD} onChange={(pourD) => setMold((m) => ({ ...m, pourD }))} min={6} max={20} step={1} />
              <label className="sep-check"><input type="checkbox" checked={mold.vent} onChange={(e) => setMold((m) => ({ ...m, vent: e.target.checked }))} /> {tx('Air vent', 'فتحة هواء')}</label>
              <label className="sep-check"><input type="checkbox" checked={mold.pins} onChange={(e) => setMold((m) => ({ ...m, pins: e.target.checked }))} /> {tx('Alignment pins', 'مسامير تثبيت')}</label>
              <div className="sd-actions">
                <button type="button" className="sd-btn sd-primary" disabled={disabled} onClick={buildMold}>{moldParts ? tx('Rebuild the mold', 'أعِد صنع القالب') : tx('Make the mold', 'اصنع القالب')}</button>
                {moldParts && (
                  <button type="button" className={`sd-btn ${showMold ? 'sd-ghost' : ''}`} aria-pressed={showMold} onClick={() => { setShowMold((v) => !v); setFitKey((k) => k + 1); }}>
                    {showMold ? tx('Show the piece', 'أظهر القطعة') : tx('Show the mold', 'أظهر القالب')}
                  </button>
                )}
              </div>
              {moldParts && (
                <div className="sd-actions mt-2">
                  <button type="button" className="sd-btn sd-primary" disabled={disabled} onClick={() => download('mold-zip')}>{tx('Mold: STL per part (ZIP)', 'القالب: STL لكل قطعة (ZIP)')}{tag}</button>
                  <button type="button" className="sd-btn" disabled={disabled} onClick={() => download('mold-3mf')}>{tx('Mold: 3MF', 'القالب: 3MF')}{tag}</button>
                </div>
              )}
              {moldParts && (
                <small className="sd-hint">
                  {tx(`Silicone needed: about ${Math.round((stats.volume / 1000) * SILICONE_DENSITY * 1.1)} g (piece + 10 % for the pour channel). Spray mold release before pouring.`,
                    `السيليكون اللازم: حوالي ${Math.round((stats.volume / 1000) * SILICONE_DENSITY * 1.1)} غ (القطعة + 10% لقناة الصبّ). رشّ مادة فصل قبل الصبّ.`)}
                </small>
              )}
            </fieldset>

            <button type="button" className="sd-btn sd-link" onClick={() => fileRef.current?.click()}>{tx('Open another file', 'افتح ملفاً آخر')}</button>
          </>
        )}
        <input ref={fileRef} type="file" accept=".stl,.obj,model/stl" hidden onChange={onPick} />
      </aside>

      <section className="sd-stage">
        <div className="sd-canvas-wrap"
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); openFile(e.dataTransfer.files?.[0]); }}
        >
          {model ? (
            <SeparatorViewer geometry={geometry} parts={showMold ? moldParts : null} fitKey={fitKey} paint={paint && !disabled && !showMold} brush={brush} onPaint={onPaint} plane={showMold ? null : plane} />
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
                  {busy === 'loading' ? tx('Opening the scan…', 'جارٍ فتح المسح…') : (
                    <>
                      {tx('Drag the STL or OBJ here, or', 'اسحب ملف STL أو OBJ إلى هنا، أو')}{' '}
                      <span className="photo-drop-link">{tx('choose a file', 'اختر ملفاً')}</span>
                    </>
                  )}
                </div>
                <small className="sd-muted">{tx('Up to 150 MB. Loose scan fragments are removed and the piece is straightened automatically.', 'حتى 150 MB. تُحذف القطع الصغيرة الزائدة وتُقوَّم القطعة تلقائياً.')}</small>
              </div>
            </div>
          )}
          {busy === 'working' && <div className="sd-badge">{tx('Working…', 'جارٍ التنفيذ…')}</div>}
          {busy === 'measuring' && <div className="sd-badge">{tx('Measuring the thickness…', 'جارٍ قياس السماكة…')}</div>}
          {busy === 'export' && <div className="sd-badge">{tx('Preparing the file…', 'جارٍ تجهيز الملف…')}</div>}
          {busy === 'mold' && <div className="sd-badge">{tx('Building the mold… this can take a little while', 'جارٍ صنع القالب… قد يستغرق بعض الوقت')}</div>}
          {!busy && error && <div className="sd-badge sd-err" role="alert">{error}</div>}
          {!busy && !error && note && <div className="sd-badge">{note}</div>}
        </div>
        {model && stats && (
          <div className="sd-bar">
            <dl className="sd-stats">
              <div><dt>{tx('Size', 'المقاس')}</dt><dd dir="ltr">{stats.size[0].toFixed(1)} × {stats.size[1].toFixed(1)} × {stats.size[2].toFixed(1)} mm</dd></div>
              <div><dt>{tx('Volume', 'الحجم')}</dt><dd dir="ltr">{(stats.volume / 1000).toFixed(1)} cm³</dd></div>
              <div><dt>{tx('Silicone to cast', 'السيليكون للصبّ')}</dt><dd dir="ltr">≈ {Math.round((stats.volume / 1000) * SILICONE_DENSITY)} g</dd></div>
              <div><dt>{tx('Closed', 'مغلقة')}</dt><dd>{stats.open ? tx(`No (${stats.open} open edges)`, `لا (${stats.open} حافة مفتوحة)`) : tx('Yes', 'نعم')}</dd></div>
            </dl>
            <div className="sd-actions">
              <button className="sd-btn" disabled={disabled || !stats.canUndo} onClick={undo}>{tx('↶ Undo', '↶ تراجع')}</button>
              <button className="sd-btn sd-primary" disabled={disabled} onClick={() => download('stl')}>{tx('Download STL', 'نزّل STL')}{tag}</button>
              <button className="sd-btn" disabled={disabled} onClick={() => download('obj')}>{tx('Download OBJ', 'نزّل OBJ')}{tag}</button>
            </div>
            {cost > 0 && (
              <p className="sd-credit-line">
                {tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b> {tx('(once for both formats of the same edits).', '(مرة واحدة للصيغتين لنفس التعديلات).')}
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
                <h3>{tx('Log in to download the file', 'سجّل الدخول لتنزيل الملف')}</h3>
                <p className="sd-muted">{tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b>. {tx('Your edits are lost if you leave this page, so log in in a new tab, then come back and download.', 'تضيع تعديلاتك إذا غادرت الصفحة، لذا سجّل الدخول في تبويب جديد ثم عُد ونزّل.')}</p>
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
                <h3>{tx('Download the file', 'تنزيل الملف')}</h3>
                <p>{tx('This uses', 'سيُخصم')} <b>{cost} {tx('credits', 'كريدت')}</b> {tx('from your balance', 'من رصيدك')}{balance !== null && <> (<span dir="ltr">{balance} → {Math.max(0, balance - cost)}</span>)</>}.</p>
                <p className="sd-muted small">{tx('After that, STL and OBJ of these same edits download free. Any new edit is a new file.', 'بعدها يُنزَّل STL وOBJ لنفس التعديلات مجاناً. أي تعديل جديد يعني ملفاً جديداً.')}</p>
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
