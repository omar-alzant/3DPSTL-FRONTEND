/* eslint-disable import/no-anonymous-default-export */
// اسم أو شعار مضيء بأربعة أشكال:
//  • أحرف مضيئة من الأمام: أحرف مجوّفة بجدران ملوّنة وغطاء أمامي أبيض يمرّر الضوء، والشريط في الداخل.
//  • ضوء من الخلف (halo): أحرف مغلقة من الأمام ومفتوحة من الخلف، مرفوعة عن الحائط بأعمدة، فيخرج الضوء حولها.
//  • لوحة مضيئة من الخلف: لوحة مغلقة من الأمام عليها الشعار أو الاسم بالألوان، والضوء يخرج من خلفها على الحائط.
//    الشعار مدموج بمستوى الوجه (وليس بارزاً) حتى تُطبع والوجه على السرير بلا دعامات.
//  • لوحة خارجية (مطر وشمس): علبة مغلقة لأي اسم أو شعار: وجه ببراغٍ فوق جلدة سيليكون، وظهر بلا أي ثقب نافذ، ومدخل سلك محكم.
//    أو بلا إطار: شكل الشعار نفسه هو العلبة. وشعارها إمّا بمستوى الوجه، أو وحده مضيء في وجه معتم، أو بارز ومضيء (قطعة رقيقة مجوّفة تُلصق في الإطار).
//  • اسم على قاعدة مضيئة: الاسم يقف في شقّ فوق قاعدة مجوّفة فيها الإضاءة، والكهرباء من ظهر القاعدة.
// الكهرباء حسب اختيار الزبون: ثقب شريط، مدخل USB-C، أو خانة بطارية بغطاء.
import { textBox } from '../lib/fonts.js';
import { union, difference, intersection, offset, circle, roundRect, bounds2, components, inside, extrude, merge } from '../lib/geo.js';
import { bridges } from './initialSign.js';
import { imageLayers } from './bizSign.js';
import { outlineShape, FIXED_ASPECT, shapePic } from '../lib/outlines.js';
import { STRIPS, POWERS, isBattery, powerOptions, supplyFor } from '../lib/leds.js';
import { ledRows, placePieces, stripShape, lineLength } from '../lib/ledLayout.js';

// strip = شريط متواصل، والباقي قطع. watt = استهلاك القطعة
const LIGHTS = {
  ...Object.fromEntries(Object.entries(STRIPS).map(([k, v]) => [k, { ...v, strip: true }])),
  module: { label: 'قطع إعلانات LED (موديول)', w: 15 },
  ws2812: { label: 'قطع WS2812 دائرية 10 مم', w: 10.4, watt: 0.3 },
  led5: { label: 'LED عادي 5 مم', w: 5.3, watt: 0.06 },
};
const DENSITY = { soft: 2.2, normal: 1.6, strong: 1.1 };
const MARK = 0.6; // عمق مجرى الـLED
const BED = 300;
const isPanel = (p) => p.style === 'panel' || p.style === 'outdoor';
// لوحة خارجية يضيء فيها الشعار وحده، والوجه حوله معتم
const isLit = (p) => p.style === 'outdoor' && (p.logoFace === 'one' || p.logoFace === 'raised');

/** توزيع الـLED داخل الشكل حسب النوع والكثافة: المجاري، والقطع للمعاينة، والأرقام */
function layoutLeds(p, inner) {
  const base = LIGHTS[p.light] || LIGHTS.strip8;
  const light = p.light === 'module' ? { ...base, w: p.modW } : base;
  // كلما زاد العمق انتشر الضوء أكثر، فتتباعد الصفوف
  const gap = Math.max(light.w + 6, p.depth * (DENSITY[p.density] || 1.6));
  const rows = ledRows(inner, light.w / 2 + 0.4, gap);
  if (light.strip) {
    const marks = intersection(stripShape(rows.lines, light.w), inner);
    const dots = rows.dots.map(([x, y]) => roundRect(x, y, light.w, light.w));
    const metres = (rows.lines.reduce((a, l) => a + lineLength(l), 0) + dots.length * light.w) / 1000;
    const all = dots.length ? union(marks, ...dots) : marks;
    return { light, marks: all, count: 0, pieces: rows.lines.length + dots.length, metres, watts: metres * p.stripWatt, volts: 12 };
  }
  const L = p.light === 'module' ? p.modL : light.w, w = light.w;
  const shapeAt = (x, y, a) => {
    if (p.light !== 'module') return circle(x, y, w / 2, 24);
    const c = Math.cos(a), s = Math.sin(a);
    return roundRect(0, 0, L + 0.6, w + 0.6).map((k) => k.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]));
  };
  const placed = [];
  const fits = (x, y, a) => {
    if (!shapeAt(x, y, a).flat().every((q) => inside(inner, q))) return false;
    if (p.light === 'module' && placed.some((o) => intersection(o, shapeAt(x, y, a)).length)) return false;
    if (p.light === 'module') placed.push(shapeAt(x, y, a));
    return true;
  };
  const pcs = placePieces(rows, Math.max(gap, p.light === 'module' ? L + 6 : 0), fits);
  const marks = pcs.length ? union(...pcs.map((o) => shapeAt(o.x, o.y, o.a))) : [];
  return { light, marks, count: pcs.length, pieces: 0, metres: 0, watts: pcs.length * (p.light === 'module' ? p.modWatt : light.watt), volts: p.light === 'module' ? 12 : p.light === 'ws2812' ? 5 : 3 };
}

/** أماكن قريبة من الجدار وبعيدة عن الـLED (لأعمدة التثبيت أو ثقب الشريط) */
function clearSpots(region, marks, n, apart) {
  const pts = [];
  for (const c of region)
    for (let i = 0; i < c.length; i++) {
      const [x1, y1] = c[i], [x2, y2] = c[(i + 1) % c.length];
      const k = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4));
      for (let j = 0; j < k; j++) pts.push([x1 + ((x2 - x1) * j) / k, y1 + ((y2 - y1) * j) / k]);
    }
  const mk = marks.flat();
  const step = Math.ceil(mk.length / 400) || 1;
  const near = mk.filter((_, i) => i % step === 0);
  const free = pts.map((q) => ({ q, d: near.reduce((a, m) => Math.min(a, Math.hypot(m[0] - q[0], m[1] - q[1])), 60) }));
  const out = [];
  while (out.length < n) {
    let best = null;
    for (const { q, d } of free) {
      const o = out.reduce((a, m) => Math.min(a, Math.hypot(m[0] - q[0], m[1] - q[1])), Infinity);
      if (o < apart) continue;
      // بعيد عن الـLED أولاً، ثم بعيد عن الأعمدة الأخرى
      const score = Math.min(d, 8) * 100 + Math.min(o, 1000);
      if (!best || score > best.score) best = { q, score };
    }
    if (!best) break;
    out.push(best.q);
  }
  return out;
}

/** الأرقام والنصائح تحت المعاينة، وقطع الـLED التي تظهر على الشاشة فقط */
function describe(parts, p, led, z, dir = 1) {
  parts.info = [
    led.light.strip ? { label: 'طول شريط الـLED', value: led.metres.toFixed(2), unit: 'متر' } : { label: 'عدد قطع الـLED', value: led.count, unit: 'قطعة' },
    { label: 'الاستهلاك', value: led.watts.toFixed(1), unit: 'واط' },
    ...(led.volts >= 5 ? [{ label: led.volts === 12 ? 'محوّل 12 فولت' : 'محوّل 5 فولت', value: supplyFor(led.watts), unit: 'واط' }] : []),
  ];
  parts.tips = [];
  if (led.light.strip) parts.tips.push({ text: 'اقصص الشريط عند علامات القصّ فقط، ثم صِل القطع بأسلاك قصيرة. زد نحو 10% على الطول احتياطاً.' });
  parts.tips.push({ text: 'مجاري الـLED محفورة بعمق 0.6 مم في مكان كل قطعة. قارن قدرة الـLED بالمكتوب على علبتك لأن الحساب تقريبي.' });
  if (p.light === 'led5') parts.tips.push({ text: 'كل LED عادي يحتاج مقاومة حسب جهد المصدر.' });
  if (isBattery(p.power) && led.watts > 3) parts.tips.push({ warn: true, text: 'هذه الإضاءة كثيرة على البطارية، الأفضل محوّل كهرباء.' });
  if (p.power === 'usbc' && led.volts === 12) parts.tips.push({ warn: true, text: 'منفذ USB يعطي 5 فولت. استعمل شريط 5 فولت أو محوّلاً رافعاً إلى 12 فولت.' });
  const g = led.marks.length ? extrude(led.marks, 1.6, dir > 0 ? z : z - 1.6) : null;
  if (g) parts.ghost = [{ geometry: g, color: '#ffc928' }];
  return parts;
}

const PANELS = { circle: 'دائرة', rect: 'مستطيل', pill: 'كبسولة', octastar: 'نجمة ثمانية', shield: 'درع', hexagon: 'سداسي' };
const PANEL_OPTIONS = [
  ...Object.entries(PANELS).map(([value, label]) => ({ value, label, image: shapePic(value) })),
  { value: 'outline', label: 'حرّ: إطار حول الصورة أو الاسم', image: shapePic('cloud') },
];

/** أصغر لوحة من نوع kind تحتوي المحتوى، والمحتوى في وسطها تماماً */
function centredPanel(kind, art, pad) {
  const grown = offset(art, pad);
  const b = bounds2(grown);
  const pts = grown.flat();
  const a = FIXED_ASPECT[kind] || b.w / b.h;
  let lo = 1, hi = Math.max(b.w / a, b.h) * 3;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2;
    const cs = outlineShape(kind, m * a, m);
    if (pts.every((q) => inside(cs, q))) hi = m; else lo = m;
  }
  return outlineShape(kind, hi * a, hi);
}

/** المحتوى كطبقات ألوان: الاسم، أو الشعار، أو الشعار فوق الاسم — ممركز على الصفر */
async function contentLayers(p, f) {
  const src = p.source || 'text';
  const text = (p.text || '').trim();
  if (src !== 'logo' && !text) throw new Error('اكتب الاسم');
  if (src !== 'text' && !p.logo) throw new Error('ارفع صورة الشعار');
  const maxW = isPanel(p) ? 230 : p.separate && p.style !== 'base' ? 3000 : 290 - 2 * (p.grow || 0);
  // ارتفاع الحروف المطلوب يشمل التسمين
  const textH = isPanel(p) ? p.height : Math.max(10, p.height - 2 * (p.grow || 0));
  const layers = [];
  let top = 0;
  if (src !== 'text') {
    const n = isPanel(p) ? Math.round(p.logoColors) : 1;
    const ls = await imageLayers(p.logo, n, p.bgTol, p.artColor, maxW, p.logoH, 0, 0, 'logo');
    if (!ls.length) throw new Error('لم نجد شكلاً في الصورة — غيّر حساسية إزالة الخلفية أو جرّب صورة أوضح');
    layers.push(...ls.map((l) => ({ color: l.color, shape: l.shape })));
    top = bounds2(ls.flatMap((l) => l.shape)).minY;
  }
  if (src !== 'logo') {
    const tb = textBox(f, text, { height: textH, maxWidth: maxW, cx: 0, cy: 0 }).contours;
    const b = bounds2(tb);
    const dy = src === 'both' ? top - Math.max(6, p.height * 0.18) - b.maxY : 0;
    layers.push({ color: p.artColor, shape: tb.map((c) => c.map(([x, y]) => [x, y + dy])) });
  }
  const b = bounds2(layers.flatMap((l) => l.shape));
  return layers.map((l) => ({ ...l, shape: l.shape.map((c) => c.map(([x, y]) => [x - b.cx, y - b.cy])) }));
}

/** جدران بارتفاع h فيها فتحة (مستطيل في المسقط) بين z0 و z1 — بلا عمليات مجسّمات ثقيلة */
function wallsWithHole(ring, h, hole, z0, z1) {
  if (!hole) return [extrude(ring, h, 0)];
  return [extrude(ring, z0, 0), extrude(difference(ring, hole), z1 - z0, z0), extrude(ring, h - z1, z1)];
}

/** علبة الكهرباء المنفصلة (USB-C أو بطارية): علبة مفتوحة من الأسفل + غطاء يُكبس، وفتحة للشريط و USB-C */
function powerBox(kind, ox, oy) {
  const P = POWERS[kind];
  const [lx, ly, lz] = P.box ? [P.box[1] + 2, P.box[0] + 2, P.box[2] + 2] : [26, 18, 12];
  const W = 2;
  const out = roundRect(ox, oy, lx + 2 * W, ly + 2 * W, 3);
  const cav = roundRect(ox, oy, lx, ly, 1.5);
  const ring = difference(out, cav);
  // USB-C في جهة، وثقب الشريط في الجهة المقابلة
  const holes = [roundRect(ox + lx / 2 + W / 2, oy, W * 3, 5.5)];
  if (kind === 'usbc') holes.push(roundRect(ox - lx / 2 - W / 2, oy, W * 3, P.open[0]));
  const z0 = kind === 'usbc' ? 2.4 : lz / 2 - 2.75, z1 = kind === 'usbc' ? 2.4 + P.open[1] : lz / 2 + 2.75;
  const box = merge([...wallsWithHole(ring, lz, union(...holes), z0, z1), extrude(out, W, lz)]);
  const lid = merge([extrude(out, 1.6, -1.6), extrude(difference(offset(cav, -0.25), offset(cav, -1.85)), 3, 0)]);
  return { box, lid };
}

export default {
  id: 'lit-name',
  name: 'اسم أو شعار مضيء',
  description: 'اسمك أو شعارك مضيئاً بشريط LED: ضوء من الأمام، أو ضوء من الخلف على الحائط والشعار في الأمام، أو لوحة خارجية تتحمّل المطر والشمس، أو على قاعدة مضيئة. مع ثقب للشريط أو مدخل USB-C أو خانة بطارية.',
  category: 'ديكور',
  params: [
    { key: 'source', label: 'المحتوى', type: 'select', default: 'text', options: [
      { value: 'text', label: 'اسم' }, { value: 'logo', label: 'شعار' }, { value: 'both', label: 'شعار مع اسم' }] },
    { key: 'text', label: 'الاسم', type: 'text', default: 'سما', maxLength: 14, show: (p) => p.source !== 'logo' },
    { key: 'font', label: 'الخط', type: 'font', sample: ['text'], default: 'lalezar', show: (p) => p.source !== 'logo' },
    { key: 'logo', label: 'الشعار', type: 'image', default: '', samplePic: 'drawing', maxSize: 600, show: (p) => p.source !== 'text' },
    { key: 'bgTol', label: 'حساسية إزالة خلفية الصور', type: 'number', min: 5, max: 120, step: 1, default: 40, show: (p) => p.source !== 'text' },
    { key: 'logoH', label: 'ارتفاع الشعار', type: 'number', min: 30, max: 296, step: 1, unit: 'مم', default: 110, show: (p) => p.source !== 'text' },
    { key: 'style', label: 'شكل الإضاءة', type: 'select', default: 'front', options: [
      { value: 'front', label: 'أحرف مضيئة من الأمام' },
      { value: 'halo', label: 'ضوء من الخلف (halo)' },
      { value: 'panel', label: 'لوحة: الشعار من الأمام والضوء من الخلف' },
      { value: 'outdoor', label: 'لوحة خارجية (مطر وشمس)' },
      { value: 'base', label: 'اسم على قاعدة مضيئة' },
    ] },
    { key: 'panel', label: 'شكل اللوحة', type: 'select', pictures: true, default: 'circle', options: PANEL_OPTIONS, show: (p) => p.style === 'panel' || (p.style === 'outdoor' && p.logoFace !== 'bare') },
    { key: 'panelPad', label: 'الهامش حول الشعار', type: 'number', min: 4, max: 40, step: 1, unit: 'مم', default: 12, show: (p) => p.style === 'panel' },
    { key: 'stroke', label: 'عرض الإطار حول الصورة', type: 'number', min: 18, max: 60, step: 1, unit: 'مم', default: 20, show: (p) => p.style === 'outdoor' && p.logoFace !== 'bare',
      help: 'المسافة من حافة الصورة أو الاسم إلى حدّ العلبة. أقلّها 18 مم لأن الجلدة والبراغي تحتها' },
    { key: 'logoColors', label: 'ألوان الشعار', type: 'number', min: 1, max: 4, step: 1, default: 3, show: (p) => isPanel(p) && p.source !== 'text',
      help: '1 = لون واحد من اختيارك، أو حتى 4 ألوان مأخوذة من الصورة' },
    { key: 'height', label: 'ارتفاع الحروف', type: 'number', min: 30, max: 300, step: 1, unit: 'مم', default: 80, show: (p) => p.source !== 'logo' },
    { key: 'separate', label: 'حروف منفصلة', type: 'checkbox', default: false, show: (p) => p.style === 'front' || p.style === 'halo',
      help: 'للوحات الكبيرة: يسمح باسم أعرض من سرير الطابعة. الحروف العربية المتّصلة تبقى قطعة واحدة' },
    { key: 'grow', label: 'تسمين الحروف', type: 'number', min: 0, max: 8, step: 0.5, unit: 'مم', default: 2, help: 'يعرّض الحروف لتتّسع للإضاءة داخلها', show: (p) => !isPanel(p) },
    { key: 'depth', label: 'عمق الحروف', type: 'number', min: 12, max: 60, step: 1, unit: 'مم', default: 25, show: (p) => p.style !== 'base' && p.style !== 'outdoor' },
    { key: 'boxD', label: 'عمق العلبة', type: 'number', min: 42, max: 70, step: 1, unit: 'مم', default: 45, show: (p) => p.style === 'outdoor' },
    { key: 'logoFace', label: 'الشعار على الوجه', type: 'select', default: 'flat', show: (p) => p.style === 'outdoor', options: [
      { value: 'flat', label: 'الوجه كله مضيء' },
      { value: 'one', label: 'الشعار وحده مضيء (قطعة واحدة)' },
      { value: 'raised', label: 'شعار بارز ومضيء (يُلصق في الإطار)' },
      { value: 'bare', label: 'الشعار وحده بلا إطار' },
    ], help: 'القطعة الواحدة أفضل للمطر. الشعار البارز يُطبع وحده ثم يُلصق، فلا يحتاج دعامات' },
    { key: 'raise', label: 'بروز الشعار', type: 'number', min: 2, max: 10, step: 0.5, unit: 'مم', default: 4.5, show: (p) => p.style === 'outdoor' && p.logoFace === 'raised' },
    { key: 'litT', label: 'سماكة الشعار المضيء', type: 'number', min: 0.8, max: 2, step: 0.2, unit: 'مم', default: 1.2, show: (p) => p.style === 'outdoor' && p.logoFace !== 'flat', help: 'أرقّ = ضوء أقوى، وأسمك = ضوء أنعم' },
    { key: 'mat', label: 'خامة الطباعة', type: 'select', default: 'PETG', group: 'مطر وشمس', show: (p) => p.style === 'outdoor',
      options: [{ value: 'PETG', label: 'PETG (للخارج)' }, { value: 'PLA', label: 'PLA (للداخل فقط)' }], help: 'تُضبط حرارة الطباعة في ملف 3MF حسب الخامة' },
    { key: 'seal', label: 'الجلدة', type: 'select', default: 'tpu', group: 'مطر وشمس', show: (p) => p.style === 'outdoor' && p.logoFace !== 'bare',
      options: [{ value: 'tpu', label: 'مطبوعة TPU (ضمن الملف)' }, { value: 'cord', label: 'حبل سيليكون 3 مم' }],
      help: 'الجلدة المطبوعة حلقة واحدة بلا وصلة. حبل السيليكون أنعم ويسدّ أفضل' },
    { key: 'footX', label: 'المسافة بين الأرجل: يمين ويسار', type: 'number', min: 0, max: 450, step: 1, unit: 'مم', default: 0, group: 'التثبيت على الحائط', show: (p) => p.style === 'outdoor' && p.logoFace !== 'bare',
      help: 'من ثقب إلى ثقب على الحائط. 0 = تلقائي' },
    { key: 'footY', label: 'المسافة بين الأرجل: فوق وتحت', type: 'number', min: 0, max: 280, step: 1, unit: 'مم', default: 0, group: 'التثبيت على الحائط', show: (p) => p.style === 'outdoor' && p.logoFace !== 'bare',
      help: 'من ثقب إلى ثقب على الحائط. 0 = تلقائي' },
    { key: 'thick', label: 'سماكة الاسم', type: 'number', min: 3, max: 10, step: 0.5, unit: 'مم', default: 5, show: (p) => p.style === 'base' },

    { key: 'light', label: 'نوع الإضاءة', type: 'select', default: 'strip8', group: 'الإضاءة', options: Object.entries(LIGHTS).map(([value, v]) => ({ value, label: v.label })) },
    { key: 'density', label: 'توزيع الإضاءة', type: 'select', default: 'normal', group: 'الإضاءة', show: (p) => p.style !== 'base',
      options: [{ value: 'soft', label: 'خفيف' }, { value: 'normal', label: 'عادي' }, { value: 'strong', label: 'قوي' }],
      help: 'نوزّع الـLED تلقائياً داخل كل حرف. المسافة تتبع عمق الحروف: كلما زاد العمق تباعدت' },
    { key: 'stripWatt', label: 'قدرة الشريط في المتر', type: 'number', min: 2, max: 24, step: 0.1, unit: 'واط', default: 9.6, group: 'الإضاءة', show: (p) => p.style !== 'base' && !!LIGHTS[p.light]?.strip },
    { key: 'modL', label: 'طول القطعة', type: 'number', min: 10, max: 90, step: 0.5, unit: 'مم', default: 40, group: 'الإضاءة', show: (p) => p.light === 'module', help: 'قِس قطعة الـLED التي لديك' },
    { key: 'modW', label: 'عرض القطعة', type: 'number', min: 6, max: 30, step: 0.5, unit: 'مم', default: 15, group: 'الإضاءة', show: (p) => p.light === 'module' },
    { key: 'modWatt', label: 'قدرة القطعة', type: 'number', min: 0.1, max: 5, step: 0.01, unit: 'واط', default: 0.72, group: 'الإضاءة', show: (p) => p.light === 'module' && p.style !== 'base' },
    { key: 'wall', label: 'سماكة الجدار', type: 'number', min: 1.2, max: 3, step: 0.2, unit: 'مم', default: 1.6, group: 'الإضاءة', show: (p) => p.style !== 'base' && p.style !== 'outdoor' },
    { key: 'faceT', label: 'سماكة الوجه الأبيض', type: 'number', min: 0.6, max: 2.4, step: 0.2, unit: 'مم', default: 1.2, group: 'الإضاءة', help: 'أرقّ = ضوء أقوى، وأسمك = ضوء أنعم', show: (p) => p.style === 'front' },

    { key: 'power', label: 'الكهرباء', type: 'select', default: 'wire', group: 'الكهرباء', options: powerOptions(), show: (p) => p.style !== 'outdoor' },
    { key: 'wireD', label: 'قطر ثقب الشريط', type: 'number', min: 3, max: 8, step: 0.5, unit: 'مم', default: 5, group: 'الكهرباء', show: (p) => p.power === 'wire' && (p.style === 'front' || p.style === 'base') },

    { key: 'wallColor', label: 'لون الجدران', type: 'color', default: '#1d1d1f', group: 'الألوان' },
    { key: 'frameColor', label: 'لون الإطار حول الوجه', type: 'color', default: '#1d1d1f', group: 'الألوان', show: (p) => p.style === 'outdoor' && p.logoFace !== 'bare', help: 'كلون الجزء المضيء = لوحة بلا إطار ظاهر' },
    { key: 'artColor', label: 'لون الشعار أو الاسم', type: 'color', default: '#f3c33f', group: 'الألوان', show: isPanel },
    { key: 'faceColor', label: 'لون الجزء المضيء', type: 'color', default: '#f6f6f2', group: 'الألوان', show: (p) => p.style === 'front' || p.style === 'base' || (p.style === 'outdoor' && p.logoFace === 'flat'), help: 'اطبعه بخيط أبيض أو شفاف (PLA أو PETG)' },
  ],
  fonts: (p) => [p.font],
  async build(p, fonts) {
    const layers = await contentLayers(p, fonts[p.font]);
    if (p.style === 'panel') return buildPanel(p, layers);
    if (p.style === 'outdoor') return p.logoFace === 'bare' ? buildBare(p, layers) : buildOutdoor(p, layers);
    const L0 = union(...layers.map((l) => l.shape));
    const L = p.grow ? offset(L0, p.grow) : L0;
    const lb = bounds2(L);
    const pw = p.power || 'none';
    if (p.style === 'base') {
      const light = p.light === 'module' ? { w: p.modW } : LIGHTS[p.light] || LIGHTS.strip8;
      return buildBase(p, L, lb, light, pw);
    }

    const W = p.wall, D = p.depth;
    const inner = offset(L, -W);
    const led = layoutLeds(p, inner);
    if (!led.marks.length)
      throw new Error(p.source === 'text' ? 'الحروف رفيعة على الإضاءة — كبّر الحروف أو زِد «تسمين الحروف» أو اختر إضاءة أضيق'
        : 'الشعار رفيع على الإضاءة — كبّره أو اختر «لوحة: الشعار من الأمام والضوء من الخلف»');
    // القطع: الاسم كله، أو كل حرف وحده
    const comps = components(L);
    const units = p.separate ? comps : [L];
    if (units.some((u) => { const b = bounds2(u); return b.w > BED || b.h > BED; }))
      throw new Error(p.separate ? 'أحد الأجزاء أكبر من سرير الطابعة (30 سم) — صغّر الارتفاع أو اختر خطاً بحروف منفصلة' : 'الاسم أكبر من سرير الطابعة — صغّره أو فعّل «حروف منفصلة»');

    const parts = [];
    units.forEach((U, i) => {
      const grp = p.separate ? { group: i, groupName: `${i + 1}` } : {};
      const faceGrp = p.separate ? { group: units.length + i, groupName: `${i + 1} - face` } : {};
      const inn = intersection(inner, U);
      const ring = difference(U, inn);
      const marks = intersection(led.marks, U);
      if (p.style === 'front') {
        // ظهر (فيه مجاري الـLED) + جدران + وجه أبيض بلسان يدخل في الحرف
        const backT = 2;
        let back = p.separate ? U : union(U, bridges(U, Math.max(4, p.height * 0.06)));
        if (pw !== 'none') {
          const wr = pw === 'wire' ? p.wireD / 2 : 2.5;
          const holes = components(U).flatMap((c) => clearSpots(offset(offset(c, -W), -(wr + 0.6)), marks, 1, 1)).map(([x, y]) => circle(x, y, wr, 24));
          if (holes.length) back = difference(back, union(...holes));
        }
        // LED عادي: ثقب كامل حتى تخرج أرجله من الخلف
        if (p.light === 'led5' && marks.length) back = difference(back, marks);
        const g = [extrude(back, backT - MARK, 0), extrude(difference(back, marks), MARK, backT - MARK), extrude(ring, D, backT)];
        parts.push({ name: 'الجدران والظهر', color: p.wallColor, cover: true, geometry: merge(g), ...grp });
        const tongue = offset(inn, -0.25);
        parts.push({ name: 'الوجه المضيء', color: p.faceColor, cover: true, geometry: merge([extrude(U, p.faceT, backT + D), tongue.length ? extrude(tongue, 1.2, backT + D - 1.2) : null]), ...faceGrp });
      } else {
        // halo: وجه مغلق من الأمام (على ظهره مجاري الـLED)، مفتوح من الخلف، وأعمدة تبعده عن الحائط
        const faceT = 2;
        const posts = components(U).flatMap((c) => {
          const b = bounds2(c);
          return clearSpots(offset(c, -W - 0.5), marks, Math.max(b.w, b.h) > 60 ? 3 : 1, 15);
        });
        const g = [extrude(ring, D, 0), extrude(difference(U, marks), MARK, D), extrude(U, faceT - MARK, D + MARK)];
        if (posts.length) g.push(extrude(intersection(union(...posts.map(([x, y]) => circle(x, y, 4, 24))), U), D + p.gap, -p.gap));
        parts.push({ name: 'الأحرف', color: p.wallColor, cover: true, geometry: merge(g), ...grp });
      }
    });
    if (pw === 'usbc' || isBattery(pw)) {
      const { box, lid } = powerBox(pw, lb.maxX + 50, lb.minY + 20);
      const k = p.separate ? units.length * 2 : 0;
      parts.push({ name: 'علبة الكهرباء', color: p.wallColor, geometry: box, ...(p.separate ? { group: k } : {}) }, { name: 'غطاء العلبة', color: p.wallColor, geometry: lid, ...(p.separate ? { group: k + 1 } : {}) });
    }
    const dark = comps.filter((c) => !intersection(led.marks, c).length).length;
    describe(parts, p, led, p.style === 'front' ? 2 - MARK : D + MARK, p.style === 'front' ? 1 : -1);
    if (dark) parts.tips.unshift({ warn: true, text: 'بعض الأجزاء (مثل النقاط) لا تتّسع لهذا الـLED وستبقى معتمة. كبّر الحروف أو زِد «تسمين الحروف» أو اختر إضاءة أضيق.' });
    if (p.style === 'halo') parts.tips.push({ text: 'اطبعها والوجه على السرير، فلا تحتاج دعامات.' });
    if (p.separate) parts.tips.push({ text: 'المعاينة تعرض الاسم مجمّعاً. افتح ملف 3MF واختر «ترتيب تلقائي»، فكل حرف قطعة وحده.' });
    return parts;
  },
};

/** حدود اللوحة حول المحتوى */
function panelOutline(p, art, pad) {
  let O = p.panel === 'outline' ? offset(art, pad) : centredPanel(p.panel, art, pad);
  if (p.panel === 'outline') {
    O = union(...components(O).map((c) => [c[0]]));
    const cs = bridges(O, 20);
    if (cs.length) O = union(O, cs);
  }
  return O;
}

/** لوحة مغلقة من الأمام عليها الشعار، ومفتوحة من الخلف نحو الحائط */
function buildPanel(p, layers) {
  const art = union(...layers.map((l) => l.shape));
  const O = panelOutline(p, art, p.panelPad);
  const b = bounds2(O);
  if (Math.max(b.w, b.h) > 296) throw new Error('اللوحة أكبر من سرير الطابعة — صغّر الشعار أو الاسم أو الهامش');
  const D = p.depth, faceT = 2, inlay = 0.8;
  const inner = offset(O, -p.wall);
  const led = layoutLeds(p, inner);
  const posts = clearSpots(offset(inner, -0.5), led.marks, 4, 30).map(([x, y]) => circle(x, y, 4, 24));
  const g = [extrude(difference(O, inner), D, 0), extrude(difference(O, led.marks), MARK, D), extrude(O, faceT - inlay - MARK, D + MARK), extrude(difference(O, art), inlay, D + faceT - inlay)];
  if (posts.length) g.push(extrude(intersection(union(...posts), O), D + p.gap, -p.gap));
  const parts = [{ name: 'اللوحة', color: p.wallColor, cover: true, geometry: merge(g) }];
  let taken = [];
  for (const l of layers) {
    const sh = intersection(difference(l.shape, taken), O);
    taken = union(taken, l.shape);
    if (sh.length) parts.push({ name: 'الشعار', color: l.color, cover: true, geometry: extrude(sh, inlay, D + faceT - inlay) });
  }
  if (p.power === 'usbc' || isBattery(p.power)) {
    const { box, lid } = powerBox(p.power, b.maxX + 50, b.minY + 20);
    parts.push({ name: 'علبة الكهرباء', color: p.wallColor, geometry: box }, { name: 'غطاء العلبة', color: p.wallColor, geometry: lid });
  }
  describe(parts, p, led, D + MARK, -1);
  parts.tips.push({ text: 'اطبعها والوجه على السرير، فلا تحتاج دعامات.' });
  return parts;
}

/** نقاط موزّعة بالتساوي على محيط شكل، والمسافة بينها لا تزيد على gap */
function around(contour, gap) {
  const n = contour.length;
  const len = contour.map((q, i) => Math.hypot(contour[(i + 1) % n][0] - q[0], contour[(i + 1) % n][1] - q[1]));
  const total = len.reduce((a, v) => a + v, 0);
  const k = Math.max(4, Math.ceil(total / gap));
  const out = [];
  let i = 0, done = 0;
  for (let j = 0; j < k; j++) {
    const at = ((j + 0.5) * total) / k;
    while (i < n - 1 && done + len[i] < at) { done += len[i]; i += 1; }
    const t = len[i] ? (at - done) / len[i] : 0, [x1, y1] = contour[i], [x2, y2] = contour[(i + 1) % n];
    out.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  }
  return { points: out, total };
}

/**
 * أماكن الأرجل: صفّان متوازنان حول وسط اللوحة (أو صفّ واحد للوحة القصيرة).
 * x,y = وسط البرغيين داخل الحدّ، وox = ثقب الحائط خارجه. الترتيب: فوق يسار، فوق يمين، تحت يسار، تحت يمين.
 */
function footSpots(p, O, b, solid, GAP) {
  const row = (y) => {
    const side = (d) => {
      const from = d < 0 ? b.minX : b.maxX;
      for (let k = 0; k < b.w / 2 - 12; k += 0.5) {
        const x = from - d * k;
        if (![-GAP, 0, GAP].every((g) => inside(solid, [x, y + g]))) continue;
        // أبعد نقطة من اللوحة في عرض الذراع: ثقب الحائط بعدها حتى يصل إليه المفكّ
        let e = x;
        for (const g of [-10, -5, 0, 5, 10])
          for (let q = from; d * (q - e) > 0; q -= d * 0.5) if (inside(O, [q, y + g])) { e = q; break; }
        return { x: x - d * 3, y, ox: e + d * 11 };
      }
      return null;
    };
    const l = side(-1), r = side(1);
    return l && r && r.x - l.x > 24 ? [l, r] : null;
  };
  const MIN = 42; // حتى لا تتلامس رجلان فوق بعضهما
  let rows = null;
  const want = Math.max(MIN, Math.min(b.h, p.footY || Math.max(MIN, b.h * 0.6)));
  for (let k = 0; k < 200 && !rows; k++) {
    // أقرب مسافة ممكنة إلى المطلوب، صعوداً ونزولاً
    for (const v of k ? [want - k, want + k] : [want]) {
      if (v < MIN || v > b.h) continue;
      const up = row(b.cy + v / 2), down = row(b.cy - v / 2);
      if (up && down) { rows = [up, down]; break; }
    }
  }
  if (!rows) {
    const mid = row(b.cy);
    if (!mid) return [];
    rows = [mid];
  }
  // ثقوب الحائط على مستطيل واحد إن أمكن: أسهل بالتعليق وأكثر توازناً
  const ARM = 90;
  const half = (rs) => Math.max(...rs.flat().map((f) => Math.abs(f.ox - b.cx)));
  const auto = half(rows);
  const fits = (h) => rows.flat().every((f) => h - Math.abs(f.ox - b.cx) <= ARM);
  let h = p.footX ? Math.max(auto, p.footX / 2) : auto;
  if (p.footX && !fits(h)) h = Math.max(auto, Math.min(...rows.flat().map((f) => Math.abs(f.ox - b.cx))) + ARM);
  if (fits(h)) rows.flat().forEach((f) => { f.ox = b.cx + Math.sign(f.ox - b.cx) * h; });
  return rows.flat();
}

/**
 * مكان قطعة كبيرة على السرير: الكبيرة نديرها لتأخذ أقلّ مساحة ويبقى حولها مكان لحافة تثبيت (brim).
 * flip = تُطبع مقلوبة. at(x, y, z) = place الذي يضع وسطها في (x, y).
 */
function onBed(shape, flip = false) {
  const pts = shape.flat().map(([x, y]) => [x, flip ? -y : y]);
  const turned = (d) => {
    const c = Math.cos((d * Math.PI) / 180), s = Math.sin((d * Math.PI) / 180);
    return bounds2([pts.map(([x, y]) => [x * c - y * s, x * s + y * c])]);
  };
  let spin = 0, b = turned(0);
  const size = (k) => Math.max(k.w, k.h);
  if (size(b) > 240)
    for (let d = 5; d < 180; d += 5) { const k = turned(d); if (size(k) < size(b) - 1) { b = k; spin = d; } }
  const brim = Math.max(0, Math.min(8, Math.floor((BED - size(b)) / 2 - 1)));
  return {
    spin, flip, size: size(b),
    settings: brim >= 2 ? { brim_type: 'outer_only', brim_width: brim, enable_support: 0 } : { enable_support: 0 },
    at: (x, y, z) => [x - b.cx, y - b.cy, z],
  };
}

/** مساحة كونتور بإشارة: موجبة عكس عقارب الساعة */
const signed = (c) => c.reduce((n, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return n + (x * v - u * y) / 2; }, 0);

/**
 * وجه معتم يضيء فيه الشعار وحده. يعيد قطع الوجه، وقطع الشعار إن كان بارزاً.
 * F = حدّ الوجه، holes(r) = ثقوب البراغي، z0 = ظهر الوجه، T = سماكته
 */
function litFace(p, layers, F, holes, z0, T) {
  const art = union(...layers.map((l) => l.shape));
  const top = z0 + T, t = p.litT;
  // كل لون في مكانه بلا تداخل
  let taken = [];
  const skins = layers.map((l) => {
    const sh = difference(l.shape, taken);
    taken = union(taken, l.shape);
    return { color: l.color, shape: sh };
  }).filter((l) => l.shape.length);

  if (p.logoFace === 'one') {
    // يُطبع والوجه على السرير: الشعار رقيق وخلفه فراغ، وثقوب البراغي تضيق بميل 45 درجة فلا دعامات
    const pocket = offset(art, -1);
    const g = [];
    const STEP = 0.2, CONE = 2.4;
    for (let i = 0; i < Math.round(CONE / STEP); i++) {
      const d = i * STEP;
      const r = Math.max(1.7, 3.3 - Math.max(0, d + STEP - 0.8));
      g.push(extrude(difference(F, d + 0.01 < t ? art : pocket, holes(r)), STEP, top - d - STEP));
    }
    g.push(extrude(difference(F, pocket, holes(1.7)), T - CONE, z0));
    return {
      thin: components(art).some((c) => !offset(c, -1.5).length),
      face: [{ name: 'الإطار', color: p.frameColor, geometry: merge(g) }, ...skins.map((l) => ({ name: 'الشعار', color: l.color, geometry: extrude(l.shape, t, top - t) }))],
      caps: [],
    };
  }

  // بارز: الإطار مفتوح بشكل الشعار وفي أسفله حافة يجلس عليها، والشعار قطعة مجوّفة وجهها رقيق
  const LEDGE = 1.7, WALL = 1.6;
  let low = difference(F, offset(art, -2));
  // داخل الحروف المغلقة (مثل هـ أو O) قطع منفصلة: نصلها بالإطار من تحت الشعار
  const ribs = bridges(low, 5);
  // نوحّد اتجاه الجسور، وإلا أفرغت ما تتقاطع معه بدل أن تلتحم به
  if (ribs.length) low = union(low, ...ribs.map((c) => [signed(c) < 0 ? [...c].reverse() : c]));
  const frame = merge([extrude(difference(low, holes(1.7)), LEDGE, z0), extrude(difference(F, offset(art, 0.25), holes(3.3)), T - LEDGE, z0 + LEDGE)]);
  const zt = top + p.raise;
  const size = (sh) => sh.reduce((n, c) => n + signed(c), 0);
  const caps = components(art).map((c) => {
    const here = skins.map((l) => ({ color: l.color, shape: intersection(l.shape, c) })).filter((l) => l.shape.length);
    const main = here.reduce((m, l) => (Math.abs(size(l.shape)) > Math.abs(size(m.shape)) ? l : m));
    const wall = extrude(difference(c, offset(c, -WALL)), zt - p.litT - z0 - LEDGE, z0 + LEDGE);
    return here.map((l) => {
      const skin = extrude(l.shape, p.litT, zt - p.litT);
      return { color: l.color, geometry: l === main ? merge([skin, wall]) : skin };
    });
  });
  return { thin: components(art).some((c) => !offset(c, -3).length), face: [{ name: 'الإطار', color: p.frameColor, geometry: frame }], caps, capTop: zt, art };
}

/**
 * لوحة خارجية بلا إطار: شكل الشعار نفسه هو العلبة.
 * الغلاف: وجه رقيق مضيء + جدران قطعة واحدة، فلا وصلة يدخل منها الماء من الأمام. يُطبع والوجه على السرير.
 * الظهر: لوح واحد يجمع كل الأجزاء، يُربط ببراغٍ من الخلف ويُغلق بالسيليكون، ويُعلَّق على أربعة قضبان M4 مخفية.
 */
function buildBare(p, layers0) {
  const W = 2, LIP = 10, BACK = 4, H = p.boxD, MAX = 284;
  const b0 = bounds2(union(...layers0.map((l) => l.shape)));
  const scale = Math.min(1, MAX / Math.max(b0.w, b0.h));
  const layers = layers0.map((l) => ({ ...l, shape: l.shape.map((c) => c.map(([x, y]) => [x * scale, y * scale])) }));
  const A = union(...layers.map((l) => l.shape));
  const comps = components(A);
  const open = offset(A, -LIP);
  if (!open.length) throw new Error('الشعار رفيع أو صغير على هذا الشكل — كبّره أو اختر شكلاً آخر للوجه');

  // أربعة قضبان تعليق على مستطيل واحد داخل أكبر جزء
  const area = (c) => c.reduce((n, k) => n + signed(k), 0);
  const big = comps.reduce((m, c) => (Math.abs(area(c)) > Math.abs(area(m)) ? c : m));
  const safe = offset(big, -(LIP + 9)), bb = bounds2(big);
  let studs = [], best = 0;
  for (let cy = -0.2; cy <= 0.2; cy += 0.1)
    for (let w = 12; w < bb.w / 2; w += 4)
      for (let h = 12; h < bb.h / 2; h += 4) {
        if (w * h <= best) continue;
        const y = bb.cy + cy * bb.h;
        const q = [[bb.cx - w, y + h], [bb.cx + w, y + h], [bb.cx - w, y - h], [bb.cx + w, y - h]];
        if (q.every((k) => inside(safe, k))) { best = w * h; studs = q; }
      }
  if (!studs.length) throw new Error('الشعار رفيع أو صغير على هذا الشكل — كبّره أو اختر شكلاً آخر للوجه');
  const boss = union(...studs.map(([x, y]) => circle(x, y, 7, 32)));
  const mount = union(...studs.map(([x, y]) => circle(x, y, 2.8, 24)));
  const led = layoutLeds({ ...p, depth: (H - BACK) * 0.65 }, difference(offset(A, -(LIP + 1)), offset(boss, 1)));
  if (!led.marks.length) throw new Error('اللوحة صغيرة على هذه الإضاءة — كبّرها أو اختر إضاءة أضيق');

  // براغي الظهر، وثقب سلك لكل جزء مضيء
  const screws = comps.flatMap((c) => components(offset(c, -5.6)).flatMap((k) => around(k[0], 65).points));
  const holes = (r) => union(...screws.map(([x, y]) => circle(x, y, r, 24)));
  const lit = comps.filter((c) => intersection(led.marks, c).length);
  const busy = union(led.marks, offset(boss, 1));
  const wires = lit.flatMap((c) => clearSpots(offset(c, -(LIP + 4)), busy, 1, 1)).map(([x, y]) => circle(x, y, 2.6, 24));

  // لوح الظهر: أضيق قليلاً من الشعار حتى لا يظهر من الجانب، والجسور تجمع أجزاءه خلف الشعار
  let plate = offset(A, -0.3);
  const ribs = bridges(plate, 16);
  if (ribs.length) plate = union(plate, ...ribs.map((c) => [signed(c) < 0 ? [...c].reverse() : c]));
  const cut = union(mount, ...wires);
  const thru = holes(1.7);
  const back = merge([
    extrude(difference(plate, cut, holes(3.3)), 1.8, 0),
    extrude(difference(plate, cut, thru), BACK - 1.8 - MARK, 1.8),
    extrude(difference(plate, cut, thru, led.marks), MARK, BACK - MARK),
    extrude(difference(boss, mount), 6, BACK),
    extrude(boss, 2, BACK + 6),
  ]);

  const material = p.mat === 'PLA' ? undefined : 'PETG';
  const plateBed = onBed(plate), capBed = onBed(A, true);
  const S = Math.max(plateBed.size, capBed.size) + 20;
  const parts = [{ name: 'لوح الظهر', color: p.wallColor, cover: true, geometry: back, group: 0, groupName: 'لوح الظهر', plate: 1, material, settings: { wall_loops: 4, ...plateBed.settings }, spin: plateBed.spin, place: plateBed.at(0, 0, 0) }];

  // الغلاف: حافة داخلية للبراغي عند الظهر، تميل 45 درجة حتى تصل إلى الجدار، فلا دعامات
  let taken = [];
  const skins = layers.map((l) => { const shape = difference(l.shape, taken); taken = union(taken, l.shape); return { color: l.color, shape }; });
  const pilot = holes(2.1), t = p.litT;
  comps.forEach((c, i) => {
    const g = [extrude(difference(c, offset(c, -LIP), pilot), 5, BACK)];
    for (let k = 0; k < LIP - W; k += 0.5) {
      const shelf = difference(c, offset(c, -(LIP - k)));
      g.push(extrude(k < 2 ? difference(shelf, pilot) : shelf, 0.5, BACK + 5 + k));
    }
    const z = BACK + 5 + LIP - W;
    g.push(extrude(difference(c, offset(c, -W)), H - t - z, z));
    const here = skins.map((l) => ({ color: l.color, shape: intersection(l.shape, c) })).filter((l) => l.shape.length);
    const main = here.reduce((m, l) => (Math.abs(area(l.shape)) > Math.abs(area(m.shape)) ? l : m));
    here.forEach((l) => {
      const face = extrude(l.shape, t, H - t);
      parts.push({
        name: 'الشعار المضيء', color: l.color, cover: true, geometry: l === main ? merge([face, ...g]) : face, material,
        group: 1 + i, groupName: 'الشعار المضيء', plate: 2, settings: { wall_loops: 4, ...capBed.settings }, spin: capBed.spin, flip: true, place: capBed.at(0, -S, H),
      });
    });
  });

  describe(parts, { ...p, power: 'wire' }, led, BACK - MARK, 1);
  parts.info.push({ label: 'براغي M3', value: screws.length, unit: 'قطعة' }, { label: 'قضبان تعليق M4', value: studs.length, unit: 'قطعة' },
    { label: 'بين ثقوب الحائط', value: `${Math.round(studs[1][0] - studs[0][0])} × ${Math.round(studs[0][1] - studs[2][1])}`, unit: 'مم' });
  parts.tips.unshift(
    ...(scale < 0.99 ? [{ warn: true, text: 'صغّرنا الاسم أو الشعار حتى تتّسع اللوحة على سرير 30 سم.' }] : []),
    ...(lit.length < comps.length ? [{ warn: true, text: 'بعض أجزاء الشعار رفيعة على الإضاءة وستبقى معتمة. كبّر الشعار أو اختر إضاءة أضيق.' }] : []),
    material ? { text: 'الملف مضبوط على PETG. للشمس القوية طول النهار ASA أفضل، وخيط PLA يلين في الشمس.' } : { warn: true, text: 'خيط PLA للداخل فقط لأنه يلين في الشمس. للخارج اختر PETG.' },
    ...(plateBed.spin || capBed.spin ? [{ warn: true, text: 'أدرنا القطع الكبيرة حتى تتّسع على السرير مع حافة التثبيت (brim)، فلا تضغط «ترتيب تلقائي» في برنامج التقطيع.' }] : []),
    { text: 'الوجه والجدران قطعة واحدة، فتضيء الجوانب أيضاً. إن أردت الضوء من الأمام فقط ادهن الجوانب.' },
    { text: 'الإغلاق: ضع صواميل نحاسية M3 في حافة الشعار، وخطّ سيليكون خارجي متّصلاً على الحافة، ثم اربط لوح الظهر من الخلف.' },
    { text: 'السلك: يخرج من ثقب في الظهر لكل جزء ويمرّ خلف اللوح. سُدّ كل ثقب بالسيليكون، واترك السلك ينزل تحت الثقب قبل أن يصعد.' },
    { text: 'التعليق: ضع صواميل نحاسية M4 في ثقوب الظهر الأربعة، واركب فيها قضبان M4، واترك نحو 10 مم بين اللوح والحائط للسلك والماء.' },
  );
  return parts;
}

/**
 * لوحة خارجية: علبة مغلقة تتحمّل المطر والشمس، لأي اسم أو شعار.
 * العلبة: ظهر 3 مم + جدار 3 مم + حافة داخلية مائلة (بلا دعامات) عليها مجرى جلدة وثقوب براغٍ.
 * الوجه: يجلس داخل الحافة، وعليه الشعار بالألوان. الأسفل = الاتجاه السالب لمحور y.
 * لا ماء إلى الداخل: براغي الوجه خارج الجلدة، وبراغي التثبيت في ثقوب مسدودة، والفتحة الوحيدة هي مدخل السلك PG9.
 */
function buildOutdoor(p, layers0) {
  const W = 3, BACK = 3, FACE = 3.5, INLAY = 1, LIP = 17; // LIP = من الحدّ الخارجي إلى نهاية الحافة الداخلية
  const H = p.boxD, seat = H - FACE;
  // الشعار داخل المنطقة المضيئة دائماً
  const pad = p.stroke;
  const outline = (ls) => {
    let o = panelOutline(p, union(...ls.map((l) => l.shape)), pad);
    // الإطار الحرّ يتبع الصورة تماماً، ولا نملأ الفجوات الضيّقة إلا بقدر ما تحتاج الجلدة لتبقى حلقة واحدة
    if (p.panel === 'outline') {
      const free = o;
      for (const k of [1, 6, 12, 20, 32]) {
        o = offset(offset(free, k), -k);
        o = union(...components(o).map((c) => [c[0]]));
        if (components(o).length === 1 && components(offset(o, -LIP)).length === 1) break;
      }
    }
    // أخفض مكان: قاعدة صغيرة مسطّحة لمدخل السلك
    const k = bounds2(o);
    const low = o.flat().filter((q) => q[1] < k.minY + 0.3).map((q) => q[0]);
    const x = (Math.min(...low) + Math.max(...low)) / 2;
    return { fx: x, O: union(o, roundRect(x, k.minY + 11, 38, 22, 3)) };
  };
  // إن كانت اللوحة أكبر من السرير نصغّر المحتوى حتى تتّسع
  const MAX = 296;
  let layers = layers0, scale = 1, shape = outline(layers), b = bounds2(shape.O);
  for (let i = 0; i < 8 && Math.max(b.w, b.h) > MAX; i++) {
    const big = Math.max(b.w, b.h);
    scale *= Math.max(0.3, (MAX - 2 * pad - 1) / (big - 2 * pad));
    const f = scale;
    layers = layers0.map((l) => ({ ...l, shape: l.shape.map((c) => c.map(([x, y]) => [x * f, y * f])) }));
    shape = outline(layers);
    b = bounds2(shape.O);
  }
  if (Math.max(b.w, b.h) > MAX) throw new Error('اللوحة أكبر من سرير الطابعة — صغّر الشعار أو الاسم أو الهامش');
  const { O, fx } = shape;
  const art = union(...layers.map((l) => l.shape));
  const open = offset(O, -LIP);
  if (components(open).length !== 1 || components(O).length !== 1)
    throw new Error('الشكل رفيع في بعض الأماكن فلا تتّسع حوله الجلدة — زِد الهامش أو اختر شكلاً أبسط');
  const inner = offset(O, -W);

  // تثبيت من الخلف: كل رجل تُربط ببرغيين حتى لا تدور، في ثقوب مسدودة لا تصل إلى داخل العلبة
  const BOLT = 9, GAP = 9; // عمق الثقب المسدود، ونصف المسافة بين البرغيين
  const solid = offset(O, -10);
  const legs = footSpots(p, O, b, solid, GAP);
  if (legs.length < 2) throw new Error('اللوحة صغيرة على التثبيت والجلدة — كبّر الشعار أو الاسم');
  const bolts = legs.flatMap(({ x, y }) => [[x, y - GAP], [x, y + GAP]]);
  const mount = union(...bolts.map(([x, y]) => circle(x, y, 2.8, 24)));
  const boss = intersection(union(...legs.map(({ x, y }) => roundRect(x, y, 14, 2 * GAP + 14, 7))), O);
  const glandR = 8;
  const room = difference(offset(O, -(LIP + 1)), offset(boss, 1));
  const led = layoutLeds({ ...p, depth: (H - 7) * 0.65 }, room);
  if (!led.marks.length) throw new Error('اللوحة صغيرة على هذه الإضاءة — كبّرها أو اختر إضاءة أضيق');

  const ring = difference(O, inner);
  const floor = difference(O, mount);
  const g = [
    extrude(floor, BACK - MARK, 0),
    extrude(difference(floor, led.marks), MARK, BACK - MARK),
    extrude(difference(boss, mount), BOLT - BACK, BACK),
    extrude(boss, 3, BOLT),
  ];

  // الجدار من طبقات: فيه أسفل العلبة فتحة السلك الدائرية
  const yLow = b.minY + W / 2;
  const slot = (x, w) => roundRect(x, yLow, w, W * 4);
  const cz = BACK + 0.5 + glandR;
  const cuts = [];
  const levels = new Set([BACK]);
  for (let i = 0; i < 32; i++) {
    const z = cz - glandR + i * 0.5, dz = Math.abs(z + 0.25 - cz);
    cuts.push([z, z + 0.5, slot(fx, 2 * Math.sqrt(glandR * glandR - dz * dz))]);
    levels.add(z); levels.add(z + 0.5);
  }
  const lipZ = seat - 4 - (LIP - W); // بداية الميل
  const zs = [...levels].filter((z) => z < lipZ).concat(lipZ).sort((x, y) => x - y);
  for (let i = 0; i < zs.length - 1; i++) {
    const m = (zs[i] + zs[i + 1]) / 2;
    const c = cuts.filter(([a, e]) => m > a && m < e).map((k) => k[2]);
    g.push(extrude(c.length ? difference(ring, union(...c)) : ring, zs[i + 1] - zs[i], zs[i]));
  }

  // الحافة الداخلية: تميل 45 درجة، ثم طبقة الثقوب، ثم مجرى الجلدة
  // جلدة TPU أقسى من السيليكون: براغٍ أقرب حتى يبقى الضغط متساوياً
  const tpu = p.seal === 'tpu';
  const groove = difference(offset(O, -12.2), offset(O, -15.4));
  const { points: screws, total } = around(components(offset(O, -7.6))[0][0], tpu ? 55 : 75);
  const holes = (r) => union(...screws.map(([x, y]) => circle(x, y, r, 24)));
  const pilot = holes(2.1);
  for (let t = 0; t < LIP - W; t += 0.5) {
    const z = lipZ + t, shelf = difference(O, offset(O, -(W + t + 0.5)));
    g.push(extrude(z >= seat - 8 ? difference(shelf, pilot) : shelf, 0.5, z));
  }
  const rim = difference(O, open, pilot);
  g.push(extrude(rim, 2, seat - 4), extrude(difference(rim, groove), 2, seat - 2));

  // حول الوجه: جدار فيه فتحات في الأسفل يخرج منها ماء الوجه (كلها خارج الجلدة)
  const spread = Math.min(b.w * 0.25, 45);
  const drains = [fx - spread, fx + spread].map((x) => {
    let y = b.minY;
    while (y < b.cy && !inside(O, [x, y])) y += 0.5;
    return roundRect(x, y + 1, 8, 16);
  });
  g.push(extrude(difference(ring, union(slot(fx, 8), ...drains)), FACE, seat));

  // الوجه: أبيض يمرّر الضوء، وعليه إطار وشعار بمستوى السطح
  const F = offset(O, -(W + 0.5));
  const thru = holes(1.7), head = holes(3.3);
  const body = difference(F, thru);
  const frame = difference(F, open, head);
  const fz = seat + FACE - INLAY;
  const material = p.mat === 'PLA' ? undefined : 'PETG';
  const lit = isLit(p);
  const boxBed = onBed(O), faceBed = onBed(F, p.logoFace === 'one');
  const S = Math.max(boxBed.size, faceBed.size) + 20; // المسافة بين القطع في الملف
  const parts = [{ name: 'العلبة', color: p.wallColor, cover: true, geometry: merge(g), group: 0, groupName: 'العلبة', plate: 1, material, settings: { wall_loops: 4, ...boxBed.settings }, spin: boxBed.spin, place: boxBed.at(0, 0, 0) }];
  const face = { cover: true, group: 1, groupName: 'الوجه', plate: 2, material, settings: { wall_loops: 4, sparse_infill_density: '100%', ...faceBed.settings }, spin: faceBed.spin, flip: faceBed.flip, place: faceBed.at(0, -S, faceBed.flip ? seat + FACE : -seat) };
  let glow = null;
  if (lit) {
    glow = litFace(p, layers.map((l) => ({ ...l, shape: intersection(l.shape, open) })), F, holes, seat, FACE);
    glow.face.forEach((k) => parts.push({ ...face, ...k }));
    if (glow.caps.length) {
      const bed = onBed(glow.art, true);
      glow.caps.forEach((cap, i) => cap.forEach((k) => parts.push({
        ...k, name: 'الشعار البارز', cover: true, material, group: 100 + i, groupName: 'الشعار البارز', plate: tpu ? 5 : 4,
        settings: { wall_loops: 4, sparse_infill_density: '100%', ...bed.settings }, spin: bed.spin, flip: true, place: bed.at(0, -2 * S, glow.capTop),
      })));
    }
  } else {
    parts.push({ ...face, name: 'الوجه المضيء', color: p.faceColor, geometry: merge([extrude(body, FACE - 1.8, seat), extrude(difference(F, head), 1.8 - INLAY, fz - (1.8 - INLAY)), extrude(difference(open, art), INLAY, fz)]) });
    parts.push({ ...face, name: 'الإطار', color: p.frameColor, geometry: extrude(frame, INLAY, fz) });
    let taken = [];
    for (const l of layers) {
      const sh = intersection(difference(l.shape, taken), open);
      taken = union(taken, l.shape);
      if (sh.length) parts.push({ ...face, name: 'الشعار', color: l.color, geometry: extrude(sh, INLAY, fz) });
    }
  }
  // جلدة TPU: قاعدة تملأ المجرى، وفوقها شفة رفيعة ترتفع 0.6 مم عن الحافة فتنضغط تحت الوجه
  if (tpu) {
    const base = difference(offset(O, -12.4), offset(O, -15.2)), lip = difference(offset(O, -13.2), offset(O, -14.4));
    parts.push({
      name: 'جلدة TPU', color: p.wallColor, material: 'TPU', geometry: merge([extrude(base, 1.8, seat - 2), extrude(lip, 0.8, seat - 0.2)]),
      group: 9, groupName: 'جلدة TPU', plate: 4, settings: { wall_loops: 4, sparse_infill_density: '100%', enable_support: 0 }, spin: boxBed.spin, place: boxBed.at(0, S, 2 - seat),
    });
  }

  // الأرجل: لوح عريض ببرغيين يُربط بالعلبة من الخلف، وذراع تخرج عن حدّها إلى ثقب الحائط
  legs.forEach(({ x, y, ox }, i) => {
    const bar = union(roundRect(x, y, 20, 2 * GAP + 20, 9), roundRect((x + ox) / 2, y, Math.abs(ox - x) + 20, 20, 9.5));
    const wallHole = circle(ox, y, 2.5, 24);
    const heads = (R) => union(circle(x, y - GAP, R, 24), circle(x, y + GAP, R, 24), wallHole);
    // رأسا برغيَي العلبة غاطسان من جهة الحائط
    const geometry = merge([extrude(difference(bar, heads(4.4)), 3, -5), extrude(difference(bar, heads(2.2)), 2, -2)]);
    // place = مكان القطعة في ملف الطباعة: كل قطعة وحدها على السرير
    const place = [S / 2 + 30 + Math.abs(ox - x) / 2 - (x + ox) / 2, 20 - S / 2 + i * 44 - y, 5];
    parts.push({ name: 'أقدام التثبيت', color: p.wallColor, geometry, group: 2 + i, groupName: 'أقدام التثبيت', plate: 3, material, settings: { wall_loops: 6 }, place });
  });

  describe(parts, { ...p, power: 'wire' }, led, BACK - MARK, 1);
  parts.info.push(tpu ? { label: 'جلدة TPU مطبوعة', value: 1, unit: 'قطعة' } : { label: 'جلدة سيليكون 3 مم', value: ((total - 2 * Math.PI * 6.2) / 1000).toFixed(2), unit: 'متر' }, { label: 'براغي M3', value: screws.length, unit: 'قطعة' }, { label: 'براغي M4', value: bolts.length, unit: 'قطعة' });
  const [l1, r1] = legs, spanX = Math.round(r1.ox - l1.ox), spanY = legs.length > 2 ? Math.round(l1.y - legs[2].y) : 0;
  parts.info.push({ label: 'بين ثقوب الحائط', value: spanY ? `${spanX} × ${spanY}` : `${spanX}`, unit: 'مم' });
  const missed = (p.footX > 0 && Math.abs(spanX - p.footX) > 1) || (p.footY > 0 && Math.abs(spanY - p.footY) > 1);
  parts.tips.unshift(
    ...(scale < 0.99 ? [{ warn: true, text: 'صغّرنا الاسم أو الشعار حتى تتّسع اللوحة على سرير 30 سم.' }] : []),
    ...(missed ? [{ warn: true, text: 'المسافة التي طلبتها بين الأرجل لا تناسب شكل اللوحة، فاستعملنا أقرب مسافة ممكنة.' }] : []),
    ...(glow?.thin ? [{ warn: true, text: 'بعض أجزاء الشعار رفيعة وسيكون ضوؤها ضعيفاً. كبّر الشعار أو اختر «الوجه كله مضيء».' }] : []),
    material ? { text: 'الملف مضبوط على PETG. للشمس القوية طول النهار ASA أفضل، وخيط PLA يلين في الشمس.' } : { warn: true, text: 'خيط PLA للداخل فقط لأنه يلين في الشمس. للخارج اختر PETG.' },
    ...(boxBed.spin || faceBed.spin ? [{ warn: true, text: 'أدرنا القطع الكبيرة حتى تتّسع على السرير مع حافة التثبيت (brim)، فلا تضغط «ترتيب تلقائي» في برنامج التقطيع.' }] : []),
    ...(lit ? [{ text: 'اختر للإطار لوناً غامقاً حتى يضيء الشعار وحده.' }] : []),
    ...(p.logoFace === 'one' ? [{ text: 'الوجه يُطبع مقلوباً (الشعار على السرير) بلا دعامات، ويحتاج طابعة بلونين. استعمل براغي M3 برأس مخروطي.' }] : []),
    ...(glow?.caps.length ? [{ text: 'الشعار البارز: أدخله في الإطار من الأمام حتى يجلس على الحافة الداخلية، والصقه بسيليكون شفاف خارجي حوله كله حتى لا يدخل الماء.' }] : []),
    tpu ? { text: 'من الأمام: اطبع الجلدة بخيط TPU لين (95A أو ألين) وضعها في المجرى والشفة الرفيعة إلى الأعلى مع القليل من شحم السيليكون، وصواميل نحاسية M3 في ثقوب الحافة، ثم شدّ البراغي بالتساوي.' }
      : { text: 'من الأمام: ضع جلدة سيليكون قطرها 3 مم في المجرى والصق طرفيها، وصواميل نحاسية M3 في ثقوب الحافة، ثم شدّ الوجه بالبراغي بالتساوي.' },
    { text: 'من الخلف: الظهر مغلق ولا يخرقه أي برغي. ضع صواميل نحاسية M4 في ثقوب الظهر، واربط كل رجل ببرغيين حتى لا تدور، ثم ثبّت الأقدام على الحائط.' },
    { text: 'السلك: ركّب مدخل سلك محكماً مقاس PG9 مع جلدته في الفتحة السفلية، فهي الفتحة الوحيدة في العلبة.' },
    { text: 'اطبع العلبة بأربعة جدران على الأقل حتى لا يتسرّب الماء بين الطبقات، وجرّبها برشّ الماء قبل تركيب الكهرباء.' },
  );
  return parts;
}

/** اسم واقف في شقّ فوق قاعدة مجوّفة مضيئة */
function buildBase(p, L, lb, light, pw) {
  const T = p.thick;
  // قطعة الاسم: الحروف مع إطار صغير يجمعها، وشريط سفلي، ولسان يدخل في الشقّ
  let S = offset(L, 2.5);
  if (p.source === 'text') S = union(...components(S).map((c) => [c[0]]));
  else S = union(S, bridges(S, 6));
  const sb0 = bounds2(S);
  S = union(S, roundRect(sb0.cx, sb0.minY + 3, sb0.w * 0.92, 6, 2));
  const sb = bounds2(S);
  const P = POWERS[pw];
  const batt = P?.box;
  const Wb = 2.4;
  const Lb = Math.max(sb.w + 24, batt ? batt[1] + 24 : 0, 70);
  if (Lb > 290) throw new Error('القاعدة أعرض من سرير الطابعة — صغّر الحروف أو قصّر الاسم');
  const stripD = light.w + 4;
  const Dp = Math.max(36, batt ? stripD + batt[0] + 16 : 0);
  const Hb = Math.max(24, batt ? batt[2] + 8 : 0);
  const tabW = Math.min(sb.w * 0.85, Lb - 16), tabH = 5;
  S = union(S, roundRect(sb.cx, sb.minY - tabH / 2 + 0.5, tabW, tabH + 1));
  const slotY = batt ? -Dp / 2 + Wb + stripD / 2 + 2 : 0;

  // القاعدة: صندوق مفتوح من الأسفل وسقف فيه الشقّ
  const outer = roundRect(0, 0, Lb, Dp, 6);
  const cav = roundRect(0, 0, Lb - 2 * Wb, Dp - 2 * Wb, 3);
  const slot = roundRect(0, slotY, tabW + 0.6, T + 0.5);
  // فتحة الكهرباء في الجدار الخلفي
  let hole = null, z0 = 0, z1 = 0;
  if (pw === 'wire') { hole = roundRect(Lb / 2 - 18, Dp / 2 - Wb / 2, p.wireD, Wb * 3); z0 = 3; z1 = 3 + p.wireD; }
  else if (pw === 'usbc') { hole = roundRect(0, Dp / 2 - Wb / 2, P.open[0], Wb * 3); z0 = 3; z1 = 3 + P.open[1]; }
  const base = merge([...wallsWithHole(difference(outer, cav), Hb - 2.4, hole, z0, z1), extrude(difference(outer, slot), 2.4, Hb - 2.4)]);

  // الغطاء السفلي: يُكبس في القاعدة، وعليه حاجزان يمسكان شريط الإضاءة تحت الشقّ
  const plug = offset(cav, -0.25);
  const ribs = [-1, 1].map((s) => roundRect(0, slotY + s * (light.w / 2 + 0.9), Lb - 2 * Wb - 8, 1.2));
  const lidG = [extrude(outer, 1.6, -1.6), extrude(difference(plug, offset(plug, -1.6)), 3, 0), extrude(union(...ribs), 2.2, 0)];
  if (batt) {
    // مكان البطارية في الخلف بحاجز حوله
    const bx = roundRect(0, Dp / 2 - Wb - batt[0] / 2 - 3, batt[1] + 1, batt[0] + 1, 2);
    lidG.push(extrude(difference(offset(bx, 1.4), bx), 4, 0));
  }

  // الاسم واقف: الشكل المسطّح يدور ليصبح في المستوى (x,z)، وأسفل اللسان داخل القاعدة
  const name = extrude(S, T, 0);
  name.rotateX(Math.PI / 2); // (x,y,z) → (x,-z,y)
  const nb = bounds2(S);
  name.translate(-nb.cx, slotY + T / 2, (Hb - tabH) - nb.minY);

  return [
    { name: 'القاعدة', color: p.wallColor, geometry: base },
    { name: 'الغطاء السفلي', color: p.wallColor, geometry: merge(lidG) },
    { name: 'الاسم', color: p.faceColor, geometry: name },
  ];
}
