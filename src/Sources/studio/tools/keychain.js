/* eslint-disable import/no-anonymous-default-export, no-unused-vars */
import { shapeText } from '../lib/fonts.js';
import { union, difference, offset, circle, bounds2, extrude } from '../lib/geo.js';
import { fitAround, shapePic, NAME_OUTLINE_PIC } from '../lib/outlines.js';

const mirrorX = (cs) => cs.map((c) => [...c].reverse().map(([x, y]) => [-x, y]));

/** نقطة الحافة الأبعد في اتجاه معيّن (لوضع حلقة الميدالية ملاصقة للشكل) */
function edgePoint(contours, side) {
  let best = null;
  for (const c of contours)
    for (const p of c) {
      const v = side === 'right' ? p[0] : side === 'left' ? -p[0] : p[1];
      if (!best || v > best.v) best = { v, p };
    }
  return best ? best.p : [0, 0];
}

export function nameWithRing(f, p) {
  const glyphs = union(shapeText(f, p.text, p.size, { spacing: p.spacing }).contours);
  let outline;
  const kind = p.shape || 'outline';
  if (kind === 'outline' || !glyphs.length) outline = offset(glyphs, p.border);
  else {
    // شكل جاهز حول الاسم: نحسب أصغر شكل يحتوي صندوق النص مع الهامش
    const b = bounds2(glyphs);
    const fitShape = fitAround(kind, b.w, b.h, p.border);
    let cs = fitShape.contours;
    if (kind === 'tag' && p.ring === 'right') cs = mirrorX(cs); // رأس التاغ جهة الحلقة
    outline = cs.map((c) => c.map(([x, y]) => [x + b.cx, y + b.cy - fitShape.dy]));
  }
  let base = outline;
  let hole = null;
  if (p.ring !== 'none' && outline.length) {
    const [ex, ey] = edgePoint(outline, p.ring);
    const R = p.ringOuter;
    const inset = R * 0.55;
    const [cx, cy] =
      p.ring === 'right' ? [ex + R - inset, ey] : p.ring === 'left' ? [ex - R + inset, ey] : [ex, ey + R - inset];
    base = union(outline, circle(cx, cy, R));
    hole = circle(cx, cy, p.ringHole);
    base = difference(base, hole);
  }
  return { glyphs, base, hole };
}

export function buildRaisedOrInlay({ glyphs, base }, p) {
  const parts = [];
  if (p.mode === 'inlay') {
    const inlay = Math.min(p.textHeight, p.thickness - 0.6);
    parts.push({ name: 'القاعدة', color: p.baseColor, geometry: extrude(base, p.thickness - inlay, 0) });
    parts.push({ name: 'القاعدة (الطبقة العليا)', color: p.baseColor, geometry: extrude(difference(base, glyphs), inlay, p.thickness - inlay) });
    parts.push({ name: 'النص', color: p.textColor, geometry: extrude(glyphs, inlay, p.thickness - inlay) });
  } else {
    parts.push({ name: 'القاعدة', color: p.baseColor, geometry: extrude(base, p.thickness, 0) });
    parts.push({ name: 'النص', color: p.textColor, geometry: extrude(glyphs, p.textHeight, p.thickness) });
  }
  return parts.filter((x) => x.geometry);
}

export default {
  id: 'name-keychain',
  name: 'ميدالية باسم',
  description: 'اكتب الاسم واختر الخط والألوان، وتحصل على ميدالية جاهزة للطباعة بلونين.',
  category: 'ميداليات',
  params: [
    { key: 'text', label: 'الاسم', type: 'text', default: 'عبدالله', group: 'النص' },
    { key: 'font', label: 'الخط', type: 'font', default: 'lalezar', group: 'النص' },
    { key: 'size', label: 'حجم الخط', type: 'number', min: 8, max: 40, step: 0.5, unit: 'مم', default: 16, group: 'النص' },
    { key: 'spacing', label: 'تباعد الحروف', type: 'number', min: -2, max: 4, step: 0.1, unit: 'مم', default: 0, group: 'النص' },
    { key: 'mode', label: 'شكل النص', type: 'select', default: 'raised', group: 'النص',
      options: [{ value: 'raised', label: 'بارز' }, { value: 'inlay', label: 'مدمج (مسطّح بلونين)' }] },
    { key: 'shape', label: 'شكل الميدالية', type: 'select', pictures: true, default: 'outline', group: 'القاعدة',
      options: [
        { value: 'outline', label: 'على شكل الاسم', image: NAME_OUTLINE_PIC }, { value: 'rect', label: 'مستطيل', image: shapePic('rect', 2.6) }, { value: 'pill', label: 'كبسولة', image: shapePic('pill', 2.6) },
        { value: 'oval', label: 'بيضاوي', image: shapePic('oval', 2.6) }, { value: 'circle', label: 'دائرة', image: shapePic('circle', 2.6) }, { value: 'heart', label: 'قلب', image: shapePic('heart', 2.6) },
        { value: 'star', label: 'نجمة', image: shapePic('star', 2.6) }, { value: 'cloud', label: 'غيمة', image: shapePic('cloud', 2.6) }, { value: 'hexagon', label: 'مسدّس', image: shapePic('hexagon', 2.6) },
        { value: 'scallop', label: 'ختم مزركش', image: shapePic('scallop', 2.6) }, { value: 'shield', label: 'درع', image: shapePic('shield', 2.6) }, { value: 'bubble', label: 'فقاعة كلام', image: shapePic('bubble', 2.6) },
        { value: 'tag', label: 'تاغ', image: shapePic('tag', 2.6) }, { value: 'house', label: 'بيت', image: shapePic('house', 2.6) },
      ] },
    { key: 'border', label: 'سماكة الإطار', type: 'number', min: 1, max: 8, step: 0.1, unit: 'مم', default: 2.6, group: 'القاعدة' },
    { key: 'thickness', label: 'سماكة القاعدة', type: 'number', min: 1.5, max: 8, step: 0.1, unit: 'مم', default: 3, group: 'القاعدة' },
    { key: 'textHeight', label: 'ارتفاع النص', type: 'number', min: 0.4, max: 4, step: 0.1, unit: 'مم', default: 1.4, group: 'القاعدة' },
    { key: 'ring', label: 'مكان الحلقة', type: 'select', default: 'right', group: 'الحلقة',
      options: [{ value: 'right', label: 'يمين' }, { value: 'left', label: 'يسار' }, { value: 'top', label: 'أعلى' }, { value: 'none', label: 'بدون' }] },
    { key: 'ringOuter', label: 'نصف قطر الحلقة', type: 'number', min: 3, max: 8, step: 0.1, unit: 'مم', default: 4.6, group: 'الحلقة' },
    { key: 'ringHole', label: 'نصف قطر الثقب', type: 'number', min: 1, max: 5, step: 0.1, unit: 'مم', default: 2.2, group: 'الحلقة' },
    { key: 'baseColor', label: 'لون القاعدة', type: 'color', default: '#9aa7b8', group: 'الألوان' },
    { key: 'textColor', label: 'لون النص', type: 'color', default: '#6a4cff', group: 'الألوان' },
  ],
  fonts: (p) => [p.font],
  build(p, fonts) {
    const shapes = nameWithRing(fonts[p.font], p);
    return buildRaisedOrInlay(shapes, p);
  },
};
