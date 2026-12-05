/* eslint-disable import/no-anonymous-default-export */
// أدوات تعليمية للحروف العربية:
//  • حروف وحركات: بلاطات ملوّنة بحرف بارز (مع فتحة أو ضمة أو كسرة أو سكون)، ومن ورا جورة لمغناطيس اللوح.
//  • أشكال الحرف: الحرف بأول الكلمة ووسطها وآخرها ومنفصل — بلاطات أو مكعب.
//  • بازل النقاط: الحرف بلا نقاط، ومكان كل نقطة جورة، والنقاط قطع منفصلة بيركّبها الطالب.
import { textBox, shapeText } from '../lib/fonts.js';
import { union, difference, offset, circle, bounds2, extrude, merge, components, THREE } from '../lib/geo.js';
import { outlineShape, shapePic } from '../lib/outlines.js';

const HARAKAT = { fatha: 'َ', damma: 'ُ', kasra: 'ِ', sukun: 'ْ' };
const FORMS = [
  { key: 'isolated', label: 'منفصل', make: (c) => c },
  { key: 'initial', label: 'أول الكلمة', make: (c) => `${c}ـ` },
  { key: 'medial', label: 'وسط الكلمة', make: (c) => `ـ${c}ـ` },
  { key: 'final', label: 'آخر الكلمة', make: (c) => `ـ${c}` },
];
// حروف ما بتتصل باللي بعدها: إلها شكلين بس
const NON_JOINING = new Set(Array.from('اأإآدذرزوؤءة'));
const move = (cs, dx, dy) => cs.map((c) => c.map(([x, y]) => [x + dx, y + dy]));
const letters = (s) => Array.from(String(s || '').replace(/[\s,،ً-ْـ]/g, ''));

const area = (cs) => {
  let a = 0;
  for (const c of cs) for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += (c[j][0] + c[i][0]) * (c[j][1] - c[i][1]);
  return Math.abs(a / 2);
};
/** نقاط الحرف: قطع صغيرة ومربّعة تقريباً (مش الجسم الأساسي) */
function splitDots(shape) {
  const comps = components(shape).map((c) => ({ c, a: area(c), b: bounds2(c) }));
  if (comps.length < 2) return { body: shape, dots: [] };
  const big = Math.max(...comps.map((x) => x.a));
  const dots = [], body = [];
  for (const x of comps) {
    const squarish = x.b.w / x.b.h < 1.8 && x.b.h / x.b.w < 1.8;
    if (x.a < big * 0.18 && squarish && x.a > big * 0.005) dots.push(x.c);
    else body.push(x.c);
  }
  return { body: union(...body), dots };
}

export default {
  id: 'letter-tiles',
  name: 'حروف تعليمية',
  description: 'أدوات للصف: بلاطات حروف وحركات بمغناطيس للّوح، أو أشكال الحرف في أول الكلمة ووسطها وآخرها (بلاطات أو مكعّب)، أو أحجية نقاط الحروف يضع فيها الطالب النقطة في مكانها الصحيح.',
  category: 'مدرسي',
  params: [
    { key: 'mode', label: 'الأداة', type: 'select', default: 'harakat', group: 'الأداة',
      options: [{ value: 'harakat', label: 'حروف وحركات' }, { value: 'forms', label: 'أشكال الحرف' }, { value: 'dots', label: 'أحجية النقاط' }] },
    { key: 'letters', label: 'الحروف', type: 'text', default: 'ب', maxLength: 30, group: 'الأداة',
      help: 'حرف أو أكثر (حتى 12) — لكل حرف بلاطته' },
    { key: 'haraka', label: 'الحركة', type: 'select', default: 'all', group: 'الأداة', show: (p) => p.mode === 'harakat',
      options: [{ value: 'all', label: 'كل الحركات (4 بلاطات لكل حرف)' }, { value: 'none', label: 'بدون' }, { value: 'fatha', label: 'فتحة' },
        { value: 'damma', label: 'ضمة' }, { value: 'kasra', label: 'كسرة' }, { value: 'sukun', label: 'سكون' }] },
    { key: 'formsAs', label: 'شكل القطعة', type: 'select', default: 'tiles', group: 'الأداة', show: (p) => p.mode === 'forms',
      options: [{ value: 'tiles', label: 'بلاطات' }, { value: 'cube', label: 'مكعّب' }] },
    { key: 'labels', label: 'اسم الشكل تحت الحرف', type: 'checkbox', default: true, group: 'الأداة', show: (p) => p.mode === 'forms' && p.formsAs === 'tiles' },
    { key: 'font', label: 'الخط', type: 'font', sample: ['letters'], default: 'lalezar', group: 'الأداة' },

    { key: 'shape', label: 'شكل البلاطة', type: 'select', pictures: true, default: 'rect', group: 'المقاس', show: (p) => !(p.mode === 'forms' && p.formsAs === 'cube'),
      options: ['rect', 'circle', 'scallop', 'hexagon', 'cloud', 'heart'].map((s) => ({ value: s, label: { rect: 'مربع', circle: 'دائرة', scallop: 'ختم مزركش', hexagon: 'مسدّس', cloud: 'غيمة', heart: 'قلب' }[s], image: shapePic(s, 1) })) },
    { key: 'size', label: 'الحجم', type: 'number', min: 25, max: 80, step: 1, unit: 'مم', default: 45, group: 'المقاس' },
    { key: 'thickness', label: 'سماكة البلاطة', type: 'number', min: 3, max: 10, step: 0.5, unit: 'مم', default: 5, group: 'المقاس', show: (p) => !(p.mode === 'forms' && p.formsAs === 'cube') },
    { key: 'relief', label: 'بروز الحرف', type: 'number', min: 0.6, max: 4, step: 0.2, unit: 'مم', default: 1.6, group: 'المقاس' },
    { key: 'magnet', label: 'تجويف مغناطيس من الخلف', type: 'checkbox', default: true, group: 'المقاس', show: (p) => !(p.mode === 'forms' && p.formsAs === 'cube') },
    { key: 'magnetD', label: 'قطر المغناطيس', type: 'number', min: 5, max: 20, step: 0.5, unit: 'مم', default: 10, group: 'المقاس', show: (p) => p.magnet && !(p.mode === 'forms' && p.formsAs === 'cube') },
    { key: 'magnetH', label: 'سماكة المغناطيس', type: 'number', min: 1, max: 4, step: 0.1, unit: 'مم', default: 2, group: 'المقاس', show: (p) => p.magnet && !(p.mode === 'forms' && p.formsAs === 'cube') },
    { key: 'dotTol', label: 'سماحية النقاط', type: 'number', min: 0.1, max: 0.6, step: 0.05, unit: 'مم', default: 0.25, group: 'المقاس', show: (p) => p.mode === 'dots' },

    { key: 'color1', label: 'لون البلاطات 1', type: 'color', default: '#e8735a', group: 'الألوان' },
    { key: 'color2', label: 'لون البلاطات 2', type: 'color', default: '#2a9d8f', group: 'الألوان' },
    { key: 'color3', label: 'لون البلاطات 3', type: 'color', default: '#e9c46a', group: 'الألوان' },
    { key: 'color4', label: 'لون البلاطات 4', type: 'color', default: '#6d597a', group: 'الألوان' },
    { key: 'letterColor', label: 'لون الحرف', type: 'color', default: '#ffffff', group: 'الألوان' },
    { key: 'harakaColor', label: 'لون الحركة والنقاط', type: 'color', default: '#264653', group: 'الألوان', show: (p) => p.mode !== 'forms' },
  ],
  fonts: (p) => [p.font, 'cairo'],
  build(p, fonts) {
    const chars = letters(p.letters).slice(0, 12);
    if (!chars.length) throw new Error('اكتب حرفاً');
    const f = fonts[p.font];
    const S = p.size, T = p.thickness, R = p.relief;
    const tileColors = [p.color1, p.color2, p.color3, p.color4];

    // ——— المكعب ———
    if (p.mode === 'forms' && p.formsAs === 'cube') {
      const c = chars[0];
      const forms = NON_JOINING.has(c) ? [FORMS[0], FORMS[3], FORMS[0], FORMS[3]] : FORMS;
      const box = new THREE.BoxGeometry(S, S, S).toNonIndexed();
      box.translate(0, 0, S / 2);
      const letterGeos = [];
      // الأوجه الأربعة الجانبية: نرسم الحرف بالمستوى XY ونبثقه ونلفّه على الوجه
      forms.forEach((fm, i) => {
        const t = textBox(f, fm.make(c), { height: S * 0.55, maxWidth: S * 0.8, cx: 0, cy: 0 });
        const g = extrude(union(t.contours), R, 0);
        if (!g) return;
        g.rotateX(Math.PI / 2); // الوجه صار نحو -Y
        g.translate(0, -S / 2, S / 2);
        g.rotateZ((i * Math.PI) / 2);
        letterGeos.push(g);
      });
      // فوق: الحرف لحاله
      const top = textBox(f, c, { height: S * 0.55, maxWidth: S * 0.8, cx: 0, cy: 0 });
      const tg = extrude(union(top.contours), R, S);
      if (tg) letterGeos.push(tg);
      return [
        { name: 'المكعب', color: p.color1, geometry: box },
        { name: 'الحرف', color: p.letterColor, geometry: merge(letterGeos) },
      ];
    }

    // ——— البلاطات ———
    const tiles = []; // { text, label, haraka }
    for (const c of chars) {
      if (p.mode === 'harakat') {
        const hs = p.haraka === 'all' ? Object.keys(HARAKAT) : p.haraka === 'none' ? [null] : [p.haraka];
        for (const h of hs) tiles.push({ text: c, haraka: h });
      } else if (p.mode === 'forms') {
        const forms = NON_JOINING.has(c) ? [FORMS[0], FORMS[3]] : FORMS;
        for (const fm of forms) tiles.push({ text: fm.make(c), label: p.labels ? fm.label : '' });
      } else tiles.push({ text: c });
    }
    if (tiles.length > 36) throw new Error('بلاطات كثيرة جداً في طبعة واحدة — خفّف الحروف');

    const outline = outlineShape(p.shape, S, S);
    const cols = Math.ceil(Math.sqrt(tiles.length));
    const gap = p.mode === 'dots' ? 16 : 5;
    const byColor = tileColors.map(() => []);
    const letterG = [], harakaG = [], dotG = [];
    tiles.forEach((tl, i) => {
      const dx = ((i % cols) - (cols - 1) / 2) * (S + gap);
      const dy = -(Math.floor(i / cols) - (Math.ceil(tiles.length / cols) - 1) / 2) * (S + gap);
      const out = move(outline, dx, dy);
      const hasLabel = !!tl.label;
      const lh = hasLabel ? S * 0.11 : 0;
      const cy = dy + (hasLabel ? lh * 0.8 : 0);
      const box = { h: S * (tl.haraka ? 0.5 : hasLabel ? 0.5 : 0.6), w: S * 0.72 };
      // الحرف مع الحركة، والحرف لحاله بنفس الإحداثيات (من HarfBuzz) — الفرق = الحركة
      const fullRaw = union(shapeText(f, tl.text + (tl.haraka ? HARAKAT[tl.haraka] : ''), 100).contours);
      const rb = bounds2(fullRaw);
      if (!rb.w) return;
      const k = Math.min((box.h * (tl.haraka ? 1.45 : 1)) / rb.h, box.w / rb.w);
      const place = (cs) => cs.map((c) => c.map(([x, y]) => [dx + (x - rb.cx) * k, cy + (y - rb.cy) * k]));
      let shape = place(fullRaw);
      let mark = [];
      if (tl.haraka) {
        const bareRaw = union(shapeText(f, tl.text, 100).contours);
        const body = place(bareRaw);
        mark = difference(shape, offset(body, 0.25)).filter((c) => area([c]) > 0.4);
        shape = body;
      }
      const inner = offset(out, -1.2);
      shape = difference(shape, difference(out, inner));
      if (hasLabel) {
        const lt = textBox(fonts.cairo, tl.label, { height: lh, maxWidth: S * 0.8, cx: dx, cy: dy - S / 2 + S * 0.13 });
        letterG.push(extrude(union(lt.contours), R * 0.6, T));
      }
      let pocket = [];
      if (p.magnet) pocket = circle(dx, dy, p.magnetD / 2 + 0.15, 48);
      let holes = [];
      if (p.mode === 'dots') {
        const sp = splitDots(shape);
        shape = sp.body;
        // جورة لكل نقطة بالبلاطة، والنقطة قطعة منفصلة بجنب البلاطات
        const depth = Math.min(2, T - 1.6);
        holes = union(...sp.dots.map((d) => offset(d, p.dotTol)));
        sp.dots.forEach((d, j) => {
          const g = extrude(d, depth + R, 0);
          if (!g) return;
          const db = bounds2(d);
          g.translate(dx + S / 2 + gap / 2 - db.cx, dy + (j - (sp.dots.length - 1) / 2) * Math.max(7, db.h + 3) - db.cy, 0);
          dotG.push(g);
        });
        if (holes.length) byColor[i % 4].push(extrude(difference(out, holes), depth, T - depth));
      }
      const zTop = p.mode === 'dots' && holes.length ? T - Math.min(2, T - 1.6) : T;
      const zb = pocket.length ? Math.min(p.magnetH + 0.2, zTop - 1) : 0;
      if (zb) byColor[i % 4].push(extrude(difference(out, pocket), zb, 0));
      byColor[i % 4].push(extrude(out, zTop - zb, zb));
      if (shape.length) letterG.push(extrude(shape, R, T));
      if (mark.length) harakaG.push(extrude(mark, R, T));
    });
    const parts = tileColors.map((color, k) => ({ name: `بلاطات ${k + 1}`, color, geometry: merge(byColor[k]) }));
    parts.push({ name: 'الحروف', color: p.letterColor, geometry: merge(letterG) });
    parts.push({ name: 'الحركات', color: p.harakaColor, geometry: merge(harakaG) });
    parts.push({ name: 'النقاط', color: p.harakaColor, geometry: merge(dotG) });
    return parts.filter((x) => x.geometry);
  },
};
