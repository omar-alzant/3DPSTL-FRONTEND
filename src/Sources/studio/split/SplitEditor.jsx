// Studio → "Split a model": upload an STL / 3MF, draw a loop on it, cut it into parts,
// give every part its own colour, download a multicolour 3MF or one STL per part.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import { useAuth } from '../../context/AuthContext';
import { useCredits } from '../../context/CreditsContext';
import { useLang } from '../../i18n/LanguageContext';
import { toolCredits } from '../lib/pricing.js';
import { spendCredits, designHash } from '../lib/credits.js';
import { exportBambu3MF, exportSTLParts, stats as partStats } from '../lib/export.js';
import { loadPalette } from '../lib/palette.js';
import { ColorSelect } from '../components/ParamPanel.jsx';
import SplitViewer from './SplitViewer.jsx';
import { loadModelFile, MAX_BYTES } from './load.js';
import { runSplit } from './run.js';

import { SPLIT_TOOL } from './meta.js';

export { SPLIT_TOOL };

const FALLBACK_COLORS = ['#f2f0ea', '#1e1e1e', '#d9a066', '#6a4dff', '#d63031', '#2e86de', '#20bf6b', '#f7b731'];
let nextId = 1;
const r2 = (v) => Math.round(v * 100) / 100;

export default function SplitEditor({ config }) {
  const { token, isAdmin } = useAuth();
  const { tx, lang } = useLang();
  const { balance, setBalance } = useCredits();

  const [model, setModel] = useState(null); // { name, hash, triangles, size }
  const [parts, setParts] = useState([]);
  const [history, setHistory] = useState([]); // [{ parts, cuts }]
  const [cuts, setCuts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [points, setPoints] = useState([]);
  const [drawing, setDrawing] = useState(true);
  const [mode, setMode] = useState('through');
  const [depth, setDepth] = useState(3);
  const [tolerance, setTolerance] = useState(0.15);
  const [connector, setConnector] = useState('pins'); // straight cuts: 'pins' | 'peg' | 'none'
  const [explodeOn, setExplode] = useState(false); // pull the parts apart in the view (drawing is paused)
  const explode = explodeOn && parts.length > 1; // one part: nothing to pull apart
  const isLine = mode === 'line';
  // a straight cut uses exactly two points: a new click moves the second one
  const placePoints = (next) => setPoints((ps) => {
    const v = typeof next === 'function' ? next(ps) : next;
    return isLine && v.length > 2 ? [v[0], v[v.length - 1]] : v;
  });
  const [busy, setBusy] = useState(null); // 'loading' | 'cutting'
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const [palette, setPalette] = useState([]);
  const [guide, setGuide] = useState(false);
  const fileRef = useRef(null);
  const apiRef = useRef(null);

  useEffect(() => { loadPalette().then(setPalette); }, []);
  const colorList = useMemo(() => palette.filter((c) => !/tpu/i.test(c.material || '')), [palette]);

  const pickColor = (used) => {
    const pool = colorList.length ? colorList.map((c) => c.hex) : FALLBACK_COLORS;
    return pool.find((c) => !used.includes(c)) || pool[used.length % pool.length];
  };

  // ---------- load ----------
  const openFile = async (file) => {
    if (!file) return;
    setError('');
    if (!/\.(stl|3mf)$/i.test(file.name)) return setError(tx('Choose an .stl or .3mf file.', 'اختر ملف ‎.stl أو ‎.3mf.'));
    if (file.size > MAX_BYTES) return setError(tx('This file is too big (over 120 MB).', 'الملف كبير جداً (أكثر من 120 MB).'));
    setBusy('loading');
    try {
      const m = await loadModelFile(file);
      const used = [];
      const list = m.parts.map((p) => {
        const color = p.color && /^#[0-9a-f]{6}$/i.test(p.color) && p.color !== '#ffffff' ? p.color : pickColor(used);
        used.push(color);
        return { id: nextId++, name: m.parts.length > 1 ? p.name : tx('Main body', 'الجسم الأساسي'), color, geometry: p.geometry, hidden: false };
      });
      setModel({ name: m.name, hash: m.hash, triangles: m.triangles, size: m.size });
      setParts(list);
      setHistory([]);
      setCuts([]);
      setPoints([]);
      setSelectedId(list[0].id);
      setDrawing(true);
      setExplode(false);
      setFitKey((k) => k + 1);
    } catch (e) {
      setError(e.message === 'type' ? tx('Choose an .stl or .3mf file.', 'اختر ملف ‎.stl أو ‎.3mf.')
        : tx('Couldn’t read this file. Is it a valid STL / 3MF?', 'لم نتمكن من قراءة هذا الملف. هل أنت متأكد أنه STL أو 3MF سليم؟'));
    } finally {
      setBusy(null);
    }
  };
  const onPick = (e) => { const f = e.target.files?.[0]; e.target.value = ''; openFile(f); };

  // ---------- cut ----------
  // the part being cut: the one the points sit on (points beside the model belong to no part)
  const onPart = points.find((p) => p.partId);
  const target = points.length ? parts.find((p) => p.id === (onPart ? onPart.partId : selectedId) && !p.hidden) : null;
  const doSplit = async () => {
    if (points.length < (isLine ? 2 : 3) || !target || busy) return;
    const cam = apiRef.current?.camera;
    const c = points.reduce((a, p) => a.add(new THREE.Vector3(p.x, p.y, p.z)), new THREE.Vector3()).divideScalar(points.length);
    const dir = cam ? c.clone().sub(cam.position).normalize() : new THREE.Vector3(0, 1, 0);
    const pts = points.map(({ x, y, z }) => ({ x, y, z }));
    const opts = isLine
      ? { kind: 'line', a: pts[0], b: pts[1], dir: { x: dir.x, y: dir.y, z: dir.z }, connector, tolerance: Number(tolerance), points: pts }
      : { points: pts, dir: { x: dir.x, y: dir.y, z: dir.z }, mode, depth: Number(depth), tolerance: Number(tolerance) };
    setBusy('cutting');
    setError('');
    try {
      const r = await runSplit(target.geometry, opts);
      if (r.error) {
        const msg = {
          need3: tx('Place at least 3 points.', 'ضع 3 نقاط على الأقل.'),
          tooSmall: tx('The loop is too small. Spread the points out more.', 'الحلقة صغيرة جداً. باعِد بين النقاط.'),
          missed: tx('From this angle the loop doesn’t cover the model. Turn the view to look straight at the area and try again.', 'من هذه الزاوية لا تغطّي الحلقة المجسّم. أدِر العرض لتنظر إلى المنطقة من الأمام وحاول مرة أخرى.'),
          everything: tx('That cut would take the whole part. Draw a smaller loop.', 'هذا القصّ يأخذ القطعة كلها. ارسم حلقة أصغر.'),
          tooShort: tx('Draw a longer line across the part.', 'ارسم خطاً أطول عبر القطعة.'),
          ...(isLine ? { missed: tx('The line doesn’t cross the part from this angle. Draw it right across the part, from one side to the other.', 'الخط لا يقطع القطعة من هذه الزاوية. ارسمه من جهة إلى أخرى عبر القطعة كلها.') } : {}),
        }[r.error] || tx('The cut failed. Try a slightly different loop or angle.', 'لم ينجح القصّ. جرّب حلقة أو زاوية مختلفة قليلاً.');
        setError(msg);
        return;
      }
      const used = parts.map((p) => p.color);
      const piece = { id: nextId++, name: `${tx('Part', 'قطعة')} ${parts.length + 1}`, color: pickColor(used), geometry: r.piece, hidden: false };
      const pins = (r.pins || []).map((g, i) => ({ id: nextId++, name: `${tx('Pin', 'مسمار وصل')} ${parts.filter((p) => p.pin).length + i + 1}`, color: '#f2f0ea', geometry: g, hidden: false, pin: true }));
      setHistory((h) => [...h.slice(-9), { parts, cuts }]);
      setParts((ps) => [...ps.map((p) => (p.id === target.id ? { ...p, geometry: r.rest } : p)), piece, ...pins]);
      setCuts((cs) => [...cs, { part: target.id, mode, ...(isLine ? { conn: connector } : { depth: r2(depth) }), tol: r2(tolerance), dir: [r2(dir.x), r2(dir.y), r2(dir.z)], pts: opts.points.map((p) => [r2(p.x), r2(p.y), r2(p.z)]) }]);
      if (r.note === 'thin') setError(tx('Cut done. The face is too thin for a connector, so none was added.', 'تم القصّ. الوجه رفيع جداً على مسمار الوصل، فلم نُضفه.'));
      setSelectedId(piece.id);
      setPoints([]);
    } finally {
      setBusy(null);
    }
  };
  const undoSplit = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setParts(last.parts);
    setCuts(last.cuts);
    setHistory((h) => h.slice(0, -1));
    setPoints([]);
  };
  const setPart = (id, patch) => setParts((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  // ---------- download (credits, like every Studio tool) ----------
  const visible = parts.filter((p) => !p.hidden);
  const st = useMemo(() => (parts.length ? partStats(parts) : null), [parts]);
  const cost = isAdmin ? 0 : toolCredits(config, SPLIT_TOOL.id);
  const params = useMemo(() => (model ? { file: model.hash, cuts } : null), [model, cuts]);
  const [paid, setPaid] = useState(() => new Set());
  const [gate, setGate] = useState(null);
  const toolName = tx(SPLIT_TOOL.name, SPLIT_TOOL.nameAr);
  const body = (hash) => ({ toolId: SPLIT_TOOL.id, hash, params, toolName, label: (model?.name || '').slice(0, 80) });
  const download = async (run) => {
    if (!params) return;
    if (isAdmin) return run();
    const hash = await designHash(SPLIT_TOOL.id, params);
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
  const tag = cost > 0 ? <small className="sd-cost"> · {cost} {tx('credits', 'كريدت')}</small> : null;
  const fileName = model ? `${model.name}-split` : 'split';

  // ---------- view ----------
  return (
    <div className="sd-editor">
      <aside className="sd-panel">
        <Link className="sd-back" to="/studio">{tx('← All templates', '→ كل الأدوات')}</Link>
        <h1>{toolName}</h1>
        <button type="button" className="sd-btn sd-ghost sd-guide-btn" onClick={() => setGuide(true)}>
          ▶ {tx('Watch how it works (1 min)', 'شاهد كيف تعمل (دقيقة)')}
        </button>
        <p className="sd-muted">
          {tx('Upload your STL or 3MF, draw a loop around an area, and cut it into its own part — then give every part a colour and print it as one multicolour piece, or print the parts separately and put them together.',
            'ارفع ملف STL أو 3MF، وارسم حلقة حول أي منطقة واقطعها كقطعة مستقلة، ثم أعطِ كل قطعة لوناً واطبعها قطعة واحدة بعدّة ألوان، أو اطبع القطع منفصلة وركّبها.')}
        </p>

        {!model ? null : (
          <>
            <fieldset>
              <legend>{tx('1 · Draw the cut', '١ · ارسم القصّ')}</legend>
              <p className="sd-help">
                {isLine
                  ? tx('Turn the model so you see the cut from the side. Click two points, one on each side of the part: the line cuts straight through it, front to back. Drag a point to move it.',
                    'أدِر المجسّم لترى مكان القصّ من الجانب. اضغط نقطتين، واحدة من كل جهة من القطعة: يقطعها الخط مستقيماً من الأمام إلى الخلف. اسحب أي نقطة لتحريكها.')
                  : tx('Turn the model so you look straight at the area. Click to place points around it — at least 3 — and drag a point to move it. To cut off a whole piece (a base, an arm), put the points beside the model, all around it.',
                    'أدِر المجسّم لتنظر إلى المنطقة من الأمام. اضغط لوضع نقاط حولها — 3 على الأقل — واسحب أي نقطة لتحريكها. لقطع جزء كامل (قاعدة، يد)، ضع النقاط خارج المجسّم، حوله كله.')}
              </p>
              <div className="sd-seg" role="group" aria-label={tx('Cut type', 'نوع القص')}>
                <button type="button" className={mode === 'through' ? 'on' : ''} aria-pressed={mode === 'through'} onClick={() => setMode('through')}>{tx('Through', 'قص كامل')}</button>
                <button type="button" className={mode === 'depth' ? 'on' : ''} aria-pressed={mode === 'depth'} onClick={() => setMode('depth')}>{tx('Depth (inlay)', 'قصّ بعمق (تلبيسة)')}</button>
                <button type="button" className={mode === 'line' ? 'on' : ''} aria-pressed={mode === 'line'} onClick={() => { setMode('line'); setPoints((p) => p.slice(0, 2)); }}>{tx('Straight line', 'خط مستقيم')}</button>
              </div>
              <small className="sd-hint">
                {mode === 'through'
                  ? tx('Cuts straight through the whole model, along your view.', 'يقطع المجسّم كله من الأمام إلى الخلف، باتجاه نظرك.')
                  : mode === 'line'
                    ? tx('Splits a part in two along a flat cut — for big models that don’t fit the printer, or to print without supports.', 'يقسم القطعة إلى اثنتين بقصّ مسطّح — للمجسّمات الكبيرة التي لا تتّسع في الطابعة، أو لتُطبع دون دعامات.')
                    : tx('Cuts only a layer from the surface — great for faces, eyes, logos.', 'يقطع طبقة من الوجه فقط — مناسب للوجوه والعيون والشعارات.')}
              </small>
              {mode === 'depth' && (
                <div className="sd-field">
                  <label htmlFor="split-depth">{tx('Depth', 'العمق')}</label>
                  <div className="sd-range">
                    <input id="split-depth" type="range" min="0.6" max="20" step="0.2" value={depth} onChange={(e) => setDepth(e.target.value)} />
                    <input type="number" min="0.6" max="40" step="0.2" value={depth} onChange={(e) => setDepth(e.target.value)} aria-label={tx('Depth in mm', 'العمق بالمم')} />
                    <span className="sd-unit">mm</span>
                  </div>
                </div>
              )}
              {isLine && (
                <div className="sd-field">
                  <label>{tx('Connectors on the cut', 'وصلات على القصّ')}</label>
                  <div className="sd-seg" role="group" aria-label={tx('Connectors on the cut', 'وصلات على القصّ')}>
                    <button type="button" className={connector === 'pins' ? 'on' : ''} aria-pressed={connector === 'pins'} onClick={() => setConnector('pins')}>{tx('Pins', 'مسامير')}</button>
                    <button type="button" className={connector === 'peg' ? 'on' : ''} aria-pressed={connector === 'peg'} onClick={() => setConnector('peg')}>{tx('Peg + hole', 'لسان وتجويف')}</button>
                    <button type="button" className={connector === 'none' ? 'on' : ''} aria-pressed={connector === 'none'} onClick={() => setConnector('none')}>{tx('None', 'دون')}</button>
                  </div>
                  <small>
                    {connector === 'pins'
                      ? tx('A hole in both faces and a loose pin to print: the pieces line up exactly when you glue them.', 'تجويف في الوجهين ومسمار يُطبع منفصلاً: تركب القطع بدقة عند لصقها.')
                      : connector === 'peg'
                        ? tx('A peg on one face and a hole in the other — no extra part to print.', 'لسان على وجه وتجويف في الآخر — دون قطعة إضافية للطباعة.')
                        : tx('Flat faces, nothing added.', 'وجوه مسطّحة، دون إضافات.')}
                  </small>
                </div>
              )}
              <div className="sd-field">
                <label htmlFor="split-gap">{tx('Fit gap', 'فراغ التركيب')}</label>
                <div className="sd-range">
                  <input id="split-gap" type="range" min="0" max="0.5" step="0.05" value={tolerance} onChange={(e) => setTolerance(e.target.value)} />
                  <input type="number" min="0" max="1" step="0.05" value={tolerance} onChange={(e) => setTolerance(e.target.value)} aria-label={tx('Fit gap in mm', 'فراغ التركيب بالمليمتر')} />
                  <span className="sd-unit">mm</span>
                </div>
                <small>{tx('A small gap so the printed parts slide into each other. 0 for one multicolour print.', 'فراغ صغير لتدخل القطع المطبوعة في بعضها. اجعله 0 إذا كنت ستطبعها قطعة واحدة بعدّة ألوان.')}</small>
              </div>
              <div className="sd-actions">
                <button type="button" className={`sd-btn ${drawing ? 'sd-ghost' : ''}`} aria-pressed={drawing} onClick={() => setDrawing((d) => !d)}>
                  {drawing ? tx('Drawing: on', 'الرسم: يعمل') : tx('Drawing: off (rotate only)', 'الرسم: متوقّف (تدوير فقط)')}
                </button>
                <button type="button" className="sd-btn" disabled={!points.length} onClick={() => setPoints((p) => p.slice(0, -1))}>{tx('Undo point', 'احذف آخر نقطة')}</button>
                <button type="button" className="sd-btn" disabled={!points.length} onClick={() => setPoints([])}>{tx('Clear', 'امسح')}</button>
              </div>
              <div className="sd-actions mt-2">
                <button type="button" className="sd-btn sd-primary" disabled={points.length < (isLine ? 2 : 3) || !target || !!busy || explode} onClick={doSplit}>
                  {busy === 'cutting' ? tx('Cutting…', 'جارٍ القصّ…') : isLine ? tx('Cut along the line', 'قصّ على الخط') : tx(`Cut (${points.length} points)`, `قصّ (${points.length} نقاط)`)}
                </button>
                <button type="button" className="sd-btn sd-link" disabled={!history.length || !!busy} onClick={undoSplit}>{tx('Undo last cut', 'تراجع عن آخر قصّ')}</button>
              </div>
            </fieldset>

            <fieldset>
              <legend>{tx('2 · Colours', '٢ · الألوان')}</legend>
              <ul className="sd-split-parts">
                {parts.map((p) => (
                  <li key={p.id} className={p.id === selectedId ? 'on' : ''}>
                    <button type="button" className="sd-split-name" onClick={() => setSelectedId(p.id)} aria-pressed={p.id === selectedId}>
                      <span className="sd-csel-dot" style={{ background: p.color }} />
                      <span>{p.name}</span>
                    </button>
                    <div className="sd-split-row">
                      {colorList.length ? (
                        <ColorSelect list={colorList} value={p.color} onChange={(c) => setPart(p.id, { color: c })} label={p.name} isAdmin={isAdmin} />
                      ) : (
                        <input type="color" value={p.color} onChange={(e) => setPart(p.id, { color: e.target.value })} aria-label={p.name} />
                      )}
                      <button type="button" className="sd-btn sd-split-eye" aria-pressed={!p.hidden} onClick={() => setPart(p.id, { hidden: !p.hidden })}
                        title={p.hidden ? tx('Show', 'أظهر') : tx('Hide', 'أخفِ')} aria-label={p.hidden ? tx('Show part', 'أظهر القطعة') : tx('Hide part', 'أخفِ القطعة')}>
                        {p.hidden ? '◌' : '●'}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <small className="sd-hint">{tx('Hide a part to reach the area behind it.', 'أخفِ قطعة لتصل إلى المنطقة التي خلفها.')}</small>
              {parts.length > 1 && (
                <button type="button" className={`sd-btn mt-2 ${explode ? 'sd-primary' : ''}`} aria-pressed={explode} onClick={() => setExplode((x) => !x)}>
                  {explode ? tx('Put the parts back together', 'أعِد القطع إلى مكانها') : tx('Pull the parts apart (view only)', 'فكّ القطع عن بعضها (للعرض)')}
                </button>
              )}
            </fieldset>

            <button type="button" className="sd-btn sd-link" onClick={() => fileRef.current?.click()}>{tx('Open another file', 'افتح ملفاً آخر')}</button>
          </>
        )}
        <input ref={fileRef} type="file" accept=".stl,.3mf,model/stl,model/3mf" hidden onChange={onPick} />
      </aside>

      <section className="sd-stage">
        <div className="sd-canvas-wrap"
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); openFile(e.dataTransfer.files?.[0]); }}
        >
          {model ? (
            <SplitViewer parts={parts} points={explode ? [] : points} setPoints={placePoints} drawing={drawing && !busy && !explode} fitKey={fitKey} apiRef={apiRef} selectedId={selectedId} line={isLine} explode={explode} />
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
                  {busy === 'loading' ? tx('Opening your model…', 'جارٍ فتح المجسّم…') : (
                    <>
                      {tx('Drag your STL or 3MF here, or', 'اسحب ملف STL أو 3MF إلى هنا، أو')}{' '}
                      <span className="photo-drop-link">{tx('choose a file', 'اختر ملفاً')}</span>
                    </>
                  )}
                </div>
                <small className="sd-muted">{tx('Up to 120 MB. Big, detailed models (over a million triangles) can be slow to cut.', 'حتى 120 MB. قد يستغرق قصّ المجسّمات الكبيرة جداً (أكثر من مليون مثلث) وقتاً أطول.')}</small>
              </div>
              <button type="button" className="sd-guide-card" onClick={() => setGuide(true)}>
                <img src={`/media/split-guide-${lang === 'ar' ? 'ar' : 'en'}.jpg`} alt="" loading="lazy" />
                <span className="sd-guide-play" aria-hidden="true">▶</span>
                <span className="sd-guide-label">{tx('First time? Watch the 1-minute guide', 'أول مرة؟ شاهد الشرح (دقيقة واحدة)')}</span>
              </button>
            </div>
          )}
          {busy === 'cutting' && <div className="sd-badge">{tx('Cutting… big models can take a little while', 'جارٍ القصّ… المجسّمات الكبيرة تستغرق بعض الوقت')}</div>}
          {error && <div className="sd-badge sd-err" role="alert">{error}</div>}
          {model && explode && !busy && !error && (
            <div className="sd-badge">{tx('Parts pulled apart to look at them. Put them back to keep cutting.', 'القطع مفكوكة للعرض. أعِدها لتتابع القصّ.')}</div>
          )}
          {model && drawing && !explode && !points.length && !busy && !error && (
            <div className="sd-badge">{tx('Click to place the first point', 'اضغط لوضع أول نقطة')}</div>
          )}
        </div>
        {model && (
          <div className="sd-bar">
            {st && (
              <dl className="sd-stats">
                <div><dt>{tx('Size', 'المقاس')}</dt><dd dir="ltr">{st.size.x.toFixed(1)} × {st.size.y.toFixed(1)} × {st.size.z.toFixed(1)} mm</dd></div>
                <div><dt>{tx('Parts', 'القطع')}</dt><dd>{parts.length}</dd></div>
                <div><dt>{tx('Colours', 'الألوان')}</dt><dd>{st.colors}</dd></div>
                <div><dt>{tx('Approx. weight', 'الوزن التقريبي')}</dt><dd>{st.grams.toFixed(0)} {tx('g', 'غ')}</dd></div>
                {model.triangles > 1000000 && <div><dt>{tx('Triangles', 'المثلثات')}</dt><dd dir="ltr">{(model.triangles / 1e6).toFixed(1)} M</dd></div>}
              </dl>
            )}
            <div className="sd-actions">
              <button className="sd-btn sd-primary" disabled={!visible.length || !!busy} onClick={() => download(() => exportBambu3MF(parts, fileName))}
                title={tx('One multicolour file for Bambu Studio / Orca: the parts stay in place, each in its colour', 'ملف واحد بعدّة ألوان لـ Bambu Studio / Orca: القطع في مكانها وكلّ منها بلونها')}>
                {tx('3MF, multicolour', '3MF بعدّة ألوان')}{tag}
              </button>
              <button className="sd-btn" disabled={!visible.length || !!busy} onClick={() => download(() => exportSTLParts(parts, fileName))}
                title={tx('A ZIP with one STL per part, to print them separately', 'ZIP فيه STL لكل قطعة، لطباعتها منفصلة')}>
                {tx('STL per part (ZIP)', 'STL لكل قطعة (ZIP)')}{tag}
              </button>
            </div>
            {cost > 0 && (
              <p className="sd-credit-line">
                {tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b> {tx('(once, for both formats). Changing the colours afterwards is free.', '(مرة واحدة للصيغتين). تغيير الألوان بعدها مجاني.')}
                {token && balance !== null && <> {tx('Your balance:', 'رصيدك:')} <b>{balance}</b>.</>} <Link to="/credits">{tx('Top up', 'اشحن رصيدك')}</Link>
              </p>
            )}
          </div>
        )}
      </section>

      {guide && (
        <div className="sd-modal-bg" onClick={() => setGuide(false)}>
          <div className="sd-modal sd-guide-modal" role="dialog" aria-label={tx('How the split tool works', 'كيف يعمل قصّ المجسّم')} onClick={(e) => e.stopPropagation()}>
            <button className="sd-x" onClick={() => setGuide(false)} aria-label={tx('Close', 'إغلاق')}>×</button>
            <h3>{tx('How it works', 'كيف تعمل')}</h3>
            <video
              key={lang}
              src={`/media/split-guide-${lang === 'ar' ? 'ar' : 'en'}.mp4`}
              poster={`/media/split-guide-${lang === 'ar' ? 'ar' : 'en'}.jpg`}
              controls
              autoPlay
              muted
              playsInline
              preload="metadata"
            />
          </div>
        </div>
      )}

      {gate && (
        <div className="sd-modal-bg" onClick={() => gate.step !== 'busy' && setGate(null)}>
          <div className="sd-modal sd-gate" onClick={(e) => e.stopPropagation()}>
            <button className="sd-x" onClick={() => setGate(null)} aria-label={tx('Close', 'إغلاق')}>×</button>
            {gate.step === 'login' ? (
              <>
                <h3>{tx('Log in to download the files', 'سجّل الدخول لتنزيل الملفات')}</h3>
                <p className="sd-muted">{tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b>. {tx('Your cuts are lost if you leave this page, so log in in a new tab, then come back and download.', 'تضيع القصّات إذا غادرت الصفحة، لذا سجّل الدخول في تبويب جديد ثم عُد ونزّل.')}</p>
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
                <p className="sd-muted small">{tx('After that, both formats of these same cuts download free, even after you change the colours.', 'بعدها تُنزَّل الصيغتان للقصّات نفسها مجاناً، حتى لو غيّرت الألوان.')}</p>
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
