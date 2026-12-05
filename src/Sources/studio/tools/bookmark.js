/* eslint-disable import/no-anonymous-default-export */
// فاصل كتاب رفيع (1.5 مم) بلونين: حكمة أو بيت شعر أو اسم، مع زخرفة صغيرة وثقب للخيط/الشرّابة.
// الكتابة مدموجة بالسطح فالفاصل بيضل مسطّح وما بيخرب الكتاب، وعلى الضهر اسم اختياري.
import { textBox } from '../lib/fonts.js';
import { union, difference, offset, circle, roundRect, extrude, merge } from '../lib/geo.js';
import { decoration } from '../lib/decor.js';
import '../lib/icons.js';

const mirror = (cs) => cs.map((c) => [...c].reverse().map(([x, y]) => [-x, y]));

function outlineOf(kind, W, H) {
  const r = Math.min(4, W * 0.12);
  const body = roundRect(0, 0, W, H, r, 8);
  if (kind === 'arch') return union(roundRect(0, -W / 4, W, H - W / 2, r, 8), circle(0, H / 2 - W / 2, W / 2, 64));
  if (kind === 'ribbon') return difference(roundRect(0, 0, W, H, r, 8), [[[-W * 0.3, -H / 2 - 1], [W * 0.3, -H / 2 - 1], [0, -H / 2 + W * 0.35]]]);
  if (kind === 'point') return union(roundRect(0, W * 0.25, W, H - W * 0.5, r, 8), [[[-W / 2, -H / 2 + W * 0.5 + r], [W / 2, -H / 2 + W * 0.5 + r], [0, -H / 2]]]);
  return body;
}

export default {
  id: 'bookmark',
  name: 'فاصل كتاب',
  description: 'فاصل كتاب رفيع بلونين عليه حكمة أو بيت شعر مثل «العلم نور»، مع زخرفة وثقب للشرّابة، واسم على الظهر. هدية جميلة للطلاب.',
  category: 'مدرسي',
  params: [
    { key: 'line1', label: 'السطر 1', type: 'text', default: 'العِلمُ', maxLength: 30, group: 'الكتابة' },
    { key: 'line2', label: 'السطر 2', type: 'text', default: 'نور', maxLength: 30, group: 'الكتابة' },
    { key: 'line3', label: 'السطر 3', type: 'text', default: '', maxLength: 30, group: 'الكتابة', help: 'فارغ لإخفائه' },
    { key: 'vertical', label: 'الكتابة بالطول', type: 'checkbox', default: false, group: 'الكتابة', help: 'يمتد السطر على طول الفاصل' },
    { key: 'font', label: 'الخط', type: 'font', sample: ['line1'], default: 'ruqaa', group: 'الكتابة' },
    { key: 'back', label: 'على الظهر', type: 'text', default: 'يوم اللغة العربية', maxLength: 30, group: 'الكتابة', help: 'اسم الطالب أو المناسبة — فارغ لإخفائه' },
    { key: 'backFont', label: 'خط الظهر', type: 'font', sample: ['back'], default: 'cairo', group: 'الكتابة', show: (p) => !!p.back },

    { key: 'deco', label: 'زخرفة', type: 'select', default: 'line', group: 'الزخرفة',
      options: [{ value: 'none', label: 'بدون' }, { value: 'line', label: 'خط تحت الكتابة' }, { value: 'sparkle', label: 'نجمة' }, { value: 'daisy', label: 'زهرة' },
        { value: 'leafy', label: 'غصن' }, { value: 'heart', label: 'قلب' }, { value: 'butterfly', label: 'فراشة' }] },
    { key: 'frame', label: 'إطار ملوّن', type: 'checkbox', default: false, group: 'الزخرفة' },

    { key: 'shape', label: 'الشكل', type: 'select', default: 'rect', group: 'المقاس',
      options: [{ value: 'rect', label: 'مستطيل' }, { value: 'arch', label: 'رأس مدوّر' }, { value: 'ribbon', label: 'شريطة (محفورة في الأسفل)' }, { value: 'point', label: 'رأس سهم في الأسفل' }] },
    { key: 'width', label: 'العرض', type: 'number', min: 25, max: 60, step: 1, unit: 'مم', default: 40, group: 'المقاس' },
    { key: 'height', label: 'الطول', type: 'number', min: 90, max: 200, step: 1, unit: 'مم', default: 140, group: 'المقاس' },
    { key: 'thickness', label: 'السماكة', type: 'number', min: 1, max: 3, step: 0.1, unit: 'مم', default: 1.5, group: 'المقاس' },
    { key: 'hole', label: 'ثقب للشرّابة', type: 'checkbox', default: true, group: 'المقاس' },

    { key: 'baseColor', label: 'لون الفاصل', type: 'color', default: '#8e3b46', group: 'الألوان' },
    { key: 'textColor', label: 'لون الكتابة', type: 'color', default: '#f6e7c8', group: 'الألوان' },
  ],
  fonts: (p) => [p.font, p.backFont],
  build(p, fonts) {
    const W = p.width, H = p.height, T = p.thickness;
    const inlay = Math.min(0.6, T / 2.5);
    let out = outlineOf(p.shape, W, H);
    const lines = [p.line1, p.line2, p.line3].map((s) => (s || '').trim()).filter(Boolean);
    if (!lines.length) throw new Error('اكتب الحكمة');
    const topSpace = p.hole ? W * 0.45 : 6;
    const areaTop = H / 2 - topSpace, areaBottom = -H / 2 + (p.shape === 'rect' || p.shape === 'arch' ? 8 : W * 0.5 + 4);
    const decoH = p.deco === 'none' ? 0 : p.deco === 'line' ? 6 : W * 0.4;
    const availH = areaTop - areaBottom - decoH;
    const f = fonts[p.font];
    const front = [];
    let textBottom;
    if (p.vertical) {
      // سطر وحد على الطول (مدوّر 90°): منحطّ السطور جنب بعض
      const lw = Math.min(W * 0.7 / lines.length, 22);
      lines.forEach((ln, i) => {
        const t = textBox(f, ln, { height: lw * 0.85, maxWidth: availH * 0.95, cx: 0, cy: 0 });
        const cx = ((lines.length - 1) / 2 - i) * lw * 1.05;
        const midY = (areaTop + areaBottom + decoH) / 2;
        front.push(t.contours.map((c) => c.map(([x, y]) => [cx - y, midY + x])));
      });
      textBottom = areaBottom + decoH;
    } else {
      const lh = Math.min(W * 0.55, availH / lines.length / 1.25);
      const block = lines.length * lh * 1.25 + decoH;
      // الكتابة بنص المساحة (مع ميلة بسيطة لفوق)
      let y = Math.min(areaTop, (areaTop + areaBottom) / 2 + block / 2 + availH * 0.08);
      for (const ln of lines) {
        const t = textBox(f, ln, { height: lh, maxWidth: W * 0.8, cx: 0, cy: y - lh / 2 });
        front.push(t.contours);
        y -= lh * 1.25;
      }
      textBottom = y + lh * 0.25;
    }
    // الزخرفة
    if (p.deco === 'line') {
      const yl = textBottom - 3;
      front.push(union(roundRect(0, yl, W * 0.5, 1, 0.5), circle(0, yl, 1.6, 20)));
    } else if (p.deco !== 'none') {
      const d = decoration(p.deco, decoH * 0.85);
      const yc = Math.max(areaBottom + decoH / 2, textBottom - decoH / 2 - 2);
      front.push(...Object.values(d).map((cs) => cs.map((c) => c.map(([x, y]) => [x, y + yc]))));
    }
    if (p.frame) front.push(difference(out, offset(out, -1.6)));
    let hole = [];
    if (p.hole) {
      hole = circle(0, H / 2 - (p.shape === 'arch' ? W / 2 : W * 0.22), Math.max(2, W * 0.07), 40);
      out = difference(out, hole);
      front.push(difference(circle(0, H / 2 - (p.shape === 'arch' ? W / 2 : W * 0.22), Math.max(2, W * 0.07) + 1.4, 40), hole));
    }
    const fr = difference(union(...front), offset(difference(out, offset(out, -0.6)), 0), hole);
    // الضهر
    let back = [];
    if (p.back?.trim()) {
      const t = textBox(fonts[p.backFont], p.back.trim(), { height: Math.min(W * 0.32, 10), maxWidth: H * 0.6, cx: 0, cy: 0 });
      // بالطول على الضهر، بالمقلوب حتى تنقرى صح
      back = mirror(t.contours.map((c) => c.map(([x, y]) => [-y, x])));
      back = difference(union(back), hole);
    }
    const geos = [];
    let zb = 0;
    if (back.length) {
      zb = inlay;
      geos.push(extrude(difference(out, back), zb, 0));
    }
    geos.push(extrude(out, T - inlay - zb, zb));
    geos.push(extrude(difference(out, fr), inlay, T - inlay));
    const textG = [extrude(fr, inlay, T - inlay)];
    if (back.length) textG.push(extrude(back, inlay, 0));
    return [
      { name: 'الفاصل', color: p.baseColor, geometry: merge(geos) },
      { name: 'الكتابة', color: p.textColor, geometry: merge(textG) },
    ].filter((x) => x.geometry);
  },
};
