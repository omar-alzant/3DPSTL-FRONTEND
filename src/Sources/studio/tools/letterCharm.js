/* eslint-disable import/no-anonymous-default-export */
// ميدالية / مغناطيس / دبوس بحرف عربي كبير (مثل «ض» لغة الضاد)، وكلمة تحته، وعلى ضهرها كتابة (اسم الطالب أو المناسبة).
// وضع «لكل الصف»: بتكتب أسماء الطلاب وبتطلع لكل طالب قطعة بأول حرف من اسمه، واسمه على الضهر.
// الكتابة مدموجة بالسطح (مسطّحة بلونين) من الجهتين، فبتنطبع بلا دعامات.
import { textBox } from '../lib/fonts.js';
import { union, difference, offset, circle, roundRect, bounds2, extrude, merge } from '../lib/geo.js';
import { outlineShape, shapePic } from '../lib/outlines.js';

const mirror = (cs) => cs.map((c) => [...c].reverse().map(([x, y]) => [-x, y]));
const move = (cs, dx, dy) => cs.map((c) => c.map(([x, y]) => [x + dx, y + dy]));
/** أول حرف من الاسم (مع تجاهل «ال» التعريف والمسافات) */
export const firstLetter = (s) => {
  const t = String(s || '').trim().replace(/^ال(?=\S{2,})/, '');
  return Array.from(t)[0] || '';
};
const SHAPES = ['rect', 'circle', 'scallop', 'hexagon', 'shield', 'heart', 'cloud', 'arch'];
const LABELS = { rect: 'مربع', circle: 'دائرة', scallop: 'ختم مزركش', hexagon: 'مسدّس', shield: 'درع', heart: 'قلب', cloud: 'غيمة', arch: 'قوس' };

/** قطعة وحدة: يرجّع { outline, layers: [{name,color,shape,side}] } ممركزة على 0,0 */
function piece(p, fonts, letter, back1, back2) {
  const S = p.size;
  const sq = { circle: 1, scallop: 1, heart: 1, hexagon: 1 };
  const H = sq[p.shape] ? S : S * (p.shape === 'shield' || p.shape === 'arch' ? 1.15 : 1);
  let out = outlineShape(p.shape, S, H);
  const frame = Math.max(1.6, S * 0.06);
  const inner = offset(out, -frame);
  const ib = bounds2(inner);
  const front = [];
  // الحرف الكبير والكلمة تحته
  const hasCap = !!p.caption?.trim();
  const capH = hasCap ? ib.h * 0.13 : 0;
  const letterBox = { h: ib.h * (hasCap ? 0.6 : 0.72), w: ib.w * 0.78 };
  const lcy = ib.cy + (hasCap ? capH * 0.9 : 0);
  if (letter) {
    const t = textBox(fonts[p.letterFont], letter, { height: letterBox.h, maxWidth: letterBox.w, cx: ib.cx, cy: lcy });
    front.push({ key: 'letter', shape: union(t.contours) });
  }
  if (hasCap) {
    const t = textBox(fonts[p.textFont], p.caption.trim(), { height: capH, maxWidth: ib.w * 0.8, cx: ib.cx, cy: ib.minY + ib.h * 0.13 });
    front.push({ key: 'caption', shape: union(t.contours) });
  }
  // الإطار الملوّن على الوجه
  if (p.frame) front.push({ key: 'frame', shape: difference(out, offset(out, -frame * 0.6)) });

  // الضهر: سطرين مكتوبين بالمقلوب (بيتقروا صح من ورا)
  const back = [];
  const backOk = p.attach === 'ring' || p.attach === 'none';
  if (backOk && (back1 || back2)) {
    const lines = [back1, back2].filter(Boolean);
    const lh = Math.min(ib.h * 0.2, (ib.h * 0.6) / lines.length);
    lines.forEach((ln, i) => {
      const cy = ib.cy + ((lines.length - 1) / 2 - i) * lh * 1.35;
      const t = textBox(fonts[p.textFont], ln, { height: lh, maxWidth: ib.w * 0.84, cx: 0, cy });
      back.push(mirror(union(t.contours)));
    });
  }

  // التعليقة
  let hole = [];
  if (p.attach === 'ring') {
    const ob = bounds2(out);
    const R = Math.max(4.5, S * 0.1);
    const cy = ob.maxY + R * 0.45;
    out = union(out, circle(ob.cx, cy, R, 40));
    hole = circle(ob.cx, cy, Math.max(1.8, R * 0.45), 32);
    out = difference(out, hole);
  }
  return { out, front, back: union(...back) };
}

export default {
  id: 'letter-charm',
  name: 'ميدالية حرف عربي',
  description: 'ميدالية أو مغناطيس أو دبوس بحرف عربي كبير وكلمة تحته، وعلى ظهرها اسم الطالب. يمكنك كتابة أسماء الصف كلّه فتحصل على قطعة لكل طالب بأول حرف من اسمه — هدية جميلة ليوم اللغة العربية.',
  category: 'مدرسي',
  params: [
    { key: 'mode', label: 'ماذا تريد', type: 'select', default: 'one', group: 'النص',
      options: [{ value: 'one', label: 'قطعة واحدة' }, { value: 'class', label: 'لكل طلاب الصف' }] },
    { key: 'letter', label: 'الحرف أو الكلمة', type: 'text', default: 'ض', maxLength: 6, group: 'النص', show: (p) => p.mode !== 'class',
      help: 'حرف واحد يبدو أجمل، أو كلمة قصيرة مثل «اقرأ»' },
    { key: 'names', label: 'أسماء الطلاب', type: 'text', default: 'أحمد، ريم، يوسف، سارة', maxLength: 600, group: 'النص', show: (p) => p.mode === 'class',
      help: 'افصل بين الأسماء بفاصلة — يأخذ كل طالب أول حرف من اسمه، واسمه على الظهر (حتى 24 اسماً في الطبعة)' },
    { key: 'caption', label: 'كلمة تحت الحرف', type: 'text', default: 'لغة الضاد', maxLength: 20, group: 'النص', help: 'فارغ لإخفائها' },
    { key: 'back1', label: 'على الظهر (سطر 1)', type: 'text', default: 'يوم اللغة العربية', maxLength: 24, group: 'النص' },
    { key: 'back2', label: 'على الظهر (سطر 2)', type: 'text', default: '2026', maxLength: 24, group: 'النص', show: (p) => p.mode !== 'class',
      help: 'في وضع «لكل الصف» يُكتب هنا اسم الطالب' },
    { key: 'letterFont', label: 'خط الحرف', type: 'font', sample: ['letter'], default: 'ruqaa', group: 'النص' },
    { key: 'textFont', label: 'خط الكتابة', type: 'font', sample: ['caption'], default: 'cairo', group: 'النص' },

    { key: 'shape', label: 'الشكل', type: 'select', pictures: true, default: 'rect', group: 'الشكل',
      options: SHAPES.map((s) => ({ value: s, label: LABELS[s], image: shapePic(s, 1) })) },
    { key: 'size', label: 'الحجم', type: 'number', min: 25, max: 90, step: 1, unit: 'مم', default: 45, group: 'الشكل' },
    { key: 'thickness', label: 'السماكة', type: 'number', min: 2.4, max: 6, step: 0.2, unit: 'مم', default: 3.6, group: 'الشكل' },
    { key: 'frame', label: 'إطار ملوّن', type: 'checkbox', default: false, group: 'الشكل' },
    { key: 'attach', label: 'التعليقة', type: 'select', default: 'ring', group: 'الشكل',
      options: [{ value: 'ring', label: 'ميدالية (حلقة)' }, { value: 'magnet', label: 'مغناطيس للثلاجة' }, { value: 'pin', label: 'دبوس قميص' }, { value: 'none', label: 'بدون' }],
      help: 'مع المغناطيس والدبوس يكون في الظهر تجويف، فلا كتابة عليه' },
    { key: 'magnetD', label: 'قطر المغناطيس', type: 'number', min: 5, max: 20, step: 0.5, unit: 'مم', default: 10, group: 'الشكل', show: (p) => p.attach === 'magnet' },
    { key: 'magnetH', label: 'سماكة المغناطيس', type: 'number', min: 1, max: 4, step: 0.1, unit: 'مم', default: 2, group: 'الشكل', show: (p) => p.attach === 'magnet' },

    { key: 'baseColor', label: 'لون القطعة', type: 'color', default: '#1f6b52', group: 'الألوان' },
    { key: 'letterColor', label: 'لون الحرف', type: 'color', default: '#e9b949', group: 'الألوان' },
    { key: 'textColor', label: 'لون الكتابة', type: 'color', default: '#f6f1e4', group: 'الألوان' },
    { key: 'frameColor', label: 'لون الإطار', type: 'color', default: '#e9b949', group: 'الألوان', show: (p) => p.frame },
  ],
  fonts: (p) => [p.letterFont, p.textFont],
  build(p, fonts) {
    let list;
    if (p.mode === 'class') {
      const names = String(p.names || '').split(/[,،\n]+/).map((s) => s.trim()).filter(Boolean).slice(0, 24);
      if (!names.length) throw new Error('اكتب أسماء الطلاب');
      list = names.map((n) => ({ letter: firstLetter(n), b1: p.back1?.trim(), b2: n }));
    } else {
      if (!p.letter?.trim()) throw new Error('اكتب الحرف');
      list = [{ letter: p.letter.trim(), b1: p.back1?.trim(), b2: p.back2?.trim() }];
    }
    const T = p.thickness, inlay = Math.min(0.6, T / 4);
    const colorOf = { letter: p.letterColor, caption: p.textColor, frame: p.frameColor };
    const nameOf = { letter: 'الحرف', caption: 'الكلمة', frame: 'الإطار' };
    const acc = { base: [], top: [], bottom: [], back: [], letter: [], caption: [], frame: [] };
    const cols = Math.ceil(Math.sqrt(list.length));
    let cellW = 0, cellH = 0;
    const pieces = list.map((it) => piece(p, fonts, it.letter, it.b1, it.b2));
    for (const pc of pieces) {
      const b = bounds2(pc.out);
      cellW = Math.max(cellW, b.w + 5);
      cellH = Math.max(cellH, b.h + 5);
    }
    pieces.forEach((pc, i) => {
      const dx = ((i % cols) - (cols - 1) / 2) * cellW;
      const dy = -(Math.floor(i / cols) - (Math.ceil(list.length / cols) - 1) / 2) * cellH;
      const out = move(pc.out, dx, dy);
      // الجورة من ورا
      let pocket = [];
      const ob = bounds2(out);
      if (p.attach === 'magnet') pocket = circle(ob.cx, ob.cy, p.magnetD / 2 + 0.15, 48);
      if (p.attach === 'pin') pocket = roundRect(ob.cx, ob.cy + ob.h * 0.18, Math.min(ob.w * 0.7, 26), 5.5, 1);
      const front = pc.front.map((f) => ({ ...f, shape: difference(move(f.shape, dx, dy), offset(difference(out, offset(out, -0.8)), 0)) }));
      const frontAll = union(...front.map((f) => f.shape));
      const back = move(pc.back, dx, dy);
      const z1 = T - inlay;
      let zb = 0; // سماكة الطبقة السفلى
      if (pocket.length) {
        zb = Math.min(p.attach === 'magnet' ? p.magnetH + 0.2 : 1.4, z1 - 0.8);
        acc.bottom.push(extrude(difference(out, pocket), zb, 0));
      } else if (back.length) {
        zb = inlay;
        acc.bottom.push(extrude(difference(out, back), zb, 0));
        acc.back.push(extrude(back, zb, 0));
      }
      acc.base.push(extrude(out, z1 - zb, zb));
      acc.top.push(extrude(difference(out, frontAll), inlay, z1));
      for (const f of front) if (f.shape.length) acc[f.key].push(extrude(f.shape, inlay, z1));
    });
    const parts = [
      { name: 'القطعة', color: p.baseColor, geometry: merge([...acc.bottom, ...acc.base, ...acc.top]) },
      { name: 'كتابة الظهر', color: p.textColor, geometry: merge(acc.back) },
      ...['letter', 'caption', 'frame'].map((key) => ({ name: nameOf[key], color: colorOf[key], geometry: merge(acc[key]) })),
    ].filter((x) => x.geometry);
    return parts;
  },
};

