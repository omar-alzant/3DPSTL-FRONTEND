// /filament/checkout — the filament cart and the order form.
// Prices are checked again on the server; the stock only goes down when the admin confirms the order.
import React, { useEffect, useState } from 'react';
import { Container, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { MdWhatsapp } from 'react-icons/md';
import { useLang } from '../i18n/LanguageContext';
import { whatsappLink } from '../config/site';
import { FILAMENT_API as API, useFilamentCart, unitPrice, usd, useDeliverySettings, deliveryFee } from '../lib/filamentCart';
import { useCredits } from '../context/CreditsContext';
import { useLoyalty, discountFor, earnFor, pointsAr, pointsEn } from '../lib/loyalty';
import '../Style/Filaments.css';

const INFO_KEY = 'filamentBuyer';
const savedInfo = () => {
  try { return JSON.parse(localStorage.getItem(INFO_KEY) || 'null') || {}; } catch { return {}; }
};

export default function FilamentCheckout() {
  const { tx, lang } = useLang();
  const { cart, setQty, fit, clear } = useFilamentCart();
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(null);
  const [info, setInfo] = useState(() => ({
    name: '', phone: '', delivery: 'delivery', city: '', address: '', payment: 'cash', ...savedInfo(), note: '',
  }));
  const set = (k, v) => setInfo((i) => ({ ...i, [k]: v }));

  const load = () => fetch(API).then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((d) => { const a = Array.isArray(d) ? d : []; setItems(a); fit(a); return a; })
    .catch(() => { setItems([]); setErr(tx('Could not load the list. Try again.', 'لم نتمكن من تحميل القائمة. حاول مرة أخرى.')); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const lines = (items || []).filter((f) => cart[f.id] > 0).map((f) => {
    const qty = cart[f.id];
    const unit = unitPrice(f, qty);
    return { f, qty, unit, total: unit * qty };
  });
  const total = lines.reduce((a, l) => a + l.total, 0);
  const delivery = useDeliverySettings();
  const fee = deliveryFee(delivery, total, info.delivery);
  // points: a discount on the spools (not on the delivery); the server counts it again
  const loyalty = useLoyalty();
  const { earned, balance, refresh: refreshCredits } = useCredits();
  const [usePoints, setUsePoints] = useState(false);
  const offer = discountFor(loyalty, earned, total);
  const discount = usePoints ? offer.discount : 0;
  const gain = loyalty ? earnFor(loyalty.earn_rate_filament, total - discount) : 0;
  const grand = total + fee - discount;
  const freeFrom = delivery?.free_delivery_from;
  const spools = lines.reduce((a, l) => a + l.qty, 0);

  const submit = async (e) => {
    e.preventDefault();
    setErr(null);
    setSending(true);
    try {
      const { note, ...keep } = info;
      try { localStorage.setItem(INFO_KEY, JSON.stringify(keep)); } catch {}
      const token = localStorage.getItem('token');
      const r = await fetch(`${API}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ ...info, usePoints: discount > 0, items: lines.map((l) => ({ id: l.f.id, qty: l.qty })) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409) {
        // someone else took some spools: reload and cap the cart, then tell the customer
        const fresh = await load();
        const f = (fresh || []).find((x) => x.id === d.id);
        setErr(d.error === 'stock' && f
          ? tx(`Only ${d.available} left of ${f.name} ${f.color_name} — we updated your cart.`, `لم يبقَ إلا ${d.available} من ${f.name} ${f.color_name} — عدّلنا السلة.`)
          : tx('Some items are no longer available — we updated your cart.', 'بعض المنتجات لم تعد متوفّرة — عدّلنا السلة.'));
        return;
      }
      if (!r.ok) {
        const msg = { name: tx('Enter your name', 'اكتب اسمك'), phone: tx('Enter a valid phone number', 'اكتب رقم هاتف صحيحاً'), address: tx('Enter the delivery address', 'اكتب عنوان التوصيل'), login: tx('Log in again to use your points', 'سجّل الدخول من جديد لتستعمل نقاطك') }[d.error];
        throw new Error(msg || tx('The order was not sent. Try again.', 'لم يُرسل الطلب. حاول مرة أخرى.'));
      }
      setDone({ id: d.id, total: d.total, spools });
      clear();
      refreshCredits();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setSending(false);
    }
  };

  if (done) {
    const msg = lang === 'ar'
      ? `مرحباً 3DSTL! أرسلت طلب فيلامنت رقم #${done.id} (${done.spools} بكرة، ${usd(done.total)}).`
      : `Hi 3DSTL! I placed filament order #${done.id} (${done.spools} spools, ${usd(done.total)}).`;
    return (
      <Container className="fl-page">
        <div className="fl-done">
          <div className="fl-done-icon">✓</div>
          <h1>{tx('Order received!', 'وصل طلبك!')}</h1>
          <p>{tx('Order number', 'رقم الطلب')} <b>#{done.id}</b> — {done.spools} {tx('spools', 'بكرة')} — <b>{usd(done.total)}</b></p>
          <p className="fl-muted">{tx('We will call you to confirm the order and the delivery.', 'سنتّصل بك لتأكيد الطلب والتوصيل.')}</p>
          <div className="fl-done-actions">
            <a className="fl-send" href={whatsappLink(msg)} target="_blank" rel="noopener noreferrer"><MdWhatsapp size={20} /> {tx('Message us on WhatsApp', 'راسلنا على واتساب')}</a>
            <Link className="btn btn-outline-secondary" to="/filament">{tx('Back to filament', 'العودة إلى الفيلامنت')}</Link>
          </div>
        </div>
      </Container>
    );
  }

  return (
    <Container className="fl-page">
      <header className="fl-head">
        <div>
          <h1>{tx('Your cart', 'السلة')}</h1>
          <p><Link to="/filament">← {tx('Keep shopping', 'تابع التسوّق')}</Link></p>
        </div>
      </header>

      {!items && <div className="text-center my-5"><Spinner /></div>}
      {items && lines.length === 0 && (
        <p className="fl-empty">{tx('Your cart is empty.', 'السلة فارغة.')} <Link to="/filament">{tx('Browse filament', 'شاهد الفيلامنت')}</Link></p>
      )}
      {err && <div className="fl-err">{err}</div>}

      {lines.length > 0 && (
        <div className="fl-co">
          <section className="fl-co-lines">
            {lines.map(({ f, qty, unit, total: t }) => (
              <div className="fl-line" key={f.id}>
                <span className="fl-line-sw" style={{ background: f.hex }} />
                <div className="fl-line-info">
                  <b>{[f.brand, f.name].filter(Boolean).join(' ')}</b>
                  <small>{[f.color_name, f.material, f.weight_g >= 1000 ? `${f.weight_g / 1000} kg` : `${f.weight_g} g`].filter(Boolean).join(' · ')}</small>
                  <small>
                    {usd(unit)} {tx('/ spool', '/ بكرة')}
                    {f.wholesale_price != null && unit === Number(f.wholesale_price) && <em className="fl-tag">{tx('wholesale', 'جملة')}</em>}
                    {f.wholesale_price != null && unit !== Number(f.wholesale_price) && (
                      <em className="fl-hint">{tx(`${usd(f.wholesale_price)} from ${f.wholesale_min_qty}`, `${usd(f.wholesale_price)} من ${f.wholesale_min_qty} فما فوق`)}</em>
                    )}
                  </small>
                </div>
                <div className="fl-qty">
                  <button type="button" onClick={() => setQty(f.id, qty - 1, f.max_qty)}>−</button>
                  <input inputMode="numeric" value={qty} onChange={(e) => setQty(f.id, parseInt(e.target.value, 10) || 0, f.max_qty)} />
                  <button type="button" disabled={qty >= f.max_qty} onClick={() => setQty(f.id, qty + 1, f.max_qty)}>+</button>
                </div>
                <b className="fl-line-total">{usd(t)}</b>
                <button type="button" className="fl-x" onClick={() => setQty(f.id, 0)} aria-label={tx('Remove', 'احذف')}>×</button>
              </div>
            ))}
            <div className="fl-sum fl-sum-sub">
              <span>{spools} {tx('spools', 'بكرة')}</span>
              <span>{usd(total)}</span>
            </div>
            <div className="fl-sum fl-sum-sub">
              <span>{info.delivery === 'pickup' ? tx('Pick up from the shop', 'استلام من المحل') : tx('Delivery', 'التوصيل')}</span>
              <span>{fee ? usd(fee) : <em className="fl-free">{tx('Free', 'مجاني')}</em>}</span>
            </div>
            {info.delivery !== 'pickup' && fee > 0 && freeFrom !== null && freeFrom !== undefined && (
              <div className="fl-free-hint">{tx(`Free delivery from ${usd(freeFrom)} — add ${usd(freeFrom - total)} more`, `التوصيل مجاني من ${usd(freeFrom)} — أضف ${usd(freeFrom - total)} بعد`)}</div>
            )}
            {offer.discount > 0 && (
              <label className="fl-sum fl-sum-sub">
                <span><input type="checkbox" className="form-check-input me-2" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />
                  {tx(`Use ${pointsEn(offer.points)}`, `استعمل ${pointsAr(offer.points)}`)}</span>
                <span className="fl-free" dir="ltr">−{usd(offer.discount)}</span>
              </label>
            )}
            <div className="fl-sum">
              <span>{tx('Total', 'المجموع')}</span>
              <b>{usd(grand)}</b>
            </div>
            {gain > 0 && (
              <div className="fl-free-hint">
                {balance !== null
                  ? tx(`You earn ${pointsEn(gain)} when this order is delivered`, `تكسب ${pointsAr(gain)} عند تسليم هذا الطلب`)
                  : <Link to="/login">{tx(`Log in to earn ${pointsEn(gain)} on this order`, `سجّل الدخول لتكسب ${pointsAr(gain)} على هذا الطلب`)}</Link>}
              </div>
            )}
          </section>

          <form className="fl-co-form" onSubmit={submit}>
            <h5>{tx('Your details', 'معلوماتك')}</h5>
            <label>{tx('Name', 'الاسم')} *<input className="form-control" required value={info.name} onChange={(e) => set('name', e.target.value)} /></label>
            <label>{tx('Phone (WhatsApp)', 'رقم الهاتف (واتساب)')} *<input className="form-control" required type="tel" dir="ltr" placeholder="+961 …" value={info.phone} onChange={(e) => set('phone', e.target.value)} /></label>

            <div className="fl-seg">
              <button type="button" className={info.delivery === 'delivery' ? 'on' : ''} onClick={() => set('delivery', 'delivery')}>{tx('Delivery', 'توصيل')}</button>
              <button type="button" className={info.delivery === 'pickup' ? 'on' : ''} onClick={() => set('delivery', 'pickup')}>{tx('Pick up from the shop', 'استلام من المحل')}</button>
            </div>
            {info.delivery === 'delivery' && (
              <>
                <label>{tx('City / area', 'المدينة / المنطقة')}<input className="form-control" value={info.city} onChange={(e) => set('city', e.target.value)} /></label>
                <label>{tx('Address', 'العنوان')} *<textarea className="form-control" rows={2} required value={info.address} onChange={(e) => set('address', e.target.value)} /></label>
              </>
            )}

            <label>{tx('Payment', 'الدفع')}
              <select className="form-select" value={info.payment} onChange={(e) => set('payment', e.target.value)}>
                <option value="cash">{tx('Cash on delivery / pickup', 'نقداً عند الاستلام')}</option>
                <option value="whish">Whish Money</option>
                <option value="neo">Neo</option>
              </select>
            </label>
            <label>{tx('Note', 'ملاحظة')}<textarea className="form-control" rows={2} value={info.note} onChange={(e) => set('note', e.target.value)} /></label>

            <button type="submit" className="fl-send fl-submit" disabled={sending}>
              {sending ? <Spinner size="sm" /> : `${tx('Place order', 'أرسل الطلب')} — ${usd(grand)}`}
            </button>
            <p className="fl-muted small mb-0">{tx('We will call you to confirm before delivery.', 'سنتّصل بك للتأكيد قبل التوصيل.')}</p>
          </form>
        </div>
      )}
    </Container>
  );
}
