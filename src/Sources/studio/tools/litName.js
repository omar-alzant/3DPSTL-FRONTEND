/* eslint-disable import/no-anonymous-default-export */
// اسم مضيء بثلاثة أشكال:
//  • أحرف مضيئة من الأمام: أحرف مجوّفة بجدران ملوّنة وغطاء أمامي أبيض يمرّر الضوء، والشريط في الداخل.
//  • ضوء من الخلف (halo): أحرف مغلقة من الأمام ومفتوحة من الخلف، مرفوعة عن الحائط بأعمدة، فيخرج الضوء حولها.
//  • اسم على قاعدة مضيئة: الاسم يقف في شقّ فوق قاعدة مجوّفة فيها الإضاءة، والكهرباء من ظهر القاعدة.
// الكهرباء حسب اختيار الزبون: تقب شريط، مدخل USB-C، أو خانة بطارية بغطاء.
import { textBox } from '../lib/fonts.js';
import { union, difference, offset, circle, roundRect, bounds2, components, inside, extrude, merge } from '../lib/geo.js';
import { bridges } from './initialSign.js';
import { STRIPS, POWERS, isBattery, powerOptions } from '../lib/leds.js';

const LIGHTS = {
  ...STRIPS,
  ws2812: { label: 'قطع WS2812 دائرية 10 مم', w: 10.4 },
  led5: { label: 'LED عادي 5 مم', w: 5.3 },
};

/** نقطة داخل الشكل بعيدة عن حوافه (لتقب الشريط أو عمود التثبيت) */
function innerPoint(shape, r) {
  for (const d of [r * 1.6, r * 1.2, r]) {
    const reg = offset(shape, -d);
    if (!reg.length) continue;
    const b = bounds2(reg);
    if (inside(reg, [b.cx, b.cy])) return [b.cx, b.cy];
    const c = reg[0];
    return c[Math.floor(c.length / 2)];
  }
  return null;
}

/** جدران بارتفاع h فيها فتحة (مستطيل في المسقط) بين z0 و z1 — بلا عمليات مجسّمات ثقيلة */
function wallsWithHole(ring, h, hole, z0, z1) {
  if (!hole) return [extrude(ring, h, 0)];
  return [extrude(ring, z0, 0), extrude(difference(ring, hole), z1 - z0, z0), extrude(ring, h - z1, z1)];
}

/** علبة الكهرباء المنفصلة (USB-C أو بطارية): علبة مفتوحة من الأسفل + غطاء يُكبس، وفتحة للشريط و USB-C */
function powerBox(kind, ox, oy) {
  const P = POWERS[kind];
  const [lx, ly, lz] = P.box ? [P.box[1] + 2, P.box[0] + 2, P.box[2] + 2] : [26, 18, 12];
  const W = 2;
  const out = roundRect(ox, oy, lx + 2 * W, ly + 2 * W, 3);
  const cav = roundRect(ox, oy, lx, ly, 1.5);
  const ring = difference(out, cav);
  // USB-C في جهة، وتقب الشريط في الجهة المقابلة
  const holes = [roundRect(ox + lx / 2 + W / 2, oy, W * 3, 5.5)];
  if (kind === 'usbc') holes.push(roundRect(ox - lx / 2 - W / 2, oy, W * 3, P.open[0]));
  const z0 = kind === 'usbc' ? 2.4 : lz / 2 - 2.75, z1 = kind === 'usbc' ? 2.4 + P.open[1] : lz / 2 + 2.75;
  const box = merge([...wallsWithHole(ring, lz, union(...holes), z0, z1), extrude(out, W, lz)]);
  const lid = merge([extrude(out, 1.6, -1.6), extrude(difference(offset(cav, -0.25), offset(cav, -1.85)), 3, 0)]);
  return { box, lid };
}

export default {
  id: 'lit-name',
  name: 'اسم مضيء',
  description: 'اسم يضيء بشريط LED: أحرف مضيئة من الأمام، أو ضوء من خلف الأحرف على الحائط، أو اسم على قاعدة مضيئة. مع تقب للشريط أو مدخل USB-C أو خانة بطارية.',
  category: 'ديكور',
  params: [
    { key: 'text', label: 'الاسم', type: 'text', default: 'نور', maxLength: 14 },
    { key: 'font', label: 'الخط', type: 'font', sample: ['text'], default: 'lalezar' },
    { key: 'style', label: 'شكل الإضاءة', type: 'select', default: 'front', options: [
      { value: 'front', label: 'أحرف مضيئة من الأمام' },
      { value: 'halo', label: 'ضوء من الخلف (halo)' },
      { value: 'base', label: 'اسم على قاعدة مضيئة' },
    ] },
    { key: 'height', label: 'ارتفاع الحروف', type: 'number', min: 30, max: 200, step: 1, unit: 'مم', default: 80 },
    { key: 'grow', label: 'تسمين الحروف', type: 'number', min: 0, max: 8, step: 0.5, unit: 'مم', default: 2, help: 'يعرّض الحروف لتتّسع للإضاءة داخلها' },
    { key: 'depth', label: 'عمق الحروف', type: 'number', min: 12, max: 60, step: 1, unit: 'مم', default: 25, show: (p) => p.style !== 'base' },
    { key: 'gap', label: 'البُعد عن الحائط', type: 'number', min: 6, max: 40, step: 1, unit: 'مم', default: 15, show: (p) => p.style === 'halo' },
    { key: 'thick', label: 'سماكة الاسم', type: 'number', min: 3, max: 10, step: 0.5, unit: 'مم', default: 5, show: (p) => p.style === 'base' },

    { key: 'light', label: 'نوع الإضاءة', type: 'select', default: 'strip8', group: 'الإضاءة', options: Object.entries(LIGHTS).map(([value, v]) => ({ value, label: v.label })) },
    { key: 'wall', label: 'سماكة الجدار', type: 'number', min: 1.2, max: 3, step: 0.2, unit: 'مم', default: 1.6, group: 'الإضاءة', show: (p) => p.style !== 'base' },
    { key: 'faceT', label: 'سماكة الوجه الأبيض', type: 'number', min: 0.6, max: 2.4, step: 0.2, unit: 'مم', default: 1.2, group: 'الإضاءة', help: 'أرقّ = ضوء أقوى، وأسمك = ضوء أنعم', show: (p) => p.style === 'front' },

    { key: 'power', label: 'الكهرباء', type: 'select', default: 'wire', group: 'الكهرباء', options: powerOptions() },
    { key: 'wireD', label: 'قطر تقب الشريط', type: 'number', min: 3, max: 8, step: 0.5, unit: 'مم', default: 5, group: 'الكهرباء', show: (p) => p.power === 'wire' },

    { key: 'wallColor', label: 'لون الجدران', type: 'color', default: '#1d1d1f', group: 'الألوان' },
    { key: 'faceColor', label: 'لون الجزء المضيء', type: 'color', default: '#f6f6f2', group: 'الألوان', help: 'اطبعه بخيط أبيض أو شفاف (PLA أو PETG)' },
  ],
  fonts: (p) => [p.font],
  build(p, fonts) {
    const text = (p.text || '').trim();
    if (!text) throw new Error('اكتب الاسم');
    const f = fonts[p.font];
    const L0 = textBox(f, text, { height: p.height, maxWidth: 270, cx: 0, cy: 0 }).contours;
    const L = p.grow ? offset(L0, p.grow) : L0;
    const lb = bounds2(L);
    const light = LIGHTS[p.light] || LIGHTS.strip8;
    const parts = [];
    const pw = p.power || 'none';

    if (p.style === 'base') return buildBase(p, L, lb, light, pw);

    const W = p.wall;
    const inner = offset(L, -W);
    if (!offset(inner, -(light.w / 2)).length)
      throw new Error('الحروف رفيعة على الإضاءة — كبّر الحروف أو زِد «تسمين الحروف» أو اختر إضاءة أضيق');
    const ring = difference(L, inner);
    const D = p.depth;

    if (p.style === 'front') {
      // ظهر يجمع الحروف + جدران + وجه أبيض بلسان يدخل في الحرف
      const backT = 2;
      let back = union(L, bridges(L, Math.max(4, p.height * 0.06)));
      if (pw === 'wire') {
        const holes = components(L).map((c) => innerPoint([c[0]], p.wireD / 2 + light.w / 2)).filter(Boolean).map(([x, y]) => circle(x, y, p.wireD / 2, 24));
        if (holes.length) back = difference(back, union(...holes));
      }
      parts.push({ name: 'الجدران والظهر', color: p.wallColor, geometry: merge([extrude(back, backT, 0), extrude(ring, D, backT)]) });
      parts.push({ name: 'الوجه المضيء', color: p.faceColor, geometry: merge([extrude(L, p.faceT, backT + D), extrude(offset(inner, -0.25), 1.2, backT + D - 1.2)]) });
    } else {
      // halo: وجه مغلق + جدران، مفتوح من الخلف، وأعمدة تبعده عن الحائط
      const faceT = 2;
      const posts = components(L).map((c) => innerPoint([c[0]], 4.5)).filter(Boolean).map(([x, y]) => circle(x, y, 4, 24));
      const g = [extrude(ring, D, 0), extrude(L, faceT, D)];
      if (posts.length) g.push(extrude(union(...posts), D + p.gap, -p.gap));
      parts.push({ name: 'الأحرف', color: p.wallColor, geometry: merge(g) });
    }
    if (pw === 'usbc' || isBattery(pw)) {
      const { box, lid } = powerBox(pw, lb.maxX + 40, lb.minY + 20);
      parts.push({ name: 'علبة الكهرباء', color: p.wallColor, geometry: box }, { name: 'غطاء العلبة', color: p.wallColor, geometry: lid });
    }
    return parts;
  },
};

/** اسم واقف في شقّ فوق قاعدة مجوّفة مضيئة */
function buildBase(p, L, lb, light, pw) {
  const T = p.thick;
  // قطعة الاسم: الحروف مع إطار صغير يجمعها، وشريط سفلي، ولسان يدخل في الشقّ
  let S = offset(L, 2.5);
  S = union(...components(S).map((c) => [c[0]]));
  const sb0 = bounds2(S);
  S = union(S, roundRect(sb0.cx, sb0.minY + 3, sb0.w * 0.92, 6, 2));
  const sb = bounds2(S);
  const P = POWERS[pw];
  const batt = P?.box;
  const Wb = 2.4;
  const Lb = Math.max(sb.w + 24, batt ? batt[1] + 24 : 0, 70);
  if (Lb > 290) throw new Error('القاعدة أعرض من سرير الطابعة — صغّر الحروف أو قصّر الاسم');
  const stripD = light.w + 4;
  const Dp = Math.max(36, batt ? stripD + batt[0] + 16 : 0);
  const Hb = Math.max(24, batt ? batt[2] + 8 : 0);
  const tabW = Math.min(sb.w * 0.85, Lb - 16), tabH = 5;
  S = union(S, roundRect(sb.cx, sb.minY - tabH / 2 + 0.5, tabW, tabH + 1));
  const slotY = batt ? -Dp / 2 + Wb + stripD / 2 + 2 : 0;

  // القاعدة: صندوق مفتوح من الأسفل وسقف فيه الشقّ
  const outer = roundRect(0, 0, Lb, Dp, 6);
  const cav = roundRect(0, 0, Lb - 2 * Wb, Dp - 2 * Wb, 3);
  const slot = roundRect(0, slotY, tabW + 0.6, T + 0.5);
  // فتحة الكهرباء في الجدار الخلفي
  let hole = null, z0 = 0, z1 = 0;
  if (pw === 'wire') { hole = roundRect(Lb / 2 - 18, Dp / 2 - Wb / 2, p.wireD, Wb * 3); z0 = 3; z1 = 3 + p.wireD; }
  else if (pw === 'usbc') { hole = roundRect(0, Dp / 2 - Wb / 2, P.open[0], Wb * 3); z0 = 3; z1 = 3 + P.open[1]; }
  const base = merge([...wallsWithHole(difference(outer, cav), Hb - 2.4, hole, z0, z1), extrude(difference(outer, slot), 2.4, Hb - 2.4)]);

  // الغطاء السفلي: يُكبس في القاعدة، وعليه حاجزان يمسكان شريط الإضاءة تحت الشقّ
  const plug = offset(cav, -0.25);
  const ribs = [-1, 1].map((s) => roundRect(0, slotY + s * (light.w / 2 + 0.9), Lb - 2 * Wb - 8, 1.2));
  const lidG = [extrude(outer, 1.6, -1.6), extrude(difference(plug, offset(plug, -1.6)), 3, 0), extrude(union(...ribs), 2.2, 0)];
  if (batt) {
    // مكان البطارية في الخلف بحاجز حوله
    const bx = roundRect(0, Dp / 2 - Wb - batt[0] / 2 - 3, batt[1] + 1, batt[0] + 1, 2);
    lidG.push(extrude(difference(offset(bx, 1.4), bx), 4, 0));
  }

  // الاسم واقف: الشكل المسطّح يدور ليصبح في المستوى (x,z)، وأسفل اللسان داخل القاعدة
  const name = extrude(S, T, 0);
  name.rotateX(Math.PI / 2); // (x,y,z) → (x,-z,y)
  const nb = bounds2(S);
  name.translate(-nb.cx, slotY + T / 2, (Hb - tabH) - nb.minY);

  return [
    { name: 'القاعدة', color: p.wallColor, geometry: base },
    { name: 'الغطاء السفلي', color: p.wallColor, geometry: merge(lidG) },
    { name: 'الاسم', color: p.faceColor, geometry: name },
  ];
}
