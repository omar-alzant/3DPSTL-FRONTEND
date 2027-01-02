// Reward points on orders. The server does the real counting (DB/loyalty.sql); this is what the pages show.
import { useEffect, useState } from 'react';

const API = `${process.env.REACT_APP_API_URL || ''}/api/loyalty`;
let cached = null;

/** the rates, or null while loading / when points are off */
export function useLoyalty() {
  const [s, setS] = useState(cached);
  useEffect(() => {
    if (cached) return;
    fetch(API).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { cached = d; setS(d); } }).catch(() => {});
  }, []);
  return s?.enabled ? s : null;
}

/** the rates even when points are off (admin form) */
export const getLoyalty = () => fetch(API).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Error ${r.status}`))));

export async function saveLoyalty(body) {
  const r = await fetch(`${API}/admin`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  cached = d;
  return d;
}

const cents = (v) => Math.floor(v * 100 + 1e-6) / 100;

/** the discount these points give on this amount: { points, discount } (same sum as loyalty_redeem in the database) */
export function discountFor(s, earned, amount) {
  if (!s || !(earned > 0) || !(amount > 0)) return { points: 0, discount: 0 };
  const discount = Math.min(cents((amount * s.max_discount_pct) / 100), cents(earned / s.points_per_dollar));
  return { discount, points: Math.ceil(discount * s.points_per_dollar - 1e-6) };
}

/** points earned on this amount */
export const earnFor = (rate, amount) => Math.floor(Math.max(0, amount) * (Number(rate) || 0) + 1e-6);

/** "200 نقطة" / "5 نقاط" */
export const pointsAr = (n) => `${Number(n).toLocaleString('en-US')} ${n % 100 >= 3 && n % 100 <= 10 ? 'نقاط' : 'نقطة'}`;
export const pointsEn = (n) => `${Number(n).toLocaleString('en-US')} ${Number(n) === 1 ? 'point' : 'points'}`;
