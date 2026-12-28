// What the LED tool cuts out of a model, worked out from the settings (no React here, so it can be tested on its own).
import { merge, union, offset, difference, circle, roundRect, extrude } from '../lib/geo.js';
import { POINT_LEDS, POWERS, isBattery } from '../lib/leds.js';

export const DIRS = [
  { value: 'back', en: 'Back', ar: 'الخلف', v: [0, 1] },
  { value: 'front', en: 'Front', ar: 'الأمام', v: [0, -1] },
  { value: 'right', en: 'Right', ar: 'اليمين', v: [1, 0] },
  { value: 'left', en: 'Left', ar: 'اليسار', v: [-1, 0] },
];
export const r1 = (v) => Math.round(v * 10) / 10;

/** everything to cut, from the settings → { specs, check (the bottom pocket, to see if it stays inside), lid } */
export function plan(box, s, points) {
  const specs = [];
  const cx = s.cx, cy = s.cy;
  const chR = s.channel / 2;
  // the pocket at the bottom: the chosen light source, or a small "hub" where the wires meet
  let foot = null, footH = 0;
  if (s.cavity) {
    foot = s.cavShape === 'square' ? roundRect(cx, cy, s.cavD, s.cavD, 2) : circle(cx, cy, s.cavD / 2, 64);
    footH = s.cavH;
  } else if (points.length || s.power !== 'none') {
    const d = s.power === 'usbc' ? 26 : 20;
    foot = circle(cx, cy, d / 2, 48);
    footH = s.power === 'usbc' ? 10 : 8;
  }
  if (foot) specs.push({ t: 'prism', cs: foot, z0: -1, h: footH + 1 });
  let check = foot ? [{ t: 'prism', cs: foot, z0: 0.01, h: footH }] : null;

  // LEDs at the clicked points: a hole along the surface direction, then a channel straight down, then along the bottom to the pocket
  const led = POINT_LEDS[s.pointLed] || POINT_LEDS.led5;
  const holeD = led.sized ? s.ringD + 0.6 : led.hole;
  for (const { p, n } of points) {
    const a = [p[0] + n[0] * 1.5, p[1] + n[1] * 1.5, p[2] + n[2] * 1.5];
    const e = [p[0] - n[0] * led.depth, p[1] - n[1] * led.depth, p[2] - n[2] * led.depth];
    specs.push({ t: 'cyl', a, b: e, r: holeD / 2 });
    if (e[2] > 0.5) specs.push({ t: 'cyl', a: e, b: [e[0], e[1], -1], r: chR });
    if (foot && Math.hypot(e[0] - cx, e[1] - cy) > 2) specs.push({ t: 'bar', a: [e[0], e[1]], b: [cx, cy], w: s.channel, z0: -1, z1: s.channel });
  }

  // power
  let lid = null;
  if (foot && s.power !== 'none') {
    const dv = (DIRS.find((d) => d.value === s.dir) || DIRS[0]).v;
    const far = Math.max(box.size[0], box.size[1]) + 20;
    const out = [cx + dv[0] * far, cy + dv[1] * far];
    if (s.power === 'wire') specs.push({ t: 'bar', a: [cx, cy], b: out, w: s.wireD, z0: -1, z1: s.wireD });
    else if (s.power === 'usbc') {
      const P = POWERS.usbc;
      specs.push({ t: 'bar', a: [cx, cy], b: out, w: P.open[0], z0: 1, z1: 1 + P.open[1] });
    } else if (isBattery(s.power)) {
      // battery box next to the pocket, a recess round the opening, and a lid that clicks in
      const [bw, bl, bh] = POWERS[s.power].box;
      const brect = roundRect(cx, cy, bl + 1, bw + 1, 1.5);
      specs.push({ t: 'prism', cs: brect, z0: -1.37, h: bh + 2.37 });
      const all = union(foot, brect);
      check = [{ t: 'prism', cs: all, z0: 0.01, h: Math.min(footH, bh) }, { t: 'prism', cs: offset(all, 3), z0: 0.01, h: 1.5 }];
      specs.push({ t: 'prism', cs: offset(all, 3), z0: -1.71, h: 3.31 });
      const lx = box.max[0] + 15 + (bl + 8) / 2;
      const shape = offset(all, 3 - 0.25);
      const plug = difference(offset(all, -0.25), offset(all, -1.85));
      const moved = (cs) => cs.map((c) => c.map(([x, y]) => [x - cx + lx, y - cy]));
      lid = merge([extrude(moved(shape), 1.6, 0), extrude(moved(plug), 2.5, 1.6)]);
      // a wire hole from the battery box to the outside is not needed; a small notch lets a switch wire out
      specs.push({ t: 'bar', a: [cx, cy], b: out, w: 4, z0: -1, z1: 4 });
    }
  }
  // nudge every cutter's bottom a little differently: faces lying exactly in the same plane make the solid cutting very slow
  specs.forEach((c, i) => {
    const d = (i + 1) * 0.017;
    if (c.t === 'prism') { c.z0 -= d; c.h += d; }
    else if (c.t === 'bar') c.z0 -= d;
    else if (c.t === 'cyl' && c.b[2] < 0) c.b = [c.b[0], c.b[1], c.b[2] - d];
  });
  return { specs, check, lid };
}

