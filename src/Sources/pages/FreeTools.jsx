// Free tools (no login, nothing is uploaded — everything runs in the visitor's browser):
//  • Fix a 3MF file that WhatsApp turned into .zip
//  • Arabic text for slicers that don't join Arabic letters
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { unzipSync } from 'fflate';
import { arabicForSlicer } from '../lib/arabicSlicer';
import '../Style/Home.css';
import '../Style/FreeTools.css';
import { useLang } from '../i18n/LanguageContext';

function Fix3mf() {
  const { tx } = useLang();
  const [state, setState] = useState({ msg: '', ok: null });
  const [drag, setDrag] = useState(false);

  const fix = async (file) => {
    if (!file) return;
    setState({ msg: tx('Checking…', 'جارٍ الفحص…'), ok: null });
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error(tx('This isn\'t a 3MF or ZIP file — make sure you picked the file you got on WhatsApp', 'هذا الملف ليس ملف 3MF ولا ZIP — تأكّد أنك اخترت الملف الذي وصلك عبر واتساب'));
      let names = [];
      unzipSync(buf, { filter: (f) => { names.push(f.name); return false; } }); // list only, nothing extracted
      names = names.map((n) => n.toLowerCase());
      const is3mf = names.some((n) => n.endsWith('3dmodel.model')) || names.includes('[content_types].xml');
      if (!is3mf) throw new Error(tx('This ZIP has no 3MF inside — it may be a normal zip with other files', 'ملف الـ ZIP هذا لا يحتوي على ملف 3MF — قد يكون ملفاً مضغوطاً عادياً فيه ملفات أخرى'));
      const base = file.name.replace(/(\.3mf)?(\.zip)?$/i, '') || 'model';
      const blob = new Blob([buf], { type: 'model/3mf' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${base}.3mf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      setState({ msg: tx(`✓ Done — «${base}.3mf» downloaded. Open it in your slicer as usual.`, `✓ تم — نُزّل «${base}.3mf». افتحه في برنامج التقطيع كالمعتاد.`), ok: true });
    } catch (e) {
      setState({ msg: e.message || tx('Couldn\'t open the file', 'تعذّر فتح الملف'), ok: false });
    }
  };

  return (
    <section className="hm-section ft-tool" id="fix-3mf">
      <h2 className="hm-h2">{tx('Fix a 3MF file sent on WhatsApp', 'إصلاح ملف 3MF أُرسل عبر واتساب')}</h2>
      <p className="hm-sub">
        {tx('WhatsApp sometimes turns .3mf files into .zip, so they won\'t open in the slicer. Pick the file here and it comes back as .3mf. The file isn\'t uploaded anywhere — everything happens on your device.', 'يحوّل واتساب أحياناً ملفات .3mf إلى .zip، فلا تُفتح في برنامج التقطيع. اختر الملف هنا ليعود .3mf كما كان. لا يُرفع الملف إلى أي مكان — كل شيء يحدث على جهازك.')}
      </p>
      <label
        className={`ft-drop ${drag ? 'on' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); fix(e.dataTransfer.files?.[0]); }}
      >
        <input type="file" accept=".zip,.3mf,application/zip" onChange={(e) => { fix(e.target.files?.[0]); e.target.value = ''; }} hidden />
        <span className="ft-drop-title">{tx('Choose the file or drop it here', 'اختر الملف أو اسحبه إلى هنا')}</span>
        <span className="ft-drop-sub">{tx('The .zip file you got on WhatsApp', 'ملف .zip وصلك عبر واتساب')}</span>
      </label>
      {state.msg && <p className={`ft-msg ${state.ok === true ? 'ok' : state.ok === false ? 'err' : ''}`}>{state.msg}</p>}
    </section>
  );
}

function ArabicText() {
  const { tx } = useLang();
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const out = arabicForSlicer(text);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(out);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="hm-section ft-tool" id="arabic-text">
      <h2 className="hm-h2">{tx('Arabic text for slicers', 'نص عربي لبرنامج التقطيع')}</h2>
      <p className="hm-sub">
        {tx('Slicers like Bambu Studio, Cura and PrusaSlicer write Arabic as separate, reversed letters. Type your text here, copy the result and paste it into the slicer\'s text tool — the letters come out joined and in the right order.', 'برامج مثل Bambu Studio وCura وPrusaSlicer تكتب العربية بحروف متقطّعة ومقلوبة. اكتب النص هنا، وانسخ النتيجة والصقها في أداة النص في برنامج التقطيع — فتظهر الحروف متّصلة وبالترتيب الصحيح.')}
      </p>
      <div className="ft-ar">
        <label className="ft-field">
          <span>{tx('Type your text', 'اكتب النص')}</span>
          <textarea dir="rtl" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={tx('e.g. تسعدنا خدمتكم', 'مثلاً: تسعدنا خدمتكم')} />
        </label>
        <div className="ft-field">
          <span>{tx('Result — this is what you copy', 'النتيجة — هذه التي تنسخها')}</span>
          <textarea dir="ltr" rows={3} value={out} readOnly className="ft-out" />
          <div className="ft-row">
            <button type="button" className="hm-btn hm-btn-primary hm-btn-sm" onClick={copy} disabled={!out}>
              {copied ? tx('✓ Copied', '✓ نُسخ') : tx('Copy the result', 'انسخ النتيجة')}
            </button>
            <small className="hm-sub">{tx('This is how it will look in the slicer.', 'هكذا ستظهر في برنامج التقطيع.')}</small>
          </div>
        </div>
      </div>
    </section>
  );
}

// ───────────── calculators (inputs remembered on this device) ─────────────
function useSaved(key, initial) {
  const [v, setV] = useState(() => {
    try { return { ...initial, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return initial; }
  });
  const set = (k) => (e) => {
    const next = { ...v, [k]: e.target.value };
    setV(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
  };
  return [v, set, setV];
}
const n = (x) => (Number.isFinite(parseFloat(x)) ? parseFloat(x) : 0);
const money = (x) => `$${(Math.round(x * 100) / 100).toFixed(2)}`;

function Field({ label, unit, value, onChange, step = 'any' }) {
  return (
    <label className="ft-num">
      <span>{label}</span>
      <span className="ft-num-in">
        <input type="number" inputMode="decimal" min="0" step={step} value={value} onChange={onChange} dir="ltr" />
        {unit && <em>{unit}</em>}
      </span>
    </label>
  );
}

const COST_DEFAULTS = { grams: 50, kgPrice: 20, hours: 3, watts: 100, kwh: 0.35, labourMin: 15, hourly: 5, wear: 0.15, fail: 10, markup: 100 };

function CostCalculator({ onCost }) {
  const { tx } = useLang();
  const [v, set] = useSaved('ft_cost', COST_DEFAULTS);
  const material = (n(v.grams) / 1000) * n(v.kgPrice);
  const power = (n(v.watts) / 1000) * n(v.hours) * n(v.kwh);
  const labour = (n(v.labourMin) / 60) * n(v.hourly);
  const wear = n(v.hours) * n(v.wear);
  const base = material + power + labour + wear;
  const failure = base * (n(v.fail) / 100);
  const cost = base + failure;
  const price = cost * (1 + n(v.markup) / 100);
  return (
    <section className="hm-section ft-tool" id="cost">
      <h2 className="hm-h2">{tx('Print cost calculator', 'حاسبة كلفة الطباعة')}</h2>
      <p className="hm-sub">{tx('Everything that goes into a print: filament, power, your time, printer wear and failed prints — then a selling price with the markup you choose.', 'كل شيء يدخل في كلفة القطعة: الخيط، والكهرباء، ووقتك، واستهلاك الطابعة، والقطع التي تفشل — ثم سعر البيع بالربح الذي تحدّده.')}</p>
      <div className="ft-calc">
        <div className="ft-grid">
          <Field label={tx('Part weight', 'وزن القطعة')} unit={tx('g', 'غ')} value={v.grams} onChange={set('grams')} />
          <Field label={tx('Filament price per kg', 'سعر كيلو الخيط')} unit="$" value={v.kgPrice} onChange={set('kgPrice')} />
          <Field label={tx('Print time', 'وقت الطباعة')} unit={tx('h', 'ساعة')} value={v.hours} onChange={set('hours')} />
          <Field label={tx('Printer power', 'استهلاك الطابعة')} unit={tx('W', 'واط')} value={v.watts} onChange={set('watts')} />
          <Field label={tx('Price per kWh', 'سعر الكيلوواط')} unit="$" value={v.kwh} onChange={set('kwh')} />
          <Field label={tx('Your time (setup & clean-up)', 'وقت عملك (تجهيز وتنظيف)')} unit={tx('min', 'دقيقة')} value={v.labourMin} onChange={set('labourMin')} />
          <Field label={tx('Your hourly rate', 'أجرك في الساعة')} unit="$" value={v.hourly} onChange={set('hourly')} />
          <Field label={tx('Printer wear per hour', 'استهلاك الطابعة في الساعة')} unit="$" value={v.wear} onChange={set('wear')} />
          <Field label={tx('Failure rate', 'نسبة الفشل')} unit="%" value={v.fail} onChange={set('fail')} />
          <Field label={tx('Markup', 'نسبة الربح')} unit="%" value={v.markup} onChange={set('markup')} />
        </div>
        <dl className="ft-result">
          <div><dt>{tx('Filament', 'الخيط')}</dt><dd>{money(material)}</dd></div>
          <div><dt>{tx('Power', 'الكهرباء')}</dt><dd>{money(power)}</dd></div>
          <div><dt>{tx('Your time', 'عملك')}</dt><dd>{money(labour)}</dd></div>
          <div><dt>{tx('Printer wear', 'استهلاك الطابعة')}</dt><dd>{money(wear)}</dd></div>
          <div><dt>{tx('Failure allowance', 'احتياط الفشل')}</dt><dd>{money(failure)}</dd></div>
          <div className="ft-total"><dt>{tx('Cost', 'الكلفة')}</dt><dd>{money(cost)}</dd></div>
          <div className="ft-total ft-main"><dt>{tx('Suggested price', 'سعر البيع المقترح')}</dt><dd>{money(price)}</dd></div>
          <button type="button" className="hm-btn hm-btn-ghost hm-btn-sm" onClick={() => onCost(Math.round(cost * 100) / 100, Math.round(price * 100) / 100)}>
            {tx('Use these numbers in the profit calculator', 'استعمل هذه الأرقام في حاسبة الربح')}
          </button>
        </dl>
      </div>
    </section>
  );
}

const PROFIT_DEFAULTS = { price: 15, cost: 5, feePct: 0, feeFixed: 0, vat: 0, shipping: 3, ads: 1, packaging: 0.5 };

function ProfitCalculator({ v, set }) {
  const { tx } = useLang();
  const price = n(v.price);
  const vat = price - price / (1 + n(v.vat) / 100);
  const fees = price * (n(v.feePct) / 100) + n(v.feeFixed);
  const costs = n(v.cost) + n(v.shipping) + n(v.ads) + n(v.packaging);
  const profit = price - vat - fees - costs;
  const margin = price > 0 ? (profit / price) * 100 : 0;
  return (
    <section className="hm-section ft-tool" id="profit">
      <h2 className="hm-h2">{tx('Profit per sale', 'حاسبة الربح من كل عملية بيع')}</h2>
      <p className="hm-sub">{tx('What you actually keep from the price after fees, tax, delivery, ads and packaging.', 'ما يبقى لك فعلياً من سعر البيع بعد العمولات والضريبة والتوصيل والإعلانات والتغليف.')}</p>
      <div className="ft-calc">
        <div className="ft-grid">
          <Field label={tx('Selling price', 'سعر البيع')} unit="$" value={v.price} onChange={set('price')} />
          <Field label={tx('Part cost', 'كلفة القطعة')} unit="$" value={v.cost} onChange={set('cost')} />
          <Field label={tx('Platform / payment fee', 'عمولة المنصّة / الدفع')} unit="%" value={v.feePct} onChange={set('feePct')} />
          <Field label={tx('Fixed fee per sale', 'رسوم ثابتة لكل عملية بيع')} unit="$" value={v.feeFixed} onChange={set('feeFixed')} />
          <Field label={tx('Tax (included in price)', 'الضريبة (من ضمن السعر)')} unit="%" value={v.vat} onChange={set('vat')} />
          <Field label={tx('Delivery', 'التوصيل')} unit="$" value={v.shipping} onChange={set('shipping')} />
          <Field label={tx('Ads per sale', 'إعلانات لكل عملية بيع')} unit="$" value={v.ads} onChange={set('ads')} />
          <Field label={tx('Packaging', 'تغليف')} unit="$" value={v.packaging} onChange={set('packaging')} />
        </div>
        <dl className="ft-result">
          <div><dt>{tx('Tax', 'الضريبة')}</dt><dd>{money(vat)}</dd></div>
          <div><dt>{tx('Fees', 'العمولات')}</dt><dd>{money(fees)}</dd></div>
          <div><dt>{tx('Cost & expenses', 'الكلفة والمصاريف')}</dt><dd>{money(costs)}</dd></div>
          <div className={`ft-total ft-main ${profit < 0 ? 'ft-neg' : ''}`}><dt>{tx('Net profit', 'الربح الصافي')}</dt><dd>{money(profit)}</dd></div>
          <div className="ft-total"><dt>{tx('Margin', 'هامش الربح')}</dt><dd dir="ltr">{margin.toFixed(1)}%</dd></div>
          {profit < 0 && <p className="ft-msg err">{tx('You\'re losing money on this sale — raise the price or cut costs.', 'أنت تخسر في هذه العملية — ارفع السعر أو خفّف المصاريف.')}</p>}
        </dl>
      </div>
    </section>
  );
}

function Calculators() {
  const [pv, pset, setPv] = useSaved('ft_profit', PROFIT_DEFAULTS);
  const useCost = (cost, price) => {
    const next = { ...pv, cost, price };
    setPv(next);
    try { localStorage.setItem('ft_profit', JSON.stringify(next)); } catch {}
    document.getElementById('profit')?.scrollIntoView({ behavior: 'smooth' });
  };
  return (
    <>
      <CostCalculator onCost={useCost} />
      <ProfitCalculator v={pv} set={pset} />
    </>
  );
}

export default function FreeTools() {
  const { tx, dir } = useLang();
  return (
    <div className="hm ft" dir={dir}>
      <section className="ft-intro">
        <h1 className="ab-title">{tx('Free 3D printing tools', 'أدوات مجانية للطباعة ثلاثية الأبعاد')}</h1>
        <p className="hm-lead">{tx('No sign-up, no uploads — everything runs on your device.', 'دون تسجيل ودون رفع ملفات — كلها تعمل على جهازك.')}</p>
        <nav className="ft-jump">
          <a href="#fix-3mf">{tx('Fix a 3MF file', 'إصلاح ملف 3MF')}</a>
          <a href="#arabic-text">{tx('Arabic text for slicers', 'نص عربي لبرنامج التقطيع')}</a>
          <a href="#cost">{tx('Cost calculator', 'حاسبة الكلفة')}</a>
          <a href="#profit">{tx('Profit calculator', 'حاسبة الربح')}</a>
          <Link to="/studio">{tx('Design in the Studio', 'صمّم في الـ Studio')}</Link>
        </nav>
      </section>
      <Fix3mf />
      <ArabicText />
      <Calculators />
    </div>
  );
}
