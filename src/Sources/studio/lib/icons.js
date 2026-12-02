// أيقونات عامة مرسومة بالكود (تصميم 3DSTL): أيقونات الروابط (كاميرا، محادثة، موقع…)
// وأيقونات المهن (طبي، أسنان، شيف، حلويات، قهوة، تجميل، حلاقة، سيارات، رياضة).
// ملاحظة: ما منرسم شعارات الشركات (إنستغرام، فيسبوك…)، منرسم أيقونات عامة ومنكتب اسم المنصة تحتها،
// والزبون فيه يرفع أيقونة بنفسه إذا حب.
import { union, difference, intersection, offset, circle, roundRect, bounds2 } from './geo.js';
import { ellipse, band, bar, leaf, registerDecor } from './decor.js';

const TAU = Math.PI * 2;
const ring = (cx, cy, r, w) => difference(circle(cx, cy, r, 48), circle(cx, cy, r - w, 48));
const stroke = (cs, w) => difference(cs, offset(cs, -w));
const arc = (cx, cy, r, a0, a1, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const poly = (pts) => union([pts]);
const star = (cx, cy, R, r, n = 5) =>
  poly(Array.from({ length: n * 2 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / n;
    const rr = i % 2 ? r : R;
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  }));
const heartPts = (cx, cy, s) => {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const t = (i / 64) * TAU;
    pts.push([cx + (16 * Math.sin(t) ** 3 * s) / 34, cy + ((13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s) / 34]);
  }
  return poly(pts);
};

/** سماعة تلفون */
function handset(k = 1, cx = 0, cy = 0) {
  // حرف C مدوّر 45° (الفتحة لفوق ويمين) مع سمّاعتين على الطرفين
  const R = (x, y) => rot(x, y, Math.PI / 4);
  const a0 = Math.PI * 0.62, a1 = Math.PI * 1.38;
  const pts = arc(0, 0, 0.38, a0, a1).map(([x, y]) => R(x, y));
  const pad = (a) => {
    const [x, y] = R(Math.cos(a) * 0.3, Math.sin(a) * 0.3);
    return ellipse(x, y, 0.19, 0.12, a + Math.PI / 4);
  };
  const shape = union(band(pts, 0.14), pad(a0 - 0.08), pad(a1 + 0.08));
  const b = bounds2(shape);
  return shape.map((c) => c.map(([x, y]) => [cx + (x - b.cx) * k, cy + (y - b.cy) * k]));
}

// ——— أيقونات الروابط (حجمها ~1، ممركزة) ———
export const LINK_ICONS = {
  camera: () => union(
    stroke(roundRect(0, -0.06, 1, 0.72, 0.18, 8), 0.09),
    ring(0, -0.06, 0.22, 0.09),
    roundRect(-0.22, 0.33, 0.3, 0.12, 0.05),
    circle(0.3, 0.14, 0.055, 16),
  ),
  people: () => union(
    circle(-0.14, 0.2, 0.17, 32),
    intersection(ellipse(-0.14, -0.38, 0.34, 0.34), roundRect(-0.14, -0.24, 0.8, 0.3)),
    difference(union(circle(0.24, 0.24, 0.13, 32), intersection(ellipse(0.26, -0.28, 0.26, 0.3), roundRect(0.26, -0.18, 0.6, 0.3))),
      offset(union(circle(-0.14, 0.2, 0.17, 32), ellipse(-0.14, -0.38, 0.34, 0.34)), 0.06)),
  ),
  chat: () => union(
    ring(0, 0.03, 0.46, 0.08),
    poly([[-0.34, -0.24], [-0.2, -0.36], [-0.44, -0.47]]),
    handset(0.5, 0.0, 0.03),
  ),
  phone: () => handset(1),
  note: () => union(
    ellipse(-0.14, -0.3, 0.17, 0.12, -0.4),
    bar(0.02, -0.28, 0.02, 0.42, 0.09),
    band([[0.02, 0.42], [0.12, 0.3], [0.28, 0.24], [0.33, 0.12]], 0.09),
  ),
  star: () => offset(offset(star(0, 0, 0.5, 0.21), -0.03), 0.03),
  globe: () => union(
    ring(0, 0, 0.47, 0.08),
    intersection(union(stroke(ellipse(0, 0, 0.21, 0.47), 0.07), bar(-0.5, 0, 0.5, 0, 0.07),
      bar(-0.5, 0.22, 0.5, 0.22, 0.06), bar(-0.5, -0.22, 0.5, -0.22, 0.06)), circle(0, 0, 0.44, 48)),
  ),
  pin: () => difference(union(circle(0, 0.12, 0.33, 48), poly([[-0.28, -0.02], [0.28, -0.02], [0, -0.5]])), circle(0, 0.12, 0.13, 32)),
  mail: () => union(
    stroke(roundRect(0, 0, 1, 0.7, 0.08), 0.08),
    band([[-0.44, 0.28], [0, -0.04], [0.44, 0.28]], 0.08),
  ),
  menu: () => union(
    bar(-0.2, -0.48, -0.2, 0.05, 0.1), roundRect(-0.2, 0.08, 0.3, 0.1, 0.04),
    ...[-0.32, -0.2, -0.08].map((x) => bar(x, 0.1, x, 0.45, 0.06)),
    bar(0.22, -0.48, 0.22, 0.1, 0.1), ellipse(0.25, 0.22, 0.09, 0.27),
  ),
  link: () => union(
    stroke(roundRect(0, 0, 0.62, 0.32, 0.16, 10), 0.09).map((c) => c.map(([x, y]) => rot45(x - 0.16, y))),
    stroke(roundRect(0, 0, 0.62, 0.32, 0.16, 10), 0.09).map((c) => c.map(([x, y]) => rot45(x + 0.16, y))),
  ),
  /** تلفون مع موجات — للـ NFC وعبارة «قرّب تلفونك» */
  tap: () => union(
    stroke(roundRect(-0.12, 0, 0.44, 0.84, 0.08), 0.08),
    roundRect(-0.12, -0.33, 0.12, 0.04, 0.02),
    band(arc(-0.12, 0, 0.36, -0.5, 0.5), 0.07),
    band(arc(-0.12, 0, 0.52, -0.45, 0.45), 0.07),
  ),
};
function rot45(x, y) {
  const a = Math.PI / 4;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** أيقونة رابط بحجم s ممركزة على (cx, cy) */
export function linkIcon(kind, s, cx = 0, cy = 0) {
  const cs = (LINK_ICONS[kind] || LINK_ICONS.link)();
  const b = bounds2(cs);
  const k = s / Math.max(b.w, b.h);
  return cs.map((c) => c.map(([x, y]) => [cx + (x - b.cx) * k, cy + (y - b.cy) * k]));
}

// ——— أيقونات المهن (زخارف تتوزّع على اللوحة) ———
const D = (cs) => ({ deco: cs });
const TRADE = {
  stethoscope: () => D(union(
    band([[-0.25, 0.45], [-0.3, 0.1], [-0.15, -0.12], [0, -0.16], [0.15, -0.12], [0.3, 0.1], [0.25, 0.45]], 0.07),
    circle(-0.25, 0.45, 0.06, 16), circle(0.25, 0.45, 0.06, 16),
    band([[0, -0.16], [0.02, -0.3], [0.12, -0.4], [0.28, -0.36], [0.33, -0.2]], 0.07),
    ring(0.33, -0.12, 0.11, 0.06),
  )),
  heartPulse: () => D(difference(heartPts(0, 0, 1), band([[-0.6, 0.02], [-0.15, 0.02], [-0.06, 0.18], [0.04, -0.16], [0.12, 0.02], [0.6, 0.02]], 0.07))),
  cross: () => D(union(roundRect(0, 0, 0.32, 1, 0.08), roundRect(0, 0, 1, 0.32, 0.08))),
  tooth: () => D(union(
    ellipse(-0.17, 0.24, 0.22, 0.2), ellipse(0.17, 0.24, 0.22, 0.2), roundRect(0, 0.12, 0.76, 0.26, 0.1),
    ellipse(-0.2, -0.12, 0.12, 0.34, -0.12), ellipse(0.2, -0.12, 0.12, 0.34, 0.12), roundRect(0, 0.0, 0.5, 0.2, 0.05),
  )),
  chefHat: () => D(union(
    circle(-0.25, 0.12, 0.22, 32), circle(0, 0.25, 0.26, 32), circle(0.25, 0.12, 0.22, 32),
    roundRect(0, -0.12, 0.5, 0.35, 0.04), difference(roundRect(0, -0.4, 0.54, 0.16, 0.04), roundRect(0, -0.4, 0.4, 0.04)),
  )),
  whisk: () => D(union(
    intersection(union(stroke(ellipse(0, 0.12, 0.1, 0.36), 0.05), stroke(ellipse(0, 0.12, 0.2, 0.36), 0.05), stroke(ellipse(0, 0.12, 0.3, 0.36), 0.05)),
      roundRect(0, 0.3, 1, 0.8)),
    bar(0, -0.05, 0, -0.5, 0.11),
  )),
  spoon: () => D(union(ellipse(0, 0.26, 0.16, 0.23), bar(0, 0.05, 0, -0.5, 0.08))),
  fork: () => D(union(
    roundRect(0, 0.08, 0.3, 0.12, 0.05), bar(0, 0.05, 0, -0.5, 0.08),
    ...[-0.12, -0.04, 0.04, 0.12].map((x) => bar(x, 0.1, x, 0.48, 0.045)),
  )),
  cupcake: () => D(union(
    difference(poly([[-0.3, -0.05], [0.3, -0.05], [0.22, -0.48], [-0.22, -0.48]]),
      ...[-0.12, 0, 0.12].map((x) => bar(x, -0.1, x * 0.75, -0.44, 0.04))),
    difference(union(circle(-0.22, 0.06, 0.15, 24), circle(0, 0.12, 0.2, 24), circle(0.22, 0.06, 0.15, 24), circle(0, 0.28, 0.15, 24)), roundRect(0, -0.1, 0.8, 0.12)),
    circle(0.05, 0.45, 0.07, 16),
  )),
  donut: () => D(difference(ring(0, 0, 0.48, 0.3),
    ...[[0.32, 0.1, 0.6], [-0.3, 0.16, -0.4], [0.05, 0.34, 0.1], [-0.12, -0.33, 1.1], [0.25, -0.26, -0.8]].map(([x, y, a]) =>
      bar(x - Math.cos(a) * 0.05, y - Math.sin(a) * 0.05, x + Math.cos(a) * 0.05, y + Math.sin(a) * 0.05, 0.035)))),
  coffeeCup: () => D(union(
    poly([[-0.32, 0.1], [0.26, 0.1], [0.2, -0.32], [-0.26, -0.32]]),
    ring(0.3, -0.07, 0.14, 0.06),
    roundRect(-0.03, -0.4, 0.8, 0.07, 0.035),
    band([[-0.12, 0.18], [-0.06, 0.28], [-0.12, 0.38], [-0.06, 0.48]], 0.05),
    band([[0.06, 0.18], [0.12, 0.28], [0.06, 0.38], [0.12, 0.48]], 0.05),
  )),
  bean: () => D(difference(ellipse(0, 0, 0.32, 0.46, 0.3), band([[-0.02, -0.4], [0.08, -0.12], [-0.08, 0.12], [0.02, 0.4]].map(([x, y]) => rot(x, y, 0.3)), 0.06))),
  scissors: () => D(union(
    ring(-0.2, -0.3, 0.15, 0.06), ring(0.2, -0.3, 0.15, 0.06),
    poly([[-0.14, -0.18], [-0.07, -0.2], [0.16, 0.48], [0.12, 0.5]]),
    poly([[0.14, -0.18], [0.07, -0.2], [-0.16, 0.48], [-0.12, 0.5]]),
    circle(0, 0, 0.04, 12),
  )),
  comb: () => D(union(roundRect(0, 0.3, 1, 0.16, 0.06), ...Array.from({ length: 9 }, (_, i) => roundRect(-0.42 + i * 0.105, 0.0, 0.05, 0.5, 0.02)))),
  lipstick: () => D(union(
    roundRect(0, -0.3, 0.34, 0.36, 0.04), roundRect(0, -0.05, 0.26, 0.16, 0.02),
    poly([[-0.1, 0.03], [0.1, 0.03], [0.1, 0.32], [-0.1, 0.46]]),
  )),
  wrench: () => D(union(
    bar(-0.25, -0.25, 0.22, 0.22, 0.14),
    difference(circle(0.3, 0.3, 0.18, 32), poly([[0.3, 0.3], [0.6, 0.42], [0.42, 0.6]]).map((c) => c), circle(0.38, 0.38, 0.08, 16)),
    difference(circle(-0.3, -0.3, 0.18, 32), circle(-0.3, -0.3, 0.08, 16)),
  )),
  gear: () => D(difference(poly(Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * TAU;
    const r = 0.38 + (Math.cos(t * 8) > 0.2 ? 0.1 : 0);
    return [Math.cos(t) * r, Math.sin(t) * r];
  })), circle(0, 0, 0.15, 32))),
  car: () => D(difference(union(
    roundRect(0, -0.05, 1, 0.3, 0.1),
    poly([[-0.28, 0.08], [0.25, 0.08], [0.14, 0.3], [-0.16, 0.3]]),
  ), circle(-0.27, -0.2, 0.14, 24), circle(0.27, -0.2, 0.14, 24), poly([[-0.12, 0.13], [-0.03, 0.13], [-0.03, 0.25], [-0.08, 0.25]]), poly([[0.03, 0.13], [0.17, 0.13], [0.1, 0.25], [0.03, 0.25]])),
  ),
  dumbbell: () => D(union(bar(-0.3, 0, 0.3, 0, 0.08), roundRect(-0.3, 0, 0.12, 0.6, 0.04), roundRect(0.3, 0, 0.12, 0.6, 0.04), roundRect(-0.43, 0, 0.1, 0.4, 0.03), roundRect(0.43, 0, 0.1, 0.4, 0.03))),
  leafy: () => D(union(bar(0, -0.5, 0, 0.1, 0.05), leaf(0, 0.05, 0.45, Math.PI / 2, 0.42), leaf(0, -0.15, 0.4, Math.PI * 0.2, 0.42), leaf(0, -0.3, 0.4, Math.PI * 0.8, 0.42))),
};
function rot(x, y, a) {
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}
for (const [k, fn] of Object.entries(TRADE)) registerDecor(k, fn);

/** زخارف كل مهنة */
export const TRADES = {
  none: [],
  general: ['sparkle', 'heart', 'daisy', 'leafy'],
  medical: ['stethoscope', 'heartPulse', 'cross', 'sparkle'],
  dental: ['tooth', 'sparkle', 'cross'],
  chef: ['chefHat', 'whisk', 'spoon', 'fork', 'sparkle'],
  sweets: ['cupcake', 'donut', 'heart', 'sparkle'],
  coffee: ['coffeeCup', 'bean', 'heart', 'sparkle'],
  beauty: ['lipstick', 'scissors', 'heart', 'sparkle', 'daisy'],
  barber: ['scissors', 'comb', 'sparkle'],
  cars: ['car', 'wrench', 'gear'],
  gym: ['dumbbell', 'heartPulse', 'sparkle'],
  kids: ['butterfly', 'daisy', 'heart', 'sparkle'],
};
