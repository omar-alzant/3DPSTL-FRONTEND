// توزيع الـLED داخل شكل (حرف أو شعار): يمشي الصف في وسط كل ضلع، ويصبح صفوفاً متوازية في الأماكن العريضة.
// النتيجة: مسارات للشريط، أو أماكن القطع واتجاهها، مع طول الشريط وعدد القطع.
import { offset, union, bounds2, circle, components, inside } from './geo.js';

/** شبكة نقاط: 1 = داخل الشكل */
function raster(shape, r) {
  const b = bounds2(shape);
  const x0 = b.minX - 2 * r, y0 = b.minY - 2 * r;
  const W = Math.ceil(b.w / r) + 5, H = Math.ceil(b.h / r) + 5;
  const m = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    const y = y0 + j * r + 1e-4;
    const xs = [];
    for (const c of shape)
      for (let i = 0, k = c.length - 1; i < c.length; k = i++) {
        const [xa, ya] = c[k], [xb, yb] = c[i];
        if ((ya > y) !== (yb > y)) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya));
      }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.max(0, Math.ceil((xs[i] - x0) / r)), e = Math.min(W - 1, Math.floor((xs[i + 1] - x0) / r));
      for (let x = a; x <= e; x++) m[j * W + x] = 1;
    }
  }
  return { m, W, H, x0, y0, r };
}

/** بُعد كل نقطة عن أقرب حافة (بالمم) — تحويل المسافة الدقيق على مرحلتين */
function distances({ m, W, H, r }) {
  const INF = 1e12;
  const f = new Float64Array(W * H);
  for (let i = 0; i < f.length; i++) f[i] = m[i] ? INF : 0;
  const n = Math.max(W, H);
  const v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n);
  const pass = (start, step, len) => {
    for (let q = 0; q < len; q++) g[q] = f[start + q * step];
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s;
      do { s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      f[start + q * step] = (q - v[k]) ** 2 + g[v[k]];
    }
  };
  for (let x = 0; x < W; x++) pass(x, W, H);
  for (let y = 0; y < H; y++) pass(y * W, 1, W);
  for (let i = 0; i < f.length; i++) f[i] = Math.sqrt(f[i]) * r;
  return f;
}

/** ترقيق الشكل إلى خطّ بعرض نقطة واحدة في وسطه (Zhang–Suen) */
function thin(m, W, H) {
  const s = Uint8Array.from(m);
  let live = [];
  for (let i = 0; i < s.length; i++) if (s[i]) live.push(i);
  for (let changed = true; changed;) {
    changed = false;
    for (const odd of [0, 1]) {
      const kill = [];
      for (const i of live) {
        const p2 = s[i + W], p3 = s[i + W + 1], p4 = s[i + 1], p5 = s[i - W + 1], p6 = s[i - W], p7 = s[i - W - 1], p8 = s[i - 1], p9 = s[i + W - 1];
        const n = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (n < 2 || n > 6) continue;
        const t = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
        if (t !== 1) continue;
        if (odd ? p2 * p4 * p8 || p2 * p6 * p8 : p2 * p4 * p6 || p4 * p6 * p8) continue;
        kill.push(i);
      }
      if (kill.length) {
        changed = true;
        for (const i of kill) s[i] = 0;
        live = live.filter((i) => s[i]);
      }
    }
  }
  return { s, live };
}

/** خطوط الوسط: من النقاط إلى مسارات، مع حذف الفروع القصيرة الذاهبة إلى الزوايا */
function centreLines(shape, keep) {
  const b = bounds2(shape);
  const r = Math.max(0.7, Math.max(b.w, b.h) / 420);
  const R = raster(shape, r);
  const { W, H } = R;
  const d = distances(R);
  const { s } = thin(R.m, W, H);
  const N8 = [1, W, -1, -W, W + 1, W - 1, -W + 1, -W - 1];
  const nb = (i) => {
    const out = [];
    for (let k = 0; k < 8; k++) {
      const j = i + N8[k];
      if (!s[j]) continue;
      // قطري مع وجود جار مستقيم مشترك = نفس الطريق، لا نعدّه مرتين
      if (k >= 4) {
        const dx = N8[k] === W + 1 || N8[k] === -W + 1 ? 1 : -1, dy = N8[k] - dx;
        if (s[i + dx] || s[i + dy]) continue;
      }
      out.push(j);
    }
    return out;
  };
  const trace = () => {
    const nodes = new Set(), paths = [];
    const all = [];
    for (let i = 0; i < s.length; i++) if (s[i]) { all.push(i); if (nb(i).length !== 2) nodes.add(i); }
    const seen = new Set();
    const used = new Set();
    for (const a of nodes) {
      used.add(a);
      for (const f of nb(a)) {
        if (seen.has(a * 9e6 + f)) continue;
        const path = [a, f];
        let prev = a, cur = f;
        while (!nodes.has(cur)) {
          used.add(cur);
          const nx = nb(cur).find((j) => j !== prev);
          if (nx === undefined) break;
          prev = cur; cur = nx; path.push(cur);
        }
        seen.add(a * 9e6 + f); seen.add(cur * 9e6 + prev);
        paths.push({ path, closed: false, leafA: nb(a).length <= 1, leafB: nb(cur).length <= 1 });
      }
    }
    // حلقات بلا تقاطعات (مثل حرف O)
    for (const a of all) {
      if (used.has(a)) continue;
      const path = [a];
      used.add(a);
      for (let cur = a; ;) { const nx = nb(cur).find((j) => !used.has(j)); if (nx === undefined) break; used.add(nx); path.push(nx); cur = nx; }
      paths.push({ path, closed: path.length > 8 });
    }
    const dots = [...nodes].filter((i) => nb(i).length === 0);
    return { paths, dots };
  };
  let t = trace();
  for (let round = 0; round < 4; round++) {
    let cut = false;
    for (const e of t.paths) {
      if (e.closed || e.leafA === e.leafB) continue;
      const p = e.leafA ? [...e.path].reverse() : e.path; // من التقاطع إلى الطرف
      if (p.length * r * 1.1 < d[p[0]] * 1.25) { for (const i of p.slice(1)) s[i] = 0; cut = true; }
    }
    if (!cut) break;
    // نُبقي الخط بعرض نقطة واحدة بعد الحذف
    const again = thin(s, W, H).s;
    s.set(again);
    t = trace();
  }
  const pt = (i) => [R.x0 + (i % W) * r, R.y0 + Math.floor(i / W) * r];
  const lines = [];
  const at = ([x, y]) => d[Math.round((y - R.y0) / r) * W + Math.round((x - R.x0) / r)] || 0;
  // نُكمل الصف باستقامته حتى قرب نهاية الضلع
  const extend = (pts) => {
    const n = pts.length;
    if (n < 3) return pts;
    const back = pts[Math.max(0, n - 1 - Math.round(8 / r))], end = pts[n - 1];
    const L = Math.hypot(end[0] - back[0], end[1] - back[1]);
    if (!L) return pts;
    const u = [(end[0] - back[0]) / L, (end[1] - back[1]) / L];
    const stop = at(end) * 0.6;
    const out = [...pts];
    for (let k = 1; k < 200; k++) {
      const q = [end[0] + u[0] * k, end[1] + u[1] * k];
      if (at(q) < stop || !keep(q, at(q))) break;
      out.push(q);
    }
    return out;
  };
  for (const { path: full, closed, leafA, leafB } of t.paths) {
    // طرف الضلع المربّع: الخط ينحرف نحو الزاوية، فنقصّ هذا الانحراف
    let path = full;
    if (!closed) {
      // نقارن بعرض الضلع قرب الطرف نفسه، لا بأعرض مكان في الحرف
      const cutEnd = (q) => {
        const reach = Math.min(q.length, Math.ceil((d[q[Math.floor(q.length / 2)]] * 2.5) / r));
        let top = 0;
        for (let k = 0; k < reach; k++) top = Math.max(top, d[q[k]]);
        const cap = Math.min(Math.floor(top / r), Math.floor(q.length / 3));
        let a = 0;
        while (a < cap && d[q[a]] < 0.85 * top) a++;
        return a;
      };
      const a = leafA ? cutEnd(path) : 0;
      const e = leafB ? cutEnd([...path].reverse()) : 0;
      path = path.slice(a, path.length - e);
    }
    // نقطع المسار حيث لا يلزم أو لا يتّسع
    let run = [];
    const runs = [];
    for (const i of path) { if (keep(pt(i), d[i])) run.push(pt(i)); else { if (run.length > 1) runs.push(run); run = []; } }
    const whole = run.length === path.length;
    if (run.length > 1 || (whole && run.length)) runs.push(run);
    for (const q of runs) {
      let pts = smooth(q, closed && whole, Math.round(4 / r));
      if (!closed) {
        if (leafB && q[q.length - 1] === run[run.length - 1]) pts = extend(pts);
        if (leafA && whole) pts = extend([...pts].reverse()).reverse();
      }
      lines.push({ pts, closed: closed && whole });
    }
  }
  const dots = t.dots.filter((i) => keep(pt(i), d[i])).map(pt);
  // شكل صغير بلا أي خط: نقطة في أوسع مكان
  if (!lines.length && !dots.length) {
    let best = 0;
    for (let i = 1; i < d.length; i++) if (d[i] > d[best]) best = i;
    if (keep(pt(best), d[best])) dots.push(pt(best));
  }
  return { lines, dots };
}

function smooth(p, closed, k) {
  if (p.length < 4 || k < 1) return p;
  const n = p.length;
  return p.map((q, i) => {
    const w = closed ? k : Math.min(k, i, n - 1 - i);
    let x = 0, y = 0;
    for (let j = -w; j <= w; j++) { const c = p[(i + j + n) % n]; x += c[0]; y += c[1]; }
    return [x / (2 * w + 1), y / (2 * w + 1)];
  });
}

export function lineLength(l) {
  let s = 0;
  const p = l.closed ? [...l.pts, l.pts[0]] : l.pts;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return s;
}

/** صفوف الإضاءة: need = أقل بُعد عن الجدار ليتّسع الـLED، gap = المسافة بين الصفوف */
export function ledRows(shape, need, gap) {
  const lines = [], dots = [];
  const walk = (S, first, level) => {
    // الأماكن العريضة: صف محاذٍ للجدار، ثم نُكمل إلى الداخل
    const wide = components(offset(offset(S, -(first + 0.3 * gap)), 0.3 * gap))
      .filter((c) => { const b = bounds2(c); return Math.max(b.w, b.h) >= gap; }) // تقاطع ضلعين ليس مكاناً عريضاً
      .flat();
    for (const c of wide) if (c.length > 2) lines.push({ pts: c, closed: true });
    const minD = level ? 0.6 * gap : need;
    const mid = centreLines(S, (p, d) => d >= minD && !inside(wide, p));
    lines.push(...mid.lines);
    dots.push(...mid.dots);
    if (wide.length && level < 12) for (const c of components(wide)) walk(c, gap, level + 1);
  };
  for (const c of components(shape)) walk(c, Math.max(need, gap / 2), 0);
  return { lines: lines.filter((l) => lineLength(l) > 3), dots };
}

/** نوزّع قطعاً على الصفوف بمسافة step → [{ x, y, a }] ؛ fits(x, y, a) يتأكد أن القطعة لا تصطدم بشيء */
export function placePieces({ lines, dots }, step, fits) {
  const out = [];
  const near = (x, y) => out.some((o) => Math.hypot(o.x - x, o.y - y) < step * 0.62);
  const put = (x, y, a) => {
    if (near(x, y)) return;
    const turn = [0, 1, 2, 3].map((k) => a + (k * Math.PI) / 4).find((t) => fits(x, y, t));
    if (turn !== undefined) out.push({ x, y, a: turn });
  };
  for (const l of [...lines].sort((p, q) => lineLength(q) - lineLength(p))) {
    const len = lineLength(l);
    const n = Math.max(1, Math.round(len / step));
    const p = l.closed ? [...l.pts, l.pts[0]] : l.pts;
    let k = 0, done = 0;
    for (let i = 1; i < p.length && k < n; i++) {
      const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1];
      const s = Math.hypot(dx, dy);
      if (!s) continue;
      for (let at; k < n && (at = ((k + 0.5) * len) / n) <= done + s + 1e-6; k++) {
        const t = (at - done) / s;
        put(p[i - 1][0] + dx * t, p[i - 1][1] + dy * t, Math.atan2(dy, dx));
      }
      done += s;
    }
  }
  for (const [x, y] of dots) put(x, y, 0);
  return out;
}

/** تبسيط المسار (نحذف النقاط التي على خط واحد) */
function simplify(p, eps = 0.25) {
  if (p.length < 3) return p;
  let m = 0, at = 0;
  const [a, b] = [p[0], p[p.length - 1]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let i = 1; i < p.length - 1; i++) {
    const d = L ? Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / L : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]);
    if (d > m) { m = d; at = i; }
  }
  return m <= eps ? [a, b] : [...simplify(p.slice(0, at + 1), eps).slice(0, -1), ...simplify(p.slice(at), eps)];
}

/** شكل الشريط على طول الصفوف بعرض w */
export function stripShape(lines, w) {
  const sets = [];
  for (const l of lines) {
    const p = simplify(l.closed ? [...l.pts, l.pts[0]] : l.pts);
    for (let i = 1; i < p.length; i++) {
      const [x1, y1] = p[i - 1], [x2, y2] = p[i];
      const L = Math.hypot(x2 - x1, y2 - y1);
      if (L < 1e-3) continue;
      const nx = (-(y2 - y1) / L) * (w / 2), ny = ((x2 - x1) / L) * (w / 2);
      sets.push([[[x1 - nx, y1 - ny], [x2 - nx, y2 - ny], [x2 + nx, y2 + ny], [x1 + nx, y1 + ny]]]);
      if (i < p.length - 1 || l.closed) sets.push(circle(x2, y2, w / 2, 16));
    }
  }
  return sets.length ? union(...sets) : [];
}
