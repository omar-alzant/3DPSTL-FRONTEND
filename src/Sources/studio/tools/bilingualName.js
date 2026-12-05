/* eslint-disable import/no-anonymous-default-export */
// اسم متداخل بلغتين: الاسم بالعربي بخط فني كبير وسميك، وفوقه الاسم بالإنكليزي بخط متصل.
// الإنكليزي يا إمّا لازق بوجه العربي (قطعة وحدة بلونين)، أو قطعة منفصلة واقفة قدّامه (متل الصورة).
// كل شي واقف على الطاولة: منقص أسفل الحروف قصّة مستقيمة حتى يوقف ثابت، ومنوصل النقاط بجسور صغيرة.
import { union, difference, offset, roundRect, bounds2 } from '../lib/geo.js';
import { place, bridges, slab } from './initialSign.js';

/** قصّ أسفل الشكل حتى يصير إله قعدة مستقيمة */
function flatBottom(shape, cut) {
  const b = bounds2(shape);
  if (!cut || !b.h) return shape;
  return difference(shape, roundRect(b.cx, b.minY - b.h + cut, b.w * 3, b.h * 2));
}

export default {
  id: 'bilingual-name',
  name: 'اسم متداخل بلغتين',
  description: 'الاسم بالعربي بخط فني كبير، وفوقه الاسم بالإنكليزي بخط متصل — قطعة ديكور واقفة للطاولة أو الرف، بلونين.',
  category: 'هدايا',
  params: [
    { key: 'arName', label: 'الاسم بالعربي', type: 'text', default: 'محمد', group: 'الأسماء', maxLength: 16 },
    { key: 'enName', label: 'الاسم بالإنكليزي', type: 'text', default: 'Mohamad', group: 'الأسماء', maxLength: 20, dir: 'ltr', help: 'فارغ = العربي وحده' },
    { key: 'arFont', label: 'خط العربي', type: 'font', sample: ['arName'], default: 'nastaliq', group: 'الأسماء' },
    { key: 'enFont', label: 'خط الإنكليزي', type: 'font', sample: ['enName'], default: 'pacifico', group: 'الأسماء' },

    { key: 'layout', label: 'الإنكليزي', type: 'select', default: 'separate', group: 'التداخل',
      options: [{ value: 'separate', label: 'قطعة منفصلة في الأمام' }, { value: 'attached', label: 'ملتصق بالعربي (قطعة واحدة)' }] },
    { key: 'enWidth', label: 'عرض الإنكليزي', type: 'number', min: 40, max: 130, step: 1, unit: '%', default: 85, group: 'التداخل', help: 'نسبةً لعرض الاسم العربي' },
    { key: 'enShift', label: 'إزاحة الإنكليزي أفقياً', type: 'number', min: -50, max: 50, step: 1, unit: '%', default: 12, group: 'التداخل' },
    { key: 'enPos', label: 'ارتفاع الإنكليزي', type: 'number', min: 0, max: 80, step: 1, unit: '%', default: 22, group: 'التداخل', show: (p) => p.layout === 'attached' },
    { key: 'gap', label: 'المسافة بين القطعتين', type: 'number', min: 2, max: 40, step: 1, unit: 'مم', default: 8, group: 'التداخل', show: (p) => p.layout === 'separate' },

    { key: 'height', label: 'ارتفاع العربي', type: 'number', min: 40, max: 200, step: 1, unit: 'مم', default: 90, group: 'المقاس' },
    { key: 'thickness', label: 'سماكة العربي', type: 'number', min: 5, max: 30, step: 0.5, unit: 'مم', default: 12, group: 'المقاس' },
    { key: 'enThickness', label: 'سماكة الإنكليزي', type: 'number', min: 3, max: 20, step: 0.5, unit: 'مم', default: 6, group: 'المقاس', show: (p) => p.layout === 'separate' },
    { key: 'proud', label: 'بروز الإنكليزي', type: 'number', min: 0.6, max: 8, step: 0.2, unit: 'مم', default: 2.4, group: 'المقاس', show: (p) => p.layout === 'attached' },
    { key: 'halo', label: 'إطار حول الإنكليزي', type: 'number', min: 0, max: 5, step: 0.1, unit: 'مم', default: 1.6, group: 'المقاس', show: (p) => p.layout === 'attached',
      help: 'حافة بلون العربي تمسك الإنكليزي حين يخرج عن الحروف' },
    { key: 'cut', label: 'قصّة القاعدة', type: 'number', min: 0, max: 6, step: 0.5, unit: 'مم', default: 2, group: 'المقاس', help: 'نقصّ من الأسفل ليقف ثابتاً على الطاولة' },

    { key: 'arColor', label: 'لون العربي', type: 'color', default: '#8fc9b5', group: 'الألوان' },
    { key: 'enColor', label: 'لون الإنكليزي', type: 'color', default: '#f6f6f2', group: 'الألوان' },
  ],
  fonts: (p) => [p.arFont, p.enFont],
  build(p, fonts) {
    const ar = (p.arName || '').trim(), en = (p.enName || '').trim();
    if (!ar) throw new Error('اكتب الاسم بالعربي');
    const H = p.height, T = p.thickness;
    const bw = Math.max(2.5, Math.min(6, H * 0.035));

    // ١) العربي
    let arShape = place(fonts[p.arFont], ar, { h: H, bottom: 0 }).contours;
    if (!arShape.length) throw new Error('تعذّر رسم الاسم بالعربي');
    arShape = flatBottom(arShape, p.cut);
    const ab = bounds2(arShape);

    // ٢) الإنكليزي
    let enShape = [];
    if (en) {
      enShape = place(fonts[p.enFont], en, {
        w: (ab.w * p.enWidth) / 100, maxH: H * 0.45,
        cx: ab.cx + (ab.w * p.enShift) / 100,
        cy: p.layout === 'attached' ? (H * p.enPos) / 100 : 0,
      }).contours;
    }
    const parts = [];
    const lift = (geos, dz) => geos.forEach((g) => g && g.translate(0, 0, dz));

    if (p.layout === 'attached' || !enShape.length) {
      // قطعة وحدة: الإنكليزي بارز من وجه العربي، وحوله حافة بلون العربي
      const halo = enShape.length && p.halo > 0 ? offset(enShape, p.halo) : [];
      let body = union(arShape, halo);
      const br = bridges(union(body, enShape), bw);
      if (br.length) body = union(body, br);
      body = flatBottom(body, 0.001);
      const front = Math.min(T, 1.6);
      const bodyGeos = [slab(difference(body, enShape), 0, front), slab(body, front, T - front)];
      const back = enShape.length ? difference(enShape, body) : [];
      if (back.length) bodyGeos.push(slab(back, front, T - front));
      const enG = enShape.length ? slab(enShape, -p.proud, p.proud + front) : null;
      const minY = bounds2(union(body, enShape)).minY;
      lift([...bodyGeos, enG], -minY);
      bodyGeos.forEach((g) => g && parts.push({ name: 'العربي', color: p.arColor, geometry: g }));
      if (enG) parts.push({ name: 'الإنكليزي', color: p.enColor, geometry: enG });
    } else {
      // قطعتين: العربي ورا، والإنكليزي واقف قدّامه على الطاولة
      let arBody = arShape;
      const br = bridges(arBody, bw);
      if (br.length) arBody = union(arBody, br);
      const arG = slab(arBody, 0, T);
      lift([arG], -bounds2(arBody).minY);
      parts.push({ name: 'العربي', color: p.arColor, geometry: arG });

      let enBody = flatBottom(enShape, Math.min(p.cut, 1.5));
      const eb = Math.max(2, Math.min(4, bounds2(enBody).h * 0.06));
      const br2 = bridges(enBody, eb);
      if (br2.length) enBody = union(enBody, br2);
      const enT = p.enThickness;
      const enG = slab(enBody, -p.gap - enT, enT);
      lift([enG], -bounds2(enBody).minY);
      parts.push({ name: 'الإنكليزي', color: p.enColor, geometry: enG });
    }
    return parts.filter((x) => x.geometry);
  },
};
