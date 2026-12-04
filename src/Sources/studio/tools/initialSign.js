/* eslint-disable import/no-anonymous-default-export */
// لوحة «حرف كبير + اسم»: حرف أول كبير واقف، وفوقه الاسم بخط متصل (مثل لوحات MakerWorld الشهيرة).
// المحاور: الشكل يُرسم في المستوى XZ (العرض × الارتفاع) ويُبثق للخلف على Y، والواجهة نحو -Y (جهة الكاميرا).
import { shapeText, bounds } from '../lib/fonts.js';
import { union, difference, offset, roundRect, bounds2, extrude } from '../lib/geo.js';
import { scatter } from '../lib/decor.js';

const RTL = /[֐-ࣿ]/;

/** أول حرف من الاسم (منطقياً) — للعربي هو الحرف الأيمن */
const firstLetter = (s) => Array.from((s || '').replace(/\s+/g, ''))[0] || '';

/** نص بحجم معيّن: إمّا بارتفاع h أو بعرض w، ومتمركز أفقياً حول cx */
function place(f, text, { h, w, maxH = Infinity, cx = 0, bottom, cy, spacing = 0 }) {
  const raw = shapeText(f, text, 100, { spacing });
  const b = bounds(raw.contours);
  if (!b.w || !b.h) return { contours: [], b: bounds2([]) };
  const s = w ? Math.min(w / b.w, maxH / b.h) : h / b.h;
  const dy = bottom !== undefined ? bottom - b.minY * s : cy - b.cy * s;
  const contours = union(raw.contours.map((c) => c.map(([x, y]) => [cx + (x - b.cx) * s, y * s + dy])));
  return { contours, b: bounds2(contours) };
}

const signedArea = (c) => {
  let a = 0;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += (c[j][0] + c[i][0]) * (c[j][1] - c[i][1]);
  return a / 2;
};

/**
 * اللوحة تُطبع واقفة، فأي قطعة منفصلة (نقاط الحروف العربية، الهمزة، نقطة i...) ستكون معلّقة في الهواء.
 * نصل كل قطعة منفصلة بأقرب نقطة من الشكل بجسر صغير بعرض bw.
 */
function bridges(shape, bw) {
  const outers = shape.map((c) => ({ c, a: signedArea(c) }));
  if (outers.length < 2) return [];
  const main = outers.reduce((m, o) => (Math.abs(o.a) > Math.abs(m.a) ? o : m));
  const sign = Math.sign(main.a);
  const sample = (c) => (c.length > 300 ? c.filter((_, i) => i % Math.ceil(c.length / 300) === 0) : c);
  let islands = outers.filter((o) => o !== main && Math.sign(o.a) === sign && Math.abs(o.a) > 0.5).map((o) => sample(o.c));
  const pts = sample(main.c).slice();
  const out = [];
  while (islands.length) {
    let best = null;
    islands.forEach((isl, k) => {
      for (const q of isl)
        for (const p of pts) {
          const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
          if (!best || d < best.d) best = { d, k, p, q };
        }
    });
    const { p: a, q: b, k } = best;
    const len = Math.sqrt(best.d) || 1;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    const nx = -uy * (bw / 2), ny = ux * (bw / 2);
    const e = bw * 0.6; // يدخل قليلاً في الطرفين ليلتحم بهما
    const a2 = [a[0] - ux * e, a[1] - uy * e], b2 = [b[0] + ux * e, b[1] + uy * e];
    out.push([[a2[0] + nx, a2[1] + ny], [b2[0] + nx, b2[1] + ny], [b2[0] - nx, b2[1] - ny], [a2[0] - nx, a2[1] - ny]]);
    pts.push(...islands[k]);
    islands = islands.filter((_, i) => i !== k);
  }
  return out;
}

/** بثق شكل (x,z) للخلف: الواجهة الأمامية عند y = front، بعمق depth باتجاه +Y */
function slab(contours, front, depth) {
  const g = extrude(contours, depth, 0); // Z ∈ [0, depth]
  if (!g) return null;
  g.rotateX(Math.PI / 2); // (x, y, z) → (x, -z, y)
  g.translate(0, front + depth, 0); // y ∈ [front, front + depth]
  return g;
}

export default {
  id: 'initial-sign',
  name: 'حرف كبير مع اسم',
  description: 'لوحة واقفة بحرف أول كبير وفوقه الاسم بخط متصل، بلونين أو ثلاثة. هدية مثالية للمواليد والأعراس وغرف الأطفال.',
  category: 'هدايا',
  params: [
    { key: 'name', label: 'الاسم', type: 'text', default: 'Razan', group: 'النص', maxLength: 20 },
    { key: 'initial', label: 'الحرف الكبير', type: 'text', default: '', group: 'النص', maxLength: 2,
      help: 'اتركه فارغاً ليُؤخذ أول حرف من الاسم تلقائياً' },
    { key: 'initialFont', label: 'خط الحرف الكبير', type: 'font', sample: ['initial', 'name'], default: 'rakkas', group: 'النص' },
    { key: 'nameFont', label: 'خط الاسم', type: 'font', sample: ['name'], default: 'pacifico', group: 'النص' },
    { key: 'spacing', label: 'تباعد حروف الاسم', type: 'number', min: -3, max: 6, step: 0.1, unit: 'مم', default: 0, group: 'النص' },

    { key: 'height', label: 'ارتفاع الحرف الكبير', type: 'number', min: 50, max: 220, step: 1, unit: 'مم', default: 110, group: 'الأبعاد' },
    { key: 'thickness', label: 'سماكة الحرف', type: 'number', min: 4, max: 30, step: 0.5, unit: 'مم', default: 10, group: 'الأبعاد' },
    { key: 'nameWidth', label: 'عرض الاسم', type: 'number', min: 50, max: 180, step: 1, unit: '%', default: 120, group: 'الأبعاد',
      help: 'نسبةً إلى عرض الحرف الكبير' },
    { key: 'namePos', label: 'ارتفاع الاسم على الحرف', type: 'number', min: 0, max: 100, step: 1, unit: '%', default: 38, group: 'الأبعاد' },
    { key: 'nameShift', label: 'إزاحة الاسم أفقياً', type: 'number', min: -40, max: 40, step: 1, unit: '%', default: 0, group: 'الأبعاد' },

    { key: 'mode', label: 'شكل الاسم', type: 'select', default: 'raised', group: 'الاسم',
      options: [{ value: 'raised', label: 'بارز من الأمام' }, { value: 'through', label: 'نافذ (يظهر من الجهتين)' }] },
    { key: 'proud', label: 'بروز الاسم', type: 'number', min: 0, max: 8, step: 0.2, unit: 'مم', default: 2.4, group: 'الاسم' },
    { key: 'halo', label: 'إطار حول الاسم', type: 'number', min: 0, max: 6, step: 0.1, unit: 'مم', default: 2, group: 'الاسم',
      help: 'حافة بلون الحرف حول الاسم، تمسك الاسم حين يخرج عن حدود الحرف' },

    { key: 'decor', label: 'زخارف على الحرف', type: 'checkbox', default: true, group: 'الزخارف' },
    { key: 'butterflies', label: 'فراشات', type: 'number', min: 0, max: 4, step: 1, default: 2, group: 'الزخارف', show: (p) => p.decor },
    { key: 'bows', label: 'فيونكات', type: 'number', min: 0, max: 3, step: 1, default: 1, group: 'الزخارف', show: (p) => p.decor },
    { key: 'roses', label: 'ورود جوري', type: 'number', min: 0, max: 8, step: 1, default: 3, group: 'الزخارف', show: (p) => p.decor },
    { key: 'daisies', label: 'زهور', type: 'number', min: 0, max: 8, step: 1, default: 0, group: 'الزخارف', show: (p) => p.decor },
    { key: 'vines', label: 'أغصان', type: 'number', min: 0, max: 4, step: 1, default: 2, group: 'الزخارف', show: (p) => p.decor },
    { key: 'hearts', label: 'قلوب', type: 'number', min: 0, max: 8, step: 1, default: 0, group: 'الزخارف', show: (p) => p.decor },
    { key: 'sparkles', label: 'نجوم لامعة', type: 'number', min: 0, max: 10, step: 1, default: 3, group: 'الزخارف', show: (p) => p.decor },
    { key: 'decoSize', label: 'حجم الزخارف', type: 'number', min: 50, max: 160, step: 5, unit: '%', default: 100, group: 'الزخارف', show: (p) => p.decor },
    { key: 'decoProud', label: 'بروز الزخارف', type: 'number', min: 0.4, max: 4, step: 0.2, unit: 'مم', default: 1.2, group: 'الزخارف', show: (p) => p.decor },
    { key: 'layout', label: 'ترتيب الزخارف', type: 'number', min: 1, max: 50, step: 1, default: 1, group: 'الزخارف', show: (p) => p.decor,
      help: 'غيّر الرقم لتجرّب توزيعاً مختلفاً' },

    { key: 'base', label: 'قاعدة', type: 'checkbox', default: true, group: 'القاعدة' },
    { key: 'baseH', label: 'ارتفاع القاعدة', type: 'number', min: 2, max: 15, step: 0.5, unit: 'مم', default: 5, group: 'القاعدة', show: (p) => p.base },
    { key: 'baseDepth', label: 'عمق القاعدة', type: 'number', min: 10, max: 80, step: 1, unit: 'مم', default: 35, group: 'القاعدة', show: (p) => p.base },

    { key: 'initialColor', label: 'لون الحرف', type: 'color', default: '#f4f4f2', group: 'الألوان' },
    { key: 'nameColor', label: 'لون الاسم', type: 'color', default: '#e8638a', group: 'الألوان' },
    { key: 'baseColor', label: 'لون القاعدة', type: 'color', default: '#f4f4f2', group: 'الألوان', show: (p) => p.base },
    { key: 'butterflyColor', label: 'لون الفراشات', type: 'color', default: '#9b6cf0', group: 'الألوان', show: (p) => p.decor && p.butterflies > 0 },
    { key: 'roseColor', label: 'لون الورد والقلوب', type: 'color', default: '#e8638a', group: 'الألوان', show: (p) => p.decor && (p.roses > 0 || p.hearts > 0) },
    { key: 'bowColor', label: 'لون الفيونكات', type: 'color', default: '#f29bc0', group: 'الألوان', show: (p) => p.decor && p.bows > 0 },
    { key: 'leafColor', label: 'لون الأغصان والأوراق', type: 'color', default: '#6fa35a', group: 'الألوان', show: (p) => p.decor && (p.vines > 0 || p.roses > 0) },
    { key: 'flowerColor', label: 'لون الزهور والنجوم', type: 'color', default: '#f2b630', group: 'الألوان', show: (p) => p.decor && (p.daisies > 0 || p.sparkles > 0) },
  ],
  fonts: (p) => [p.initialFont, p.nameFont],
  build(p, fonts) {
    const name = (p.name || '').trim();
    const ch = (p.initial || '').trim() || firstLetter(name);
    if (!ch) throw new Error('اكتب الاسم أو الحرف الكبير');
    const H = p.height;
    const init = place(fonts[p.initialFont], ch, { h: H, bottom: 0 });
    if (!init.contours.length) throw new Error('تعذّر رسم الحرف الكبير');
    const ib = init.b;

    let nameShape = [];
    if (name) {
      const cx = ib.cx + (ib.w * p.nameShift) / 100;
      // العرض نسبةً لعرض الحرف (بحد أدنى حتى لا يصغر الاسم مع الحروف النحيلة مثل I و ا)،
      // والارتفاع لا يتجاوز نصف ارتفاع الحرف (مهم للخطوط العربية العالية)
      const refW = Math.max(ib.w, H * 0.75);
      nameShape = place(fonts[p.nameFont], name, {
        w: (refW * p.nameWidth) / 100,
        maxH: H * 0.5,
        cx,
        cy: (H * p.namePos) / 100,
        spacing: p.spacing,
      }).contours;
    }

    const T = p.thickness;
    const halo = nameShape.length && p.halo > 0 ? offset(nameShape, p.halo) : [];
    let body = union(init.contours, halo); // الحرف + الإطار حول الاسم (لون الحرف)
    // وصل القطع المنفصلة (نقاط، همزة...) بالجسم حتى تُطبع اللوحة واقفة بلا قطع معلّقة
    const br = bridges(union(body, nameShape), Math.max(2.5, Math.min(7, H * 0.035)));
    if (br.length) body = union(body, br);
    // الزخارف: تتوزّع تلقائياً على وجه الحرف، بعيداً عن الاسم وعن حواف الحرف
    let deco = {};
    if (p.decor) {
      const k = (p.decoSize ?? 100) / 100;
      const items = [];
      const add = (n, it) => { for (let i = 0; i < (n || 0); i++) items.push({ ...it }); };
      add(p.vines, { kind: 'vine', size: H * 0.4 * k, angles: [0, 0.25, -0.25, 0.5, -0.5], prefer: (u, v, j) => (1 - v) * 1.5 + (j % 2 ? u : 1 - u) * 1.5 });
      add(p.butterflies, { kind: 'butterfly', size: H * 0.24 * k, angles: [0, 0.3, -0.3], flip: true, prefer: (u, v, j) => v * 2 + (j % 2 ? 1 - u : u) });
      add(p.bows, { kind: 'bow', size: H * 0.19 * k, angles: [0, 0.3, -0.3], prefer: (u, v, j) => v * 2 + (j % 2 ? u : 1 - u) });
      add(p.roses, { kind: 'rose', size: H * 0.11 * k, spin: true });
      add(p.daisies, { kind: 'daisy', size: H * 0.1 * k, spin: true });
      add(p.hearts, { kind: 'heart', size: H * 0.07 * k, angles: [0, 0.3, -0.3] });
      add(p.sparkles, { kind: 'sparkle', size: H * 0.06 * k, angles: [0] });
      if (items.length) {
        const keepOut = nameShape.length ? offset(union(nameShape, halo), 1.2) : [];
        const free = difference(offset(init.contours, -1.5), keepOut);
        deco = scatter(free, items, { seed: p.layout || 1 }).layers;
      }
    }
    const decoAll = union(...Object.values(deco));

    // عمق دخول الاسم والزخارف في الحرف: طبقة أمامية فقط (الاسم ممكن يكون نافذ حتى الخلف)
    const front = Math.min(T, 1.6);
    const through = p.mode === 'through';
    const bodyFront = difference(body, nameShape, decoAll);
    const bodyRest = through && nameShape.length ? difference(body, nameShape) : body;
    const parts = [];
    const bodyGeos = [slab(bodyFront, 0, front), front < T ? slab(bodyRest, front, T - front) : null].filter(Boolean);
    const nameDepth = through ? T : front;
    const nameG = nameShape.length ? slab(nameShape, -p.proud, p.proud + nameDepth) : null;
    // إذا خرج الاسم عن الحرف بلا إطار، نضيف خلفه سماكة حتى لا يبقى معلّقاً
    const nameBack = nameShape.length && nameDepth < T ? difference(nameShape, body) : [];
    if (nameBack.length) bodyGeos.push(slab(nameBack, nameDepth, T - nameDepth));
    const dp = p.decoProud ?? 1.2;
    const DECO = [
      ['butterfly', 'الفراشات', p.butterflyColor],
      ['rose', 'الورد', p.roseColor],
      ['bow', 'الفيونكات', p.bowColor],
      ['leaf', 'الأغصان', p.leafColor],
      ['flower', 'الزهور', p.flowerColor],
    ];
    const decoGeos = [];
    for (const [key, label, color] of DECO) {
      if (!deco[key]?.length) continue;
      const g = slab(deco[key], -dp, dp + front);
      if (g) decoGeos.push({ name: label, color, geometry: g });
    }

    // كل شيء يقف على z = 0
    const all = bounds2(union(body, nameShape));
    const lift = (p.base ? p.baseH : 0) - all.minY;
    for (const g of bodyGeos) g.translate(0, 0, lift);
    if (nameG) nameG.translate(0, 0, lift);
    for (const d of decoGeos) d.geometry.translate(0, 0, lift);

    for (const g of bodyGeos) parts.push({ name: 'الحرف', color: p.initialColor, geometry: g });
    if (nameG) parts.push({ name: 'الاسم', color: p.nameColor, geometry: nameG });
    parts.push(...decoGeos);

    if (p.base) {
      const front0 = -Math.max(p.proud, p.decor ? p.decoProud ?? 1.2 : 0) - 2;
      const depth = Math.max(p.baseDepth, T - front0 + 2);
      const w = all.w + 12;
      const cy = front0 + depth / 2;
      const plate = roundRect(all.cx, cy, w, depth, Math.min(6, depth / 2));
      parts.push({ name: 'القاعدة', color: p.baseColor, geometry: extrude(plate, p.baseH, 0) });
    }
    return parts.filter((x) => x.geometry);
  },
};

export { place, bridges, slab };
