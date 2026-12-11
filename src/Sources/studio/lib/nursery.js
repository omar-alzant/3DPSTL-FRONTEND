// أشكال غرفة الأطفال الإضافية (دبدوب، بالونات، حصان هزّاز…) — مرسومة بالكود (تصميم خاص بـ 3DSTL).
// كل شكل يرجع طبقات: base (جسم أبيض بارز) و top (تفاصيل ملوّنة فوق الجسم) و accent و gold (قطع ملوّنة مستقلة).
import { textBox } from './fonts.js';
import { union, difference, intersection, offset, circle, roundRect, bounds2 } from './geo.js';
import { outlineShape } from './outlines.js';

const sgn = (c) => {
  let a = 0;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += (c[j][0] + c[i][0]) * (c[j][1] - c[i][1]);
  return a;
};
const P = (pts) => union([sgn(pts) > 0 ? [...pts].reverse() : pts]);
const move = (cs, dx, dy) => cs.map((c) => c.map(([x, y]) => [x + dx, y + dy]));
const ring = (cs, w) => difference(cs, offset(cs, -w));
const soft = (cs, r) => offset(offset(offset(offset(cs, -r), r), r), -r);
function ellipse(cx, cy, rx, ry, a = 0, n = 40) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = rx * Math.cos(t), y = ry * Math.sin(t);
    pts.push([cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
  }
  return P(pts);
}
/** شريط سميك على طول خط منكسر بطرفين مدوّرين */
function band(pts, w) {
  const parts = [];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const nx = (-(y2 - y1) / len) * (w / 2), ny = ((x2 - x1) / len) * (w / 2);
    parts.push(P([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]]), circle(x2, y2, w / 2, 16));
  }
  parts.push(circle(pts[0][0], pts[0][1], w / 2, 16));
  return union(...parts);
}
const arc = (cx, cy, r, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const heart = (cx, cy, s) => move(outlineShape('heart', s * 1.08, s), cx, cy);

const MAKERS = {
  bear() {
    const base = union(circle(0, 22, 11, 48), circle(-9, 31, 4.6, 32), circle(9, 31, 4.6, 32), ellipse(0, 5, 12, 13),
      ellipse(-12, 9, 4, 7.5, -0.5), ellipse(12, 9, 4, 7.5, 0.5), circle(-7, -7, 5.6, 32), circle(7, -7, 5.6, 32));
    const top = union(circle(-9, 31, 2.4, 24), circle(9, 31, 2.4, 24), circle(-4.2, 24.5, 1.7, 20), circle(4.2, 24.5, 1.7, 20),
      ellipse(0, 19.5, 2.6, 1.9), heart(0, 4, 9), circle(-7, -7.6, 3, 24), circle(7, -7.6, 3, 24));
    return { base, top };
  },
  balloons() {
    const strings = band([[-8, 11], [-3, 2], [0, -10]], 1.1);
    const strings2 = union(band([[8, 13], [3, 2], [0, -10]], 1.1), band([[0, 18.5], [0, -10]], 1.1));
    return {
      base: union(strings, strings2),
      accent: union(ellipse(-8, 20, 7, 9), ellipse(8, 22, 7, 9), P([[-9.6, 11.8], [-6.4, 11.8], [-8, 10]]), P([[6.4, 13.8], [9.6, 13.8], [8, 12]])),
      gold: union(ellipse(0, 28, 7.5, 9.5), P([[-1.6, 19.2], [1.6, 19.2], [0, 17.5]])),
    };
  },
  horse() {
    const rocker = band(arc(0, 30, 36, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62), 3);
    const base = union(rocker, band([[-11, -3], [-9, 13]], 3.6), band([[11, -3], [9, 13]], 3.6), ellipse(0, 15, 13, 6),
      band([[9, 17], [15, 27]], 6.5), ellipse(17.5, 29, 6.5, 4.2, -0.35), P([[13.5, 32], [15.5, 37], [17, 32.5]]), band([[-12.5, 17], [-17, 13], [-18, 8]], 2.6));
    const top = union(ellipse(-1, 18, 5.2, 2.6), band([[13.2, 32.2], [10.6, 26.5], [8.2, 21]], 1.6), circle(18.4, 30.3, 1.1, 16));
    return { base, top };
  },
  stroller() {
    const basket = P([...arc(0, 10, 16, Math.PI, 2 * Math.PI, 32), [16, 10], [-16, 10]]);
    const hood = P([[-16, 10], ...arc(0, 10, 16, Math.PI, Math.PI / 2, 24), [0, 10]]);
    const base = union(basket, hood, band([[16, 10], [22, 21]], 2), circle(22, 21, 2.2, 16),
      band([[-4, 0], [-9, -6]], 1.8), band([[4, 0], [9, -6]], 1.8), ring(circle(-9, -6, 5, 32), 2), ring(circle(9, -6, 5, 32), 2), circle(-9, -6, 1.3, 12), circle(9, -6, 1.3, 12));
    const top = union(intersection(ring(circle(0, 10, 14.6, 48), 1.4), hood), band([[0, 11], [-10.2, 20.8]], 1.3), heart(5, 3, 6));
    return { base, top };
  },
  moon() {
    return { gold: union(difference(circle(0, 0, 14, 64), circle(6.5, 4, 12, 64)), move(outlineShape('star', 7, 6.7), 8.5, -6)) };
  },
  rainbow() {
    const a = (r) => band(arc(0, 0, r, Math.PI, 0, 32), 3.8);
    return {
      base: union(a(10.6), move(outlineShape('cloud', 13, 8), -16, 1), move(outlineShape('cloud', 13, 8), 16, 1)),
      accent: a(18.6),
      gold: a(14.6),
    };
  },
  pacifier() {
    const shield = ellipse(0, 0, 13, 8.5);
    return { base: union(shield, ring(circle(0, -11, 7, 40), 2.6), roundRect(0, -4.5, 3, 3)), top: union(circle(0, 0, 4.6, 32), ring(offset(shield, -1), 1)) };
  },
  blocks(f) {
    const sq = [[-7.5, 6], [7.5, 6], [0, 19.5]];
    const letters = ['ب', 'ت', 'أ'];
    const base = union(...sq.map(([x, y]) => roundRect(x, y, 13, 13, 1.6)));
    const top = [];
    sq.forEach(([x, y], i) => {
      top.push(ring(roundRect(x, y, 11, 11, 1), 0.9));
      if (f) top.push(textBox(f, letters[i], { height: 6.5, maxWidth: 7, cx: x, cy: y }).contours);
      else top.push(circle(x, y, 2.5, 20));
    });
    return { base, top: union(...top) };
  },
  bottle() {
    const body = roundRect(0, 0, 12, 22, 3);
    const base = union(body, roundRect(0, 12.5, 13.5, 4, 1.2), ellipse(0, 17.5, 3.4, 4), circle(0, 21, 1.6, 16));
    const top = union(...[-6, -2, 2, 6].map((y) => roundRect(-3, y, 4, 1, 0.5)), roundRect(0, 12.5, 11.5, 2, 0.8), heart(2.5, -4, 4));
    return { base, top };
  },
  bow() {
    const lobe = soft(P([[0, 0], [-15, 9], [-16.5, 0], [-15, -9]]), 1.6);
    return { accent: union(lobe, lobe.map((c) => c.map(([x, y]) => [-x, y]).reverse()), roundRect(0, 0, 6.5, 8.5, 2.2), band([[-2, -3], [-7, -14]], 3.6), band([[2, -3], [7, -14]], 3.6)) };
  },
};

export const NURSERY = [
  { value: 'bear', label: 'دبدوب', floor: true },
  { value: 'balloons', label: 'بالونات' },
  { value: 'horse', label: 'حصان هزّاز', floor: true },
  { value: 'stroller', label: 'عربة أطفال', floor: true },
  { value: 'moon', label: 'هلال ونجمة' },
  { value: 'rainbow', label: 'قوس قزح' },
  { value: 'pacifier', label: 'لهّاية' },
  { value: 'blocks', label: 'مكعّبات ألعاب', floor: true },
  { value: 'bottle', label: 'رضّاعة' },
  { value: 'bow', label: 'فيونكة' },
];

/** طبقات الشكل ممركزة على (0,0) بأكبر بُعد = 1 */
export function nurseryShape(kind, f) {
  const raw = MAKERS[kind](f);
  const all = Object.values(raw).flat();
  const b = bounds2(all);
  const k = 1 / (Math.max(b.w, b.h) || 1);
  const out = {};
  for (const [key, cs] of Object.entries(raw)) out[key] = cs.map((c) => c.map(([x, y]) => [(x - b.cx) * k, (y - b.cy) * k]));
  return out;
}

const COLORS = { base: '#ffffff', top: '#e0559a', accent: '#e0559a', gold: '#f3c33f' };
function pic(kind) {
  const L = nurseryShape(kind);
  const d = (cs) => cs.map((c) => 'M' + c.map(([x, y]) => `${(x * 84 + 50).toFixed(1)} ${(50 - y * 84).toFixed(1)}`).join('L') + 'Z').join('');
  const order = ['gold', 'accent', 'base', 'top'];
  const paths = order.filter((k) => L[k]?.length).map((k) =>
    `<path d="${d(L[k])}" fill="${COLORS[k]}" fill-rule="evenodd"${k === 'base' ? ' stroke="#c98aa6" stroke-width="1.2"' : ''}/>`).join('');
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="12" fill="#fbe1eb"/>${paths}</svg>`);
}
let pics = null;
export const nurseryOptions = () => {
  if (!pics) pics = NURSERY.map((o) => ({ value: o.value, label: o.label, image: pic(o.value) }));
  return pics;
};
