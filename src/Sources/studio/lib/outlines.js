// أشكال خارجية جاهزة (قلب، نجمة، غيمة، بيت، قوس…) تُستعمل للوحات والميداليات.
// كل شكل يُرسم ممركزاً على (0,0) ويملأ صندوقاً بعرض w وارتفاع h.
import { union, difference as differenceSafe, offset, roundRect, inside, bounds2 } from './geo.js';

const TAU = Math.PI * 2;

/** تحجيم مجموعة نقاط لتملأ صندوقاً w×h ممركزاً على الأصل */
function fit(pts, w, h) {
  const b = bounds2([pts]);
  const kx = w / (b.w || 1), ky = h / (b.h || 1);
  return pts.map(([x, y]) => [(x - b.cx) * kx, (y - b.cy) * ky]);
}
/** تدوير الزوايا الحادة (المحدّبة والمقعّرة) بنصف قطر r */
const soften = (cs, r) => (r > 0 ? offset(offset(offset(offset(cs, -r), r), r), -r) : cs);

function polarShape(n, rFn) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    const r = rFn(t);
    pts.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  return pts;
}

const heartPts = () => {
  const pts = [];
  for (let i = 0; i < 96; i++) {
    const t = (i / 96) * TAU;
    pts.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]);
  }
  return pts;
};

const RAW = {
  rect: (w, h) => roundRect(0, 0, w, h, Math.min(w, h) * 0.12, 10),
  pill: (w, h) => roundRect(0, 0, w, h, Math.min(w, h) / 2, 16),
  oval: (w, h) => [fit(polarShape(96, () => 1), w, h)],
  circle: (w, h) => [fit(polarShape(96, () => 1), w, h)],
  heart: (w, h) => [fit(heartPts(), w, h)],
  star: (w, h) => {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 0.5 : 1;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return soften([fit(pts, w, h)], Math.min(w, h) * 0.035);
  },
  hexagon: (w, h) => [fit(polarShape(6, () => 1), w, h)],
  scallop: (w, h) => {
    const n = Math.max(12, Math.round((Math.PI * (w + h)) / 2 / Math.max(10, Math.min(w, h) * 0.13)));
    return [fit(polarShape(220, (t) => 1 + 0.045 * Math.abs(Math.cos((t * n) / 2)) * 2 - 0.045), w, h)];
  },
  cloud: (w, h) => {
    // جسم مستطيل مدوّر وعليه فقاعات من فوق ومن الجانبين
    const bw = w * 0.82, bh = h * 0.62;
    const parts = [roundRect(0, -h * 0.1, bw, bh, bh * 0.45, 12)];
    const bubbles = [
      [-0.3, 0.12, 0.24], [0.02, 0.22, 0.3], [0.3, 0.1, 0.22],
      [-0.42, -0.12, 0.17], [0.42, -0.14, 0.17],
    ];
    for (const [x, y, r] of bubbles) parts.push([fit(polarShape(48, () => 1), r * 2 * h * 0.95, r * 2 * h * 0.95).map(([a, b]) => [a + x * w, b + y * h])]);
    const u = union(...parts);
    return [fit(u[0], w, h)];
  },
  arch: (w, h) => {
    // قوس: الجزء العلوي نصف دائرة/بيضاوي والجزء السفلي مستقيم
    const ry = Math.min(w / 2, h * 0.7);
    const pts = [[-w / 2, -h / 2], [w / 2, -h / 2]];
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI;
      pts.push([(w / 2) * Math.cos(t), h / 2 - ry + ry * Math.sin(t)]);
    }
    return soften([pts], Math.min(w, h) * 0.04);
  },
  house: (w, h) => {
    const roof = Math.min(w * 0.42, h * 0.38);
    const ov = w * 0.04; // بروز طرف السقف
    const bodyW = w - 2 * ov;
    const yE = h / 2 - roof;
    const pts = [
      [-bodyW / 2, -h / 2], [bodyW / 2, -h / 2], [bodyW / 2, yE - roof * 0.12], [w / 2, yE - roof * 0.12],
      [0, h / 2], [-w / 2, yE - roof * 0.12], [-bodyW / 2, yE - roof * 0.12],
    ];
    return soften([pts], Math.min(w, h) * 0.035);
  },
  shield: (w, h) => {
    const pts = [[-w / 2, h / 2], [w / 2, h / 2]];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40; // من الجانب الأيمن نزولاً إلى الرأس
      const y = h / 2 - h * 0.35 - t * h * 0.65;
      const x = (w / 2) * Math.cos((t * Math.PI) / 2) ** 0.9;
      pts.push([x, y]);
    }
    for (let i = 39; i >= 0; i--) {
      const t = i / 40;
      const y = h / 2 - h * 0.35 - t * h * 0.65;
      pts.push([-(w / 2) * Math.cos((t * Math.PI) / 2) ** 0.9, y]);
    }
    return soften([pts], Math.min(w, h) * 0.04);
  },
  bubble: (w, h) => {
    // فقاعة كلام: جسم مدوّر وذيل صغير تحت
    const bh = h * 0.8;
    const body = roundRect(0, h / 2 - bh / 2, w, bh, Math.min(w, bh) * 0.3, 14);
    const yb = h / 2 - bh;
    const tail = [[[-w * 0.3, yb + 2], [-w * 0.08, yb + 2], [-w * 0.34, -h / 2]]];
    return soften(union(body, tail), Math.min(w, h) * 0.03);
  },
  /** نجمة ثمانية (مربّعين فوق بعض) — متل الفانوس/الزخرفة الإسلامية */
  octastar: (w, h) => {
    const sq = (a) => [0, 1, 2, 3].map((i) => [Math.cos(a + (i * Math.PI) / 2), Math.sin(a + (i * Math.PI) / 2)]);
    const u = union([sq(Math.PI / 4)], [sq(0)]);
    return soften([fit(u[0], w, h)], Math.min(w, h) * 0.018);
  },
  tag: (w, h) => {
    // بطاقة (تاغ): مستطيل بطرف مدبّب من الشمال
    const c = Math.min(h * 0.5, w * 0.3);
    const pts = [[-w / 2 + c, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2 + c, h / 2], [-w / 2, 0]];
    return soften([pts], Math.min(w, h) * 0.08);
  },
};

/** الأشكال ذات النسبة الثابتة (لا تُمطّ مع النص) */
export const FIXED_ASPECT = { octastar: 1, circle: 1, heart: 1.08, star: 1.05, hexagon: 1.15, scallop: 1, shield: 0.85, cloud: 1.6, house: 1 };
const OFF_CENTER = { heart: 1, star: 1, shield: 1, bubble: 1, house: 1 };

/** الشكل كقائمة كونتورات (مع توحيد الاتجاه) */
export function outlineShape(kind, w, h) {
  const fn = RAW[kind] || RAW.rect;
  return union(fn(w, h));
}

/** هل المستطيل (cx,cy,w,h) بكامله داخل الشكل؟ — نفحص نقاطاً على أضلاعه */
function rectInside(cs, cx, cy, w, h, n = 14) {
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = cx - w / 2 + w * t, y = cy - h / 2 + h * t;
    if (!inside(cs, [x, cy - h / 2]) || !inside(cs, [x, cy + h / 2]) || !inside(cs, [cx - w / 2, y]) || !inside(cs, [cx + w / 2, y])) return false;
  }
  return true;
}

/** أكبر مستطيل (قريب من النسبة المطلوبة) يتسع داخل الشكل — مكان آمن للكتابة */
export function safeRect(cs, aspect) {
  const b = bounds2(cs);
  let best = { w: 0, h: 0, cx: b.cx, cy: b.cy };
  for (const k of [0.75, 0.9, 1, 1.15, 1.35]) {
    const a = aspect * k;
    for (let d = -0.24; d <= 0.241; d += 0.06) {
      const cy = b.cy + d * b.h;
      let lo = 0, hi = Math.min(b.w / a, b.h) * 1.01;
      for (let it = 0; it < 14; it++) {
        const mid = (lo + hi) / 2;
        if (rectInside(cs, b.cx, cy, mid * a, mid)) lo = mid; else hi = mid;
      }
      if (lo * lo * a > best.w * best.h) best = { w: lo * a, h: lo, cx: b.cx, cy };
    }
  }
  return best;
}

/** أصغر شكل من نوع kind يحتوي مستطيلاً tw×th بهامش pad حوله */
export function fitAround(kind, tw, th, pad) {
  const fixed = FIXED_ASPECT[kind];
  const a = fixed || (tw + 2 * pad) / (th + 2 * pad);
  // نبحث عن مقياس s للصندوق (s*a × s)، ومع إزاحة عمودية للنص إن لزم
  let best = null;
  const ds = OFF_CENTER[kind] ? [0, 0.08, -0.08, 0.16, -0.16] : [0];
  for (const d of ds) {
    let lo = 0.1, hi = (Math.max(tw / a, th) + 2 * pad) * 4;
    if (best) hi = Math.min(hi, best.s);
    for (let it = 0; it < 13; it++) {
      const s = (lo + hi) / 2;
      const cs = offset(outlineShape(kind, s * a, s), -pad);
      if (cs.length && rectInside(cs, 0, d * s, tw, th, 8)) hi = s; else lo = s;
    }
    if (!best || hi < best.s) best = { s: hi, dy: d * hi };
  }
  return { contours: outlineShape(kind, best.s * a, best.s), dy: best.dy };
}

/** صورة صغيرة (SVG) للشكل — لأزرار اختيار الشكل */
export function shapePic(kind, aspect = 1.4) {
  const fixed = FIXED_ASPECT[kind] || (kind === 'circle' || kind === 'scallop' ? 1 : 0);
  const a = fixed || aspect;
  const w = a >= 1 ? 80 : 80 * a, h = a >= 1 ? 80 / a : 80;
  const cs = outlineShape(kind, w, h);
  const d = cs.map((c) => 'M' + c.map(([x, y]) => `${(50 + x).toFixed(1)} ${(50 - y).toFixed(1)}`).join('L') + 'Z').join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${d}" fill="#a796ff" stroke="#6a4dff" stroke-width="3" stroke-linejoin="round"/></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

/** صورة "على شكل الاسم": كتابة بحدّ عريض حولها */
export const NAME_OUTLINE_PIC = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="64" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="38" fill="#a796ff" stroke="#a796ff" stroke-width="14" stroke-linejoin="round">Abc</text><text x="50" y="64" text-anchor="middle" font-family="Arial Black,Arial" font-weight="900" font-size="38" fill="#6a4dff">Abc</text></svg>');

/** أصغر شكل من نوع kind يحتوي كل نقاط المحتوى (بعد توسيعه بـ pad) — أدق من صندوق المحتوى */
export function fitShapeAround(kind, contours, pad, { freeAspect = false } = {}) {
  const grown = offset(contours, pad);
  const b = bounds2(grown);
  let pts = grown.flat();
  if (pts.length > 700) pts = pts.filter((_, i) => i % Math.ceil(pts.length / 700) === 0);
  const round = kind === 'circle' || kind === 'scallop';
  const fixed = round ? 1 : freeAspect ? 0 : FIXED_ASPECT[kind] || 0;
  const base = b.w / b.h;
  const aspects = fixed ? [fixed] : [0.8, 0.9, 1, 1.12, 1.25, 1.4].map((k) => base * k);
  let best = null;
  for (const a of aspects)
    for (const d of [0, 0.06, -0.06, 0.12, -0.12]) {
      let lo = b.h * 0.5, hi = Math.max(b.w / a, b.h) * 3;
      if (best) hi = Math.min(hi, Math.sqrt(best.area / a));
      if (lo >= hi) continue;
      const okAt = (s) => {
        const cs = outlineShape(kind, s * a, s);
        const cy = b.cy + d * s;
        return pts.every(([x, y]) => inside(cs, [x - b.cx, y - cy]));
      };
      if (!okAt(hi)) continue;
      for (let it = 0; it < 14; it++) {
        const s = (lo + hi) / 2;
        if (okAt(s)) hi = s; else lo = s;
      }
      const area = hi * hi * a;
      if (!best || area < best.area) best = { area, s: hi, a, cy: b.cy + d * hi };
    }
  if (!best) return offset(contours, pad);
  return outlineShape(kind, best.s * best.a, best.s).map((c) => c.map(([x, y]) => [x + b.cx, y + best.cy]));
}

/**
 * زخرفة النجمة الثمانية لقطر D ممركزة على (cx, cy): خطّين داخل المربّعين، ودائرة بالنص، وهلال اختياري.
 * ترجع { lines, inner } — inner = الدائرة الداخلية (مكان الكتابة).
 */
export function octastarDecor(D, cx = 0, cy = 0, { crescent = false, crescentY = 0, crescentS = 0 } = {}) {
  const lw = Math.max(1.2, D * 0.026);
  const gap = D * 0.028;
  const a = D / Math.SQRT2 / 2; // نص ضلع المربّع
  const sq = (rot) => [[0, 1, 2, 3].map((i) => {
    const t = rot + Math.PI / 4 + (i * Math.PI) / 2;
    return [cx + Math.cos(t) * a * Math.SQRT2, cy + Math.sin(t) * a * Math.SQRT2];
  })];
  const R = D * 0.405;
  const disc = (r) => [Array.from({ length: 96 }, (_, i) => [cx + Math.cos((i / 96) * Math.PI * 2) * r, cy + Math.sin((i / 96) * Math.PI * 2) * r])];
  const stroke = (cs) => {
    const o = offset(cs, -gap);
    return differenceSafe(o, offset(o, -lw));
  };
  let lines = union(stroke(sq(0)), stroke(sq(Math.PI / 4)));
  lines = differenceSafe(lines, disc(R - lw * 0.5));
  const ring = differenceSafe(disc(R), disc(R - lw));
  const parts = [lines, ring];
  if (crescent && crescentS > 0) {
    const c = crescentS / 2;
    parts.push(differenceSafe(
      [Array.from({ length: 48 }, (_, i) => [cx + Math.cos((i / 48) * Math.PI * 2) * c, crescentY + Math.sin((i / 48) * Math.PI * 2) * c])],
      [Array.from({ length: 48 }, (_, i) => [cx + c * 0.42 + Math.cos((i / 48) * Math.PI * 2) * c * 0.82, crescentY + c * 0.22 + Math.sin((i / 48) * Math.PI * 2) * c * 0.82])],
    ));
  }
  return { lines: union(...parts), inner: disc(R - lw - gap), R };
}
