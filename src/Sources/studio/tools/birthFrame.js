/* eslint-disable import/no-anonymous-default-export */
// إطار المولود ثلاثي الأبعاد: غرفة طفل صغيرة بارزة داخل إطار (صندوق ظل).
// الاسم بارز في الأعلى، والطول على قميص المولود، والوزن على الميزان، والتاريخ على السرير، والساعة على الخزانة،
// مع غيوم ونجوم وتاج ونقشة قلوب على الجدار. يُطبع مسطّحاً بقطعة واحدة وبأربعة ألوان،
// إما لوحةً داخليةً لإطار جاهز وإما مع إطار مطبوع. كل الرسوم مرسومة هنا بالكود (تصميم خاص بنا).
import { textBox } from '../lib/fonts.js';
import { union, difference, intersection, offset, circle, roundRect, extrude, bounds2 } from '../lib/geo.js';
import { outlineShape } from '../lib/outlines.js';
import { registerDecor, scatter } from '../lib/decor.js';
import { NURSERY, nurseryShape, nurseryOptions } from '../lib/nursery.js';

// ——— أدوات رسم (الوحدة: مم عند المقاس المرجعي 180×130) ———
const sgn = (c) => {
  let a = 0;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += (c[j][0] + c[i][0]) * (c[j][1] - c[i][1]);
  return a;
};
const P = (pts) => union([sgn(pts) > 0 ? [...pts].reverse() : pts]);
const move = (cs, dx, dy, k = 1) => cs.map((c) => c.map(([x, y]) => [x * k + dx, y * k + dy]));
const ring = (cs, w) => difference(cs, offset(cs, -w));
function bar(x1, y1, x2, y2, w) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = (-(y2 - y1) / len) * (w / 2), ny = ((x2 - x1) / len) * (w / 2);
  return union(P([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]]), circle(x1, y1, w / 2, 16), circle(x2, y2, w / 2, 16));
}
const soft = (cs, r) => offset(offset(offset(offset(cs, -r), r), r), -r);
const heart = (cx, cy, s) => move(outlineShape('heart', s * 1.08, s), cx, cy);

// كل عنصر يرجع { base: شكل القطعة البيضاء, top: تفاصيل ملوّنة فوقها } ومرسوم حول نقطة أصل خاصة به.
// الخزانة ذات الأدراج (الأصل: منتصف القاعدة)
function dresser(w, h, drawers) {
  const legH = h * 0.08;
  const base = union(roundRect(0, legH + (h - legH) / 2, w, h - legH, 1.6),
    roundRect(-w / 2 + 3, legH / 2, 3, legH + 0.5, 0.6), roundRect(w / 2 - 3, legH / 2, 3, legH + 0.5, 0.6));
  const top = [];
  const y0 = legH + 2, y1 = h - 3;
  const dh = (y1 - y0) / drawers;
  for (let i = 0; i < drawers; i++) {
    const cy = y0 + dh * (i + 0.5);
    top.push(ring(roundRect(0, cy, w - 4, dh - 1.4, 1), 0.9));
    top.push(heart(0, cy, Math.min(4, dh * 0.45)));
  }
  top.push(roundRect(0, h - 1.4, w, 1.2, 0.5));
  return { base, top: union(...top) };
}

// ميزان الأطفال مع شاشة الوزن (الأصل: منتصف القاعدة)
function scale(f, text, w) {
  const h = w * 0.82;
  const tray = soft(P([[-w / 2, h - 3.2], [w / 2, h - 3.2], [w / 2 - 2, h], [-w / 2 + 2, h]]), 0.8);
  const body = roundRect(0, (h - 4.4) / 2, w * 0.86, h - 4.4, 3);
  const neck = roundRect(0, h - 3.8, w * 0.3, 1.6);
  const base = union(tray, body, neck);
  const top = [ring(offset(body, -0.8), 0.9)];
  if (text) top.push(textBox(f, text, { height: h * 0.2, maxWidth: w * 0.62, cx: 0, cy: (h - 4.4) * 0.48 }).contours);
  top.push(roundRect(0, (h - 4.4) * 0.2, w * 0.35, 1, 0.5));
  return { base, top: union(...top) };
}

// قميص المولود (بودي) مع الطول (الأصل: المركز)
function onesie(f, text, s) {
  const k = s / 38;
  const neck = [];
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI + (i / 12) * Math.PI;
    neck.push([Math.cos(a) * 5.5, 15 + Math.sin(a) * 4]);
  }
  const pts = [[-14, 12.5], [-19, 5.5], [-14.5, 1], [-11, 3.5], [-11, -8], [-5.5, -15], [5.5, -15], [11, -8], [11, 3.5], [14.5, 1], [19, 5.5], [14, 12.5], ...neck.reverse().map(([x, y]) => [-x, y])];
  const base = move(soft(P(pts.map(([x, y]) => [x, y])), 1.2), 0, 0, k);
  const top = [ring(base, 1.3)];
  if (text) top.push(textBox(f, text, { height: 6.5 * k, maxWidth: 17 * k, cx: 0, cy: -1.5 * k }).contours);
  top.push(circle(-2.5 * k, -12 * k, 0.8 * k, 16), circle(2.5 * k, -12 * k, 0.8 * k, 16));
  return { base, top: union(...top) };
}

// سرير الطفل مع التاريخ (الأصل: منتصف القاعدة)
function crib(f, text, w, h) {
  const post = 3.4, railT = h - 6, railB = h * 0.2;
  const parts = [
    roundRect(-w / 2 + post / 2, h / 2, post, h, 1), roundRect(w / 2 - post / 2, h / 2, post, h, 1),
    circle(-w / 2 + post / 2, h + 1.2, 2.4, 24), circle(w / 2 - post / 2, h + 1.2, 2.4, 24),
    roundRect(0, railT, w - post, 2.6), roundRect(0, railB, w - post, 3),
  ];
  const n = Math.max(5, Math.round((w - 2 * post) / 5));
  for (let i = 1; i < n; i++) parts.push(roundRect(-w / 2 + post + ((w - 2 * post) * i) / n, (railB + railT) / 2, 1.8, railT - railB));
  const plaque = roundRect(0, (railB + railT) / 2 - 0.5, w - post * 2 - 6, Math.min(10, (railT - railB) * 0.5), 2);
  parts.push(plaque);
  const base = union(...parts);
  const top = [ring(offset(plaque, -0.7), 0.8)];
  if (text) {
    const b = bounds2(plaque);
    top.push(textBox(f, text, { height: b.h * 0.52, maxWidth: b.w - 6, cx: 0, cy: b.cy }).contours);
  }
  return { base, top: union(...top) };
}

// خزانة طويلة بقوس وفيها ساعة الولادة (الأصل: منتصف القاعدة)
function wardrobe(f, text, w, h) {
  const r = w / 2;
  const base = union(roundRect(0, (h - r) / 2, w, h - r), circle(0, h - r, r, 64));
  const niche = union(roundRect(0, (h * 0.42 + h - r) / 2, w - 6, h - r - h * 0.42), circle(0, h - r, r - 3, 64));
  const top = [ring(niche, 0.9)];
  const doorH = h * 0.36;
  for (const sx of [-1, 1]) {
    const door = roundRect(sx * (w / 4 - 0.25), 2.5 + doorH / 2, w / 2 - 3.5, doorH, 1);
    top.push(ring(door, 0.9), circle(sx * 2.6, 2.5 + doorH * 0.6, 0.9, 16));
  }
  // الساعة
  const cy = (h * 0.42 + h - 3) / 2;
  const cr = Math.min((w - 6) / 2 - 2.8, (h - 3 - h * 0.42) / 2 - 4.5);
  top.push(ring(circle(0, cy, cr, 64), 1), bar(-cr * 0.55, cy + cr * 0.95, -cr * 0.85, cy + cr * 1.2, 1.6), bar(cr * 0.55, cy + cr * 0.95, cr * 0.85, cy + cr * 1.2, 1.6));
  if (text) top.push(textBox(f, text, { height: cr * 0.5, maxWidth: cr * 1.45, cx: 0, cy }).contours);
  return { base, top: union(...top.filter((x) => x.length)) };
}

// مصباح أرضي ينحني فوق السرير (الأصل: قاعدة العمود)
function lamp(h, reach) {
  const pts = [];
  const r = Math.min(10, reach * 0.6);
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI - (i / 10) * (Math.PI / 2);
    pts.push([r + Math.cos(a) * r, h - r + Math.sin(a) * r]);
  }
  const pole = union(bar(0, 1.5, 0, h - r, 1.8), bar(r, h, reach, h, 1.8), ...pts.slice(1).map((p, i) => bar(pts[i][0], pts[i][1], p[0], p[1], 1.8)),
    roundRect(0, 0.8, 9, 1.8, 0.9), bar(reach, h, reach, h - 3, 1.4));
  const shade = union(P(Array.from({ length: 17 }, (_, i) => {
    const a = (i / 16) * Math.PI;
    return [reach + Math.cos(a) * 6.5, h - 8.5 + Math.sin(a) * 6];
  })), roundRect(reach, h - 8.8, 14, 1.4, 0.7));
  return { pole, shade };
}

function crown(cx, cy, s) {
  const w = s, h = s * 0.62;
  const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h * 0.25], [w * 0.25, -h * 0.05], [0, h * 0.35], [-w * 0.25, -h * 0.05], [-w / 2, h * 0.25]];
  return union(soft(P(pts.map(([x, y]) => [cx + x, cy + y])), s * 0.03),
    circle(cx - w / 2, cy + h * 0.3, s * 0.08, 16), circle(cx, cy + h * 0.42, s * 0.09, 16), circle(cx + w / 2, cy + h * 0.3, s * 0.08, 16));
}

const THEMES = {
  girl: { wall: '#f9c9db', white: '#ffffff', accent: '#e0559a', gold: '#f3c33f' },
  boy: { wall: '#c8e2f7', white: '#ffffff', accent: '#3b7bd0', gold: '#f3c33f' },
  beige: { wall: '#f1e3cf', white: '#ffffff', accent: '#c07f4f', gold: '#e8b43c' },
  mint: { wall: '#cdeee0', white: '#ffffff', accent: '#3fa580', gold: '#f3c33f' },
};

export default {
  id: 'birth-frame',
  name: 'إطار مولود ثلاثي الأبعاد',
  description: 'غرفة طفل صغيرة بارزة داخل إطار: اسم المولود وطوله ووزنه وتاريخ ووقت ولادته على قطع الأثاث، مع غيوم ونجوم وتاج. تُطبع بأربعة ألوان لإطار جاهز أو مع إطار مطبوع.',
  category: 'هدايا',
  params: [
    { key: 'name', label: 'اسم المولود', type: 'text', default: 'ليان', group: 'المولود', maxLength: 16 },
    { key: 'date', label: 'التاريخ (على السرير)', type: 'text', default: '12/9/2026', group: 'المولود', maxLength: 14, dir: 'ltr' },
    { key: 'time', label: 'الساعة (على الخزانة)', type: 'text', default: '5:00 PM', group: 'المولود', maxLength: 9, dir: 'ltr' },
    { key: 'weight', label: 'الوزن (على الميزان)', type: 'text', default: '3100 g', group: 'المولود', maxLength: 9 },
    { key: 'length', label: 'الطول (على القميص)', type: 'text', default: '49 cm', group: 'المولود', maxLength: 8 },

    { key: 'nameFont', label: 'خط الاسم', type: 'font', sample: ['name'], default: 'ruqaa', group: 'الخطوط' },
    { key: 'font', label: 'خط التفاصيل', type: 'font', sample: ['date', 'weight'], default: 'baloo', group: 'الخطوط' },

    { key: 'dresser', label: 'خزانة الأدراج والميزان', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'cabinet', label: 'خزانة صغيرة', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'crib', label: 'السرير مع التاريخ', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'lamp', label: 'مصباح فوق السرير', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'wardrobe', label: 'خزانة طويلة مع الساعة', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'onesie', label: 'قميص المولود مع الطول', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'clouds', label: 'غيوم', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'stars', label: 'نجوم وتاج', type: 'checkbox', default: true, group: 'عناصر الغرفة' },
    { key: 'pattern', label: 'نقشة قلوب على الجدار', type: 'checkbox', default: true, group: 'عناصر الغرفة' },

    { key: 'extras', label: 'أشكال إضافية', type: 'select', pictures: true, multi: true, default: '', group: 'أشكال إضافية', options: nurseryOptions(),
      help: 'اختر شكلاً أو أكثر، ويوضع كلٌّ منها تلقائياً في مكان فارغ من الغرفة' },
    { key: 'extraSize', label: 'حجم الأشكال الإضافية', type: 'number', min: 14, max: 40, step: 1, unit: 'مم', default: 24, group: 'أشكال إضافية', show: (p) => !!p.extras },
    { key: 'extraSeed', label: 'تبديل أماكن الأشكال', type: 'number', min: 1, max: 30, step: 1, default: 1, group: 'أشكال إضافية', show: (p) => !!p.extras,
      help: 'غيّر الرقم لتجربة ترتيب آخر' },

    { key: 'mode', label: 'الإطار', type: 'select', default: 'insert', group: 'المقاس',
      options: [{ value: 'insert', label: 'لوحة داخلية لإطار جاهز' }, { value: 'box', label: 'مع إطار مطبوع' }] },
    { key: 'width', label: 'العرض', type: 'number', min: 120, max: 260, step: 1, unit: 'مم', default: 180, group: 'المقاس',
      help: 'لإطار جاهز: قِس العرض من داخل الإطار وأنقص منه نصف مليمتر' },
    { key: 'height', label: 'الارتفاع', type: 'number', min: 90, max: 200, step: 1, unit: 'مم', default: 130, group: 'المقاس' },
    { key: 'depth', label: 'عمق الإطار المطبوع', type: 'number', min: 20, max: 50, step: 1, unit: 'مم', default: 30, group: 'المقاس', show: (p) => p.mode === 'box' },
    { key: 'pop', label: 'بروز المجسّمات', type: 'number', min: 50, max: 160, step: 5, unit: '%', default: 100, group: 'المقاس', help: 'يتحكم في عمق الأثاث والاسم' },

    { key: 'theme', label: 'الألوان', type: 'select', default: 'girl', group: 'الألوان',
      options: [{ value: 'girl', label: 'وردي (بنت)' }, { value: 'boy', label: 'أزرق (ولد)' }, { value: 'beige', label: 'بيج' }, { value: 'mint', label: 'نعناعي' }, { value: 'custom', label: 'ألوان خاصة' }] },
    { key: 'wallColor', label: 'لون الجدار', type: 'color', default: '#f9c9db', group: 'الألوان', show: (p) => p.theme === 'custom' },
    { key: 'whiteColor', label: 'لون الأثاث والغيوم', type: 'color', default: '#ffffff', group: 'الألوان', show: (p) => p.theme === 'custom' },
    { key: 'accentColor', label: 'لون الاسم والكتابة', type: 'color', default: '#e0559a', group: 'الألوان', show: (p) => p.theme === 'custom' },
    { key: 'goldColor', label: 'لون النجوم والتاج', type: 'color', default: '#f3c33f', group: 'الألوان', show: (p) => p.theme === 'custom' },
  ],
  fonts: (p) => [p.nameFont, p.font],
  build(p, fonts) {
    const W = p.width, H = p.height;
    const box = p.mode === 'box';
    const wallT = 8;
    if (box && W + 2 * wallT > 300) throw new Error(`الإطار المطبوع أكبر من سرير الطابعة — صغّر العرض إلى ${300 - 2 * wallT} مم أو أقل`);
    const C = p.theme === 'custom' ? { wall: p.wallColor, white: p.whiteColor, accent: p.accentColor, gold: p.goldColor } : THEMES[p.theme] || THEMES.girl;
    const ax = W / 180, ay = H / 130, k = Math.min(ax, ay);
    const pop = (p.pop || 100) / 100;
    const T = 2.4; // سماكة اللوحة الخلفية
    const fName = fonts[p.nameFont], f = fonts[p.font];
    const floor = -H / 2 + 3 * k;
    const X = (x) => x * ax;
    const Y = (y) => y * ay;

    // كل قطعة: شكل + ارتفاع + لون + تفاصيل فوقها. الترتيب = الأولوية (الأعلى يقتطع من الأدنى)
    const items = [];
    const add = (label, base, h, color, top) => base?.length && items.push({ label, base, h: h * pop, color, top });

    // الاسم
    let nameB = null;
    if (p.name) {
      const tb = textBox(fName, p.name, { height: 34 * k, maxWidth: X(110), cx: X(-14), cy: Y(32) });
      add('الاسم', tb.contours, 5, C.accent);
      nameB = bounds2(tb.contours);
    }
    if (p.onesie) {
      const o = onesie(f, p.length, 36 * k);
      add('القميص', move(o.base, X(32), Y(-3)), 3, C.white, move(o.top, X(32), Y(-3)));
    }
    if (p.dresser) {
      const sc = scale(f, p.weight, 24 * k);
      const dh = 26 * k;
      add('الميزان', move(sc.base, X(-62), floor + dh), 4, C.white, move(sc.top, X(-62), floor + dh));
    }
    if (p.wardrobe) {
      const wd = wardrobe(f, p.time, 28 * k, 58 * k);
      add('الخزانة الطويلة', move(wd.base, X(66), floor), 8, C.white, move(wd.top, X(66), floor));
    }
    if (p.crib) {
      const cb = crib(f, p.date, 56 * k, 34 * k);
      add('السرير', move(cb.base, X(13), floor), 6, C.white, move(cb.top, X(13), floor));
    }
    if (p.dresser) {
      const d = dresser(38 * k, 26 * k, 3);
      add('خزانة الأدراج', move(d.base, X(-62), floor), 8, C.white, move(d.top, X(-62), floor));
    }
    if (p.cabinet) {
      const d = dresser(22 * k, 21 * k, 2);
      add('الخزانة الصغيرة', move(d.base, X(-31), floor), 7, C.white, move(d.top, X(-31), floor));
    }
    if (p.lamp) {
      const lp = lamp(64 * k, X(14) + 2 * k);
      const lx = X(-17);
      add('غطاء المصباح', move(lp.shade, lx, floor), 3.5, C.gold);
      add('المصباح', move(lp.pole, lx, floor), 3, C.white);
    }
    const panel = roundRect(0, 0, W, H, box ? 0 : 1.5, 6);
    // الأشكال الإضافية: تُوزَّع تلقائياً على المساحة الفارغة (الأرضية منها تُفضّل الأسفل، فتقف على الأثاث)
    let extrasArea = [];
    const picked = String(p.extras || '').split(',').filter((v) => NURSERY.some((o) => o.value === v));
    if (picked.length) {
      const used = offset(union(...items.map((it) => it.base)), 2);
      const free = difference(offset(panel, -3), used);
      const list = picked.map((v) => {
        registerDecor('nursery-' + v, () => nurseryShape(v, f));
        const floorItem = NURSERY.find((o) => o.value === v).floor;
        return { kind: 'nursery-' + v, size: p.extraSize * k, prefer: floorItem ? (u, vv) => (1 - vv) * 5 : (u, vv) => vv * 1.5 };
      });
      const { layers, placed } = scatter(free, list, { seed: p.extraSeed || 1, gap: 1.5 });
      if (placed < picked.length) throw new Error('لم يتّسع المكان لكل الأشكال الإضافية — صغّر حجمها أو أخفِ بعض الأثاث');
      add('الأشكال الإضافية', layers.base, 4, C.white, layers.top);
      add('الأشكال الإضافية', layers.accent, 2.5, C.accent);
      add('الأشكال الإضافية', layers.gold, 2.5, C.gold);
      extrasArea = offset(union(layers.base || [], layers.accent || [], layers.gold || []), 1.5);
    }
    const clear = (cs) => !extrasArea.length || !intersection(cs, extrasArea).length;
    if (p.stars) {
      const st = [move(outlineShape('star', 10 * k, 9.5 * k), X(-72), Y(38))];
      if (nameB) st.push(crown(nameB.maxX + 5 * k, nameB.maxY - 1 * k, 12 * k));
      st.push(move(outlineShape('star', 7 * k, 6.6 * k), X(64), Y(14)), move(outlineShape('star', 6 * k, 5.7 * k), X(-40), Y(6)));
      add('النجوم والتاج', union(...st.filter(clear)), 2, C.gold);
    }
    if (p.clouds) {
      const cl = [[-74, 54, 20], [-34, 57, 16], [24, 56, 20], [68, 52, 18], [-50, 14, 14], [72, 29, 15], [48, 30, 11], [-6, 12, 12], [-80, -8, 12]];
      add('الغيوم', union(...cl.map(([x, y, s]) => move(outlineShape('cloud', s * k, (s / 1.6) * k), X(x), Y(y))).filter(clear)), 1.6, C.white);
    }
    if (p.pattern) {
      const hs = [];
      const step = 13 * k;
      for (let r = 0, y = -H / 2 + step / 2; y < H / 2; y += step * 0.866, r++)
        for (let x = -W / 2 + (r % 2 ? step : step / 2); x < W / 2; x += step) hs.push(heart(x, y, 3 * k));
      add('نقشة القلوب', intersection(union(...hs), offset(panel, -2)), 0.4, C.white);
    }

    // ——— بناء القطع بلا تداخل ———
    const parts = [];
    let base;
    if (box) {
      const outer = roundRect(0, 0, W + 2 * wallT, H + 2 * wallT, 3, 8);
      base = extrude(outer, T, 0);
      parts.push({ name: 'الجدار', color: C.wall, geometry: base });
      parts.push({ name: 'الإطار', color: C.white, geometry: extrude(difference(outer, panel), p.depth - T, T) });
    } else {
      parts.push({ name: 'الجدار', color: C.wall, geometry: extrude(panel, T, 0) });
    }
    const inPanel = offset(panel, -0.4);
    let taken = [];
    const byColor = {};
    const push = (color, label, geom) => {
      if (!geom) return;
      (byColor[color] = byColor[color] || { label, list: [] }).list.push(geom);
    };
    for (const it of items) {
      let sh = intersection(it.base, inPanel);
      if (taken.length) sh = difference(sh, taken);
      sh = offset(offset(sh, -0.2), 0.2);
      if (!sh.length) continue;
      push(it.color, it.label, extrude(sh, it.h, T));
      if (it.top?.length) {
        let top = intersection(it.top, offset(sh, -0.3));
        top = offset(offset(top, -0.15), 0.15);
        if (top.length) push(C.accent, 'الكتابة والتفاصيل', extrude(top, 0.6, T + it.h));
      }
      taken = union(taken, it.base);
    }
    const NAMES = { [C.accent]: 'الاسم والكتابة', [C.white]: 'الأثاث والغيوم', [C.gold]: 'النجوم والتاج' };
    for (const [color, { label, list }] of Object.entries(byColor)) {
      for (const g of list) parts.push({ name: NAMES[color] || label, color, geometry: g });
    }
    return parts.filter((x) => x.geometry);
  },
};
