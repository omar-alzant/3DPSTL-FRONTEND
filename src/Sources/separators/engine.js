// Separator editor — mesh engine (pure JS on typed arrays; three.js only for loading, triangulating caps and ray casting).
// A mesh is { pos: Float32Array (x,y,z per vertex), idx: Uint32Array (3 per triangle) }.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

// ---------------------------------------------------------------- weld / clean

/** non-indexed triangle soup → indexed mesh, merging vertices closer than `tol` mm; drops collapsed triangles */
export function weld(soup, tol = 1e-4) {
  const n = soup.length / 3;
  const inv = 1 / tol;
  const map = new Map();
  const remap = new Uint32Array(n);
  const pos = [];
  for (let i = 0; i < n; i++) {
    const x = soup[3 * i], y = soup[3 * i + 1], z = soup[3 * i + 2];
    const key = `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}`;
    let id = map.get(key);
    if (id === undefined) {
      id = pos.length / 3;
      map.set(key, id);
      pos.push(x, y, z);
    }
    remap[i] = id;
  }
  const idx = [];
  for (let t = 0; t < n; t += 3) {
    const a = remap[t], b = remap[t + 1], c = remap[t + 2];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

/** keep only the vertices used by triangles (after cuts / piece removal) */
export function compact(mesh) {
  const nv = mesh.pos.length / 3;
  const map = new Int32Array(nv).fill(-1);
  let k = 0;
  for (let i = 0; i < mesh.idx.length; i++) if (map[mesh.idx[i]] < 0) map[mesh.idx[i]] = k++;
  const pos = new Float32Array(k * 3);
  for (let v = 0; v < nv; v++) {
    const m = map[v];
    if (m >= 0) { pos[3 * m] = mesh.pos[3 * v]; pos[3 * m + 1] = mesh.pos[3 * v + 1]; pos[3 * m + 2] = mesh.pos[3 * v + 2]; }
  }
  const idx = new Uint32Array(mesh.idx.length);
  for (let i = 0; i < idx.length; i++) idx[i] = map[mesh.idx[i]];
  return { pos, idx };
}

/** separate pieces → drop the small loose bits (scan dust). Keeps pieces with at least `minFrac` of the biggest one's triangles. */
export function removeSmallPieces(mesh, minFrac = 0.02) {
  const nv = mesh.pos.length / 3;
  const parent = new Int32Array(nv);
  for (let i = 0; i < nv; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const unite = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  const I = mesh.idx;
  for (let t = 0; t < I.length; t += 3) { unite(I[t], I[t + 1]); unite(I[t], I[t + 2]); }
  const count = new Map();
  for (let t = 0; t < I.length; t += 3) { const r = find(I[t]); count.set(r, (count.get(r) || 0) + 1); }
  const biggest = Math.max(...count.values());
  const keep = new Set([...count].filter(([, c]) => c >= biggest * minFrac).map(([r]) => r));
  const removed = count.size - keep.size;
  if (!removed) return { mesh, removed: 0 };
  const idx = [];
  for (let t = 0; t < I.length; t += 3) if (keep.has(find(I[t]))) idx.push(I[t], I[t + 1], I[t + 2]);
  return { mesh: compact({ pos: mesh.pos, idx: new Uint32Array(idx) }), removed };
}

/** edges used by only one triangle (holes) or by more than two (bad scan geometry) */
export function openEdges(mesh) {
  const I = mesh.idx;
  const m = new Map();
  for (let t = 0; t < I.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = I[t + k], b = I[t + ((k + 1) % 3)];
      const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
      m.set(key, (m.get(key) || 0) + 1);
    }
  }
  let open = 0, bad = 0;
  for (const c of m.values()) { if (c === 1) open++; else if (c > 2) bad++; }
  return { open, bad };
}

// ---------------------------------------------------------------- orientation & size

function jacobiEigen(A) {
  // symmetric 3×3 → { values, vectors (columns) }
  const a = A.map((r) => r.slice());
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-12) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  return { values: [a[0][0], a[1][1], a[2][2]], vectors: [0, 1, 2].map((j) => [v[0][j], v[1][j], v[2][j]]) };
}

/** turn the piece so its length runs along X, its width along Y and its height along Z, centred, standing on Z = 0 */
export function autoOrient(mesh) {
  const P = mesh.pos, n = P.length / 3;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += P[3 * i]; cy += P[3 * i + 1]; cz += P[3 * i + 2]; }
  cx /= n; cy /= n; cz /= n;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) {
    const d = [P[3 * i] - cx, P[3 * i + 1] - cy, P[3 * i + 2] - cz];
    for (let r = 0; r < 3; r++) for (let c = r; c < 3; c++) C[r][c] += d[r] * d[c];
  }
  C[1][0] = C[0][1]; C[2][0] = C[0][2]; C[2][1] = C[1][2];
  const { values, vectors } = jacobiEigen(C);
  const order = [0, 1, 2].sort((i, j) => values[j] - values[i]);
  const ax = vectors[order[0]], ay = vectors[order[1]];
  const az = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
  const out = new Float32Array(P.length);
  for (let i = 0; i < n; i++) {
    const dx = P[3 * i] - cx, dy = P[3 * i + 1] - cy, dz = P[3 * i + 2] - cz;
    out[3 * i] = dx * ax[0] + dy * ax[1] + dz * ax[2];
    out[3 * i + 1] = dx * ay[0] + dy * ay[1] + dz * ay[2];
    out[3 * i + 2] = dx * az[0] + dy * az[1] + dz * az[2];
  }
  return place({ pos: out, idx: mesh.idx });
}

/** centre on X/Y and stand on Z = 0 */
export function place(mesh) {
  const b = bounds(mesh);
  const ox = (b.min[0] + b.max[0]) / 2, oy = (b.min[1] + b.max[1]) / 2, oz = b.min[2];
  const P = mesh.pos;
  for (let i = 0; i < P.length; i += 3) { P[i] -= ox; P[i + 1] -= oy; P[i + 2] -= oz; }
  return mesh;
}

export function bounds(mesh) {
  const P = mesh.pos;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) {
    for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** turn 90° about an axis ('x' | 'y' | 'z'), then stand it back on the bed */
export function rotate90(mesh, axis) {
  const P = mesh.pos;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    if (axis === 'x') { P[i + 1] = -z; P[i + 2] = y; }
    else if (axis === 'y') { P[i] = z; P[i + 2] = -x; }
    else { P[i] = -y; P[i + 1] = x; }
  }
  return place(mesh);
}

/** scale each axis by its own factor (from the bed centre), then stand it back on the bed */
export function scale(mesh, sx, sy, sz) {
  const P = mesh.pos;
  for (let i = 0; i < P.length; i += 3) { P[i] *= sx; P[i + 1] *= sy; P[i + 2] *= sz; }
  return place(mesh);
}

// ---------------------------------------------------------------- neighbours & normals

export function vertexNormals(mesh) {
  const P = mesh.pos, I = mesh.idx;
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; // area-weighted
    for (const v of [a, b, c]) { N[v] += nx; N[v + 1] += ny; N[v + 2] += nz; }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
  }
  return N;
}

/** vertex → neighbouring vertices, as { start, list } (CSR) */
export function neighbours(mesh) {
  const nv = mesh.pos.length / 3, I = mesh.idx;
  const deg = new Uint32Array(nv + 1);
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) deg[I[t + k]] += 2;
  const start = new Uint32Array(nv + 1);
  for (let v = 0; v < nv; v++) start[v + 1] = start[v] + deg[v];
  const fill = start.slice(0, nv);
  const raw = new Uint32Array(start[nv]);
  for (let t = 0; t < I.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      raw[fill[v]++] = I[t + ((k + 1) % 3)];
      raw[fill[v]++] = I[t + ((k + 2) % 3)];
    }
  }
  // de-duplicate each vertex's list
  const outStart = new Uint32Array(nv + 1);
  const out = new Uint32Array(raw.length);
  let w = 0;
  for (let v = 0; v < nv; v++) {
    outStart[v] = w;
    const seg = raw.subarray(start[v], start[v + 1]).slice().sort();
    for (let i = 0; i < seg.length; i++) if (i === 0 || seg[i] !== seg[i - 1]) out[w++] = seg[i];
  }
  outStart[nv] = w;
  return { start: outStart, list: out.slice(0, w) };
}

// ---------------------------------------------------------------- thickness

/** wall thickness at every vertex (mm): distance straight through the part, along the inward normal */
export function thickness(mesh, normals) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(mesh.pos, 3));
  geo.setIndex(new THREE.BufferAttribute(mesh.idx, 1));
  const bvh = new MeshBVH(geo);
  const N = normals || vertexNormals(mesh);
  const P = mesh.pos, nv = P.length / 3;
  const out = new Float32Array(nv);
  const ray = new THREE.Ray();
  const eps = 0.01;
  for (let v = 0; v < nv; v++) {
    const nx = -N[3 * v], ny = -N[3 * v + 1], nz = -N[3 * v + 2];
    ray.origin.set(P[3 * v] + nx * eps, P[3 * v + 1] + ny * eps, P[3 * v + 2] + nz * eps);
    ray.direction.set(nx, ny, nz);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
    out[v] = hit ? hit.distance + eps : Infinity;
  }
  return out;
}

// ---------------------------------------------------------------- thicker / thinner

/**
 * Change the wall thickness by `delta` mm (total, through the part): every surface moves `delta/2` along its normal.
 * `mask` (0..1 per vertex, optional) limits it to a painted area with a soft edge.
 * When thinning, `thick` (current thickness) keeps every wall at least `minWall` mm.
 * → { mesh, limited: number of vertices held back by the minimum }
 */
export function offset(mesh, delta, { mask = null, thick = null, minWall = 1.5 } = {}) {
  const N = vertexNormals(mesh);
  const P = mesh.pos, nv = P.length / 3;
  let limited = 0;
  for (let v = 0; v < nv; v++) {
    const w = mask ? mask[v] : 1;
    if (!w) continue;
    let d = (delta / 2) * w;
    if (d < 0 && thick && Number.isFinite(thick[v])) {
      const room = Math.max(0, (thick[v] - minWall) / 2);
      if (-d > room) { d = -room; limited++; }
    }
    P[3 * v] += N[3 * v] * d; P[3 * v + 1] += N[3 * v + 1] * d; P[3 * v + 2] += N[3 * v + 2] * d;
  }
  return { mesh: place(mesh), limited };
}

// ---------------------------------------------------------------- smoothing / rounding edges

/** how sharp the surface is at every vertex: 0 flat … 1 a knife edge */
export function sharpness(mesh, nb, normals) {
  const N = normals || vertexNormals(mesh);
  const nv = mesh.pos.length / 3;
  const out = new Float32Array(nv);
  for (let v = 0; v < nv; v++) {
    let worst = 1;
    for (let k = nb.start[v]; k < nb.start[v + 1]; k++) {
      const u = nb.list[k];
      const d = N[3 * v] * N[3 * u] + N[3 * v + 1] * N[3 * u + 1] + N[3 * v + 2] * N[3 * u + 2];
      if (d < worst) worst = d;
    }
    out[v] = Math.min(1, Math.max(0, (1 - worst) / 2));
  }
  return out;
}

/**
 * Taubin smoothing (rounds and softens without shrinking the piece).
 * mode 'all' = everywhere, 'edges' = only where the surface is sharp (edges, rims, scan noise), 'mask' = painted area.
 * Neighbours are weighted by 1/edge length, so long cap triangles from a cut don't pull the rim inwards.
 */
export function smooth(mesh, { iterations = 10, strength = 0.5, mode = 'all', mask = null, nb = null } = {}) {
  nb = nb || neighbours(mesh);
  const P = mesh.pos, nv = P.length / 3;
  const weight = new Float32Array(nv);
  if (mode === 'edges') {
    // spread the "sharp" zone over a few rings so the rounding is wide enough to feel soft
    let s = sharpness(mesh, nb);
    for (let r = 0; r < 3; r++) {
      const t = new Float32Array(nv);
      for (let v = 0; v < nv; v++) {
        let m = s[v];
        for (let k = nb.start[v]; k < nb.start[v + 1]; k++) m = Math.max(m, s[nb.list[k]] * 0.8);
        t[v] = m;
      }
      s = t;
    }
    for (let v = 0; v < nv; v++) {
      const x = Math.min(1, Math.max(0, (s[v] - 0.02) / 0.12));
      weight[v] = x * x * (3 - 2 * x);
    }
  } else if (mode === 'mask' && mask) weight.set(mask);
  else weight.fill(1);

  const lambda = 0.6 * strength, mu = -0.62 * strength;
  const tmp = new Float32Array(P.length);
  const step = (f) => {
    for (let v = 0; v < nv; v++) {
      const w = weight[v];
      if (!w) { tmp[3 * v] = P[3 * v]; tmp[3 * v + 1] = P[3 * v + 1]; tmp[3 * v + 2] = P[3 * v + 2]; continue; }
      let sx = 0, sy = 0, sz = 0, sw = 0;
      const px = P[3 * v], py = P[3 * v + 1], pz = P[3 * v + 2];
      for (let k = nb.start[v]; k < nb.start[v + 1]; k++) {
        const u = 3 * nb.list[k];
        const dx = P[u] - px, dy = P[u + 1] - py, dz = P[u + 2] - pz;
        const ww = 1 / (Math.hypot(dx, dy, dz) + 1e-6);
        sx += dx * ww; sy += dy * ww; sz += dz * ww; sw += ww;
      }
      const a = sw ? (f * w) / sw : 0;
      tmp[3 * v] = px + sx * a; tmp[3 * v + 1] = py + sy * a; tmp[3 * v + 2] = pz + sz * a;
    }
    P.set(tmp);
  };
  for (let i = 0; i < iterations; i++) { step(lambda); step(mu); }
  return place(mesh);
}

// ---------------------------------------------------------------- cut (shorten / remove the tab)

/** plane normal for a cut: along `axis` ('x' | 'y' | 'z', with sign `side` ±1), tilted by `tilt` degrees */
export function cutPlane(axis, side, tilt = 0) {
  const t = (tilt * Math.PI) / 180;
  const n = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[axis].map((c) => c * side);
  // tilt towards the next axis (x→z, y→z, z→x)
  const other = { x: [0, 0, 1], y: [0, 0, 1], z: [1, 0, 0] }[axis];
  const v = [n[0] * Math.cos(t) + other[0] * Math.sin(t), n[1] * Math.cos(t) + other[1] * Math.sin(t), n[2] * Math.cos(t) + other[2] * Math.sin(t)];
  const l = Math.hypot(...v);
  return v.map((c) => c / l);
}

/**
 * Cut away everything on the + side of the plane (normal `n`, through the point at distance `d` from the origin
 * along n) and close the opening with a flat cap. → { mesh, capped: true if every opening could be closed, loops }
 */
export function cut(mesh, n, d) {
  const P = mesh.pos, I = mesh.idx, nv = P.length / 3;
  const side = new Float32Array(nv);
  for (let v = 0; v < nv; v++) {
    const s = P[3 * v] * n[0] + P[3 * v + 1] * n[1] + P[3 * v + 2] * n[2] - d;
    side[v] = Math.abs(s) < 1e-4 ? -1e-4 : s; // a vertex sitting on the plane counts as kept, so no cut point lands on it
  }
  const pos = Array.from(P);
  const edgeVert = new Map();
  const cutVertex = (a, b) => {
    const key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
    let id = edgeVert.get(key);
    if (id !== undefined) return id;
    const t = side[a] / (side[a] - side[b]);
    id = pos.length / 3;
    pos.push(P[3 * a] + (P[3 * b] - P[3 * a]) * t, P[3 * a + 1] + (P[3 * b + 1] - P[3 * a + 1]) * t, P[3 * a + 2] + (P[3 * b + 2] - P[3 * a + 2]) * t);
    edgeVert.set(key, id);
    return id;
  };
  const idx = [];
  const capEdges = []; // directed edges of the opening, oriented for the cap (cap faces +n)
  for (let t = 0; t < I.length; t += 3) {
    const tri = [I[t], I[t + 1], I[t + 2]];
    const above = tri.map((v) => side[v] > 0);
    const cnt = above[0] + above[1] + above[2];
    if (cnt === 0) { idx.push(...tri); continue; }
    if (cnt === 3) continue;
    // rotate so the odd vertex is first
    let r = 0;
    if (cnt === 1) r = above.indexOf(true); else r = above.indexOf(false);
    const a = tri[r], b = tri[(r + 1) % 3], c = tri[(r + 2) % 3];
    const ab = cutVertex(a, b), ac = cutVertex(a, c);
    if (cnt === 1) {
      // a is cut off: quad ab, b, c, ac
      idx.push(ab, b, c, ab, c, ac);
      capEdges.push([ab, ac]); // reversed from the kept face's ac→ab
    } else {
      // only a stays
      idx.push(a, ab, ac);
      capEdges.push([ac, ab]);
    }
  }
  // chain the opening edges into loops
  const next = new Map();
  for (const [s, e] of capEdges) next.set(s, e);
  const used = new Set();
  const loops = [];
  for (const [s] of capEdges) {
    if (used.has(s)) continue;
    const loop = [];
    let v = s, guard = 0;
    while (v !== undefined && !used.has(v) && guard++ < 1e6) { used.add(v); loop.push(v); v = next.get(v); }
    if (v === s && loop.length >= 3) loops.push(loop);
  }
  // flat cap on each loop (outer loops with their holes)
  const u0 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const uu = new THREE.Vector3(...u0).cross(new THREE.Vector3(...n)).normalize(); // u
  const vv = new THREE.Vector3(...n).cross(uu).normalize(); // v, so u×v = n
  const to2 = (id) => new THREE.Vector2(pos[3 * id] * uu.x + pos[3 * id + 1] * uu.y + pos[3 * id + 2] * uu.z, pos[3 * id] * vv.x + pos[3 * id + 1] * vv.y + pos[3 * id + 2] * vv.z);
  const polys = loops.map((loop) => {
    const pts = loop.map(to2);
    return { loop, pts, area: THREE.ShapeUtils.area(pts) };
  });
  const outers = polys.filter((p) => p.area > 0);
  const holes = polys.filter((p) => p.area < 0);
  const inside = (pt, poly) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  let capped = 0;
  for (const o of outers) {
    const mine = holes.filter((h) => inside(h.pts[0], o.pts));
    const contour = o.pts;
    const hs = mine.map((h) => h.pts);
    const ids = [...o.loop, ...mine.flatMap((h) => h.loop)];
    const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
    for (const f of faces) {
      let [a, b, c] = f.map((k) => ids[k]);
      // make the cap face +n
      const A = new THREE.Vector3(pos[3 * a], pos[3 * a + 1], pos[3 * a + 2]);
      const B = new THREE.Vector3(pos[3 * b], pos[3 * b + 1], pos[3 * b + 2]);
      const C = new THREE.Vector3(pos[3 * c], pos[3 * c + 1], pos[3 * c + 2]);
      const fn = B.sub(A).cross(C.sub(A));
      if (fn.x * n[0] + fn.y * n[1] + fn.z * n[2] < 0) [b, c] = [c, b];
      idx.push(a, b, c);
    }
    capped++;
  }
  const out = compact({ pos: new Float32Array(pos), idx: new Uint32Array(idx) });
  return { mesh: place(out), capped: capped > 0 && capEdges.length > 0 && used.size === capEdges.length, loops: loops.length, removed: capEdges.length > 0 };
}

// ---------------------------------------------------------------- export

export function toSTL(mesh) {
  const I = mesh.idx, P = mesh.pos, nt = I.length / 3;
  const buf = new ArrayBuffer(84 + nt * 50);
  const dv = new DataView(buf);
  const head = '3DSTL separator editor';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const f of [nx, ny, nz]) { dv.setFloat32(o, f, true); o += 4; }
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) { dv.setFloat32(o, P[v + k], true); o += 4; }
    o += 2;
  }
  return buf;
}

export function toOBJ(mesh, name = 'separator') {
  const P = mesh.pos, I = mesh.idx;
  const chunks = [`# 3DSTL separator editor\no ${name}\n`];
  let s = '';
  for (let i = 0; i < P.length; i += 3) {
    s += `v ${P[i].toFixed(4)} ${P[i + 1].toFixed(4)} ${P[i + 2].toFixed(4)}\n`;
    if (s.length > 1 << 20) { chunks.push(s); s = ''; }
  }
  for (let t = 0; t < I.length; t += 3) {
    s += `f ${I[t] + 1} ${I[t + 1] + 1} ${I[t + 2] + 1}\n`;
    if (s.length > 1 << 20) { chunks.push(s); s = ''; }
  }
  chunks.push(s);
  return chunks.join('');
}

/** volume in mm³ (exact for a closed mesh) */
export function volume(mesh) {
  const P = mesh.pos, I = mesh.idx;
  let vol = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * I[t], b = 3 * I[t + 1], c = 3 * I[t + 2];
    vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return Math.abs(vol / 6);
}

/** the cut plane for the editor: `axis` + `side` + `tilt`, through the point where that axis reads `at` mm (other axes at the piece's centre) → { n, d, point } */
export function planeAt(b, axis, side, tilt, at) {
  const n = cutPlane(axis, side, tilt);
  const k = { x: 0, y: 1, z: 2 }[axis];
  const point = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  point[k] = at;
  return { n, d: n[0] * point[0] + n[1] * point[1] + n[2] * point[2], point };
}

/**
 * Which way should a 2-part mold open? For each axis, split through the middle of the piece and compare
 * the piece's cross-section on that plane with its silhouette seen along the axis.
 * Close to 1 = the whole outline lies on the split face, so both halves let go (good).
 * Low = parts of the piece are buried inside one half (the split cuts through thin bits instead of the outline).
 * → { x, y, z } scores between 0 and 1
 */
export function partingScores(mesh, cells = 90) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(mesh.pos, 3));
  geo.setIndex(new THREE.BufferAttribute(mesh.idx, 1));
  const bvh = new MeshBVH(geo);
  const b = bounds(mesh);
  const ray = new THREE.Ray();
  const out = {};
  for (const [name, k] of [['x', 0], ['y', 1], ['z', 2]]) {
    const u = (k + 1) % 3, v = (k + 2) % 3;
    const step = Math.max(b.size[u], b.size[v]) / cells;
    const mid = (b.min[k] + b.max[k]) / 2;
    let silhouette = 0, section = 0;
    for (let a = b.min[u] + step / 2; a < b.max[u]; a += step) {
      for (let c = b.min[v] + step / 2; c < b.max[v]; c += step) {
        const o = [0, 0, 0], d = [0, 0, 0];
        o[u] = a; o[v] = c; o[k] = b.min[k] - 1; d[k] = 1;
        ray.origin.set(...o); ray.direction.set(...d);
        if (!bvh.raycastFirst(ray, THREE.DoubleSide)) continue;
        silhouette++;
        // is the middle of the split plane inside the piece here? (odd number of crossings from there out)
        o[k] = mid;
        ray.origin.set(...o);
        const hits = bvh.raycast(ray, THREE.DoubleSide);
        const dist = new Set(hits.map((h) => Math.round(h.distance * 1000)));
        if (dist.size % 2 === 1) section++;
      }
    }
    out[name] = silhouette ? section / silhouette : 0;
  }
  return out;
}
