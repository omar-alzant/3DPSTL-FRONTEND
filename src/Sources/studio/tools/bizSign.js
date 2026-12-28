/* eslint-disable import/no-anonymous-default-export */
// لوحة سوشال للمحلات والعيادات: لوغو + اسم المحل + سطر تعريف + بطاقات روابط (أيقونة + QR + اسم المنصة)
// + زخارف حسب الصنعة + رسمة جانبية اختيارية + مكان لستيكر NFC تحت عبارة «قرّب تلفونك».
// اللوحة تنطبع مسطّحة بعدة ألوان (كل عنصر بارز بلونه، وكلّهم بنفس الارتفاع)، والقاعدة قطعة منفصلة فيها شق.
import QRCode from 'qrcode';
import { textBox } from '../lib/fonts.js';
import { imageShape } from '../lib/colors.js';
import { traceImage } from '../lib/trace.js';
import { stockColor } from '../lib/palette.js';
import { union, difference, intersection, offset, circle, roundRect, bounds2, extrude, inside } from '../lib/geo.js';
import { fitShapeAround, shapePic, NAME_OUTLINE_PIC } from '../lib/outlines.js';
import { scatter } from '../lib/decor.js';
import { linkIcon, TRADES } from '../lib/icons.js';

const MIN_MODULE = 1.0; // مم — أصغر مربع QR يُطبع نظيفاً بفوهة 0.4
const MAX_CARDS = 4;

const move = (cs, dx, dy) => cs.map((c) => c.map(([x, y]) => [x + dx, y + dy]));
const fitInto = (cs, w, h, cx, cy) => {
  const b = bounds2(cs);
  if (!b.w || !b.h) return { cs: [], w: 0, h: 0 };
  const k = Math.min(w / b.w, h / b.h);
  return { cs: cs.map((c) => c.map(([x, y]) => [cx + (x - b.cx) * k, cy + (y - b.cy) * k])), w: b.w * k, h: b.h * k, k, b };
};
const area = (cs) => {
  let a = 0;
  for (const c of cs) for (let i = 0, j = c.length - 1; i < c.length; j = i++) a += (c[j][0] + c[i][0]) * (c[j][1] - c[i][1]);
  return Math.abs(a / 2);
};

// ——— أنواع الروابط ———
const LINKS = {
  instagram: { label: 'Instagram', icon: 'camera', ph: 'اسم الحساب' },
  facebook: { label: 'Facebook', icon: 'people', ph: 'اسم الصفحة أو الرابط' },
  whatsapp: { label: 'WhatsApp', icon: 'chat', ph: 'الرقم مع رمز البلد' },
  tiktok: { label: 'TikTok', icon: 'note', ph: 'اسم الحساب' },
  google: { label: 'Google', icon: 'star', ph: 'رابط التقييم' },
  website: { label: 'Website', icon: 'globe', ph: 'رابط الموقع' },
  location: { label: 'Location', icon: 'pin', ph: 'رابط الخريطة أو العنوان' },
  phone: { label: 'Call us', icon: 'phone', ph: 'رقم الهاتف' },
  email: { label: 'Email', icon: 'mail', ph: 'البريد الإلكتروني' },
  menu: { label: 'Menu', icon: 'menu', ph: 'رابط المنيو' },
  custom: { label: '', icon: 'link', ph: 'أي رابط أو نص' },
};
const LINK_OPTIONS = [
  { value: 'instagram', label: 'Instagram' }, { value: 'facebook', label: 'Facebook' }, { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'tiktok', label: 'TikTok' }, { value: 'google', label: 'تقييم Google' }, { value: 'website', label: 'موقع إلكتروني' },
  { value: 'location', label: 'الموقع على الخريطة' }, { value: 'phone', label: 'اتصال' }, { value: 'email', label: 'بريد إلكتروني' },
  { value: 'menu', label: 'قائمة الطعام' }, { value: 'custom', label: 'رابط آخر' },
];

const url = (v) => (/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`);
/** اسم الحساب من أي صيغة: @name أو name أو instagram.com/name أو رابط كامل فيه ?igsh=… (نرجّعه قصيراً حتى يبقى الكود بسيطاً) */
const handle = (v, host) => v.trim().replace(new RegExp(`^(https?://)?(www\\.|m\\.)?${host}(/|$)`, 'i'), '').replace(/^@/, '').replace(/[/?#].*$/, '');
const hasHost = (v, host) => new RegExp(`^(https?://)?(www\\.|m\\.)?${host}(/|$)`, 'i').test(v.trim());
export function linkPayload(type, value) {
  const v = String(value || '').trim();
  if (!v) return '';
  switch (type) {
    case 'instagram': {
      if (/^https?:/i.test(v) && !hasHost(v, 'instagram\\.com')) return v;
      const h = handle(v, 'instagram\\.com');
      if (!h) throw new Error('اكتب اسم حساب إنستغرام (مثل 3dpstl) وليس رابط الموقع فقط');
      return `https://instagram.com/${h}`;
    }
    case 'facebook': {
      if (/profile\.php|[?&]id=/i.test(v)) return url(v);
      if (/^https?:/i.test(v) && !hasHost(v, 'facebook\\.com')) return v;
      if (!hasHost(v, 'facebook\\.com') && /\./.test(v)) return url(v);
      return `https://facebook.com/${handle(v, 'facebook\\.com')}`;
    }
    case 'tiktok': {
      if (/^https?:/i.test(v) && !hasHost(v, 'tiktok\\.com')) return v;
      const h = handle(v, 'tiktok\\.com');
      if (!h) throw new Error('اكتب اسم حساب تيك توك');
      return `https://tiktok.com/@${h}`;
    }
    case 'whatsapp': {
      if (/^https?:/i.test(v)) return v;
      const d = v.replace(/\D/g, '');
      if (d.length < 7) throw new Error('يجب أن يكون رقم واتساب مع رمز البلد (مثل 96170123456)');
      return `https://wa.me/${d}`;
    }
    case 'phone': return `tel:+${v.replace(/\D/g, '')}`;
    case 'email': return /^mailto:/i.test(v) ? v : `mailto:${v}`;
    case 'location': return /^https?:|\.[a-z]{2,}\//i.test(v) ? url(v) : `https://maps.google.com/?q=${encodeURIComponent(v)}`;
    case 'custom': return /\s/.test(v) || !/\./.test(v) ? v : url(v);
    default: return url(v);
  }
}

/** مربعات الـ QR الغامقة كـ contours، ممركزة على (cx, cy) بعرض size */
function qrShape(payload, size, cx, cy, soft) {
  let qr = null;
  for (const ecc of ['M', 'L']) {
    qr = QRCode.create(payload, { errorCorrectionLevel: ecc });
    if (size / qr.modules.size >= MIN_MODULE) break;
  }
  const n = qr.modules.size, m = size / n;
  if (m < MIN_MODULE) throw new Error(`الرمز كثيف على هذا الحجم — كبّر عرض اللوحة أو قلّل عدد البطاقات أو قصّر الرابط (${payload.slice(0, 40)})`);
  const rects = [];
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.modules.get(r, c)) { c++; continue; }
      const s = c;
      while (c < n && qr.modules.get(r, c)) c++;
      const x0 = cx - size / 2 + s * m, x1 = cx - size / 2 + c * m, y1 = cy + size / 2 - r * m, y0 = y1 - m;
      rects.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    }
  }
  let dark = union(rects);
  if (soft) dark = offset(offset(dark, -m * 0.22), m * 0.22);
  return { dark, m };
}

/** صورة مرفوعة → طبقات ألوان (لون واحد أو حتى 4 ألوان من الصورة) */
export async function imageLayers(src, n, tol, color, w, h, cx, cy, prefix) {
  const im = await imageShape(src, { tol, colors: n > 1 ? n : 0 });
  if (!im.contours.length) return [];
  const b0 = bounds2(im.contours);
  const s = Math.min(w / b0.w, h / b0.h);
  const tf = (cs) => cs.map((c) => c.map(([x, y]) => [cx + (x - b0.cx) * s, cy + (y - b0.cy) * s]));
  const shape = union(tf(im.contours));
  if (n <= 1) return [{ key: prefix, color, shape }];
  const order = im.regions.map((rg, i) => ({ i, sh: intersection(union(tf(rg)), shape) })).sort((a, b) => area(a.sh) - area(b.sh));
  let taken = [];
  const out = [];
  for (const { i, sh } of order) {
    const own = difference(sh, taken);
    if (!own.length) continue;
    taken = union(taken, own);
    out.push({ key: `${prefix}${i}`, color: stockColor(im.palette[i]), shape: own });
  }
  const rest = difference(shape, taken);
  if (rest.length && out.length) out[out.length - 1].shape = union(out[out.length - 1].shape, rest);
  return out;
}

const cardParams = [];
for (let i = 1; i <= MAX_CARDS; i++) {
  const on = (p) => p.cards >= i;
  const DEF = [['instagram', '3dpstl'], ['whatsapp', '96170123456'], ['website', 'www.3dpstl.com'], ['facebook', '3dpstl']][i - 1];
  cardParams.push(
    { key: `type${i}`, label: `البطاقة ${i}`, type: 'select', dropdown: true, default: DEF[0], group: 'الروابط', options: LINK_OPTIONS, show: on },
    { key: `value${i}`, label: `رابط البطاقة ${i}`, type: 'text', default: DEF[1], group: 'الروابط', dir: 'ltr', maxLength: 200, show: on,
      help: 'اسم الحساب أو الرقم أو الرابط — نحوّله إلى QR' },
    { key: `label${i}`, label: `اسم تحت البطاقة ${i}`, type: 'text', default: '', group: 'الروابط', maxLength: 20, show: (p) => on(p) && p.labels,
      help: 'فارغ = اسم المنصة' },
    { key: `icon${i}`, label: `أيقونة خاصة للبطاقة ${i} (اختياري)`, type: 'image', default: '', samplePic: false, maxSize: 300, group: 'الروابط', show: on },
  );
}

const SHAPES = ['arch', 'rect', 'cloud', 'scallop', 'oval', 'shield', 'pill', 'house'];
const SHAPE_LABELS = { arch: 'قوس', rect: 'مستطيل', cloud: 'غيمة', scallop: 'ختم مزركش', oval: 'بيضاوي', shield: 'درع', pill: 'كبسولة', house: 'بيت' };

export default {
  id: 'biz-sign',
  name: 'لوحة سوشال للمحل',
  description: 'لوحة لمحلك أو عيادتك: الشعار والاسم، وبطاقات QR لإنستغرام وواتساب وتقييم Google وغيرها، وزخارف حسب المهنة، ومكان لملصق NFC: يقرّب الزبون هاتفه فيفتح الرابط.',
  category: 'أعمال',
  params: [
    { key: 'logo', label: 'الشعار (اختياري)', type: 'image', default: '', samplePic: false, maxSize: 600, group: 'المحل' },
    { key: 'logoColors', label: 'ألوان الشعار', type: 'number', min: 1, max: 4, step: 1, default: 1, group: 'المحل', show: (p) => !!p.logo,
      help: '1 = لون واحد من اختيارك، أو حتى 4 ألوان مأخوذة من الصورة' },
    { key: 'bgTol', label: 'حساسية إزالة خلفية الصور', type: 'number', min: 5, max: 120, step: 1, default: 40, group: 'المحل', show: (p) => !!p.logo || !!p.art },
    { key: 'logoSize', label: 'حجم الشعار', type: 'number', min: 10, max: 45, step: 1, unit: '%', default: 22, group: 'المحل', show: (p) => !!p.logo },
    { key: 'name', label: 'اسم المحل', type: 'text', default: '3DSTL', group: 'المحل', maxLength: 30 },
    { key: 'nameFont', label: 'خط الاسم', type: 'font', sample: ['name'], default: 'cairo-black', group: 'المحل' },
    { key: 'nameSize', label: 'حجم الاسم', type: 'number', min: 5, max: 20, step: 0.5, unit: '%', default: 11, group: 'المحل' },
    { key: 'tagline', label: 'سطر تعريف', type: 'text', default: 'طباعة ثلاثية الأبعاد', group: 'المحل', maxLength: 50, help: 'مثل الاختصاص أو الشعار — فارغ لإخفائه' },
    { key: 'tagFont', label: 'خط السطر', type: 'font', sample: ['tagline'], default: 'cairo', group: 'المحل', show: (p) => !!p.tagline },
    { key: 'tagLines', label: 'خطّان بجانب السطر', type: 'checkbox', default: true, group: 'المحل', show: (p) => !!p.tagline },
    { key: 'banner', label: 'شريط فوق البطاقات', type: 'text', default: 'تابعونا على', group: 'المحل', maxLength: 30, help: 'فارغ لإخفائه' },
    { key: 'uiFont', label: 'خط الشريط والأسماء', type: 'font', sample: ['banner'], default: 'cairo', group: 'المحل' },

    { key: 'cards', label: 'عدد البطاقات', type: 'number', min: 1, max: MAX_CARDS, step: 1, default: 3, group: 'الروابط' },
    { key: 'cardLayout', label: 'ترتيب البطاقات', type: 'select', default: 'row', group: 'الروابط',
      options: [{ value: 'row', label: 'بعضها بجانب بعض' }, { value: 'column', label: 'بعضها تحت بعض' }] },
    { key: 'labels', label: 'اسم المنصة تحت البطاقة', type: 'checkbox', default: true, group: 'الروابط' },
    { key: 'softQr', label: 'زوايا QR مدوّرة', type: 'checkbox', default: false, group: 'الروابط' },
    ...cardParams,

    { key: 'trade', label: 'المهنة', type: 'select', dropdown: true, default: 'general', group: 'الزخارف',
      options: [
        { value: 'none', label: 'بدون زخارف' }, { value: 'general', label: 'عام (نجوم وقلوب وورود)' }, { value: 'medical', label: 'طبي' },
        { value: 'dental', label: 'أسنان' }, { value: 'chef', label: 'مطعم / شيف' }, { value: 'sweets', label: 'حلويات' },
        { value: 'coffee', label: 'قهوة' }, { value: 'beauty', label: 'تجميل' }, { value: 'barber', label: 'حلاقة' },
        { value: 'cars', label: 'سيارات / ميكانيك' }, { value: 'gym', label: 'رياضة' }, { value: 'kids', label: 'أطفال' },
      ] },
    { key: 'decoCount', label: 'عدد الزخارف', type: 'number', min: 0, max: 14, step: 1, default: 6, group: 'الزخارف', show: (p) => p.trade !== 'none' },
    { key: 'decoSize', label: 'حجم الزخارف', type: 'number', min: 50, max: 160, step: 5, unit: '%', default: 100, group: 'الزخارف', show: (p) => p.trade !== 'none' },
    { key: 'layout', label: 'ترتيب الزخارف', type: 'number', min: 1, max: 50, step: 1, default: 1, group: 'الزخارف', show: (p) => p.trade !== 'none',
      help: 'غيّر الرقم لتجرّب توزيعاً مختلفاً' },
    { key: 'art', label: 'رسمة على الجانب (اختياري)', type: 'image', default: '', samplePic: false, maxSize: 600, group: 'الزخارف',
      help: 'مثل رسمة منتج أو شخصية المحل' },
    { key: 'artColors', label: 'ألوان الرسمة', type: 'number', min: 1, max: 4, step: 1, default: 1, group: 'الزخارف', show: (p) => !!p.art },
    { key: 'artSide', label: 'مكان الرسمة', type: 'select', default: 'right', group: 'الزخارف', show: (p) => !!p.art,
      options: [{ value: 'right', label: 'يمين' }, { value: 'left', label: 'يسار' }] },
    { key: 'artSize', label: 'حجم الرسمة', type: 'number', min: 30, max: 110, step: 5, unit: '%', default: 70, group: 'الزخارف', show: (p) => !!p.art },

    { key: 'nfc', label: 'ملصق NFC', type: 'select', default: 'base', group: 'NFC',
      options: [{ value: 'base', label: 'بالقاعدة' }, { value: 'plate', label: 'خلف اللوحة' }, { value: 'none', label: 'بدون' }],
      help: 'نصنع تجويفاً من الأسفل/من الخلف يُلصق فيه الملصق، ويقرؤه الهاتف من الأعلى' },
    { key: 'nfcShape', label: 'شكل الملصق', type: 'select', default: 'round', group: 'NFC', show: (p) => p.nfc !== 'none',
      options: [{ value: 'round', label: 'مدوّر' }, { value: 'square', label: 'مربع' }] },
    { key: 'nfcSize', label: 'قياس الملصق', type: 'number', min: 15, max: 40, step: 0.5, unit: 'مم', default: 25, group: 'NFC', show: (p) => p.nfc !== 'none',
      help: 'القطر أو طول الضلع — نضيف 0.6 مم سماحية' },
    { key: 'nfcDepth', label: 'عمق التجويف', type: 'number', min: 0.4, max: 2, step: 0.1, unit: 'مم', default: 1, group: 'NFC', show: (p) => p.nfc !== 'none' },
    { key: 'footer', label: 'عبارة في الأسفل', type: 'text', default: 'قرّب هاتفك', group: 'NFC', maxLength: 30, help: 'فارغ لإخفائها' },
    { key: 'footerIcon', label: 'أيقونة الهاتف', type: 'checkbox', default: true, group: 'NFC' },

    { key: 'shape', label: 'شكل اللوحة', type: 'select', pictures: true, default: 'arch', group: 'المقاس',
      options: [...SHAPES.map((s) => ({ value: s, label: SHAPE_LABELS[s], image: shapePic(s) })), { value: 'hug', label: 'حول المحتوى', image: NAME_OUTLINE_PIC }] },
    { key: 'width', label: 'عرض المحتوى', type: 'number', min: 100, max: 260, step: 1, unit: 'مم', default: 170, group: 'المقاس' },
    { key: 'thickness', label: 'سماكة اللوحة', type: 'number', min: 3, max: 8, step: 0.2, unit: 'مم', default: 4, group: 'المقاس' },
    { key: 'relief', label: 'بروز العناصر', type: 'number', min: 0.4, max: 3, step: 0.2, unit: 'مم', default: 1, group: 'المقاس' },
    { key: 'accent', label: 'لمسة لون', type: 'select', default: 'swoosh', group: 'المقاس',
      options: [{ value: 'swoosh', label: 'هلال على الجانب' }, { value: 'rim', label: 'إطار' }, { value: 'none', label: 'بدون' }] },
    { key: 'mount', label: 'طريقة العرض', type: 'select', default: 'stand', group: 'المقاس',
      options: [{ value: 'stand', label: 'قاعدة على الطاولة' }, { value: 'wall', label: 'تعليق على الحائط' }] },
    { key: 'slotTol', label: 'سماحية الشق', type: 'number', min: 0.1, max: 0.8, step: 0.05, unit: 'مم', default: 0.3, group: 'المقاس', show: (p) => p.mount === 'stand' },

    { key: 'plateColor', label: 'لون اللوحة', type: 'color', default: '#f7f7f5', group: 'الألوان' },
    { key: 'textColor', label: 'لون الكتابة', type: 'color', default: '#1f2a52', group: 'الألوان' },
    { key: 'accentColor', label: 'لون اللمسة والشريط', type: 'color', default: '#1f2a52', group: 'الألوان' },
    { key: 'cardColor', label: 'لون البطاقات', type: 'color', default: '#c8a47e', group: 'الألوان' },
    { key: 'iconColor', label: 'لون الأيقونات', type: 'color', default: '#1f2a52', group: 'الألوان' },
    { key: 'qrColor', label: 'لون الـ QR', type: 'color', default: '#111111', group: 'الألوان' },
    { key: 'qrBgColor', label: 'خلفية الـ QR', type: 'color', default: '#ffffff', group: 'الألوان' },
    { key: 'logoColor', label: 'لون الشعار', type: 'color', default: '#c8a47e', group: 'الألوان', show: (p) => !!p.logo && p.logoColors <= 1 },
    { key: 'decoColor', label: 'لون الزخارف', type: 'color', default: '#c8a47e', group: 'الألوان', show: (p) => p.trade !== 'none' },
    { key: 'artColor', label: 'لون الرسمة', type: 'color', default: '#1f2a52', group: 'الألوان', show: (p) => !!p.art && p.artColors <= 1 },
    { key: 'baseColor', label: 'لون القاعدة', type: 'color', default: '#f7f7f5', group: 'الألوان', show: (p) => p.mount === 'stand' },
  ],
  fonts: (p) => [...new Set([p.nameFont, p.tagFont, p.uiFont])],
  async build(p, fonts) {
    const CW = p.width;
    const T = p.thickness, R = p.relief;
    const L = []; // { key, color, shape } — الأولوية: الأوّل يغلب
    const push = (key, color, shape) => { if (shape?.length) L.push({ key, color, shape }); };
    let y = 0; // المؤشر من فوق لتحت
    const gapS = CW * 0.035;

    // ١) اللوغو
    if (p.logo) {
      const lh = (CW * p.logoSize) / 100;
      const layers = await imageLayers(p.logo, Math.round(p.logoColors), p.bgTol, p.logoColor, CW * 0.7, lh, 0, y - lh / 2, 'logo');
      if (layers.length) {
        const b = bounds2(union(...layers.map((l) => l.shape)));
        for (const l of layers) push(l.key, l.color, move(l.shape, 0, y - b.maxY));
        y -= b.h + gapS;
      }
    }
    // ٢) الاسم وسطر التعريف
    if (p.name?.trim()) {
      const nh = (CW * p.nameSize) / 100;
      const t = textBox(fonts[p.nameFont], p.name.trim(), { height: nh, maxWidth: CW, cx: 0, cy: y - nh / 2 });
      push('name', p.textColor, union(t.contours));
      y -= t.h + gapS * 0.6;
    }
    if (p.tagline?.trim()) {
      const th = CW * 0.045;
      const t = textBox(fonts[p.tagFont], p.tagline.trim(), { height: th, maxWidth: CW * 0.8, cx: 0, cy: y - th / 2 });
      push('tag', p.textColor, union(t.contours));
      if (p.tagLines) {
        const len = Math.min(CW * 0.18, (CW - t.w) / 2 - th);
        if (len > th) {
          const lw = Math.max(0.9, th * 0.12), x0 = t.w / 2 + th * 0.6;
          push('tagLine', p.textColor, union(roundRect(x0 + len / 2, y - th / 2, len, lw, lw / 2), roundRect(-x0 - len / 2, y - th / 2, len, lw, lw / 2)));
        }
      }
      y -= th + gapS;
    }
    // ٣) الشريط
    if (p.banner?.trim()) {
      const bh = CW * 0.08;
      const t = textBox(fonts[p.uiFont], p.banner.trim(), { height: bh * 0.5, maxWidth: CW * 0.7, cx: 0, cy: y - bh / 2 });
      const pill = roundRect(0, y - bh / 2, Math.min(CW * 0.85, t.w + bh * 1.6), bh, bh / 2, 12);
      const text = union(t.contours);
      push('bannerText', p.plateColor, text);
      push('banner', p.accentColor, difference(pill, offset(text, 0.4)));
      y -= bh + gapS * 0.8;
    }

    // ٤) البطاقات
    const n = Math.max(1, Math.min(MAX_CARDS, Math.round(p.cards)));
    const cards = [];
    for (let i = 1; i <= n; i++) {
      const type = p[`type${i}`] || 'custom';
      const payload = linkPayload(type, p[`value${i}`]);
      if (!payload) throw new Error(`اكتب رابط البطاقة ${i}`);
      cards.push({ i, type, payload, label: (p[`label${i}`] || '').trim() || LINKS[type]?.label || '', iconImg: p[`icon${i}`] });
    }
    const uf = fonts[p.uiFont];
    const icon = async (c, s, cx, cy) => {
      if (c.iconImg) {
        const t = await traceImage(c.iconImg, { threshold: 50 });
        if (t.contours.length) return fitInto(union(t.contours), s, s, cx, cy).cs;
      }
      return linkIcon(LINKS[c.type]?.icon || 'link', s, cx, cy);
    };
    const cardLayers = { card: [], icon: [], label: [], qrBg: [], qr: [] };
    const addCard = async (c, box, qrBox, iconBox, labelBox) => {
      const cardSh = roundRect(box.cx, box.cy, box.w, box.h, Math.min(box.w, box.h) * 0.12, 10);
      const qz = qrBox.s * 0.05;
      const bg = roundRect(qrBox.cx, qrBox.cy, qrBox.s, qrBox.s, qz * 0.8, 6);
      const { dark } = qrShape(c.payload, qrBox.s - 2 * qz, qrBox.cx, qrBox.cy, p.softQr);
      const ic = await icon(c, iconBox.s, iconBox.cx, iconBox.cy);
      let lab = [];
      if (labelBox && c.label) lab = union(textBox(uf, c.label, { height: labelBox.h, maxWidth: labelBox.w, cx: labelBox.cx, cy: labelBox.cy }).contours);
      cardLayers.qr.push(dark);
      cardLayers.qrBg.push(difference(bg, dark));
      cardLayers.icon.push(ic);
      if (lab.length) cardLayers.label.push(lab);
      cardLayers.card.push(difference(cardSh, bg, offset(union(ic), 0.5), lab.length ? offset(lab, 0.4) : []));
    };
    if (p.cardLayout === 'column') {
      const cw = CW * 0.7, q = Math.max(38, CW * 0.22), pad = q * 0.1;
      const ch = q + 2 * pad;
      for (const c of cards) {
        const cy = y - ch / 2;
        const leftW = cw - q - 3 * pad;
        const lx = -cw / 2 + pad + leftW / 2;
        const lh = p.labels ? q * 0.16 : 0;
        const is = Math.min(leftW * 0.6, q * 0.55);
        await addCard(c, { cx: 0, cy, w: cw, h: ch }, { cx: cw / 2 - pad - q / 2, cy, s: q },
          { cx: lx, cy: cy + (lh ? lh * 0.75 : 0), s: is }, lh ? { cx: lx, cy: cy - is / 2 - lh * 0.4, w: leftW, h: lh } : null);
        y -= ch + gapS * 0.6;
      }
      y -= gapS * 0.4;
    } else {
      const g = CW * 0.03;
      const perRow = n;
      const cw = Math.min((CW - (perRow - 1) * g) / perRow, CW * 0.34);
      const pad = cw * 0.06;
      const q = cw - 2 * pad, is = cw * 0.28, lh = p.labels ? cw * 0.1 : 0;
      const ch = pad + is + pad * 0.8 + q + (lh ? pad * 0.6 + lh : 0) + pad;
      const total = perRow * cw + (perRow - 1) * g;
      for (let k = 0; k < n; k++) {
        const col = k % perRow, row = Math.floor(k / perRow);
        const cx = -total / 2 + cw / 2 + col * (cw + g);
        const top = y - row * (ch + g);
        await addCard(cards[k], { cx, cy: top - ch / 2, w: cw, h: ch },
          { cx, cy: top - pad - is - pad * 0.8 - q / 2, s: q },
          { cx, cy: top - pad - is / 2, s: is },
          lh ? { cx, cy: top - ch + pad + lh / 2, w: q, h: lh } : null);
      }
      const rows = Math.ceil(n / perRow);
      y -= rows * ch + (rows - 1) * g + gapS;
    }
    push('qr', p.qrColor, union(...cardLayers.qr));
    push('qrBg', p.qrBgColor, union(...cardLayers.qrBg));
    push('icon', p.iconColor, union(...cardLayers.icon));
    push('label', p.iconColor, union(...cardLayers.label));
    push('card', p.cardColor, union(...cardLayers.card));

    // ٥) العبارة تحت (على اللوحة، إلا إذا الـ NFC بالقاعدة)
    const footerSet = (cx, cy, h) => {
      const out = [];
      const txt = p.footer?.trim() ? textBox(uf, p.footer.trim(), { height: h * 0.5, maxWidth: CW * 0.6, cx: 0, cy }) : null;
      const iconS = p.footerIcon || p.nfc !== 'none' ? h : 0;
      const tw = txt ? txt.w : 0;
      const gap = txt && iconS ? h * 0.35 : 0;
      const total = iconS + gap + tw;
      const iconX = cx - total / 2 + iconS / 2; // الأيقونة على الشمال، والنص بعدها
      if (iconS) out.push(linkIcon('tap', iconS, iconX, cy));
      if (txt) out.push(move(txt.contours, cx - total / 2 + iconS + gap + tw / 2, 0));
      return { shape: union(...out), iconX, iconY: cy };
    };
    let tapSpot = null;
    if (p.nfc !== 'base' && (p.footer?.trim() || p.nfc === 'plate')) {
      const fh = CW * 0.075;
      const f = footerSet(0, y - fh / 2, fh);
      push('footer', p.textColor, f.shape);
      tapSpot = [f.iconX, f.iconY];
      y -= fh + gapS * 0.5;
    }

    // ٦) الرسمة الجانبية
    let all = union(...L.map((l) => l.shape));
    let cb = bounds2(all);
    if (p.art) {
      const ah = (cb.h * p.artSize) / 100;
      const side = p.artSide === 'left' ? -1 : 1;
      const layers = await imageLayers(p.art, Math.round(p.artColors), p.bgTol, p.artColor, ah, ah, 0, 0, 'art');
      if (layers.length) {
        const ab = bounds2(union(...layers.map((l) => l.shape)));
        const dx = side > 0 ? cb.maxX + gapS - ab.minX : cb.minX - gapS - ab.maxX;
        const dy = cb.minY - ab.minY;
        for (const l of layers) push(l.key, l.color, move(l.shape, dx, dy));
        all = union(...L.map((l) => l.shape));
        cb = bounds2(all);
      }
    }

    // ٧) شكل اللوحة حول المحتوى، مع مجال للزخارف
    const items = p.trade !== 'none' ? Math.round(p.decoCount || 0) : 0;
    const dm = items ? CW * 0.1 * ((p.decoSize ?? 100) / 100) : 0;
    const pad = CW * 0.05;
    let plate;
    if (p.shape === 'hug') {
      const r = CW * 0.06;
      plate = offset(offset(all, pad + dm + r), -r);
    } else {
      plate = fitShapeAround(p.shape, all, pad + dm, { freeAspect: true });
    }
    // قعدة مستقيمة تحت للقاعدة
    const bottomY = cb.minY - pad * 0.9;
    if (p.mount === 'stand') {
      const pb = bounds2(plate);
      plate = intersection(plate, roundRect(pb.cx, bottomY + pb.h * 2, pb.w * 3, pb.h * 4));
    }

    {
      const pb = bounds2(plate);
      if (Math.max(pb.w, pb.h) > 300) throw new Error(`خرجت اللوحة ${Math.round(pb.w)}×${Math.round(pb.h)} مم — أكبر من سطح الطباعة، صغّر عرض المحتوى أو جرّب شكلاً آخر`);
    }
    // ٨) لمسة اللون
    if (p.accent === 'swoosh') {
      const pb = bounds2(plate);
      const sw = Math.max(5, pb.w * 0.045);
      let cres = difference(move(plate, -sw, sw * 0.25), plate);
      cres = intersection(cres, roundRect(pb.minX + pb.w * 0.2, pb.cy, pb.w * 0.6, pb.h * 3));
      if (p.mount === 'stand') cres = intersection(cres, roundRect(pb.cx, bottomY + pb.h * 2, pb.w * 3, pb.h * 4));
      cres = offset(offset(cres, -0.6), 0.6);
      if (cres.length) {
        plate = union(plate, cres);
        push('accent', p.accentColor, offset(cres, 0.8));
      }
    } else if (p.accent === 'rim') {
      push('accent', p.accentColor, difference(plate, offset(plate, -Math.max(2.5, CW * 0.018))));
    }

    // ٩) الزخارف
    if (items) {
      const kinds = TRADES[p.trade] || TRADES.general;
      const list = [];
      const k = (p.decoSize ?? 100) / 100;
      for (let i = 0; i < items; i++) list.push({ kind: kinds[i % kinds.length], size: CW * 0.085 * k, angles: [0, 0.35, -0.35] });
      const rimW = p.accent === 'rim' ? Math.max(2.5, CW * 0.018) : 0;
      const free = difference(offset(plate, -(rimW + 2.5)), offset(all, 3), ...L.filter((l) => l.key === 'accent').map((l) => offset(l.shape, 1.5)));
      const dec = scatter(free, list, { seed: p.layout || 1 }).layers;
      push('deco', p.decoColor, union(...Object.values(dec)));
    }

    // ١٠) الطبقات بلا تداخل، وبنفس الارتفاع
    const parts = [];
    const pocket = (cx, cy) => {
      const s = p.nfcSize + 0.6;
      return p.nfcShape === 'square' ? roundRect(cx, cy, s, s, 1.5) : circle(cx, cy, s / 2, 64);
    };
    const d = Math.min(p.nfcDepth, T - 1.6);
    if (p.nfc === 'plate' && tapSpot) {
      const pk = pocket(tapSpot[0], tapSpot[1]);
      parts.push({ name: 'اللوحة', color: p.plateColor, geometry: extrude(difference(plate, pk), d, 0) });
      parts.push({ name: 'اللوحة', color: p.plateColor, geometry: extrude(plate, T - d, d) });
    } else {
      parts.push({ name: 'اللوحة', color: p.plateColor, geometry: extrude(plate, T, 0) });
    }
    const insidePlate = offset(plate, -0.5);
    const NAMES = {
      qr: 'الـ QR', qrBg: 'خلفية الـ QR', icon: 'الأيقونات', label: 'أسماء المنصات', card: 'البطاقات', name: 'الاسم', tag: 'سطر التعريف',
      tagLine: 'سطر التعريف', bannerText: 'كتابة الشريط', banner: 'الشريط', footer: 'العبارة', deco: 'الزخارف', accent: 'لمسة اللون',
    };
    const order = ['qr', 'qrBg', 'icon', 'label', 'card', 'logo', 'name', 'tag', 'tagLine', 'bannerText', 'banner', 'footer', 'art', 'deco', 'accent'];
    const rank = (key) => {
      const i = order.findIndex((o) => key === o || (key.startsWith(o) && /^\d+$/.test(key.slice(o.length))));
      return i < 0 ? order.length : i;
    };
    L.sort((a, b) => rank(a.key) - rank(b.key));
    let taken = [];
    for (const l of L) {
      let sh = intersection(difference(l.shape, taken), insidePlate);
      sh = offset(offset(sh, -0.15), 0.15);
      if (!sh.length) continue;
      const label = NAMES[l.key] || (l.key.startsWith('logo') ? 'الشعار' : l.key.startsWith('art') ? 'الرسمة' : l.key);
      parts.push({ name: label, color: l.color, geometry: extrude(sh, R, T) });
      taken = union(taken, sh);
    }

    // ١١) القاعدة: قطعة منفصلة قدّام اللوحة على السرير، فيها شق، ومع الـ NFC فيها العبارة والجورة
    if (p.mount === 'stand') {
      const pb = bounds2(plate);
      let flatW = 0;
      for (let i = 0; i <= 300; i++) if (inside(plate, [pb.minX + (pb.w * i) / 300, bottomY + 0.3])) flatW += pb.w / 300;
      flatW = Math.max(flatW, pb.w * 0.4);
      const withFooter = p.nfc === 'base';
      const Lb = Math.min(flatW + 20, 300), Db = withFooter ? 58 : 40, Hb = 8, sd = 5.5;
      const by = pb.minY - 14 - Db / 2;
      const base = roundRect(0 + pb.cx, by, Lb, Db, 6, 8);
      const slotY = by + Db / 2 - 13;
      const slot = roundRect(pb.cx, slotY, flatW + 1, T + 2 * p.slotTol);
      const geos = [];
      let pk = [];
      let footer = null;
      if (p.nfc === 'base') {
        const fh = 14;
        footer = footerSet(pb.cx, by - Db / 2 + 6 + fh / 2 + 2, fh);
        pk = pocket(footer.iconX, footer.iconY);
      }
      if (pk.length) geos.push(extrude(difference(base, pk), d, 0), extrude(base, Hb - sd - d, d));
      else geos.push(extrude(base, Hb - sd, 0));
      geos.push(extrude(difference(base, slot), sd, Hb - sd));
      for (const g of geos) parts.push({ name: 'القاعدة', color: p.baseColor, geometry: g });
      if (footer?.shape.length) parts.push({ name: 'العبارة', color: p.textColor, geometry: extrude(footer.shape, 0.8, Hb) });
    }
    return parts.filter((x) => x.geometry);
  },
};
