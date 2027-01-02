// Admin → Filament: the filament for sale shown on the site's "Filament" tab, and its orders.
import React, { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Form, Spinner, Table } from 'react-bootstrap';
import { refreshAdminSummary } from '../hooks/useAdminSummary';
import { useToast } from '../context/ToastProvider';
import { useLang } from '../i18n/LanguageContext';
import { pointsAr, pointsEn } from '../lib/loyalty';
import '../Style/Filaments.css';

const API = `${process.env.REACT_APP_API_URL}/api/filaments/admin`;
const EMPTY = {
  brand: '', material: '', name: '', color_name: '', hex: '#ffffff',
  price: '', wholesale_price: '', wholesale_min_qty: '', weight_g: 1000, diameter: 1.75,
  stock: 0, sort: 0, notes: '', active: true,
};
const usd = (v) => (v === null || v === undefined || v === '' ? '—' : `$${Number(v).toFixed(2)}`);

async function call(url, opts = {}) {
  const token = localStorage.getItem('token');
  const res = await fetch(url, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export default function AdminFilaments() {
  const { tx } = useLang();
  const { showToast } = useToast();
  const [items, setItems] = useState(null);
  const [brands, setBrands] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [form, setForm] = useState(null); // null = form closed
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('products');
  const [newOrders, setNewOrders] = useState(0);

  const load = async () => {
    try {
      const d = await call(API);
      setItems(d.items || []);
      setBrands(d.brands || []);
      setMaterials(d.materials || []);
    } catch (e) {
      setItems([]);
      showToast(e.message, 'danger');
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const openNew = () => { setEditingId(null); setForm({ ...EMPTY }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const openEdit = (f) => {
    setEditingId(f.id);
    setForm({
      ...EMPTY, ...f,
      price: f.price ?? '', wholesale_price: f.wholesale_price ?? '', wholesale_min_qty: f.wholesale_min_qty ?? '',
      notes: f.notes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // a copy of a row, to add the same filament in another colour quickly
  const openCopy = (f) => { openEdit(f); setEditingId(null); setForm((x) => ({ ...x, color_name: '', hex: '#ffffff', stock: 0 })); };
  const close = () => { setForm(null); setEditingId(null); };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = JSON.stringify(form);
      if (editingId) await call(`${API}/${editingId}`, { method: 'PUT', body });
      else await call(API, { method: 'POST', body });
      showToast(editingId ? tx('Saved', 'تم الحفظ') : tx('Added', 'تمت الإضافة'));
      close();
      load();
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  // stock +/- and shown/hidden save right away
  const patch = async (f, change) => {
    setItems((list) => list.map((x) => (x.id === f.id ? { ...x, ...change } : x)));
    try {
      await call(`${API}/${f.id}`, { method: 'PUT', body: JSON.stringify(change) });
    } catch (err) {
      showToast(err.message, 'danger');
      load();
    }
  };

  const remove = async (f) => {
    if (!window.confirm(tx(`Delete "${f.name} ${f.color_name}"?`, `حذف «${f.name} ${f.color_name}»؟`))) return;
    try {
      await call(`${API}/${f.id}`, { method: 'DELETE' });
      setItems((list) => list.filter((x) => x.id !== f.id));
      showToast(tx('Deleted', 'تم الحذف'));
    } catch (err) {
      showToast(err.message, 'danger');
    }
  };

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (items || []).filter((f) => !s || [f.brand, f.material, f.name, f.color_name].join(' ').toLowerCase().includes(s));
  }, [items, q]);

  const spools = (items || []).reduce((a, f) => a + (f.stock || 0), 0);
  const value = (items || []).reduce((a, f) => a + (f.stock || 0) * Number(f.price || 0), 0);
  const outCount = (items || []).filter((f) => f.active && f.stock <= 0).length;

  return (
    <div className="fla-page admin-surface">
      <div className="fla-head">
        <h2>{tx('Filament for sale', 'الفيلامنت للبيع')}</h2>
        <div className="d-flex gap-2">
          <a className="btn btn-outline-secondary" href="/filament" target="_blank" rel="noreferrer">{tx('View on site', 'شاهد على الموقع')}</a>
          <Button onClick={openNew}>+ {tx('Add filament', 'أضف فيلامنت')}</Button>
        </div>
      </div>

      <div className="fla-tabs">
        <button type="button" className={tab === 'products' ? 'on' : ''} onClick={() => setTab('products')}>{tx('Products', 'المنتجات')}</button>
        <button type="button" className={tab === 'orders' ? 'on' : ''} onClick={() => setTab('orders')}>
          {tx('Orders', 'الطلبات')}{newOrders > 0 && <Badge bg="danger" pill>{newOrders}</Badge>}
        </button>
      </div>

      <FilamentOrders visible={tab === 'orders'} onCount={setNewOrders} onStockChanged={load} />

      {tab === 'products' && (<>
      <div className="fla-stats">
        <div><small>{tx('Products', 'المنتجات')}</small><b>{items ? items.length : '…'}</b></div>
        <div><small>{tx('Spools in stock', 'البكرات بالمخزن')}</small><b>{spools}</b></div>
        <div><small>{tx('Stock value (retail)', 'قيمة المخزون (مفرّق)')}</small><b>${value.toFixed(0)}</b></div>
        <div><small>{tx('Shown but out of stock', 'ظاهرة ونافدة')}</small><b className={outCount ? 'fla-zero' : ''}>{outCount}</b></div>
      </div>

      {form && (
        <Form className="fla-form" onSubmit={save}>
          <h5 className="mb-3">{editingId ? tx('Edit filament', 'تعديل فيلامنت') : tx('New filament', 'فيلامنت جديد')}</h5>
          <datalist id="fla-brands">{brands.map((b) => <option key={b.id} value={b.name} />)}</datalist>
          <datalist id="fla-materials">{materials.map((m) => <option key={m.id} value={m.name} />)}</datalist>
          <div className="fla-grid">
            <Form.Group>
              <Form.Label>{tx('Brand', 'الماركة')}</Form.Label>
              <Form.Control list="fla-brands" value={form.brand} onChange={(e) => set('brand', e.target.value)} placeholder="eSUN, Bambu, Creality…" />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Type', 'النوعية')}</Form.Label>
              <Form.Control list="fla-materials" value={form.material} onChange={(e) => set('material', e.target.value)} placeholder="PLA, PETG, TPU…" />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Name', 'الاسم')} *</Form.Label>
              <Form.Control required value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="PLA+ Matte" />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Colour name', 'اسم اللون')}</Form.Label>
              <Form.Control value={form.color_name} onChange={(e) => set('color_name', e.target.value)} placeholder={tx('Black', 'أسود')} />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Colour', 'اللون')}</Form.Label>
              <div className="fla-hex">
                <Form.Control type="color" value={form.hex} onChange={(e) => set('hex', e.target.value)} />
                <Form.Control value={form.hex} onChange={(e) => set('hex', e.target.value)} maxLength={7} />
              </div>
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Price / spool ($)', 'السعر للبكرة ($)')} *</Form.Label>
              <Form.Control required type="number" min="0" step="0.01" value={form.price} onChange={(e) => set('price', e.target.value)} />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Wholesale price ($)', 'سعر الجملة ($)')}</Form.Label>
              <Form.Control type="number" min="0" step="0.01" value={form.wholesale_price} onChange={(e) => set('wholesale_price', e.target.value)} placeholder={tx('optional', 'اختياري')} />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Wholesale from (spools)', 'الجملة من (بكرات)')}</Form.Label>
              <Form.Control type="number" min="1" value={form.wholesale_min_qty} onChange={(e) => set('wholesale_min_qty', e.target.value)} placeholder="10" disabled={form.wholesale_price === ''} />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Weight (g)', 'الوزن (غرام)')}</Form.Label>
              <Form.Select value={[250, 500, 750, 1000, 2000, 3000, 5000].includes(Number(form.weight_g)) ? form.weight_g : 1000} onChange={(e) => set('weight_g', Number(e.target.value))}>
                {[250, 500, 750, 1000, 2000, 3000, 5000].map((w) => <option key={w} value={w}>{w >= 1000 ? `${w / 1000} kg` : `${w} g`}</option>)}
              </Form.Select>
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Diameter', 'القطر')}</Form.Label>
              <Form.Select value={form.diameter} onChange={(e) => set('diameter', Number(e.target.value))}>
                <option value={1.75}>1.75 mm</option>
                <option value={2.85}>2.85 mm</option>
              </Form.Select>
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Stock (spools)', 'المخزون (بكرات)')}</Form.Label>
              <Form.Control type="number" min="0" value={form.stock} onChange={(e) => set('stock', e.target.value)} />
            </Form.Group>
            <Form.Group>
              <Form.Label>{tx('Order on page', 'الترتيب بالصفحة')}</Form.Label>
              <Form.Control type="number" min="0" value={form.sort} onChange={(e) => set('sort', e.target.value)} />
            </Form.Group>
          </div>
          <Form.Group className="mt-3">
            <Form.Label className="small text-muted">{tx('Note shown to customers', 'ملاحظة تظهر للزبون')}</Form.Label>
            <Form.Control value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={300} placeholder={tx('e.g. Fits Bambu AMS', 'مثلاً: يركب على الـ AMS')} />
          </Form.Group>
          <div className="fla-actions">
            <Form.Check type="switch" id="fla-active" label={tx('Shown on the site', 'ظاهر على الموقع')} checked={form.active} onChange={(e) => set('active', e.target.checked)} />
            <div className="ms-auto d-flex gap-2">
              <Button variant="secondary" onClick={close}>{tx('Cancel', 'إلغاء')}</Button>
              <Button type="submit" disabled={saving}>{saving ? <Spinner size="sm" /> : editingId ? tx('Save', 'حفظ') : tx('Add', 'إضافة')}</Button>
            </div>
          </div>
        </Form>
      )}

      <Form.Control className="mb-3" style={{ maxWidth: 320 }} placeholder={tx('Search…', 'بحث…')} value={q} onChange={(e) => setQ(e.target.value)} />

      {!items ? <Spinner /> : items.length === 0 ? (
        <p className="text-muted">{tx('No filament yet — press "Add filament".', 'لا يوجد فيلامنت بعد — اضغط «أضف فيلامنت».')}</p>
      ) : (
        <div className="table-responsive">
          <Table className="fla-table" hover>
            <thead>
              <tr>
                <th></th>
                <th>{tx('Brand', 'الماركة')}</th>
                <th>{tx('Name', 'الاسم')}</th>
                <th>{tx('Colour', 'اللون')}</th>
                <th>{tx('Type', 'النوعية')}</th>
                <th>{tx('Price', 'السعر')}</th>
                <th>{tx('Wholesale', 'جملة')}</th>
                <th>{tx('Stock', 'المخزون')}</th>
                <th>{tx('Shown', 'ظاهر')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((f) => (
                <tr key={f.id} className={f.active ? '' : 'fla-hidden'}>
                  <td><div className="fla-sw" style={{ background: f.hex }} /></td>
                  <td>{f.brand}</td>
                  <td>{f.name}</td>
                  <td>{f.color_name}</td>
                  <td>{f.material}</td>
                  <td>{usd(f.price)}</td>
                  <td>{f.wholesale_price != null ? `${usd(f.wholesale_price)} (${f.wholesale_min_qty}+)` : '—'}</td>
                  <td>
                    <span className="fla-stock">
                      <Button size="sm" variant="outline-secondary" onClick={() => patch(f, { stock: Math.max(0, f.stock - 1) })}>−</Button>
                      <b className={f.stock <= 0 ? 'fla-zero' : f.stock <= 5 ? 'fla-low' : ''}>{f.stock}</b>
                      <Button size="sm" variant="outline-secondary" onClick={() => patch(f, { stock: f.stock + 1 })}>+</Button>
                    </span>
                  </td>
                  <td><Form.Check type="switch" checked={f.active} onChange={(e) => patch(f, { active: e.target.checked })} aria-label="shown" /></td>
                  <td className="text-nowrap">
                    <Button size="sm" variant="warning" onClick={() => openEdit(f)}>{tx('Edit', 'تعديل')}</Button>{' '}
                    <Button size="sm" variant="outline-info" onClick={() => openCopy(f)} title={tx('Same filament, another colour', 'الفيلامنت نفسه بلون آخر')}>{tx('Copy', 'نسخ')}</Button>{' '}
                    <Button size="sm" variant="danger" onClick={() => remove(f)}>{tx('Delete', 'حذف')}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      </>)}
    </div>
  );
}

// ─────────── orders ───────────
const STATUS = {
  new: ['New', 'جديد', 'primary'],
  confirmed: ['Confirmed', 'مؤكَّد', 'warning'],
  delivered: ['Delivered', 'تم التسليم', 'success'],
  cancelled: ['Cancelled', 'ملغى', 'danger'],
};
const PAY = { cash: ['Cash', 'كاش'], whish: ['Whish Money', 'Whish Money'], neo: ['Neo', 'Neo'] };

/** كلفة التوصيل: سعر ثابت، ومن أي مجموع بيصير مجاني */
function DeliverySettings() {
  const { tx } = useLang();
  const { showToast } = useToast();
  const [v, setV] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    call(`${API}/settings`).then((d) => setV({ delivery_fee: d.delivery_fee ?? 3, free_delivery_from: d.free_delivery_from ?? '' })).catch(() => setV({ delivery_fee: 3, free_delivery_from: '' }));
  }, []);
  if (!v) return null;
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const d = await call(`${API}/settings`, { method: 'PUT', body: JSON.stringify(v) });
      setV({ delivery_fee: d.delivery_fee, free_delivery_from: d.free_delivery_from ?? '' });
      showToast(tx('Delivery saved', 'تم حفظ التوصيل'));
    } catch (err) {
      showToast(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="fla-delivery" onSubmit={save}>
      <b>{tx('Delivery', 'التوصيل')}</b>
      <label>{tx('Fee ($)', 'السعر ($)')}
        <Form.Control type="number" min="0" step="0.5" value={v.delivery_fee} onChange={(e) => setV({ ...v, delivery_fee: e.target.value })} />
      </label>
      <label>{tx('Free from ($, optional)', 'مجاني من ($، اختياري)')}
        <Form.Control type="number" min="0" step="1" value={v.free_delivery_from} placeholder={tx('never', 'أبداً')} onChange={(e) => setV({ ...v, free_delivery_from: e.target.value })} />
      </label>
      <Button type="submit" size="sm" disabled={saving}>{tx('Save', 'حفظ')}</Button>
      <small className="text-muted">{tx('Pick-up from the shop is always free. Older orders keep their price.', 'الاستلام من المحل مجاني دائماً. الطلبات القديمة تبقى على سعرها.')}</small>
    </form>
  );
}

function FilamentOrders({ visible, onCount, onStockChanged }) {
  const { tx, lang } = useLang();
  const { showToast } = useToast();
  const [orders, setOrders] = useState(null);
  const [filter, setFilter] = useState('open');
  const [busy, setBusy] = useState(null);

  const load = async () => {
    try {
      const d = await call(`${API}/orders`);
      setOrders(d);
      onCount(d.filter((o) => o.status === 'new').length);
    } catch (e) {
      setOrders([]);
      if (visible) showToast(e.message, 'danger');
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [visible]);

  const setStatus = async (o, status) => {
    if (status === 'cancelled' && !window.confirm(o.stock_taken
      ? tx(`Cancel order #${o.id}? The spools go back to stock.`, `إلغاء الطلب #${o.id}؟ ستعود البكرات إلى المخزون.`)
      : tx(`Cancel order #${o.id}?`, `إلغاء الطلب #${o.id}؟`))) return;
    setBusy(o.id);
    try {
      const updated = await call(`${API}/orders/${o.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setOrders((list) => list.map((x) => (x.id === o.id ? updated : x)));
      onCount((orders || []).filter((x) => (x.id === o.id ? updated.status : x.status) === 'new').length);
      if (updated.stock_taken !== o.stock_taken) onStockChanged();
      refreshAdminSummary();
      showToast(tx('Updated', 'تم التعديل'));
    } catch (e) {
      showToast(/stock/.test(e.message) ? tx('Not enough stock to confirm this order', 'لا يوجد مخزون كافٍ لتأكيد هذا الطلب') : e.message, 'danger');
    } finally {
      setBusy(null);
    }
  };

  if (!visible) return null;
  const shown = (orders || []).filter((o) => (filter === 'open' ? ['new', 'confirmed'].includes(o.status) : filter === 'all' || o.status === filter));
  const date = (d) => new Date(d).toLocaleString(lang === 'ar' ? 'ar-LB' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div>
      <Form.Select className="mb-3" style={{ maxWidth: 240 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="open">{tx('Open (new + confirmed)', 'المفتوحة (جديد + مؤكَّد)')}</option>
        {Object.entries(STATUS).map(([k, [en, ar]]) => <option key={k} value={k}>{tx(en, ar)}</option>)}
        <option value="all">{tx('All', 'الكل')}</option>
      </Form.Select>
      <DeliverySettings />
      <p className="small text-muted">{tx('Stock goes down only when you confirm an order (or mark it delivered), and comes back if you cancel it.', 'ينقص المخزون فقط عند تأكيد الطلب (أو وضع علامة «تم التسليم»)، ويعود إذا ألغيته.')}</p>

      {!orders ? <Spinner /> : shown.length === 0 ? <p className="text-muted">{tx('No orders here.', 'لا توجد طلبات هنا.')}</p> : (
        <div className="fla-orders">
          {shown.map((o) => {
            const [en, ar, bg] = STATUS[o.status] || [o.status, o.status, 'secondary'];
            const wa = String(o.phone || '').replace(/\D/g, '');
            return (
              <div key={o.id} className={`fla-order st-${o.status}`}>
                <div className="fla-order-head">
                  <b>#{o.id}</b>
                  <Badge bg={bg}>{tx(en, ar)}</Badge>
                </div>
                <small>{date(o.created_at)}</small>
                <div><b>{o.name}</b> · <a href={`tel:${o.phone}`} dir="ltr">{o.phone}</a> · <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a></div>
                <div className="fla-mut">
                  {o.delivery === 'pickup' ? tx('Pick up from the shop', 'استلام من المحل') : `${tx('Delivery', 'توصيل')}: ${[o.city, o.address].filter(Boolean).join(' — ')}`}
                  {' · '}{tx(...(PAY[o.payment] || [o.payment, o.payment]))}
                </div>
                <ul>
                  {(o.items || []).map((i) => (
                    <li key={i.id}><i style={{ background: i.hex }} /> {i.qty} × {i.label} {i.color_name && `— ${i.color_name}`} <span className="fla-mut">({usd(i.unit_price)})</span></li>
                  ))}
                </ul>
                {Number(o.delivery_fee) > 0 && <div className="fla-mut">{tx('Spools', 'البكرات')}: {usd(o.subtotal ?? o.total - o.delivery_fee)} · {tx('Delivery', 'التوصيل')}: {usd(o.delivery_fee)}</div>}
                {o.points_used > 0 && <div className="fla-mut">{tx('Points discount', 'خصم النقاط')}: <span dir="ltr">−{usd(o.points_discount)}</span> ({o.points_used})</div>}
                <div><b>{tx('Total', 'المجموع')}: {usd(o.total)}</b></div>
                {o.points_earned > 0 && <div className="fla-mut">{tx(`The customer earned ${pointsEn(o.points_earned)}`, `كسب الزبون ${pointsAr(o.points_earned)}`)}</div>}
                {o.note && <div className="fla-mut">📝 {o.note}</div>}
                <div className="fla-order-btns">
                  {o.status === 'new' && <Button size="sm" variant="warning" disabled={busy === o.id} onClick={() => setStatus(o, 'confirmed')}>{tx('Confirm (take from stock)', 'أكّد (اخصم من المخزون)')}</Button>}
                  {['new', 'confirmed'].includes(o.status) && <Button size="sm" variant="success" disabled={busy === o.id} onClick={() => setStatus(o, 'delivered')}>{tx('Delivered', 'تم التسليم')}</Button>}
                  {o.status !== 'cancelled' && <Button size="sm" variant="outline-danger" disabled={busy === o.id} onClick={() => setStatus(o, 'cancelled')}>{tx('Cancel', 'إلغاء')}</Button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
