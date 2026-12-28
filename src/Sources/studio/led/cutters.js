// The holes, channels and pockets the LED tool cuts out of a model, as plain specs → solids.
// The same specs are drawn as a see-through preview and cut in the worker.
import { THREE, extrude, clean } from '../lib/geo.js';

/**
 * spec:
 *  { t: 'cyl', a: [x,y,z], b: [x,y,z], r }        a round hole from a to b
 *  { t: 'bar', a: [x,y], b: [x,y], w, z0, z1 }     a straight slot from a to b (seen from above), between two heights
 *  { t: 'prism', cs: contours, z0, h }             an upright pocket from a flat outline
 */
export function cutterGeometry(s) {
  if (s.t === 'cyl') {
    const a = new THREE.Vector3(...s.a), b = new THREE.Vector3(...s.b);
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 1e-3) return null;
    const g = new THREE.CylinderGeometry(s.r, s.r, len, 24, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const m = a.clone().add(b).multiplyScalar(0.5);
    g.translate(m.x, m.y, m.z);
    return clean(g);
  }
  if (s.t === 'bar') {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
    const len = Math.hypot(dx, dy);
    const g = new THREE.BoxGeometry(len + s.w, s.w, s.z1 - s.z0);
    g.rotateZ(Math.atan2(dy, dx));
    g.translate((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.z0 + s.z1) / 2);
    return clean(g);
  }
  if (s.t === 'prism') return extrude(s.cs, s.h, s.z0);
  return null;
}
