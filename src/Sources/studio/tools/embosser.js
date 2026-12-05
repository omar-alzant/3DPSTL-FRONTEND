/* eslint-disable import/no-anonymous-default-export */
// Paper embosser: two plates joined by a hinge that prints in place (no assembly), like the joints of a flexi toy:
// no pin at all. Each hinge piece of plate A ends in a 45° cone that sits in a cone-shaped socket of the next
// piece (plate B), with a gap all round. 45° slopes print without supports and nothing hangs flat, so nothing
// sags onto the part next to it; the pieces also stay well apart at the bed.
// One plate has the name standing up, the other the same name sunk in, folded over so they meet:
// put paper or card between them, press, and the name comes out raised on the paper.
//   - laid flat for printing: the hinge runs along x at y = 0, plate A (raised) at y > 0, plate B (sunk) at y < 0
//   - closing turns B over the hinge axis: (x, y, z) → (x, −y, 2r − z), so B's face lands paperGap above A's face
import { textBox } from '../lib/fonts.js';
import { traceImage } from '../lib/trace.js';
import { THREE, clean, union, difference, intersection, offset, roundRect, bounds2, extrude, add, subtract } from '../lib/geo.js';

const flipY = (cs) => cs.map((c) => c.map(([x, y]) => [x, -y]).reverse());

/** a round piece along x, around the hinge axis (y = 0, z = r) */
function knuckle(x0, x1, r) {
  const g = new THREE.CylinderGeometry(r, r, x1 - x0, 56);
  g.rotateZ(-Math.PI / 2); // cylinder along x
  g.translate((x0 + x1) / 2, 0, r);
  return clean(g);
}

/** a cone along x on the hinge axis: radius `rBase` at x = xBase, coming to a point at x = xTip */
function cone(xBase, xTip, rBase, r) {
  const len = Math.abs(xTip - xBase);
  const g = new THREE.CylinderGeometry(0, rBase, len, 48); // point at +y, base at −y
  g.rotateZ(xTip > xBase ? -Math.PI / 2 : Math.PI / 2); // point towards xTip
  g.translate((xBase + xTip) / 2, 0, r);
  return clean(g);
}

export default {
  id: 'embosser',
  name: 'ختم نافر للورق',
  description: 'مكبس بمفصلة يُطبع جاهزاً: الاسم أو الشعار بارز في جهة وغائر في الجهة الأخرى. تضع الورقة في الوسط وتضغط، فيظهر الاسم نافراً على الورق. للبطاقات والأكياس وعلب الهدايا.',
  category: 'أعمال',
  params: [
    { key: 'line1', label: 'السطر الأول', type: 'text', default: '3DSTL', maxLength: 24, group: 'النص' },
    { key: 'line2', label: 'السطر الثاني (اختياري)', type: 'text', default: '', maxLength: 30, group: 'النص' },
    { key: 'font', label: 'الخط', type: 'font', sample: ['line1', 'line2'], default: 'cairo-black', group: 'النص' },
    { key: 'logo', label: 'شعار (اختياري)', type: 'image', samplePic: false, default: '', group: 'الشعار', maxSize: 400 },
    { key: 'logoDark', label: 'قتامة الشعار', type: 'number', min: 10, max: 90, step: 1, unit: '%', default: 50, group: 'الشعار', show: (p) => !!p.logo },
    { key: 'logoPos', label: 'مكان الشعار', type: 'select', default: 'side', group: 'الشعار', show: (p) => !!p.logo,
      options: [{ value: 'side', label: 'جنب النص' }, { value: 'top', label: 'فوق النص' }, { value: 'only', label: 'الشعار وحده' }] },

    { key: 'width', label: 'عرض الختم', type: 'number', min: 30, max: 100, step: 1, unit: 'مم', default: 60, group: 'الحجم' },
    { key: 'height', label: 'طول الختم', type: 'number', min: 18, max: 60, step: 1, unit: 'مم', default: 26, group: 'الحجم' },
    { key: 'relief', label: 'عمق النفرة', type: 'number', min: 0.6, max: 2, step: 0.1, unit: 'مم', default: 1, group: 'الحجم' },
    { key: 'paper', label: 'سماكة الورق', type: 'number', min: 0.1, max: 0.8, step: 0.05, unit: 'مم', default: 0.3, group: 'الحجم' },
    { key: 'play', label: 'فراغ المفصلة', type: 'number', min: 0.3, max: 0.8, step: 0.05, unit: 'مم', default: 0.45, group: 'الحجم' },
    { key: 'plateT', label: 'سماكة اللوحتين', type: 'number', min: 3, max: 6, step: 0.1, unit: 'مم', default: 4, group: 'الحجم' },

    { key: 'colorA', label: 'لون اللوحة البارزة', type: 'color', default: '#3c6e5a', group: 'الألوان' },
    { key: 'textColor', label: 'لون الكتابة البارزة', type: 'color', default: '#c9e4b4', group: 'الألوان' },
    { key: 'colorB', label: 'لون اللوحة الغاطسة', type: 'color', default: '#3c6e5a', group: 'الألوان' },
  ],
  fonts: (p) => ([p.line1, p.line2].some((t) => t?.trim()) && !(p.logo && p.logoPos === 'only') ? [p.font] : []),
  async build(p, fonts) {
    const W = p.width;
    const H = p.height;
    const T = p.plateT;
    const h = p.relief;
    const g = p.paper + 0.15; // gap between the faces when closed: the paper and a little play
    const r = T + g / 2; // hinge radius: closing puts B's face at 2r − T = T + g
    const edge = r + 1; // plates start here, clear of the other plate's hinge pieces

    // the pad: content area inside a margin
    const cy = edge + H / 2;
    const plateA = roundRect(0, cy, W, H, 3);
    const inner = offset(plateA, -2.5);
    const ib = bounds2(inner);

    const lines = [p.line1, p.line2].map((t) => (t || '').trim()).filter(Boolean);
    const useLogo = !!p.logo;
    const logoOnly = useLogo && p.logoPos === 'only';
    if (!lines.length && !useLogo) throw new Error('اكتب الاسم أو ارفع شعاراً');

    let logo = [];
    let area = { cx: 0, cy, w: ib.w, h: ib.h };
    if (useLogo) {
      const t = await traceImage(p.logo, { threshold: p.logoDark });
      if (!t.contours.length) throw new Error('لم نجد شيئاً في الشعار — جرّب تغيير «قتامة الشعار»');
      const lb = bounds2(t.contours);
      let la;
      if (logoOnly || !lines.length) la = { cx: 0, cy, w: ib.w, h: ib.h };
      else if (p.logoPos === 'top') {
        la = { cx: 0, cy: cy + ib.h * 0.25, w: ib.w, h: ib.h * 0.46 };
        area = { cx: 0, cy: cy - ib.h * 0.25, w: ib.w, h: ib.h * 0.46 };
      } else {
        la = { cx: ib.w / 2 - ib.h / 2, cy, w: ib.h, h: ib.h };
        area = { cx: -ib.h / 2 - 1, cy, w: ib.w - ib.h - 2, h: ib.h };
      }
      const s = Math.min(la.w / lb.w, la.h / lb.h);
      logo = union(t.contours.map((c) => c.map(([x, y]) => [la.cx + (x - lb.cx) * s, la.cy + (y - lb.cy) * s])));
    }
    let text = [];
    if (lines.length && !logoOnly) {
      const weights = lines.map((_, i) => (i === 0 ? 1.3 : 1));
      const total = weights.reduce((a, b) => a + b, 0);
      const lead = 0.25;
      const unit = area.h / (total + lead * (lines.length - 1));
      let y = area.cy + area.h / 2;
      lines.forEach((line, i) => {
        const lh = unit * weights[i];
        const tb = textBox(fonts[p.font], line, { height: lh * 0.78, maxWidth: area.w, cx: area.cx, cy: y - lh / 2 });
        text = union(text, tb.contours);
        y -= lh + unit * lead;
      });
    }
    // very thin strokes don't emboss: thicken them a touch, then keep inside the pad
    const art = intersection(offset(union(text, logo), 0.15), inner);
    if (!art.length) throw new Error('الكتابة صغيرة جداً على هذا الحجم — كبّر الختم');

    // plate B: the mirror of A across the hinge, with the art sunk in (a little wider for the paper)
    const plateB = flipY(plateA);
    const recess = offset(flipY(art), p.paper + 0.15);
    const depth = h + 0.3;

    // hinge: pieces along x, alternating A / B, a clear gap between them (so the first layers never touch);
    // every A piece has a cone on each side that faces a B piece, every B piece the matching sockets
    const play = p.play; // gap all round each cone, measured square to its slope
    const xg = Math.max(0.6, play + 0.2); // gap between the flat ends of neighbouring pieces
    const rc = r * 0.6; // cone radius where it leaves an A piece (45°: it is as long as it is wide)
    const lift = play * Math.SQRT2; // the socket is the cone moved this far along the axis → gap = play
    const sockDepth = rc - xg + lift; // how deep a socket goes into a B piece
    const L = Math.max(20, W - 8);
    const pieces = (n) => (L - (n - 1) * xg) / n;
    const n = pieces(5) >= 2 * sockDepth + 2 ? 5 : 3; // narrow embossers get 3 pieces
    const seg = pieces(n);
    if (seg < 2 * sockDepth + 1.2) throw new Error('الختم ضيّق جداً على المفصلة — كبّر العرض');
    const xs = Array.from({ length: n }, (_, k) => { const x0 = -L / 2 + k * (seg + xg); return [x0, x0 + seg]; });

    const hingeA = [];
    const hingeB = [];
    xs.forEach(([x0, x1], k) => {
      if (k % 2 === 0) {
        const bits = [knuckle(x0, x1, r)];
        if (k > 0) bits.push(cone(x0 + 0.01, x0 - rc, rc, r)); // into the B piece on its left
        if (k < n - 1) bits.push(cone(x1 - 0.01, x1 + rc, rc, r)); // into the B piece on its right
        // arm from the hinge piece into plate A
        bits.push(extrude(roundRect((x0 + x1) / 2, (edge + 2) / 2, seg, edge + 2, 0), T, 0));
        hingeA.push(...bits);
      } else {
        // sockets: the neighbours' cones, moved `lift` further in, cut from both ends
        const sockL = cone(x0 - xg - 0.01, x0 - xg + rc + lift, rc + lift, r); // A piece on the left points +x
        const sockR = cone(x1 + xg + 0.01, x1 + xg - rc - lift, rc + lift, r); // A piece on the right points −x
        hingeB.push(subtract(knuckle(x0, x1, r), sockL, sockR));
        // arm into plate B, kept clear of the sockets' mouths
        const y0 = -(edge + 2);
        const y1 = -(rc - xg + lift + 0.7);
        hingeB.push(extrude(roundRect((x0 + x1) / 2, (y0 + y1) / 2, seg, y1 - y0, 0), T, 0));
      }
    });

    // each plate and its hinge pieces are one solid (no overlapping pieces left for the slicer to sort out)
    const solidA = add(extrude(plateA, T, 0), ...hingeA);
    const solidB = add(extrude(plateB, T - depth, 0), extrude(difference(plateB, recess), depth, T - depth), ...hingeB);
    const parts = [
      { name: 'اللوحة البارزة', color: p.colorA, geometry: solidA },
      { name: 'الكتابة البارزة', color: p.textColor, geometry: extrude(art, h, T) },
      { name: 'اللوحة الغاطسة', color: p.colorB, geometry: solidB },
    ];
    return parts.filter((x) => x.geometry);
  },
};
