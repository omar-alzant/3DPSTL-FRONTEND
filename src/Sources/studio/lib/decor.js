// زخارف مرسومة بالكود (تصميم خاص بـ 3DSTL): فراشة، وردة جورية، فيونكة، غصن، زهرة، قلب، نجمة لامعة.
// كل زخرفة ترجع طبقات بحسب اللون: { key: contours } ومرسومة حول (0,0) بأكبر بُعد ≈ s.
// وفيها أداة توزيع تلقائي للزخارف على سطح شكل (حرف، لوحة) بدون ما تتداخل مع بعض أو مع الكتابة.
import { union, difference, intersection, offset, circle, roundRect, bounds2 } from './geo.js';

const TAU = Math.PI * 2;

// ——— أدوات رسم ———
const rotPts = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
export const transform = (cs, { x = 0, y = 0, a = 0, k = 1, flip = false } = {}) =>
  cs.map((c) => {
    let pts = c.map(([px, py]) => [(flip ? -px : px) * k, py * k]);
    if (flip) pts = pts.reverse();
    return rotPts(pts, a).map(([px, py]) => [px + x, py + y]);
  });
const mirror = (cs) => transform(cs, { flip: true });

export function ellipse(cx, cy, rx, ry, a = 0, n = 40) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    pts.push([rx * Math.cos(t), ry * Math.sin(t)]);
  }
  return union([rotPts(pts, a).map(([x, y]) => [x + cx, y + cy])]);
}
/** شريط سميك على طول خط منحني (بدون تقاطع ذاتي) بطرفين مدوّرين */
export function band(pts, w) {
  if (pts.length < 2) return [];
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (w / 2), ny = (dx / len) * (w / 2);
    L.push([pts[i][0] + nx, pts[i][1] + ny]);
    R.push([pts[i][0] - nx, pts[i][1] - ny]);
  }
  const [s, e] = [pts[0], pts[pts.length - 1]];
  return union([[...L, ...R.reverse()]], circle(s[0], s[1], w / 2, 16), circle(e[0], e[1], w / 2, 16));
}
export const bar = (x1, y1, x2, y2, w) => band([[x1, y1], [x2, y2]], w);
/** ورقة شجر: قاعدتها عند (x,y) وطولها len باتجاه الزاوية a */
export function leaf(x, y, len, a, fat = 0.34) {
  const top = [], bot = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const wv = Math.sin(Math.PI * t) ** 0.85 * Math.pow(1 - t * 0.35, 1) * len * fat * 0.5;
    top.push([t * len, wv]);
    bot.push([t * len, -wv * 0.9]);
  }
  return union([rotPts([...top, ...bot.reverse().slice(1, -1)], a).map(([px, py]) => [px + x, py + y])]);
}
/** تحجيم وتوسيط حتى يصير أكبر بُعد = s */
function normalize(layers, s) {
  const all = Object.values(layers).flat();
  const b = bounds2(all);
  const k = s / (Math.max(b.w, b.h) || 1);
  const out = {};
  for (const [key, cs] of Object.entries(layers)) out[key] = cs.map((c) => c.map(([x, y]) => [(x - b.cx) * k, (y - b.cy) * k]));
  return out;
}

// ——— الزخارف ———
function butterfly() {
  const lw = 0.035;
  const up = ellipse(0.27, 0.15, 0.25, 0.18, 0.42);
  const low = ellipse(0.2, -0.16, 0.16, 0.13, -0.55);
  const wing = union(up, low, ellipse(0.06, 0, 0.07, 0.07));
  const hollow = offset(wing, -lw);
  const frame = difference(wing, hollow);
  const root = [0.04, 0.0];
  const veins = union(
    ...[[0.43, 0.33], [0.5, 0.12], [0.3, 0.02], [0.3, -0.25], [0.12, -0.27]].map(([x, y]) => bar(root[0], root[1], x, y, lw * 0.75)),
  );
  const spots = [];
  for (const t of [0.05, 0.35, 0.65, 0.95, 1.25]) {
    const px = 0.27 + Math.cos(t) * 0.19, py = 0.15 + Math.sin(t) * 0.13;
    spots.push(circle(px, py, 0.024, 16));
  }
  const right = union(frame, intersection(veins, wing), intersection(union(...spots), offset(hollow, -0.01)));
  const body = union(
    ellipse(0, -0.04, 0.032, 0.2), circle(0, 0.19, 0.042, 20),
    band([[0, 0.2], [0.04, 0.3], [0.11, 0.37]], 0.018), band([[0, 0.2], [-0.04, 0.3], [-0.11, 0.37]], 0.018),
    circle(0.11, 0.37, 0.026, 14), circle(-0.11, 0.37, 0.026, 14),
  );
  return { butterfly: union(right, mirror(right), body) };
}

function rose() {
  const blob = union(circle(0, 0, 0.34, 48), ...Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * TAU + 0.3;
    return circle(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.19, 32);
  }));
  const sp = [];
  for (let t = 0; t <= 5.2 * Math.PI; t += 0.12) {
    const r = 0.035 + (t / (5.2 * Math.PI)) * 0.3;
    sp.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  const flower = difference(blob, band(sp, 0.045));
  const leaves = union(leaf(-0.22, -0.3, 0.32, -Math.PI * 0.82), leaf(0.22, -0.3, 0.32, -Math.PI * 0.18));
  return { rose: flower, leaf: difference(leaves, offset(blob, 0.03)) };
}

function bow() {
  const loopR = ellipse(0.25, 0.04, 0.24, 0.17, 0.18);
  const loop = difference(loopR, offset(loopR, -0.06));
  const crease = intersection(bar(0.05, 0.03, 0.4, 0.1, 0.04), loopR);
  const tail = union([[[0.03, -0.03], [0.09, -0.06], [0.27, -0.4], [0.2, -0.36], [0.15, -0.44]]]);
  const half = union(loop, crease, tail);
  const knot = roundRect(0, 0.03, 0.14, 0.18, 0.05, 6);
  return { bow: union(difference(union(half, mirror(half)), offset(knot, 0.025)), knot) };
}

function vine() {
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const y = -0.5 + i / 60;
    pts.push([0.06 * Math.sin(y * Math.PI * 2.4), y]);
  }
  // لفّة صغيرة على الرأس
  const [tx, ty] = pts[pts.length - 1];
  for (let i = 1; i <= 14; i++) {
    const t = (i / 14) * Math.PI * 1.4;
    const r = 0.06 * (1 - i / 22);
    pts.push([tx - 0.06 + Math.cos(t) * r + 0.0, ty + Math.sin(t) * r]);
  }
  const parts = [band(pts, 0.03)];
  const at = (y) => [0.06 * Math.sin(y * Math.PI * 2.4), y];
  [-0.36, -0.2, -0.04, 0.12, 0.28].forEach((y, i) => {
    const [x, yy] = at(y);
    const side = i % 2 ? 1 : -1;
    parts.push(leaf(x, yy, 0.2, side > 0 ? 0.55 : Math.PI - 0.55, 0.4));
  });
  [-0.28, 0.04, 0.36].forEach((y, i) => {
    const [x, yy] = at(y);
    const side = i % 2 ? -1 : 1;
    parts.push(bar(x, yy, x + side * 0.09, yy - 0.02, 0.02), circle(x + side * 0.11, yy - 0.025, 0.04, 20));
  });
  return { leaf: union(...parts) };
}

function daisy() {
  const petals = union(...Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * TAU + Math.PI / 2;
    return ellipse(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.22, 0.12, a, 32);
  }));
  return { flower: union(difference(petals, circle(0, 0, 0.14, 32)), circle(0, 0, 0.095, 32)) };
}

function heart() {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const t = (i / 64) * TAU;
    pts.push([16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]);
  }
  return { rose: union([pts]) };
}

function sparkle() {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const t = (i / 64) * TAU;
    const c = Math.cos(t), s = Math.sin(t);
    pts.push([Math.sign(c) * Math.abs(c) ** 2.4, Math.sign(s) * Math.abs(s) ** 2.4]);
  }
  return { flower: union([pts]) };
}

const MAKERS = { butterfly, rose, bow, vine, daisy, heart, sparkle };
/** تسجيل زخارف إضافية (مثل أيقونات المهن) — fn ترجع طبقات { لون: contours } بأي مقياس */
export function registerDecor(kind, fn) {
  MAKERS[kind] = fn;
  delete cache[kind];
}
const cache = {};
/** الزخرفة بحجم s — ترجع طبقات { لون: contours } */
export function decoration(kind, s) {
  if (!cache[kind]) cache[kind] = normalize(MAKERS[kind](), 1);
  const out = {};
  for (const [k, cs] of Object.entries(cache[kind])) out[k] = transform(cs, { k: s });
  return out;
}

// ——— التوزيع التلقائي ———
/** خريطة خلايا (1 = فاضي ومسموح) بطريقة المسح الأفقي */
function rasterize(cs, b, res, grid, val) {
  const { nx, ny } = grid;
  const edges = [];
  for (const c of cs) for (let i = 0, j = c.length - 1; i < c.length; j = i++) edges.push([c[j], c[i]]);
  const by = bounds2(cs);
  const j0 = Math.max(0, Math.floor((by.minY - b.minY) / res)), j1 = Math.min(ny - 1, Math.ceil((by.maxY - b.minY) / res));
  for (let j = j0; j <= j1; j++) {
    const y = b.minY + (j + 0.5) * res;
    const xs = [];
    for (const [p, q] of edges) if ((p[1] > y) !== (q[1] > y)) xs.push(p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
    xs.sort((a, c) => a - c);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - b.minX) / res - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - b.minX) / res - 0.5));
      for (let i = i0; i <= i1; i++) grid.cells[j * nx + i] = val;
    }
  }
}

/** خلايا الشكل نسبةً لمركزه */
function footprint(cs, res) {
  const b = bounds2(cs);
  const box = { minX: b.minX - res, minY: b.minY - res };
  const nx = Math.ceil(b.w / res) + 3, ny = Math.ceil(b.h / res) + 3;
  const grid = { nx, ny, cells: new Uint8Array(nx * ny) };
  rasterize(cs, box, res, grid, 1);
  const list = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    if (grid.cells[j * nx + i]) list.push([Math.round((box.minX + (i + 0.5) * res) / res), Math.round((box.minY + (j + 0.5) * res) / res)]);
  return list;
}

function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * يوزّع الزخارف داخل المنطقة المسموحة free.
 * items: [{ kind, size, prefer(u, v, k) }]، والنتيجة طبقات { لون: contours } مدموجة.
 */
export function scatter(free, items, { seed = 1, gap = 1.2, res } = {}) {
  const b = bounds2(free);
  if (!b.w) return { layers: {}, placed: 0 };
  res = res || Math.max(0.4, Math.max(b.w, b.h) / 170);
  const nx = Math.ceil(b.w / res) + 1, ny = Math.ceil(b.h / res) + 1;
  const grid = { nx, ny, cells: new Uint8Array(nx * ny) };
  rasterize(free, b, res, grid, 1);
  const rand = rng(seed);
  const layers = {};
  const centers = [];
  const ox = Math.round(b.minX / res), oy = Math.round(b.minY / res);
  const ok = (fp, ci, cj) => {
    for (const [dx, dy] of fp) {
      const i = ci + dx - ox, j = cj + dy - oy;
      if (i < 0 || j < 0 || i >= nx || j >= ny || !grid.cells[j * nx + i]) return false;
    }
    return true;
  };
  const step = 2;
  const counts = {};
  let placed = 0;
  for (const it of items) {
    const k = (counts[it.kind] = (counts[it.kind] ?? -1) + 1);
    let best = null;
    for (const scale of [1, 0.82, 0.66]) {
      const s = it.size * scale;
      const angles = it.angles || [0];
      const jitterA = it.spin ? rand() * TAU : 0;
      for (const a0 of angles) {
        const a = a0 + jitterA;
        const flip = it.flip ? k % 2 === 1 : false;
        const deco = decoration(it.kind, s);
        const shape = union(...Object.values(deco).map((cs) => transform(cs, { a, flip })));
        const fp = footprint(offset(shape, gap), res);
        for (let j = 0; j < ny; j += step)
          for (let i = 0; i < nx; i += step) {
            if (!grid.cells[j * nx + i]) continue;
            const ci = i + ox, cj = j + oy;
            if (!ok(fp, ci, cj)) continue;
            const x = ci * res, y = cj * res;
            const u = (x - b.minX) / b.w, v = (y - b.minY) / b.h;
            let md = Math.max(b.w, b.h) * 0.6;
            for (const c of centers) md = Math.min(md, Math.hypot(c[0] - x, c[1] - y) - c[2]);
            const score = (it.prefer ? it.prefer(u, v, k) : 0) + (md / Math.max(b.w, b.h)) * 3 + rand() * 0.5 - Math.abs(a0) * 0.4;
            if (!best || score > best.score) best = { score, x, y, a, flip, s, deco, fp, ci, cj };
          }
      }
      if (best) break;
    }
    if (!best) continue;
    placed++;
    centers.push([best.x, best.y, best.s * 0.35]);
    for (const [dx, dy] of best.fp) {
      const i = best.ci + dx - ox, j = best.cj + dy - oy;
      if (i >= 0 && j >= 0 && i < nx && j < ny) grid.cells[j * nx + i] = 0;
    }
    for (const [key, cs] of Object.entries(best.deco))
      (layers[key] = layers[key] || []).push(...transform(cs, { x: best.x, y: best.y, a: best.a, flip: best.flip }));
  }
  for (const key of Object.keys(layers)) layers[key] = union(layers[key]);
  return { layers, placed };
}
