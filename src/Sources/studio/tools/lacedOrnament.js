/* eslint-disable import/no-anonymous-default-export */
// تعليقة مفرّغة بنقشة: شكل (نجمة، قلب، هلال، دائرة…) بإطار، وجوّاته نقشة مفرّغة (خلية نحل، نقاط، معيّنات…)،
// وبالنص أيقونة (هلال، قلب، نجمة…) واسم أو كلمة متل «عيدية». بتنطبع مسطّحة، والأيقونة والكتابة بارزين بلون تاني.
import { textBox } from '../lib/fonts.js';
import { union, difference, intersection, offset, circle, roundRect, bounds2, extrude, inside } from '../lib/geo.js';
import { outlineShape, safeRect, shapePic } from '../lib/outlines.js';
import { decoration } from '../lib/decor.js';
import { holes } from './patternSign.js';

const move = (cs, dx, dy) => cs.map((c) => c.map(([x, y]) => [x + dx, y + dy]));
const scaleTo = (cs, s, cx, cy) => {
  const b = bounds2(cs);
  const k = s / (Math.max(b.w, b.h) || 1);
  return cs.map((c) => c.map(([x, y]) => [cx + (x - b.cx) * k, cy + (y - b.cy) * k]));
};
/** هلال: دائرة ناقص دائرة مزاحة */
const crescent = (r) => difference(circle(0, 0, r, 72), circle(r * 0.42, r * 0.22, r * 0.84, 72));
function star5(R, r) {
  return [Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r : R;
    return [Math.cos(a) * rr, Math.sin(a) * rr];
  })];
}

/** شكل التعليقة ممركز بعرض W */
function outline(kind, W) {
  if (kind === 'crescent') return circle(0, 0, W / 2, 120); // دائرة، والهلال مصمت جوّاها (شوف build)
  return outlineShape(kind, W, W);
}

/** الأيقونة (بحجم s) */
function icon(kind, s) {
  if (kind === 'crescent') return scaleTo(crescent(1), s, 0, 0);
  if (kind === 'moonStar') {
    const m = scaleTo(crescent(1), s, -s * 0.08, 0);
    const st = scaleTo(star5(1, 0.42), s * 0.36, s * 0.3, s * 0.12);
    return union(m, st);
  }
  if (kind === 'star') return scaleTo(offset(offset(star5(1, 0.42), -0.05), 0.05), s, 0, 0);
  const d = decoration(kind, s);
  return union(...Object.values(d));
}

const SHAPES = [['star', 'نجمة'], ['heart', 'قلب'], ['crescent', 'هلال'], ['circle', 'دائرة'], ['octastar', 'نجمة ثمانية'], ['scallop', 'ختم مزركش'], ['hexagon', 'مسدّس'], ['cloud', 'غيمة']];
const CRESCENT_PIC = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M62 12 A40 40 0 1 0 62 88 A33 33 0 1 1 62 12 Z" fill="#a796ff" stroke="#6a4dff" stroke-width="3" stroke-linejoin="round"/></svg>');
const SHAPE_PIC = (k) => (k === 'crescent' ? CRESCENT_PIC : shapePic(k, 1));

export default {
  id: 'laced-ornament',
  name: 'تعليقة مفرّغة بنقشة',
  description: 'تعليقة بشكل نجمة أو قلب أو هلال، مفرّغة بنقشة خلية النحل أو غيرها، وبالوسط أيقونة واسم أو كلمة مثل «عيدية». للأعياد ورمضان والهدايا، تُطبع مسطّحة بلونين.',
  category: 'هدايا',
  params: [
    { key: 'text', label: 'الكلمة أو الاسم', type: 'text', default: 'عيدية', maxLength: 16, group: 'الكتابة', help: 'فارغ = الأيقونة وحدها' },
    { key: 'font', label: 'الخط', type: 'font', sample: ['text'], default: 'tajawal', group: 'الكتابة' },
    { key: 'icon', label: 'الأيقونة', type: 'select', default: 'crescent', group: 'الكتابة',
      options: [{ value: 'none', label: 'دون' }, { value: 'crescent', label: 'هلال' }, { value: 'moonStar', label: 'هلال ونجمة' }, { value: 'heart', label: 'قلب' },
        { value: 'star', label: 'نجمة' }, { value: 'sparkle', label: 'نجمة لامعة' }, { value: 'butterfly', label: 'فراشة' }, { value: 'daisy', label: 'زهرة' }, { value: 'bow', label: 'فيونكة' }] },
    { key: 'iconSize', label: 'حجم الأيقونة', type: 'number', min: 10, max: 60, step: 1, unit: '%', default: 30, group: 'الكتابة', show: (p) => p.icon !== 'none' },
    { key: 'textSize', label: 'حجم الكتابة', type: 'number', min: 10, max: 50, step: 1, unit: '%', default: 26, group: 'الكتابة', show: (p) => !!p.text },
    { key: 'layout', label: 'الترتيب', type: 'select', default: 'stack', group: 'الكتابة', show: (p) => p.icon !== 'none' && !!p.text,
      options: [{ value: 'stack', label: 'الأيقونة فوق الكتابة' }, { value: 'side', label: 'جنباً إلى جنب' }] },

    { key: 'shape', label: 'الشكل', type: 'select', pictures: true, default: 'star', group: 'الشكل',
      options: SHAPES.map(([v, l]) => ({ value: v, label: l, image: SHAPE_PIC(v) })) },
    { key: 'size', label: 'العرض', type: 'number', min: 50, max: 180, step: 1, unit: 'مم', default: 95, group: 'الشكل' },
    { key: 'thickness', label: 'السماكة', type: 'number', min: 1.6, max: 6, step: 0.2, unit: 'مم', default: 3, group: 'الشكل' },
    { key: 'rim', label: 'عرض الإطار', type: 'number', min: 1.5, max: 8, step: 0.5, unit: 'مم', default: 3, group: 'الشكل' },
    { key: 'ring', label: 'حلقة التعليق', type: 'checkbox', default: true, group: 'الشكل' },

    { key: 'pattern', label: 'النقشة', type: 'select', default: 'hex', group: 'النقشة',
      options: [{ value: 'hex', label: 'خلية نحل' }, { value: 'dots', label: 'نقاط' }, { value: 'diamond', label: 'معيّنات' }, { value: 'grid', label: 'مربّعات' }, { value: 'lines', label: 'خطوط' }, { value: 'none', label: 'دون نقشة (مصمتة)' }] },
    { key: 'cell', label: 'حجم الخلية', type: 'number', min: 4, max: 20, step: 0.5, unit: 'مم', default: 8, group: 'النقشة', show: (p) => p.pattern !== 'none' },
    { key: 'bar', label: 'عرض خطوط النقشة', type: 'number', min: 1, max: 4, step: 0.1, unit: 'مم', default: 1.6, group: 'النقشة', show: (p) => p.pattern !== 'none' },
    { key: 'pad', label: 'هامش حول الكتابة', type: 'number', min: 0.5, max: 6, step: 0.5, unit: 'مم', default: 2, group: 'النقشة', show: (p) => p.pattern !== 'none',
      help: 'مساحة مصمتة حول الأيقونة والكتابة حتى تظهر واضحة' },

    { key: 'twoColor', label: 'الكتابة بلون ثانٍ (بارزة)', type: 'checkbox', default: true, group: 'الألوان' },
    { key: 'relief', label: 'بروز الكتابة', type: 'number', min: 0.4, max: 3, step: 0.2, unit: 'مم', default: 0.8, group: 'الألوان', show: (p) => p.twoColor },
    { key: 'baseColor', label: 'لون التعليقة', type: 'color', default: '#e63946', group: 'الألوان' },
    { key: 'textColor', label: 'لون الكتابة والأيقونة', type: 'color', default: '#ffffff', group: 'الألوان', show: (p) => p.twoColor },
  ],
  fonts: (p) => [p.font],
  build(p, fonts) {
    const W = p.size, T = p.thickness;
    let shape = outline(p.shape, W);
    if (!shape.length) throw new Error('تعذّر رسم الشكل');
    const inner = offset(shape, -p.rim);
    // شكل الهلال: دائرة بنقشة، والهلال نفسه مصمت على جنبها
    const solid = p.shape === 'crescent' ? intersection(difference(circle(0, 0, W / 2, 120), circle(W * 0.2, W * 0.1, W * 0.42, 120)), shape) : [];
    const box = safeRect(offset(solid.length ? difference(inner, solid) : inner, -1), 1.15);

    // المحتوى: أيقونة + كتابة
    const parts = [];
    const hasIcon = p.icon !== 'none', txt = (p.text || '').trim();
    const iconS = hasIcon ? (W * p.iconSize) / 100 : 0;
    const textH = txt ? (W * p.textSize) / 100 : 0;
    let content = [];
    if (p.layout === 'side' && hasIcon && txt) {
      const t = textBox(fonts[p.font], txt, { height: textH, maxWidth: box.w * 0.9 - iconS - 3, cx: 0, cy: box.cy });
      const total = t.w + 3 + iconS;
      const tx = -total / 2 + t.w / 2, ix = total / 2 - iconS / 2; // الأيقونة على اليمين (قبل الكلام بالعربي)
      content = union(move(t.contours, tx, 0), move(icon(p.icon, iconS), ix, box.cy));
    } else {
      const gap = hasIcon && txt ? W * 0.03 : 0;
      const total = iconS + gap + textH;
      let y = box.cy + total / 2;
      if (hasIcon) { content.push(...move(icon(p.icon, iconS), 0, y - iconS / 2)); y -= iconS + gap; }
      if (txt) content.push(...textBox(fonts[p.font], txt, { height: textH, maxWidth: box.w * 0.92, cx: 0, cy: y - textH / 2 }).contours);
      content = union(content);
    }
    content = difference(content, difference(shape, inner), solid); // ما يطلع فوق الإطار

    // النقشة
    let body;
    if (p.pattern === 'none') body = shape;
    else {
      const h = holes(p.pattern, bounds2(inner), p.cell, p.bar);
      let lattice = difference(inner, union(h));
      lattice = offset(offset(lattice, -0.25), 0.25); // نشيل الشظايا الرفيعة
      const backing = content.length ? offset(content, p.pad) : [];
      body = union(difference(shape, inner), lattice, backing, solid);
    }

    // حلقة التعليق فوق
    let hole = [];
    if (p.ring) {
      const b = bounds2(shape);
      // أعلى نقطة من الشكل على خط الوسط (بالقلب هي النقرة بين الطرفين)
      let yc = b.maxY;
      while (yc > b.cy && !inside(shape, [0, yc - 0.6])) yc -= 0.5;
      const R = Math.max(4, W * 0.055);
      const cy = Math.max(yc, b.maxY - R) + R * 0.45;
      const top = [0, cy];
      body = union(body, circle(0, cy, R, 40), roundRect(0, (yc - 1.5 + cy) / 2, R * 1.1, cy - yc + 1.5));
      hole = circle(top[0], top[1], Math.max(1.8, R * 0.48), 32);
      body = difference(body, hole);
    }

    if (p.twoColor && content.length) {
      const r = p.relief;
      parts.push({ name: 'التعليقة', color: p.baseColor, geometry: extrude(body, T, 0) });
      parts.push({ name: 'الكتابة والأيقونة', color: p.textColor, geometry: extrude(content, r, T) });
    } else {
      parts.push({ name: 'التعليقة', color: p.baseColor, geometry: extrude(union(body, content), T, 0) });
    }
    return parts.filter((x) => x.geometry);
  },
};
