// الاتصال بخادم الموقع (3DPSTL-BACKEND). إذا لم يكن الخادم متاحاً نستخدم قيماً افتراضية.
const API = process.env.REACT_APP_API_URL || '';

export const DEFAULT_CONFIG = {
  showPrices: false, // estimated prices are shown to customers only when the admin turns this on
  shopName: '3DSTL',
  currency: 'USD',
  pricePerGram: 0.12,
  minPrice: 3,
  colorFee: 0,
  whatsapp: '96176118290',
  tools: {},
};

const authHeader = () => {
  try {
    const t = localStorage.getItem('token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
};

async function json(r, fallback) {
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || fallback);
  return data;
}

async function fetchConfig() {
  try {
    const r = await fetch(`${API}/api/studio/config`);
    if (!r.ok) throw new Error();
    return { ...DEFAULT_CONFIG, ...(await r.json()), online: true };
  } catch {
    return { ...DEFAULT_CONFIG, online: false };
  }
}

// طلب واحد للإعدادات في كل زيارة (بدل طلب لكل صفحة ومكوّن)، مع نسخة محفوظة تظهر فوراً في الزيارة التالية
const CFG_KEY = 'studioConfig';
let cfgPromise = null;
export function getConfig() {
  if (!cfgPromise) {
    cfgPromise = fetchConfig().then((c) => {
      if (c.online) {
        try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch {}
      } else cfgPromise = null; // الخادم لم يردّ: نعيد المحاولة في المرة القادمة
      return c;
    });
  }
  return cfgPromise;
}
/** آخر إعدادات محفوظة من زيارة سابقة (أو null) */
export function cachedConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    return c ? { ...DEFAULT_CONFIG, ...c } : null;
  } catch {
    return null;
  }
}

export async function createOrder(order) {
  const r = await fetch(`${API}/api/studio/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(order),
  });
  return json(r, 'تعذّر إرسال الطلب');
}

// the print-ready file for an order (tools that use the customer's own 3D file, e.g. the mold maker)
export async function uploadOrderFile(id, bytes) {
  const r = await fetch(`${API}/api/studio/orders/${encodeURIComponent(id)}/file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', ...authHeader() },
    body: bytes,
  });
  return json(r, 'تعذّر رفع ملف الطلب');
}

export async function orderFileLink(id) {
  const r = await fetch(`${API}/api/studio/orders/admin/${encodeURIComponent(id)}/file`, { headers: authHeader() });
  return json(r, 'No file for this order');
}

// طلبات Studio الخاصة بالزبون المسجّل (Profile → My Orders)
export async function listMyOrders() {
  const r = await fetch(`${API}/api/studio/orders/my`, { headers: authHeader() });
  return json(r, 'Failed to load your studio orders');
}

// لوحة الإدارة: تستخدم تسجيل دخول الموقع (حساب Admin)
export async function listOrders() {
  const r = await fetch(`${API}/api/studio/orders/admin`, { headers: authHeader() });
  return json(r, 'Failed to load studio orders');
}

// admin adds an order by hand (phone, WhatsApp, in the shop)
export async function createAdminOrder(order) {
  const r = await fetch(`${API}/api/studio/orders/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(order),
  });
  return json(r, 'تعذّر حفظ الطلب');
}

// admin attachments on an order (STL, 3MF, photos, PDF…)
export async function uploadAdminOrderFile(id, file) {
  const r = await fetch(`${API}/api/studio/orders/admin/${encodeURIComponent(id)}/files`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name), ...authHeader() },
    body: file,
  });
  return json(r, `تعذّر رفع ${file.name}`);
}

export async function listAdminOrderFiles(id) {
  const r = await fetch(`${API}/api/studio/orders/admin/${encodeURIComponent(id)}/files`, { headers: authHeader() });
  return json(r, 'Failed to load the files');
}

// admin: email the customer that the order is ready
export async function emailOrderReady(id, message) {
  const r = await fetch(`${API}/api/studio/orders/admin/${encodeURIComponent(id)}/notify-ready`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ message }),
  });
  return json(r, 'تعذّر إرسال البريد الإلكتروني');
}

// admin: customer accounts that match an email or a phone number (to link an order to)
export async function findAccounts(q) {
  const r = await fetch(`${API}/api/studio/orders/admin/accounts?q=${encodeURIComponent(q)}`, { headers: authHeader() });
  return json(r, 'Failed to search accounts');
}

export async function deleteOrder(id) {
  const r = await fetch(`${API}/api/studio/orders/admin/${encodeURIComponent(id)}`, { method: 'DELETE', headers: authHeader() });
  return json(r, 'تعذّر حذف الطلب');
}

export async function updateOrder(id, patch) {
  const r = await fetch(`${API}/api/studio/orders/admin/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(patch),
  });
  return json(r, 'Failed to update order');
}

// admin: the final amount of an order, and whether the customer's points are used on it
export async function setFinalPrice(id, price, usePoints) {
  const r = await fetch(`${API}/api/studio/orders/admin/${encodeURIComponent(id)}/final-price`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ price, usePoints }),
  });
  return json(r, 'تعذّر حفظ المبلغ');
}

// إعدادات التسعير (Admin → Studio Pricing)
export async function getSettings() {
  const r = await fetch(`${API}/api/studio/settings/admin`, { headers: authHeader() });
  return json(r, 'Failed to load pricing settings');
}

export async function saveSettings(settings) {
  const r = await fetch(`${API}/api/studio/settings/admin`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(settings),
  });
  return json(r, 'Failed to save pricing settings');
}

// ترميز إعدادات التصميم داخل الرابط لمشاركته أو فتحه من لوحة التحكم
export const encodeParams = (obj) =>
  btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const decodeParams = (s) => {
  try {
    return expand(JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))));
  } catch {
    return null;
  }
};
// الصور (الشعارات) لا توضع في رابط المشاركة لأنها كبيرة؛ تُحفظ مع الطلب فقط
export const shareable = (params) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => !(typeof v === 'string' && v.startsWith('data:'))));
// pictures in shared links: stored on the server, the link carries their address
const SUPABASE = (process.env.REACT_APP_SUPABASE_URL || '').replace(/\/$/, '');
export const SHARE_PREFIX = SUPABASE ? `${SUPABASE}/storage/v1/object/public/studio-shared/` : '';
const isData = (v) => typeof v === 'string' && v.startsWith('data:image/');
const isShared = (v) => typeof v === 'string' && !!SHARE_PREFIX && v.startsWith(SHARE_PREFIX);
export const hasPictures = (params) => Object.values(params || {}).some(isData);
export const hasSharedPictures = (params) => Object.values(params || {}).some(isShared);

const shared = new Map(); // data URL -> its address (the same picture isn't sent twice)
async function shareImage(data) {
  if (shared.has(data)) return shared.get(data);
  const r = await fetch(`${API}/api/studio/share-image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
  const { url } = await json(r, 'تعذّر تجهيز الرابط');
  shared.set(data, url);
  return url;
}

/** the design with every uploaded picture replaced by its stored address (for "Copy design link") */
export async function withSharedPictures(params) {
  const out = { ...params };
  for (const [k, v] of Object.entries(out)) if (isData(v)) out[k] = await shareImage(v);
  return out;
}

const toDataURL = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(fr.result);
  fr.onerror = () => reject(fr.error);
  fr.readAsDataURL(blob);
});

/** opening a link: stored pictures come back as pictures (as if just uploaded) */
export async function restorePictures(params) {
  const out = { ...params };
  for (const [k, v] of Object.entries(out)) {
    if (isShared(v)) {
      out[k] = '';
      // محاولة ثانية إن انقطع الاتصال
      for (let i = 0; i < 2 && !out[k]; i++) {
        try {
          const r = await fetch(v);
          if (r.ok) out[k] = await toDataURL(await r.blob());
        } catch { /* نعيد المحاولة */ }
      }
    }
  }
  return out;
}

// رابط أقصر: نضع فقط الإعدادات التي تختلف عن الإعدادات الافتراضية للأداة (base)،
// ونختصر عنوان الصور المحفوظة إلى «~:اسم الملف». الروابط القديمة الكاملة تبقى تعمل.
const SHORT_PIC = '~:';
function compact(params, base) {
  const out = {};
  for (const [k, v] of Object.entries(shareable(params))) {
    if (base && k in base && JSON.stringify(base[k]) === JSON.stringify(v)) continue;
    out[k] = isShared(v) ? SHORT_PIC + v.slice(SHARE_PREFIX.length) : v;
  }
  return out;
}
// اسم الملف كما يعيده الخادم: img/<hash>.png — بلا «..» ولا مسار آخر
const PIC_KEY = /^(?:[\w-]+\/)?[\w-]+\.\w+$/;
const expand = (obj) => {
  if (!obj || typeof obj !== 'object') return obj;
  const out = { ...obj };
  for (const [k, v] of Object.entries(out))
    if (typeof v === 'string' && v.startsWith(SHORT_PIC) && SHARE_PREFIX && PIC_KEY.test(v.slice(SHORT_PIC.length))) out[k] = SHARE_PREFIX + v.slice(SHORT_PIC.length);
  return out;
};
export const designPath = (toolId, params, base) => {
  const d = params ? compact(params, base) : null;
  return `/studio/${toolId}${d && Object.keys(d).length ? `?d=${encodeParams(d)}` : ''}`;
};
// رابط قصير: التصميم يُحفظ على الخادم، والرابط يحمل رمزه فقط (‎/s/k7Qm2xAb). عند أي خطأ يبقى الرابط الطويل.
const shortened = new Map();
export async function shortLink(toolId, params, base) {
  const long = designLink(toolId, params, base);
  const d = long.split('?d=')[1];
  if (!d) return long; // تصميم بلا تغييرات: رابطه قصير أصلاً
  if (shortened.has(long)) return shortened.get(long);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(`${API}/api/studio/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toolId, d }),
      signal: ctrl.signal,
    }).finally(() => clearTimeout(timer));
    const { id } = await json(r, '');
    if (!/^[A-Za-z0-9]{8}$/.test(id || '')) return long;
    const link = `${window.location.origin}/s/${id}`;
    shortened.set(long, link);
    return link;
  } catch {
    return long;
  }
}
/** { toolId, d } لرابط قصير، أو null إن لم يكن موجوداً. يرمي خطأ إن تعذّر الاتصال. */
export async function openShortLink(id) {
  const r = await fetch(`${API}/api/studio/links/${encodeURIComponent(id)}`);
  if (r.status === 404) return null;
  const out = await json(r, 'offline');
  return out?.toolId && out?.d ? out : null;
}
export const designLink = (toolId, params, base) => `${window.location.origin}${designPath(toolId, params, base)}`;
