// Studio → "Add LEDs to your model": upload an STL / 3MF / OBJ, then
//  • click points on it: each gets a hole for the chosen LED and a wire channel down to the base, and/or
//  • make a pocket from the bottom for a tea light, puck light, LED ring or coiled strip,
//  • and choose the power: a wire hole, a USB-C opening, or a battery box with a lid.
// The holes are cut in the browser (a worker); download as 3MF or STL with credits like every Studio tool.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import { useAuth } from '../../context/AuthContext';
import { useCredits } from '../../context/CreditsContext';
import { useLang } from '../../i18n/LanguageContext';
import { toolCredits } from '../lib/pricing.js';
import { spendCredits, designHash } from '../lib/credits.js';
import { exportBambu3MF, exportSTL } from '../lib/export.js';
import { merge } from '../lib/geo.js';
import { POINT_LEDS, CAVITY_LEDS, POWERS, isBattery, powerOptions } from '../lib/leds.js';
import { loadModelFile, MAX_BYTES } from '../split/load.js';
import { runLedCut } from './run.js';
import LedViewer from './LedViewer.jsx';
import GuideVideo from '../components/GuideVideo.jsx';
import { plan, DIRS, r1 } from './plan.js';
import { LED_TOOL } from './meta.js';
import { useT } from '../i18n/index.js';

export { LED_TOOL };

const MAX_POINTS = 40;

export default function LedEditor({ config }) {
  const { token, isAdmin } = useAuth();
  const { tx } = useLang();
  const tr = useT();
  const { balance, setBalance } = useCredits();

  const [model, setModel] = useState(null); // { name, hash, geometry, box, color }
  const [points, setPoints] = useState([]);
  const [selPt, setSelPt] = useState(null);
  const [adding, setAdding] = useState(false);
  const [s, setS] = useState({
    usePoints: true, pointLed: 'led5', ringD: 32, channel: 4.4,
    cavity: false, cavType: 'tealight', cavD: CAVITY_LEDS.tealight.d, cavH: CAVITY_LEDS.tealight.h, cavShape: 'round', cx: 0, cy: 0,
    power: 'wire', wireD: 5, dir: 'back',
  });
  const set = (k, v) => setS((o) => ({ ...o, [k]: v }));
  const [result, setResult] = useState(null); // { geometry, outside, key }
  const [section, setSection] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [fitKey, setFitKey] = useState(0);
  const fileRef = useRef(null);

  const usedPoints = useMemo(() => (s.usePoints ? points : []), [s.usePoints, points]);
  const cut = useMemo(() => (model ? plan(model.box, s, usedPoints) : { specs: [], check: null, lid: null }), [model, s, usedPoints]);
  const key = useMemo(() => JSON.stringify([model?.hash, cut.specs]), [model, cut.specs]);
  const fresh = result && result.key === key;

  // ---------- load ----------
  const openFile = async (file) => {
    if (!file) return;
    setError('');
    if (!/\.(stl|3mf|obj)$/i.test(file.name)) return setError(tx('Choose an .stl, .3mf or .obj file.', 'اختر ملف ‎.stl أو ‎.3mf أو ‎.obj.'));
    if (file.size > MAX_BYTES) return setError(tx('The file is too big (over 120 MB).', 'الملف كبير جداً (أكثر من 120 MB).'));
    setBusy('loading');
    try {
      const m = await loadModelFile(file);
      const geometry = merge(m.parts.map((p) => p.geometry));
      geometry.computeBoundingBox();
      // middle of the model at (0, 0), sitting on the bed
      const bb = geometry.boundingBox;
      geometry.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -bb.min.z);
      geometry.computeBoundingBox();
      const b = geometry.boundingBox;
      const box = { min: b.min.toArray(), max: b.max.toArray(), size: b.getSize(new THREE.Vector3()).toArray() };
      const color = m.parts[0]?.color && !/^#(ffffff|cccccc|888888|808080)$/i.test(m.parts[0].color) ? m.parts[0].color : '#e9e4ff';
      setModel({ name: m.name, hash: m.hash, geometry, box, color });
      setPoints([]);
      setSelPt(null);
      setResult(null);
      setSection(null);
      setS((o) => ({ ...o, cx: 0, cy: 0 }));
      setFitKey((k) => k + 1);
      setAdding(true);
    } catch {
      setError(tx('Couldn’t read this file. Try exporting it again as STL.', 'تعذّرت قراءة الملف. جرّب تصديره من جديد بصيغة STL.'));
    } finally {
      setBusy(null);
    }
  };

  const onPick = useCallback((p, n) => {
    setPoints((ps) => (ps.length >= MAX_POINTS ? ps : [...ps, { p, n }]));
    setSelPt(null);
  }, []);

  // ---------- cut ----------
  const compute = async () => {
    if (!model) return null;
    if (fresh) return result;
    setBusy('cutting');
    setError('');
    const r = await runLedCut(model.geometry, cut.specs, cut.check);
    setBusy(null);
    if (r.error) {
      setError(tx('The holes could not be cut — the file may have gaps. Repair it (e.g. in Bambu Studio “Fix model”) and try again.', 'تعذّر قصّ الفتحات — قد يكون في الملف ثغرات. أصلحه (مثلاً «Fix model» في Bambu Studio) ثم أعد المحاولة.'));
      return null;
    }
    const out = { ...r, key };
    setResult(out);
    return out;
  };

  // ---------- download ----------
  const cost = isAdmin ? 0 : toolCredits(config, LED_TOOL.id);
  const params = useMemo(() => (model ? { file: model.hash, cut: JSON.parse(JSON.stringify(cut.specs, (k, v) => (typeof v === 'number' ? r1(v) : v))) } : null), [model, cut.specs]);
  const [paid, setPaid] = useState(() => new Set());
  const [gate, setGate] = useState(null);
  const toolName = tx(LED_TOOL.name, LED_TOOL.nameAr);
  const body = (hash) => ({ toolId: LED_TOOL.id, hash, params, toolName, label: model?.name?.slice(0, 80) || '' });
  const download = async (run) => {
    if (!params) return;
    if (isAdmin) return run();
    const hash = await designHash(LED_TOOL.id, params);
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
      setPaid((x) => new Set(x).add(hash));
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
      setPaid((x) => new Set(x).add(g.hash));
      setGate(null);
      g.run();
    } catch (e) {
      if (e.status === 402) setGate({ ...g, step: 'low' });
      else setGate({ ...g, step: 'confirm', error: e.message });
    }
  };
  const parts = (r) => [
    { name: model.name, color: model.color, geometry: r.geometry },
    ...(cut.lid ? [{ name: tx('Battery lid', 'غطاء البطارية'), color: model.color, geometry: cut.lid }] : []),
  ];
  const get = (fmt) => download(async () => {
    const r = await compute();
    if (!r) return;
    if (fmt === '3mf') exportBambu3MF(parts(r).map((p, i) => ({ ...p, group: i, groupName: p.name })), `${model.name}-led`);
    else exportSTL(parts(r), `${model.name}-led`);
  });
  const tag = cost > 0 ? <small className="sd-cost"> · {cost} {tx('credits', 'كريدت')}</small> : null;

  // Esc leaves "add points"
  useEffect(() => {
    const k = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') setAdding(false);
      if ((e.key === 'Delete' || e.key === 'Backspace') && selPt !== null) { setPoints((ps) => ps.filter((_, i) => i !== selPt)); setSelPt(null); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [selPt]);

  const b = model?.box;
  const showResult = fresh && !adding;
  const geometry = showResult ? result.geometry : model?.geometry;
  const lidPreview = useMemo(() => (cut.lid ? [cut.lid] : null), [cut.lid]);
  const num = (k, min, max, step, unit, label, help) => (
    <div className="sd-field">
      <label htmlFor={`led-${k}`}>{label}</label>
      <div className="sd-range">
        <input id={`led-${k}`} type="range" min={min} max={max} step={step} value={s[k]} onChange={(e) => set(k, Number(e.target.value))} />
        <input type="number" min={min} max={max} step={step} value={s[k]} onChange={(e) => set(k, Number(e.target.value))} aria-label={label} />
        <span className="sd-unit">{unit}</span>
      </div>
      {help && <p className="sd-help">{help}</p>}
    </div>
  );

  return (
    <div className="sd-editor">
      <aside className="sd-panel">
        <Link className="sd-back" to="/studio">{tx('← All templates', '→ كل الأدوات')}</Link>
        <h1>{toolName}</h1>
        <GuideVideo toolId={LED_TOOL.id} title={toolName} />
        <p className="sd-muted">
          {tx('Upload your model, click where the LEDs go or add a pocket underneath, choose the power, and download a file ready to print with every hole and wire channel.',
            'ارفع مجسّمك، واضغط على أماكن الـLED أو أضف تجويفاً من الأسفل، واختر مصدر الكهرباء، ثم نزّل ملفاً جاهزاً للطباعة فيه كل الفتحات ومجاري الأسلاك.')}
        </p>
        <button type="button" className="sd-btn sd-primary" disabled={!!busy} onClick={() => fileRef.current?.click()}>
          {model ? tx('Choose another file', 'اختر ملفاً آخر') : tx('Choose a file', 'اختر ملفاً')}
        </button>
        <input ref={fileRef} type="file" accept=".stl,.3mf,.obj,model/stl,model/3mf" hidden onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ''; }} />

        {model && (
          <>
            <fieldset>
              <legend>{tx('LEDs at points', 'LED في نقاط تختارها')}</legend>
              <label className="sd-check">
                <input type="checkbox" checked={s.usePoints} onChange={(e) => { set('usePoints', e.target.checked); if (!e.target.checked) setAdding(false); }} />
                <span>{tx('Put LEDs where I click on the model', 'ضع LED حيث أضغط على المجسّم')}</span>
              </label>
              {s.usePoints && (
                <>
                  <div className="sd-field">
                    <label htmlFor="led-type">{tx('LED type', 'نوع الـLED')}</label>
                    <select id="led-type" value={s.pointLed} onChange={(e) => set('pointLed', e.target.value)}>
                      {Object.entries(POINT_LEDS).map(([v, o]) => <option key={v} value={v}>{tr(o.label)}</option>)}
                    </select>
                  </div>
                  {POINT_LEDS[s.pointLed]?.sized && num('ringD', 16, 120, 0.5, 'mm', tx('Ring outer diameter', 'القطر الخارجي للحلقة'))}
                  {num('channel', 3, 8, 0.2, 'mm', tx('Wire channel width', 'عرض مجرى الأسلاك'), tx('Every LED gets a channel down to the bottom pocket for its wires.', 'لكل LED مجرى ينزل إلى التجويف السفلي لتمرير أسلاكها.'))}
                  <div className="sd-actions">
                    <button type="button" className={`sd-btn ${adding ? 'sd-primary' : ''}`} aria-pressed={adding} onClick={() => setAdding((a) => !a)}>
                      {adding ? tx('Adding points… (Esc to stop)', 'جارٍ إضافة النقاط… (Esc للإيقاف)') : tx('+ Add points', '+ أضف نقاطاً')}
                    </button>
                    {points.length > 0 && <button type="button" className="sd-btn sd-link" onClick={() => { setPoints([]); setSelPt(null); }}>{tx('Clear all', 'امسح الكل')}</button>}
                  </div>
                  <p className="sd-hint">
                    {points.length
                      ? tx(`${points.length} LED point(s). Click a yellow dot to select it, Delete to remove it.`, `${points.length} نقطة LED. اضغط على نقطة صفراء لتحديدها، وDelete لحذفها.`)
                      : tx('Click on the model where each LED should shine out.', 'اضغط على المجسّم حيث يجب أن يخرج ضوء كل LED.')}
                  </p>
                  {selPt !== null && (
                    <button type="button" className="sd-btn sd-link" onClick={() => { setPoints((ps) => ps.filter((_, i) => i !== selPt)); setSelPt(null); }}>
                      {tx('Remove the selected point', 'احذف النقطة المحددة')}
                    </button>
                  )}
                </>
              )}
            </fieldset>

            <fieldset>
              <legend>{tx('Pocket from the bottom', 'تجويف من الأسفل')}</legend>
              <label className="sd-check">
                <input type="checkbox" checked={s.cavity} onChange={(e) => set('cavity', e.target.checked)} />
                <span>{tx('Hollow a pocket under the model for the light', 'جوّف مكاناً تحت المجسّم لمصدر الضوء')}</span>
              </label>
              {s.cavity && (
                <>
                  <div className="sd-field">
                    <label htmlFor="led-cav">{tx('Light inside', 'مصدر الضوء')}</label>
                    <select id="led-cav" value={s.cavType} onChange={(e) => { const c = CAVITY_LEDS[e.target.value]; setS((o) => ({ ...o, cavType: e.target.value, cavD: c.d, cavH: c.h })); }}>
                      {Object.entries(CAVITY_LEDS).map(([v, o]) => <option key={v} value={v}>{tr(o.label)}</option>)}
                    </select>
                  </div>
                  {num('cavD', 8, Math.max(20, Math.floor(Math.min(b.size[0], b.size[1]))), 0.5, 'mm', tx('Pocket width', 'عرض التجويف'))}
                  {num('cavH', 3, Math.max(5, Math.floor(b.size[2] - 1)), 0.5, 'mm', tx('Pocket height', 'ارتفاع التجويف'))}
                  <div className="sd-field">
                    <label htmlFor="led-shape">{tx('Shape', 'الشكل')}</label>
                    <select id="led-shape" value={s.cavShape} onChange={(e) => set('cavShape', e.target.value)}>
                      <option value="round">{tx('Round', 'دائري')}</option>
                      <option value="square">{tx('Square', 'مربّع')}</option>
                    </select>
                  </div>
                </>
              )}
              {(s.cavity || usedPoints.length > 0 || s.power !== 'none') && (
                <>
                  {num('cx', r1(b.min[0]), r1(b.max[0]), 0.5, 'mm', tx('Pocket position X', 'مكان التجويف X'))}
                  {num('cy', r1(b.min[1]), r1(b.max[1]), 0.5, 'mm', tx('Pocket position Y', 'مكان التجويف Y'))}
                </>
              )}
            </fieldset>

            <fieldset>
              <legend>{tx('Power', 'الكهرباء')}</legend>
              <div className="sd-field">
                <label htmlFor="led-power">{tx('Power from', 'الكهرباء من')}</label>
                <select id="led-power" value={s.power} onChange={(e) => set('power', e.target.value)}>
                  {powerOptions().map((o) => <option key={o.value} value={o.value}>{tr(o.label)}</option>)}
                </select>
              </div>
              {s.power === 'wire' && num('wireD', 3, 8, 0.5, 'mm', tx('Wire hole size', 'قطر ثقب الشريط'))}
              {s.power !== 'none' && (
                <div className="sd-field">
                  <label htmlFor="led-dir">{tx('Comes out at the', 'يخرج من جهة')}</label>
                  <select id="led-dir" value={s.dir} onChange={(e) => set('dir', e.target.value)}>
                    {DIRS.map((d) => <option key={d.value} value={d.value}>{tx(d.en, d.ar)}</option>)}
                  </select>
                </div>
              )}
              {isBattery(s.power) && <p className="sd-help">{tx('A battery box is cut under the model, with a lid that clicks in (printed next to it).', 'تُقصّ خانة للبطارية تحت المجسّم، مع غطاء يُكبس (يُطبع بجانبه).')}</p>}
            </fieldset>

            <fieldset>
              <legend>{tx('Check the result', 'تحقّق من النتيجة')}</legend>
              <div className="sd-actions">
                <button type="button" className="sd-btn" disabled={!!busy} onClick={async () => { setAdding(false); await compute(); }}>
                  {busy === 'cutting' ? tx('Cutting the holes…', 'جارٍ قصّ الفتحات…') : tx('Show the result', 'اعرض النتيجة')}
                </button>
              </div>
              <label className="sd-check">
                <input type="checkbox" checked={section !== null} onChange={(e) => setSection(e.target.checked ? 0 : null)} />
                <span>{tx('Cut-away view (see inside)', 'مقطع لرؤية الداخل')}</span>
              </label>
              {section !== null && (
                <div className="sd-range">
                  <input type="range" min={r1(b.min[1])} max={r1(b.max[1])} step="0.5" value={section} onChange={(e) => setSection(Number(e.target.value))} aria-label={tx('Cut-away position', 'مكان المقطع')} />
                </div>
              )}
              {fresh && result.outside > 0.004 && (
                <p className="sd-error">{tx('Part of the bottom pocket comes out of the model’s side. Make it smaller or move it.', 'جزء من التجويف السفلي يخرج من جانب المجسّم. صغّره أو حرّكه.')}</p>
              )}
            </fieldset>
          </>
        )}
      </aside>

      <section className="sd-stage">
        <div className="sd-canvas-wrap"
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); openFile(e.dataTransfer.files?.[0]); }}>
          {model ? (
            <LedViewer geometry={geometry} color={model.color} box={b} points={usedPoints} selected={selPt} onSelectPoint={setSelPt}
              onPick={onPick} adding={adding && s.usePoints} specs={showResult ? null : cut.specs} section={section} fitKey={fitKey} extra={lidPreview} />
          ) : (
            <div className="sd-split-empty">
              <div className={`photo-drop ${dragOver ? 'is-over' : ''} ${busy ? 'is-busy' : ''}`} role="button" tabIndex={0}
                onClick={() => !busy && fileRef.current?.click()}
                onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !busy) { e.preventDefault(); fileRef.current?.click(); } }}>
                <span className="photo-drop-icon" aria-hidden="true">💡</span>
                <div className="photo-drop-text">
                  {busy === 'loading' ? tx('Opening your file…', 'جارٍ فتح الملف…') : (
                    <>{tx('Drag your STL, 3MF or OBJ file here, or', 'اسحب ملف STL أو 3MF أو OBJ إلى هنا، أو')} <span className="photo-drop-link">{tx('choose a file', 'اختر ملفاً')}</span></>
                  )}
                </div>
                <small className="sd-muted">{tx('Up to 120 MB. Your file stays on your device.', 'حتى 120 MB. ملفك يبقى على جهازك ولا يُرفع.')}</small>
              </div>
            </div>
          )}
          {busy === 'cutting' && <div className="sd-badge">{tx('Cutting the holes…', 'جارٍ قصّ الفتحات…')}</div>}
          {error && <div className="sd-badge sd-err" role="alert">{error}</div>}
          {model && !busy && !error && (
            <div className="sd-badge">{showResult
              ? tx('This is the result. Change a setting or add points to edit.', 'هذه النتيجة. غيّر أي إعداد أو أضف نقاطاً للتعديل.')
              : tx('Red = what will be cut out. Yellow = LED points.', 'الأحمر = ما سيُقصّ. الأصفر = نقاط الـLED.')}</div>
          )}
        </div>
        {model && (
          <div className="sd-bar">
            <dl className="sd-stats">
              <div><dt>{tx('Size', 'المقاس')}</dt><dd dir="ltr">{b.size.map((v) => v.toFixed(0)).join(' × ')} mm</dd></div>
              <div><dt>{tx('LEDs', 'الـLED')}</dt><dd>{usedPoints.length}</dd></div>
              <div><dt>{tx('Power', 'الكهرباء')}</dt><dd>{s.power === 'none' ? '—' : tr(POWERS[s.power].label)}</dd></div>
            </dl>
            <div className="sd-actions">
              <button className="sd-btn sd-primary" disabled={!!busy} onClick={() => get('3mf')}>{tx('Download 3MF', 'تنزيل 3MF')}{tag}</button>
              <button className="sd-btn" disabled={!!busy} onClick={() => get('stl')}>{tx('Download STL', 'تنزيل STL')}{tag}</button>
            </div>
            {cost > 0 && (
              <p className="sd-credit-line">
                {tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b> {tx('(once for both formats).', '(مرة واحدة للصيغتين).')}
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
                <p className="sd-muted">{tx('Downloading costs', 'التنزيل يكلّف')} <b>{cost} {tx('credits', 'كريدت')}</b>. {tx('Your changes are lost if you leave this page, so log in in a new tab, then come back and download.', 'تضيع تعديلاتك إذا غادرت الصفحة، لذا سجّل الدخول في تبويب جديد ثم عُد ونزّل.')}</p>
                <div className="sd-row"><a className="sd-btn sd-primary" href="/login" target="_blank" rel="noreferrer">{tx('Log in (new tab)', 'تسجيل الدخول (تبويب جديد)')}</a></div>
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
                <p className="sd-muted small">{tx('After that, both formats of this same design download free.', 'بعدها تُنزَّل الصيغتان لنفس التصميم مجاناً.')}</p>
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
