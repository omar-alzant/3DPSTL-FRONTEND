/* eslint-disable import/no-anonymous-default-export */
// Picture frame maker: a frame in any size, for a photo, a 3D-printed picture or a canvas.
//   kit    (قطع تُركّب): straight bars with mitred ends, joined from the back with butterfly keys. Bars longer than
//                       the print bed are split and joined with the same keys, so the frame can be bigger than the bed.
//   one    (قطعة واحدة): the whole frame in one print (round, oval and arched frames are always like this)
//   sample (عيّنة): one small corner, to test the fit on a printer first
// Extras for photos: a back plate held by push-in tabs, and a stand leg that slides into the plate.
//
// Every bar is a cross-section swept along its length, in its own coordinates:
//   x = along the bar · u = across it (0 = edge of the picture, + = outwards) · z = 0 at the front face
import { THREE, clean, subtract, extrude, merge, union, difference, intersection, offset, circle, roundRect, bounds2 } from '../lib/geo.js';

const CLEAR = 0.5; // room around the picture
const TAB = { w: 10, t: 1.5, in: 4.2, out: 5.5 }; // push-in tab: width, thickness, length in the wall, over the plate
const LEAN = (12 * Math.PI) / 180; // how far the frame leans back on its stand
const STAND_ROOM = 6.4; // height of the stand socket on the back plate

const SIZES = {
  '10x15': [101.6, 152.4], '13x18': [127, 177.8], '15x20': [152.4, 203.2], '20x25': [203.2, 254], '20x30': [203.2, 304.8],
  a6: [105, 148], a5: [148, 210], a4: [210, 297], a3: [297, 420],
};
// face = how wide the frame is outside the picture, lip = how much it covers the picture, depth, front = thickness of the lip
const WIDTHS = {
  thin: { wall: 11, lip: 4, depth: 12, front: 3.4 },
  std: { wall: 15, lip: 5, depth: 14, front: 4.2 },
  thick: { wall: 24, lip: 6, depth: 18, front: 5 },
};

const CURVED = ['circle', 'oval', 'arch'];
const isPhoto = (p) => p.type === 'photo';
const isKit = (p) => p.parts !== 'one' && !CURVED.includes(p.shape);
const twoSizes = (p) => p.shape !== 'circle' && p.shape !== 'hexagon';
const canStand = (p) => isPhoto(p) && p.backer && p.shape !== 'circle' && p.shape !== 'oval' && p.parts !== 'sample';

// ── face designs: how deep the surface is cut at a point (0..1); s = along, u = across ──
const step = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;
const FACES = {
  smooth: null,
  wood: { ds: 1, f: (s, u, k) => {
    const bend = 1.3 * Math.sin(s * 0.045 + k * 2.1) + 0.6 * Math.sin(s * 0.11 + u * 0.25 + k);
    const line = mod(u + bend + k * 0.7, 2.6);
    const row = Math.floor((u + bend + k * 0.7) / 2.6);
    const gap = Math.sin(s * 0.07 + row * 2.4 + k) + 0.5 * Math.sin(s * 0.19 + row * 5.1); // lines come and go like real grain
    return step(0.65 - Math.abs(line - 1.3), 0, 0.3) * step(gap, -0.75, -0.45);
  } },
  lines: { ds: 6, f: (s, u) => step(0.7 - Math.abs(mod(u, 3) - 1.5), 0, 0.3) },
  waves: { ds: 0.8, f: (s, u) => step(0.75 - Math.abs(mod(u + 1.6 * Math.sin(s * 0.3), 3.6) - 1.8), 0, 0.3) },
  diamonds: { ds: 0.6, f: (s, u) => Math.max(step(0.7 - Math.abs(mod(s + u, 6) - 3), 0, 0.35), step(0.7 - Math.abs(mod(s - u, 6) - 3), 0, 0.35)) },
};
const CUT = 0.6; // depth of the face design

/** the cross-section: closed list of [u, z, isFace] */
function section(p, o) {
  const { wall: W, lip, depth: D, front } = o;
  const c = p.edge === 'bevel' ? Math.min(W * 0.35, front, 5) : 0.8; // 45° so it prints face down without supports
  const u0 = isPhoto(p) ? -lip : 0;
  const pts = [];
  const from = u0 + 0.8, to = W - c;
  const n = FACES[p.face] ? Math.max(2, Math.round((to - from) / 0.5)) : 1;
  for (let i = 0; i <= n; i++) pts.push([from + ((to - from) * i) / n, 0, true]);
  pts.push([W, c], [W, D]);
  if (isPhoto(p)) pts.push([0, D], [0, front], [-lip, front], [-lip, 0.8]);
  else pts.push([-o.ledge, D], [-o.ledge, D - o.base], [0, D - o.base], [0, 0.8]);
  return pts;
}

/** sweeps the cross-section through the stations; closed = a full ring, otherwise both ends are capped */
function sweep(sec, stations, closed, face, k = 0) {
  const n = sec.length;
  const rows = stations.map((st) => sec.map(([u, z, isFace]) => {
    const [x, y] = st.at(u);
    const h = face && isFace ? CUT * face.f(st.s(u), u, k) * step(st.edge(u), 0.6, 1.4) : 0;
    return [x, y, z + h];
  }));
  const v = [];
  const tri = (a, b, c) => v.push(...a, ...b, ...c);
  const m = rows.length;
  for (let j = 0; j < (closed ? m : m - 1); j++) {
    const A = rows[j], B = rows[(j + 1) % m];
    for (let i = 0; i < n; i++) {
      const q = (i + 1) % n;
      tri(A[i], B[i], B[q]);
      tri(A[i], B[q], A[q]);
    }
  }
  if (!closed) {
    const faces = THREE.ShapeUtils.triangulateShape(sec.map(([u, z]) => new THREE.Vector2(u, z)), []);
    const ccw = !THREE.ShapeUtils.isClockWise(sec.map(([u, z]) => new THREE.Vector2(u, z)));
    for (const [a, b, c0] of faces) {
      const [b1, c1] = ccw ? [b, c0] : [c0, b];
      tri(rows[0][a], rows[0][b1], rows[0][c1]);
      tri(rows[m - 1][a], rows[m - 1][c1], rows[m - 1][b1]);
    }
  }
  // outward faces: the signed volume must be positive
  let vol = 0;
  for (let i = 0; i < v.length; i += 9) {
    vol += v[i] * (v[i + 4] * v[i + 8] - v[i + 5] * v[i + 7]) - v[i + 1] * (v[i + 3] * v[i + 8] - v[i + 5] * v[i + 6]) + v[i + 2] * (v[i + 3] * v[i + 7] - v[i + 4] * v[i + 6]);
  }
  if (vol < 0) for (let i = 0; i < v.length; i += 9) for (let j = 0; j < 3; j++) { const t = v[i + 3 + j]; v[i + 3 + j] = v[i + 6 + j]; v[i + 6 + j] = t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return clean(g);
}

/** stations of a straight side: from (s0 − k0·u) to (s1 + k1·u); place() puts bar coordinates in the plane */
function straight(s0, s1, k0, k1, ds, place = (x, u) => [x, u]) {
  const n = Math.max(1, Math.ceil((s1 - s0) / ds));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const x = (u) => s0 - k0 * u + t * (s1 + k1 * u - s0 + k0 * u);
    return { at: (u) => place(x(u), u), s: x, edge: (u) => Math.min(x(u) - s0 + k0 * u, s1 + k1 * u - x(u)) };
  });
}

// ── the inside line of the frame (edge of the picture) ──
/** corners of a polygon frame, or null for round shapes */
function corners(shape, w, h) {
  if (shape === 'rect') return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  if (shape === 'hexagon') {
    const R = w / 2 / Math.cos(Math.PI / 6); // w = flat to flat, one flat side at the bottom
    return Array.from({ length: 6 }, (_, i) => { const a = -(2 * Math.PI) / 3 + (i * Math.PI) / 3; return [R * Math.cos(a), R * Math.sin(a)]; });
  }
  return null;
}

/** the picture's outline as a flat shape, grown by d */
function outline(shape, w, h, d) {
  const a = w / 2 + d, b = h / 2 + d;
  const poly = corners(shape, w + 2 * d, h + 2 * d);
  if (poly) return [poly];
  if (shape === 'arch') {
    const y = h / 2 - w / 2; // where the arc starts
    const pts = [[-a, -b], [a, -b]];
    for (let i = 0; i <= 64; i++) { const t = (i * Math.PI) / 64; pts.push([a * Math.cos(t), y + a * Math.sin(t)]); }
    return [pts];
  }
  return [Array.from({ length: 128 }, (_, i) => { const t = (i * Math.PI) / 64; return [a * Math.cos(t), b * Math.sin(t)]; })];
}

const sideOf = (a, b) => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const n = [d[1], -d[0]]; // outwards (the corners go counter-clockwise)
  return { L, d, n, place: (x, u) => [a[0] + d[0] * x + n[0] * u, a[1] + d[1] * x + n[1] * u] };
};

/** all the stations of a one-piece frame, and where its hooks and tabs go: { x, y, n } on the inside line */
function ringStations(shape, w, h, ds) {
  const st = [];
  const spots = [];
  const addSide = (a, b, k0, k1) => {
    const side = sideOf(a, b);
    st.push(...straight(0, side.L, k0, k1, ds, side.place).slice(0, -1)); // the next side starts where this one ends
    return side;
  };
  const poly = corners(shape, w, h);
  if (poly) {
    const k = shape === 'rect' ? 1 : Math.tan(Math.PI / 6);
    poly.forEach((a, i) => {
      const side = addSide(a, poly[(i + 1) % poly.length], k, k);
      spots.push({ side, L: side.L });
    });
    return { st, spots };
  }
  const arc = (cy, rx, ry, a0, a1) => {
    const n = Math.max(96, Math.ceil(((rx + ry) / 2) * (a1 - a0) / Math.min(ds, 1.5)));
    let s = 0;
    for (let i = 0; i < n; i++) {
      const t = a0 + ((a1 - a0) * i) / n;
      const q = [rx * Math.cos(t), cy + ry * Math.sin(t)];
      const l = Math.hypot(ry * Math.cos(t), rx * Math.sin(t));
      const nn = [(ry * Math.cos(t)) / l, (rx * Math.sin(t)) / l];
      const s0 = s;
      const total = ((rx + ry) / 2) * (a1 - a0);
      st.push({ at: (u) => [q[0] + nn[0] * u, q[1] + nn[1] * u], s: () => s0, edge: () => Math.min(s0, total - s0) });
      s += (l * (a1 - a0)) / n;
    }
  };
  const at = (cy, rx, ry, t) => {
    const l = Math.hypot(ry * Math.cos(t), rx * Math.sin(t));
    const n = [(ry * Math.cos(t)) / l, (rx * Math.sin(t)) / l];
    const d = [-n[1], n[0]];
    const o = [rx * Math.cos(t), cy + ry * Math.sin(t)];
    return { place: (x, u) => [o[0] + d[0] * x + n[0] * u, o[1] + d[1] * x + n[1] * u] };
  };
  if (shape === 'arch') {
    const y = h / 2 - w / 2;
    const bottom = addSide([-w / 2, -h / 2], [w / 2, -h / 2], 1, 1);
    const right = addSide([w / 2, -h / 2], [w / 2, y], 1, 0);
    arc(y, w / 2, w / 2, 0, Math.PI);
    const left = addSide([-w / 2, y], [-w / 2, -h / 2], 0, 1);
    const mid = (side) => ({ place: (x, u) => side.place(x + side.L / 2, u) });
    return { st, spots: [], hooks: [at(y, w / 2, w / 2, Math.PI / 2)], tabs: [mid(bottom), mid(right), mid(left), at(y, w / 2, w / 2, Math.PI / 4), at(y, w / 2, w / 2, (3 * Math.PI) / 4)] };
  }
  arc(0, w / 2, h / 2, -Math.PI / 2, (3 * Math.PI) / 2);
  return { st, spots: [], hooks: [at(0, w / 2, h / 2, Math.PI / 2)], tabs: [1, 3, 5, 7].map((i) => at(0, w / 2, h / 2, (i * Math.PI) / 4)) };
}

// ── cut-outs, in bar coordinates ──
const mapShape = (contours, place) => {
  const out = contours.map((c) => c.map(([x, u]) => place(x, u)));
  return out.map((c) => (c.reduce((s, [x, y], i) => { const [a, b] = c[(i + 1) % c.length]; return s + x * b - a * y; }, 0) < 0 ? c.slice().reverse() : c));
};
const here = (x, u) => [x, u];
const slab = (contours, z0, z1, place = here) => extrude(mapShape(contours, place), z1 - z0, z0);

/** nail hole: a round opening that narrows outwards, so the frame drops onto the nail and stays */
function nailHole(x, o, place) {
  const r = Math.min(3.4, o.wall * 0.26);
  const run = r;
  const c = o.wall / 2 - run / 2;
  const neck = r * 0.53;
  const D = o.depth;
  const slot = (q) => union(circle(x, c, q, 32), circle(x, c + run, q, 32), [[[x - q, c], [x + q, c], [x + q, c + run], [x - q, c + run]]]);
  return [
    slab(slot(r), D - 5, D - 2, place), // room for the nail's head
    slab(union(circle(x, c, r, 32), slot(neck)), D - 2.5, D + 1, place),
  ];
}
const tabSlot = (x, o, fit, place) => {
  const w = TAB.w / 2 + fit;
  return slab([[[x - w, -1], [x + w, -1], [x + w, TAB.in + 0.4], [x - w, TAB.in + 0.4]]], o.tabZ, o.tabZ + TAB.t + 0.25, place);
};

/** butterfly key across a joint; k = slope of the cut (1 = 45° corner, 0 = straight seam) */
function butterfly(k, wall) {
  const l = Math.hypot(k, 1);
  const sin = k / l, cos = 1 / l;
  const R = Math.min(15, (wall / 2 - 1.2) / (0.6 * sin + 0.4 * cos));
  const a = Math.min(9, 0.6 * R), b = Math.min(5, 0.4 * R), c = b * 0.45;
  return [[[-a, -b], [0, -c], [a, -b], [a, b], [0, c], [-a, b]]];
}
/** the key's place in a bar: end = +1 (far end) or −1 (near end) */
const keyAt = (end, s, k, wall) => {
  const l = Math.hypot(k, 1);
  const ax = [end / l, -k / l]; // across the joint
  const al = [(end * k) / l, 1 / l]; // along the joint
  const c = [s + (end * k * wall) / 2, wall / 2];
  return (x, y) => [c[0] + ax[0] * x + al[0] * y, c[1] + ax[1] * x + al[1] * y];
};

// where the nail holes and tabs go along a side cut in n pieces (never on a joint), as fractions of its length
const hookSpots = (n) => (n % 2 ? [0.5] : [0.5 - 0.5 / n, 0.5 + 0.5 / n]);
const tabSpots = (n, L) => {
  if (n === 1) return L < 60 ? [0.5] : [0.2, 0.8];
  const out = [];
  for (let i = 0; i < n; i++) out.push((i + 0.24) / n, (i + 0.76) / n);
  return out;
};

/** a side in the kit: its pieces, each lying along x */
function bars(L, k, n, p, o, sec, seed, short = 0) {
  const face = FACES[p.face];
  const ds = face ? Math.max(face.ds, L / 500) : Infinity;
  const total = L + 2 * k * o.wall;
  const cuts = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 0 : i === n ? L : (total * i) / n - k * o.wall));
  if (short) { cuts[1] = short; }
  const out = [];
  for (let i = 0; i < (short ? 1 : n); i++) {
    const s0 = cuts[i], s1 = cuts[i + 1];
    const k0 = i === 0 ? k : 0;
    const k1 = !short && i === n - 1 ? k : 0;
    let g = sweep(sec, straight(s0, s1, k0, k1, ds), false, face, seed + i * 3);
    const cut = [slab(butterfly(k0, o.wall), o.depth - o.keyT, o.depth + 1, keyAt(-1, s0, k0, o.wall))];
    if (!short) {
      cut.push(slab(butterfly(k1, o.wall), o.depth - o.keyT, o.depth + 1, keyAt(1, s1, k1, o.wall)));
      if (p.hooks) for (const f of hookSpots(n)) if (f * L > s0 && f * L < s1) cut.push(...nailHole(f * L, o));
      if (o.tabs) for (const f of tabSpots(n, L)) if (f * L > s0 && f * L < s1) cut.push(tabSlot(f * L, o, p.fit));
    } else if (o.tabs) cut.push(tabSlot(short * 0.62, o, p.fit));
    g = subtract(g, ...cut);
    out.push(g);
  }
  return out;
}

// ── extras ──
/** push-in tab: two springy legs with small bumps grip the slot in the frame */
function tabPiece() {
  const w = TAB.w / 2 - 0.05;
  const shape = [[-w, -TAB.out], [w, -TAB.out], [w, 0.6], [w + 0.3, 1.8], [w - 0.2, TAB.in], [2.4, TAB.in], [2.4, -2.6], [-2.4, -2.6], [-2.4, TAB.in], [-w + 0.2, TAB.in], [-w - 0.3, 1.8], [-w, 0.6]];
  return extrude([shape], TAB.t);
}

/** the back plate, in pieces when it's bigger than the bed; socket = y of the stand's socket (or null) */
function backPlate(shape, w, h, t, bed, fit, stand) {
  const plate = outline(shape, w, h, CLEAR - 0.35);
  const b = bounds2(plate);
  const cols = b.w > bed ? Math.max(3, Math.ceil(b.w / (bed - 12))) | 1 : 1; // odd, so the socket never sits on a joint
  const rows = Math.ceil(b.h / (bed - (b.h > bed ? 12 : 0)));
  const cw = b.w / cols, ch = b.h / rows;
  // the socket goes in the row a little below the middle
  const row = Math.min(rows - 1, Math.floor(rows / 2 - (rows % 2 ? 0 : 1)) + 0);
  const mid = rows === 1 ? -Math.min(h * 0.06, 12) : b.minY + (row + 0.5) * ch;
  const pieces = [];
  // joints: round tongues, like a puzzle
  const tongue = (x, y, dir, grow) => {
    const r = 6 + grow, nk = 3.4 + grow;
    return dir === 'x'
      ? union(circle(x + 7, y, r, 28), [[[x - 1, y - nk], [x + 7, y - nk], [x + 7, y + nk], [x - 1, y + nk]]])
      : union(circle(x, y + 7, r, 28), [[[x - nk, y - 1], [x + nk, y - 1], [x + nk, y + 7], [x - nk, y + 7]]]);
  };
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x0 = b.minX + i * cw, y0 = b.minY + j * ch;
    const e = 5;
    const cell = [[
      [i ? x0 : x0 - e, j ? y0 : y0 - e], [i < cols - 1 ? x0 + cw : x0 + cw + e, j ? y0 : y0 - e],
      [i < cols - 1 ? x0 + cw : x0 + cw + e, j < rows - 1 ? y0 + ch : y0 + ch + e], [i ? x0 : x0 - e, j < rows - 1 ? y0 + ch : y0 + ch + e],
    ]];
    let c = intersection(plate, cell);
    if (!c.length) continue;
    for (const f of [0.25, 0.75]) {
      if (i < cols - 1) c = union(c, tongue(x0 + cw, y0 + ch * f, 'x', 0));
      if (j < rows - 1) c = union(c, tongue(x0 + cw * f, y0 + ch, 'y', 0));
      if (i) c = difference(c, tongue(x0, y0 + ch * f, 'x', fit));
      if (j) c = difference(c, tongue(x0 + cw * f, y0, 'y', fit));
    }
    const solids = [extrude(c, t)];
    if (stand && i === (cols - 1) / 2 && j === (rows === 1 ? 0 : row)) {
      // a tunnel, open at the bottom and closed at the top: the leg slides up into it
      const y = mid - 15, iw = 6 + fit + 0.1, ow = iw + 2.4;
      const walls = difference(roundRect(0, y + 15, ow * 2, 30, 0), [[[-iw, y - 1], [iw, y - 1], [iw, y + 27.6], [-iw, y + 27.6]]]);
      solids.push(extrude(walls, STAND_ROOM - 1.4, t - 0.2), extrude(roundRect(0, y + 15, ow * 2, 30, 0), 1.6, t + STAND_ROOM - 1.8));
    }
    pieces.push(merge(solids));
  }
  return { pieces, socketY: mid - 15 };
}

/** the stand's leg, lying on its side: a tongue for the socket and a foot cut to the lean angle */
function leg(yt, back, H) {
  // here x = away from the back plate, y = up along the frame; the frame's lowest edge is at (back, −H/2)
  const reach = Math.min(130, Math.max(42, H * 0.36));
  const fy = (x) => -H / 2 + (x - back) * Math.tan(LEAN);
  const x1 = back + reach, x0 = x1 - 12;
  const top = STAND_ROOM - 2.0;
  const pts = [
    [0.25, yt + 27], [top - 0.6, yt + 27], [top, yt + 26], [top, yt - 0.6], [back + 7, yt - 0.6], [x1, fy(x1)], [x0, fy(x0)], [back + 1.5, yt - 15], [0.25, yt - 11],
  ];
  return extrude(union([pts.reverse()]), 12);
}

/** places the pieces on print beds: rows of similar height, a new bed when one is full */
function arrange(pieces, bed) {
  const gap = 5;
  const items = pieces.map((q) => {
    const g = q.geometry;
    g.computeBoundingBox();
    let s = g.boundingBox.getSize(new THREE.Vector3());
    if (s.y > s.x && s.y <= bed) { g.rotateZ(Math.PI / 2); g.computeBoundingBox(); s = g.boundingBox.getSize(new THREE.Vector3()); }
    return { q, w: s.x, d: s.y };
  }).sort((a, b) => b.d - a.d || b.w - a.w);
  const beds = [];
  for (const it of items) {
    let spot = null;
    for (let n = 0; n < beds.length && !spot; n++) {
      const row = beds[n].rows.find((r) => it.d <= r.d && r.x + it.w <= bed);
      if (row) spot = { n, row };
      else if (beds[n].y + it.d <= bed) { const r = { y: beds[n].y, d: it.d, x: 0 }; beds[n].rows.push(r); beds[n].y += it.d + gap; spot = { n, row: r }; }
    }
    if (!spot) { const r = { y: 0, d: it.d, x: 0 }; beds.push({ y: it.d + gap, rows: [r] }); spot = { n: beds.length - 1, row: r }; }
    const b = it.q.geometry.boundingBox;
    it.q.geometry.translate(spot.n * (bed + 25) + spot.row.x - b.min.x, spot.row.y - b.min.y, -b.min.z);
    spot.row.x += it.w + gap;
  }
  const all = new THREE.Box3();
  pieces.forEach((q) => { q.geometry.computeBoundingBox(); all.union(q.geometry.boundingBox); });
  pieces.forEach((q) => q.geometry.translate(-(all.min.x + all.max.x) / 2, -(all.min.y + all.max.y) / 2, 0));
  return beds.length;
}

const G = { size: 'المقاس والشكل', frame: 'الإطار', extra: 'الملحقات', print: 'الطباعة', color: 'الألوان' };

export default {
  id: 'picture-frame',
  name: 'صانع الإطارات',
  description: 'إطار بأي مقاس لصورة أو لوحة مطبوعة أو كانفا، مع ظهر وحامل للطاولة وفتحات للتعليق. يُطبع قطعاً تتركّب بلا براغٍ، فيمكن أن يكون أكبر من سرير الطابعة.',
  category: 'ديكور',
  params: [
    { key: 'shape', label: 'الشكل', type: 'select', default: 'rect', group: G.size,
      options: [
        { value: 'rect', label: 'مستطيل' }, { value: 'hexagon', label: 'سداسي' }, { value: 'circle', label: 'دائرة' },
        { value: 'oval', label: 'بيضاوي' }, { value: 'arch', label: 'قوس' },
      ] },
    { key: 'preset', label: 'مقاس الصورة', type: 'select', dropdown: true, default: '10x15', group: G.size, show: twoSizes,
      options: [
        { value: '10x15', label: '10×15 سم (4×6 إنش)' }, { value: '13x18', label: '13×18 سم (5×7 إنش)' },
        { value: '15x20', label: '15×20 سم (6×8 إنش)' }, { value: '20x25', label: '20×25 سم (8×10 إنش)' },
        { value: '20x30', label: '20×30 سم (8×12 إنش)' },
        { value: 'a6', label: 'A6 (10.5×14.8 سم)' }, { value: 'a5', label: 'A5 (14.8×21 سم)' },
        { value: 'a4', label: 'A4 (21×29.7 سم)' }, { value: 'a3', label: 'A3 (29.7×42 سم)' },
        { value: 'custom', label: 'مقاس آخر' },
      ] },
    { key: 'land', label: 'بالعرض', type: 'checkbox', default: false, group: G.size, show: (p) => twoSizes(p) && p.shape !== 'arch' && p.preset !== 'custom' },
    { key: 'w', label: 'عرض الصورة', type: 'number', min: 50, max: 600, step: 1, unit: 'مم', default: 100, group: G.size, show: (p) => !twoSizes(p) || p.preset === 'custom' },
    { key: 'h', label: 'ارتفاع الصورة', type: 'number', min: 50, max: 600, step: 1, unit: 'مم', default: 150, group: G.size, show: (p) => twoSizes(p) && p.preset === 'custom' },

    { key: 'type', label: 'ماذا ستضع فيه؟', type: 'select', default: 'photo', group: G.frame,
      options: [{ value: 'photo', label: 'صورة' }, { value: 'art', label: 'لوحة مطبوعة 3D' }, { value: 'float', label: 'كانفا' }] },
    { key: 'artT', label: 'سماكة اللوحة أو الكانفا', type: 'number', min: 2, max: 40, step: 0.5, unit: 'مم', default: 4, group: G.frame, show: (p) => !isPhoto(p) },
    { key: 'photoT', label: 'سماكة الصورة مع الزجاج', type: 'number', min: 0.4, max: 8, step: 0.2, unit: 'مم', default: 2.4, group: G.frame, show: isPhoto,
      help: 'صورة وحدها: 0.4، ومع زجاج أو بلاستيك شفاف: نحو 2.4' },
    { key: 'width', label: 'عرض الإطار', type: 'select', default: 'std', group: G.frame,
      options: [{ value: 'thin', label: 'رفيع' }, { value: 'std', label: 'عادي' }, { value: 'thick', label: 'عريض' }] },
    { key: 'edge', label: 'الحافة الخارجية', type: 'select', default: 'flat', group: G.frame,
      options: [{ value: 'flat', label: 'مستقيمة' }, { value: 'bevel', label: 'مشطوفة' }] },
    { key: 'face', label: 'نقشة الوجه', type: 'select', default: 'smooth', group: G.frame,
      options: [
        { value: 'smooth', label: 'سادة' }, { value: 'wood', label: 'خشب' }, { value: 'lines', label: 'خطوط' },
        { value: 'waves', label: 'أمواج' }, { value: 'diamonds', label: 'معيّنات' },
      ] },

    { key: 'backer', label: 'ظهر للإطار', type: 'checkbox', default: true, group: G.extra, show: isPhoto },
    { key: 'backT', label: 'سماكة الظهر', type: 'number', min: 1.2, max: 3, step: 0.2, unit: 'مم', default: 1.6, group: G.extra, show: (p) => isPhoto(p) && p.backer },
    { key: 'stand', label: 'حامل للطاولة', type: 'checkbox', default: true, group: G.extra, show: canStand },
    { key: 'hooks', label: 'فتحات للتعليق على الحائط', type: 'checkbox', default: true, group: G.extra },

    { key: 'parts', label: 'طريقة الطباعة', type: 'select', default: 'kit', group: G.print, show: (p) => !CURVED.includes(p.shape),
      options: [{ value: 'kit', label: 'قطع تُركّب' }, { value: 'one', label: 'قطعة واحدة' }, { value: 'sample', label: 'عيّنة زاوية' }] },
    { key: 'bed', label: 'سرير الطابعة', type: 'select', dropdown: true, default: '256', group: G.print,
      options: [
        { value: '180', label: '180 × 180 مم' }, { value: '220', label: '220 × 220 مم' }, { value: '256', label: '256 × 256 مم' },
        { value: '300', label: '300 × 300 مم' }, { value: '350', label: '350 × 350 مم' },
      ] },
    { key: 'fit', label: 'فراغ التركيب', type: 'number', min: 0.05, max: 0.4, step: 0.05, unit: 'مم', default: 0.15, group: G.print,
      help: 'زده إذا كانت الوصلات ضيقة على طابعتك' },

    { key: 'color', label: 'لون الإطار', type: 'color', default: '#8a5a3b', group: G.color },
    { key: 'backColor', label: 'لون الظهر والوصلات', type: 'color', default: '#f5f5f5', group: G.color },
  ],
  fonts: () => [],
  async build(p) {
    const photo = isPhoto(p);
    const curved = CURVED.includes(p.shape);
    const kit = isKit(p);
    const sample = kit && p.parts === 'sample';
    const bed = Number(p.bed) - 6; // a little room at the edges

    // the picture
    let w = p.w, h = p.h;
    if (!twoSizes(p)) h = w;
    else if (p.preset !== 'custom') {
      [w, h] = SIZES[p.preset] || SIZES['10x15'];
      if (p.land && p.shape !== 'arch') [w, h] = [h, w];
    }
    if (p.shape === 'arch' && h < w * 0.5 + 25) throw new Error('القوس يحتاج ارتفاعاً أكبر، زد الارتفاع أو صغّر العرض');

    // the frame's cross-section
    const o = { ...WIDTHS[p.width] };
    const backer = photo && p.backer;
    const stand = canStand(p) && p.stand && h >= 80 && h <= 450;
    o.tabs = backer;
    if (photo) {
      const plateTop = o.front + p.photoT + (backer ? p.backT : 0);
      o.tabZ = plateTop + 0.15;
      o.depth = Math.max(o.depth, o.tabZ + (backer ? TAB.t + 0.25 + 2.4 : 2), stand ? plateTop + STAND_ROOM : 0);
      o.plateTop = plateTop;
    } else {
      o.base = 3;
      o.ledge = p.type === 'float' ? 12 : 5;
      o.depth = Math.max(p.artT + o.base, 8);
    }
    o.keyT = Math.min(7, o.depth - 2.5);
    const gap = p.type === 'float' ? 4 : CLEAR; // a canvas floats 4 mm away from the frame
    const iw = w + 2 * gap, ih = h + 2 * gap;
    const sec = section(p, o);
    const face = FACES[p.face];
    const poly = corners(p.shape, iw, ih);
    const k = p.shape === 'rect' ? 1 : Math.tan(Math.PI / 6);

    // photo frames print face down, the others on their back (their ledge would hang in the air otherwise)
    const lay = (g) => { if (!photo) { g.rotateX(Math.PI); } return g; };
    const pieces = [];
    const put = (name, geometry, color = p.backColor) => pieces.push({ name, color, geometry });
    let tabs = 0, joints = 0;
    const outW = p.shape === 'hexagon' ? (iw + 2 * o.wall) / Math.cos(Math.PI / 6) : iw + 2 * o.wall;
    const outH = ih + 2 * o.wall;

    if (sample) {
      const len = 45;
      const L = 400; // only the first part of the side is used
      for (const s of [0, 1]) {
        const [g] = bars(L, k, 1, p, o, sec, s, len);
        if (s) { g.scale(-1, 1, 1); // the other side of the corner is a mirror image
          const a = g.attributes.position.array;
          for (let i = 0; i < a.length; i += 9) for (let j = 0; j < 3; j++) { const t = a[i + 3 + j]; a[i + 3 + j] = a[i + 6 + j]; a[i + 6 + j] = t; }
          g.computeVertexNormals();
        }
        put('عيّنة الزاوية', lay(g), p.color);
      }
      joints = 1;
      tabs = o.tabs ? 2 : 0;
      put('وصلة زاوية', extrude(offset(butterfly(k, o.wall), -p.fit), o.keyT - 0.3));
    } else if (kit) {
      const lengths = poly.map((a, i) => sideOf(a, poly[(i + 1) % poly.length]).L);
      const made = new Map(); // equal sides are built once
      lengths.forEach((L, i) => {
        const n = Math.ceil((L + 2 * k * o.wall) / bed);
        const key = L.toFixed(2);
        if (!made.has(key)) made.set(key, bars(L, k, n, p, o, sec, made.size));
        for (const g of made.get(key)) put(`ضلع ${i + 1}`, lay(g.clone()), p.color);
        joints += n - 1;
        if (o.tabs) tabs += tabSpots(n, L).length;
      });
      for (let i = 0; i < poly.length; i++) put('وصلة زاوية', extrude(offset(butterfly(k, o.wall), -p.fit), o.keyT - 0.3));
      for (let i = 0; i < joints; i++) put('وصلة مستقيمة', extrude(offset(butterfly(0, o.wall), -p.fit), o.keyT - 0.3));
    } else {
      if (Math.max(outW, outH) > bed) {
        throw new Error(curved ? 'الإطار أكبر من سرير الطابعة، صغّر المقاس أو اختر سريراً أكبر' : 'الإطار أكبر من سرير الطابعة، اختر «قطع تُركّب» أو سريراً أكبر');
      }
      const around = 2 * (iw + ih);
      const ring = ringStations(p.shape, iw, ih, face ? Math.max(face.ds, around / 1600) : curved ? 1.5 : Infinity);
      let g = sweep(sec, ring.st, true, face);
      const cut = [];
      const hooks = ring.hooks ? ring.hooks.map((q) => [0, q.place]) : [];
      const slots = ring.tabs ? ring.tabs.map((q) => [0, q.place]) : [];
      for (const { side, L } of ring.spots) {
        hooks.push([L / 2, side.place]);
        for (const f of tabSpots(1, L)) slots.push([f * L, side.place]);
      }
      if (p.hooks) for (const [x, place] of hooks) cut.push(...nailHole(x, o, place));
      if (o.tabs) { for (const [x, place] of slots) cut.push(tabSlot(x, o, p.fit, place)); tabs = slots.length; }
      if (cut.length) g = subtract(g, ...cut);
      put('الإطار', lay(g), p.color);
    }

    if (backer && !sample) {
      const back = backPlate(p.shape, w, h, p.backT, bed, p.fit, stand);
      back.pieces.forEach((g) => put('ظهر الإطار', g));
      if (stand) put('الحامل', leg(back.socketY, o.depth - o.plateTop, outH));
    }
    for (let i = 0; i < tabs; i++) put('لسان تثبيت', tabPiece());

    pieces.forEach((q, i) => { q.group = i; q.groupName = q.name; }); // separate objects in the slicer
    const beds = arrange(pieces, bed);

    const parts = pieces;
    const cm = (v) => (v / 10).toFixed(1);
    parts.info = [
      { label: 'المقاس الخارجي', value: `${cm(outW)} × ${cm(outH)}`, unit: 'سم' },
      { label: 'عدد القطع', value: pieces.length, unit: '' },
    ];
    parts.tips = [];
    if (beds > 1) parts.tips.push({ warn: true, text: 'القطع تحتاج أكثر من سرير. في برنامج التقطيع اختر «ترتيب تلقائي» لتوزيعها.' });
    if (canStand(p) && p.stand && !stand) parts.tips.push({ warn: true, text: 'حامل الطاولة للصور من 8 إلى 45 سم ارتفاعاً، علّق هذا المقاس على الحائط.' });
    if (sample) parts.tips.push({ text: 'اطبع العيّنة أولاً. إذا كانت الوصلة ضيقة زد «فراغ التركيب»، وإذا كانت رخوة أنقصه.' });
    else if (kit) parts.tips.push({ text: 'ضع الأضلاع على وجهها واضغط الوصلات في الزوايا من الخلف.' });
    parts.tips.push({ text: photo ? 'اطبع الإطار كما يظهر، وجهه إلى الأسفل ومن دون دعامات.' : 'اطبع الإطار كما يظهر، وجهه إلى الأعلى ومن دون دعامات.' });
    if (backer && !sample) parts.tips.push({ text: 'ضع الزجاج ثم الصورة ثم الظهر، وأدخل الألسنة في الشقوق لتثبيتها.' });
    if (stand) parts.tips.push({ text: 'أدخل الحامل في مجراه من الأسفل إلى الأعلى. انزعه لتعليق الإطار.' });
    if (p.type === 'float') parts.tips.push({ text: 'ثبّت الكانفا من الخلف بلاصق قوي أو براغٍ صغيرة في الحافة الداخلية.' });
    if (p.type === 'art') parts.tips.push({ text: 'ضع اللوحة من الأمام وثبّتها بنقاط لاصق على الحافة الداخلية.' });
    return parts;
  },
};
