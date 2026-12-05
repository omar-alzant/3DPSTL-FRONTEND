// The site's "Filament" tab — filament for sale (retail + wholesale).
// Customers put spools in a cart (capped at what's in stock) and check out. Managed from Admin → Filament.
import React, { useEffect, useMemo, useState } from 'react';
import { Container, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { useLang } from '../i18n/LanguageContext';
import { FILAMENT_API as API, useFilamentCart, unitPrice, usd, useDeliverySettings, deliveryFee } from '../lib/filamentCart';
import '../Style/Filaments.css';

export default function Filaments() {
  const { tx } = useLang();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);
  const [type, setType] = useState('');
  const [brand, setBrand] = useState('');
  const [q, setQ] = useState('');
  const [onlyIn, setOnlyIn] = useState(false);
  const { cart: list, setQty: setCartQty, fit, clear } = useFilamentCart();
  const [maxHit, setMaxHit] = useState(null); // id of the card that just hit its stock limit

  useEffect(() => {
    fetch(API).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((d) => { const a = Array.isArray(d) ? d : []; setItems(a); fit(a); })
      .catch(() => setErr(true));
  }, [fit]);

  const types = useMemo(() => [...new Set((items || []).map((f) => f.material).filter(Boolean))].sort(), [items]);
  const brands = useMemo(() => [...new Set((items || []).map((f) => f.brand).filter(Boolean))].sort(), [items]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (items || []).filter((f) =>
      (!type || f.material === type) &&
      (!brand || f.brand === brand) &&
      (!onlyIn || f.availability !== 'out') &&
      (!s || [f.name, f.color_name, f.brand, f.material].join(' ').toLowerCase().includes(s)));
  }, [items, type, brand, q, onlyIn]);

  const setQty = (f, n) => {
    const max = f.max_qty ?? Infinity;
    setCartQty(f.id, n, max);
    setMaxHit(n > max ? f.id : null);
  };

  const picked = (items || []).filter((f) => list[f.id] > 0);
  const spools = picked.reduce((a, f) => a + list[f.id], 0);
  const total = picked.reduce((a, f) => a + unitPrice(f, list[f.id]) * list[f.id], 0);
  const delivery = useDeliverySettings();
  const fee = deliveryFee(delivery, total);

  const availLabel = (a) => (a === 'out' ? tx('Out of stock', 'نفدت') : a === 'low' ? tx('Few left', 'كمية قليلة') : tx('In stock', 'متوفّرة'));

  return (
    <Container className="fl-page">
      <header className="fl-head">
        <div>
          <h1>{tx('Filament', 'فيلامنت')}</h1>
          <p>{tx('Retail and wholesale — order one spool or a full box.', 'بالمفرّق وبالجملة — اطلب بكرة واحدة أو كرتونة كاملة.')}</p>
        </div>
        {items && <span className="fl-count">{shown.length} {tx('products', 'منتج')}</span>}
      </header>

      {items && items.length > 0 && (
        <div className="fl-filters">
          <div className="fl-chips">
            <button type="button" className={!type ? 'on' : ''} onClick={() => setType('')}>{tx('All', 'الكل')}</button>
            {types.map((t) => (
              <button type="button" key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>{t}</button>
            ))}
          </div>
          <div className="fl-row">
            <input className="form-control" placeholder={tx('Search colour, name…', 'ابحث عن لون، اسم…')} value={q} onChange={(e) => setQ(e.target.value)} />
            {brands.length > 1 && (
              <select className="form-select" value={brand} onChange={(e) => setBrand(e.target.value)}>
                <option value="">{tx('All brands', 'كل الماركات')}</option>
                {brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            )}
            <label className="fl-check">
              <input type="checkbox" checked={onlyIn} onChange={(e) => setOnlyIn(e.target.checked)} />
              {tx('Available only', 'المتوفّر فقط')}
            </label>
          </div>
        </div>
      )}

      {!items && !err && <div className="text-center my-5"><Spinner /></div>}
      {err && <p className="fl-empty">{tx('Could not load the filament list. Try again later.', 'لم نتمكن من تحميل القائمة. حاول بعد قليل.')}</p>}
      {items && items.length === 0 && <p className="fl-empty">{tx('The filament list is coming soon.', 'قائمة الفيلامنت قريباً.')}</p>}
      {items && items.length > 0 && shown.length === 0 && <p className="fl-empty">{tx('Nothing matches your search.', 'لا شيء يطابق البحث.')}</p>}

      <div className="fl-grid">
        {shown.map((f) => {
          const n = list[f.id] || 0;
          const out = f.availability === 'out';
          return (
            <article key={f.id} className={`fl-card ${out ? 'fl-out' : ''}`}>
              <div className="fl-spool" style={{ '--c': f.hex }} aria-hidden="true"><span /></div>
              <div className="fl-body">
                <div className="fl-top">
                  {f.brand && <span className="fl-brand">{f.brand}</span>}
                  {f.material && <span className="fl-type">{f.material}</span>}
                </div>
                <h3>{f.name}</h3>
                {f.color_name && <div className="fl-color"><i style={{ background: f.hex }} />{f.color_name}</div>}
                <div className="fl-meta">{f.weight_g >= 1000 ? `${f.weight_g / 1000} kg` : `${f.weight_g} g`} · {f.diameter} mm</div>
                {f.notes && <div className="fl-notes">{f.notes}</div>}
                <div className="fl-price">
                  <b>{usd(f.price)}</b> <small>{tx('/ spool', '/ بكرة')}</small>
                </div>
                {f.wholesale_price != null && (
                  <div className="fl-whole">
                    {tx('Wholesale', 'جملة')}: <b>{usd(f.wholesale_price)}</b> {tx(`from ${f.wholesale_min_qty} spools`, `من ${f.wholesale_min_qty} بكرات فما فوق`)}
                  </div>
                )}
                <div className="fl-foot">
                  <span className={`fl-av fl-av-${f.availability}`}>{availLabel(f.availability)}</span>
                  {!out && (n > 0 ? (
                    <div className="fl-qty">
                      <button type="button" onClick={() => setQty(f, n - 1)} aria-label="-">−</button>
                      <input inputMode="numeric" value={n} onChange={(e) => setQty(f, parseInt(e.target.value, 10) || 0)} />
                      <button type="button" onClick={() => setQty(f, n + 1)} disabled={n >= f.max_qty} aria-label="+">+</button>
                    </div>
                  ) : (
                    <button type="button" className="fl-add" onClick={() => setQty(f, 1)}>{tx('Add to cart', 'أضف إلى السلة')}</button>
                  ))}
                </div>
                {(maxHit === f.id || (n > 0 && n >= f.max_qty)) && (
                  <div className="fl-max">{tx(`That's all we have (${f.max_qty})`, `هذا كل المتوفّر (${f.max_qty})`)}</div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {spools > 0 && (
        <div className="fl-bar">
          <div>
            <b>{spools} {tx('spools', 'بكرة')}</b>
            <span>{usd(total)}</span>
            {delivery && <small className="fl-bar-del">{fee ? tx(`+ ${usd(fee)} delivery`, `+ ${usd(fee)} توصيل`) : tx('Free delivery', 'توصيل مجاني')}</small>}
          </div>
          <button type="button" className="fl-clear" onClick={clear}>{tx('Clear', 'إفراغ')}</button>
          <Link className="fl-send" to="/filament/checkout">{tx('Checkout', 'أكمل الطلب')}</Link>
        </div>
      )}
    </Container>
  );
}
