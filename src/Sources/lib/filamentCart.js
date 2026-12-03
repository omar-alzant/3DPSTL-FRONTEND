// The filament cart: { [filamentId]: qty }, kept in this browser (localStorage 'filamentList').
// Shared by the Filament tab and the checkout page. Quantities are always capped at what's in stock.
import { useCallback, useEffect, useState } from 'react';

const KEY = 'filamentList';
const EVENT = 'filamentcart';
export const FILAMENT_API = `${process.env.REACT_APP_API_URL}/api/filaments`;

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}

export const usd = (v) => `$${Number(v || 0).toFixed(2).replace(/\.00$/, '')}`;

// price per spool for this many spools (wholesale from N spools)
export const unitPrice = (f, qty) =>
  f.wholesale_price != null && qty >= (f.wholesale_min_qty || 10) ? Number(f.wholesale_price) : Number(f.price);

export function useFilamentCart() {
  const [cart, setCart] = useState(read);

  useEffect(() => {
    try {
      const v = JSON.stringify(cart);
      if (localStorage.getItem(KEY) !== v) {
        localStorage.setItem(KEY, v);
        window.dispatchEvent(new Event(EVENT)); // same tab (the navbar badge…)
      }
    } catch {}
  }, [cart]);

  // the cart changed elsewhere: another tab, or another component in this tab
  useEffect(() => {
    const on = (e) => { if (!e.key || e.key === KEY) setCart(read()); };
    window.addEventListener('storage', on);
    window.addEventListener(EVENT, on);
    return () => { window.removeEventListener('storage', on); window.removeEventListener(EVENT, on); };
  }, []);

  /** set a quantity; returns the quantity actually kept (capped at max) */
  const setQty = useCallback((id, n, max = Infinity) => {
    const q = Math.max(0, Math.min(Number(n) || 0, max, 9999));
    setCart((c) => {
      const next = { ...c };
      if (q > 0) next[id] = q; else delete next[id];
      return next;
    });
    return q;
  }, []);

  /** after loading the list: drop what's gone or out of stock, cap the rest */
  const fit = useCallback((items) => {
    const byId = Object.fromEntries(items.map((f) => [f.id, f]));
    setCart((c) => {
      let changed = false;
      const next = {};
      for (const [id, q] of Object.entries(c)) {
        const f = byId[id];
        const keep = f ? Math.min(q, f.max_qty ?? q) : 0;
        if (keep !== q) changed = true;
        if (keep > 0) next[id] = keep;
      }
      return changed ? next : c;
    });
  }, []);

  const clear = useCallback(() => setCart({}), []);
  return { cart, setQty, fit, clear };
}

/** how many spools are in the cart (for the navbar badge) */
export function useCartCount() {
  const [n, setN] = useState(() => Object.values(read()).reduce((a, q) => a + (Number(q) || 0), 0));
  useEffect(() => {
    const on = () => setN(Object.values(read()).reduce((a, q) => a + (Number(q) || 0), 0));
    window.addEventListener('storage', on);
    window.addEventListener(EVENT, on);
    return () => { window.removeEventListener('storage', on); window.removeEventListener(EVENT, on); };
  }, []);
  return n;
}

// ——— delivery fee (set in Admin → Filament → Orders) ———
let settingsCache = null;
export function useDeliverySettings() {
  const [s, setS] = useState(settingsCache);
  useEffect(() => {
    if (settingsCache) return;
    fetch(`${FILAMENT_API}/settings`).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { settingsCache = d; setS(d); } })
      .catch(() => {});
  }, []);
  return s;
}
/** the fee for this cart: 0 for pick-up, or once the cart reaches the free-delivery amount */
export function deliveryFee(settings, subtotal, mode = 'delivery') {
  if (!settings || mode === 'pickup') return 0;
  if (settings.free_delivery_from !== null && settings.free_delivery_from !== undefined && subtotal >= settings.free_delivery_from) return 0;
  return Number(settings.delivery_fee) || 0;
}
