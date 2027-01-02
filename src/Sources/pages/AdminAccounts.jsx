import React, { useEffect, useMemo, useState } from 'react';
import { adjustCredits, KIND_LABEL } from '../studio/lib/credits.js';
import '../Style/Studio.css';
import '../Style/Accounts.css';
import { useLang } from '../i18n/LanguageContext';

// Admin → Accounts: كل الحسابات المسجّلة، مع ملخّص، بحث وترتيب، وتفاصيل كل حساب (كريدت، طلبات، ملفات)

const API = process.env.REACT_APP_API_URL || '';
async function call(path) {
  const t = localStorage.getItem('token');
  const r = await fetch(`${API}/api/admin/accounts${path}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'تعذّر تحميل الحسابات');
  return data;
}
const locale = () => (document.documentElement.lang === 'ar' ? 'ar-LB' : 'en-GB');
const fmt = (d) => (d ? new Date(d).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const fmtDay = (d) => (d ? new Date(d).toLocaleDateString(locale(), { dateStyle: 'medium' }) : '—');
function ago(d, tx) {
  if (!d) return tx('never', 'أبداً');
  const m = (Date.now() - new Date(d)) / 6e4;
  if (m < 60) return tx(`${Math.max(1, Math.round(m))} min ago`, `من ${Math.max(1, Math.round(m))} دقيقة`);
  if (m < 1440) return tx(`${Math.round(m / 60)} h ago`, `من ${Math.round(m / 60)} ساعة`);
  return tx(`${Math.round(m / 1440)} days ago`, `من ${Math.round(m / 1440)} يوم`);
}
const PROVIDER = { email: ['Email', 'بريد إلكتروني'], google: ['Google', 'Google'], phone: ['Phone', 'هاتف'] };
const KIND_EN = { topup: 'Top-up', download: 'File download', admin: 'Admin adjustment', refund: 'Refund', welcome: 'Welcome gift', order: 'Order points', discount: 'Order discount', reward: 'Reward from 3DSTL' };
const ORDER_ST = { new: ['New', 'جديد'], printing: ['Printing', 'قيد الطباعة'], ready: ['Ready', 'جاهز'], delivered: ['Delivered', 'تم التسليم'], cancelled: ['Cancelled', 'ملغى'], confirmed: ['Confirmed', 'مؤكَّد'] };
const waLink = (phone) => {
  let d = String(phone || '').replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length <= 8) d = `961${d}`;
  return `https://wa.me/${d}`;
};
const initials = (r) => (r.name || r.email || '?').trim().slice(0, 1).toUpperCase();

function Avatar({ r, size = 38 }) {
  const [bad, setBad] = useState(false);
  return r.avatar && !bad ? (
    <img src={r.avatar} alt="" className="acc-avatar" style={{ width: size, height: size }} onError={() => setBad(true)} referrerPolicy="no-referrer" />
  ) : (
    <span className="acc-avatar acc-initial" style={{ width: size, height: size }}>{initials(r)}</span>
  );
}

function Detail({ id, onClose, onChanged }) {
  const { tx } = useLang();
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState('credits');
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => call(`/${encodeURIComponent(id)}`).then(setD).catch((e) => setErr(e.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [id]);

  const adjust = async () => {
    const n = parseInt(delta, 10);
    if (!n) return;
    setBusy(true);
    try {
      await adjustCredits(id, n, note);
      setDelta(''); setNote('');
      await load();
      onChanged();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const tabs = [
    ['credits', tx('Credits', 'الكريدت'), d?.ledger?.length],
    ['studio', tx('Studio orders', 'طلبات الاستوديو'), d?.studio?.length],
    ['filament', tx('Filament orders', 'طلبات الفيلامنت'), d?.filament?.length],
    ['downloads', tx('Downloaded files', 'الملفات المنزّلة'), d?.downloads?.length],
    ['requests', tx('Top-up requests', 'طلبات الشحن'), d?.requests?.length],
  ];
  return (
    <div className="acc-modal" onClick={onClose} role="dialog" aria-modal="true">
      <div className="acc-sheet" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="acc-x" onClick={onClose} aria-label={tx('Close', 'إغلاق')}>×</button>
        {err && <p className="sd-error">{err}</p>}
        {!d ? <p className="sd-muted p-3">{tx('Loading…', 'جارٍ التحميل…')}</p> : (
          <>
            <div className="acc-head">
              <Avatar r={d} size={64} />
              <div className="flex-grow-1 min-w-0">
                <h5 className="m-0">{d.name || tx('No name', 'دون اسم')} {d.isAdmin && <span className="sd-chip">admin</span>}</h5>
                <div className="sd-muted text-truncate" dir="ltr">{d.email}</div>
                <div className="acc-links">
                  {d.email && <a href={`mailto:${d.email}`}>{tx('Email', 'بريد إلكتروني')}</a>}
                  {d.phone && <a href={`tel:${d.phone}`} dir="ltr">{d.phone}</a>}
                  {waLink(d.phone) && <a href={waLink(d.phone)} target="_blank" rel="noreferrer">WhatsApp</a>}
                </div>
              </div>
              <div className="acc-balance"><b>{d.balance.toLocaleString()}</b><small>{tx('credits', 'كريدت')}</small></div>
            </div>
            <div className="acc-facts">
              <div><small>{tx('Signed up', 'تاريخ التسجيل')}</small>{fmt(d.createdAt)}</div>
              <div><small>{tx('Last sign-in', 'آخر دخول')}</small>{d.lastSignIn ? fmt(d.lastSignIn) : tx('never', 'أبداً')}</div>
              <div><small>{tx('Sign-in with', 'يدخل عبر')}</small>{tx(...(PROVIDER[d.provider] || [d.provider, d.provider]))}</div>
              <div><small>{tx('Email confirmed', 'البريد الإلكتروني مؤكَّد')}</small>{d.confirmed ? tx('Yes', 'نعم') : tx('No', 'لأ')}</div>
            </div>
            <div className="sd-seg acc-tabs">
              {tabs.map(([k, label, n]) => (
                <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}{n ? ` (${n})` : ''}</button>
              ))}
            </div>
            <div className="acc-tab-body">
              {tab === 'credits' && (
                <>
                  <div className="acc-adjust">
                    <input type="number" step="1" value={delta} placeholder={tx('+500 or -200', '+500 أو -200')} onChange={(e) => setDelta(e.target.value)} />
                    <input type="text" value={note} placeholder={tx('Note (optional)', 'ملاحظة (اختياري)')} onChange={(e) => setNote(e.target.value)} />
                    <button className="sd-btn sd-primary" disabled={busy || !parseInt(delta, 10)} onClick={adjust}>{tx('Adjust', 'عدّل الرصيد')}</button>
                  </div>
                  <List rows={d.ledger} empty={tx('No movements yet', 'لا توجد حركات بعد')} cols={[
                    [tx('Date', 'التاريخ'), (r) => fmt(r.created_at)],
                    [tx('Type', 'النوع'), (r) => tx(KIND_EN[r.kind] || r.kind, KIND_LABEL[r.kind] || r.kind)],
                    [tx('Change', 'الحركة'), (r) => <b className={r.delta > 0 ? 'acc-plus' : 'acc-minus'} dir="ltr">{r.delta > 0 ? `+${r.delta}` : r.delta}</b>],
                    [tx('Balance', 'الرصيد'), (r) => r.balance_after],
                    [tx('Details', 'تفاصيل'), (r) => [r.tool_id, r.ref, r.note].filter(Boolean).join(' · ')],
                  ]} />
                </>
              )}
              {tab === 'studio' && <List rows={d.studio} empty={tx('No Studio orders', 'لا توجد طلبات استوديو')} cols={[
                ['#', (r) => <span dir="ltr">{r.id}</span>],
                [tx('Date', 'التاريخ'), (r) => fmtDay(r.created_at)],
                [tx('Tool', 'الأداة'), (r) => r.tool_name || '—'],
                [tx('Qty', 'العدد'), (r) => r.qty || 1],
                [tx('Status', 'الحالة'), (r) => <span className={`acc-st acc-st-${r.status}`}>{tx(...(ORDER_ST[r.status] || [r.status, r.status]))}</span>],
                [tx('Price', 'السعر'), (r) => (r.estimate?.price ? `${r.estimate.price} ${r.estimate.currency || ''}` : '—')],
              ]} />}
              {tab === 'filament' && <List rows={d.filament} empty={tx('No filament orders', 'لا توجد طلبات فيلامنت')} cols={[
                ['#', (r) => r.id],
                [tx('Date', 'التاريخ'), (r) => fmtDay(r.created_at)],
                [tx('Status', 'الحالة'), (r) => <span className={`acc-st acc-st-${r.status}`}>{tx(...(ORDER_ST[r.status] || [r.status, r.status]))}</span>],
                [tx('Total', 'المجموع'), (r) => r.total],
              ]} />}
              {tab === 'downloads' && <List rows={d.downloads} empty={tx('No downloads', 'لم ينزّل ملفات')} cols={[
                [tx('Last', 'آخر مرة'), (r) => fmt(r.last_at)],
                [tx('Tool', 'الأداة'), (r) => r.tool_name || '—'],
                [tx('Design', 'التصميم'), (r) => r.label || '—'],
                [tx('Charged', 'المخصوم'), (r) => r.charged],
              ]} />}
              {tab === 'requests' && <List rows={d.requests} empty={tx('No top-up requests', 'لا توجد طلبات شحن')} cols={[
                ['#', (r) => <span dir="ltr">{r.id}</span>],
                [tx('Date', 'التاريخ'), (r) => fmtDay(r.created_at)],
                [tx('Credits', 'الكريدت'), (r) => r.credits],
                [tx('Paid', 'الدفع'), (r) => `${r.price} ${r.currency} · ${r.method}`],
                [tx('Status', 'الحالة'), (r) => r.status],
              ]} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function List({ rows, cols, empty }) {
  if (!rows?.length) return <p className="sd-muted m-0 py-3 text-center">{empty}</p>;
  return (
    <div className="sd-table-wrap">
      <table className="sd-table">
        <thead><tr>{cols.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id || i}>{cols.map(([h, f]) => <td key={h}>{f(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const SORTS = {
  new: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  active: (a, b) => new Date(b.lastSignIn || 0) - new Date(a.lastSignIn || 0),
  balance: (a, b) => b.balance - a.balance,
  orders: (a, b) => (b.studioOrders + b.filamentOrders) - (a.studioOrders + a.filamentOrders),
  name: (a, b) => (a.name || a.email).localeCompare(b.name || b.email),
};

export default function AdminAccounts() {
  const { tx } = useLang();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('new');
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const [page, setPage] = useState(1);
  const load = (fresh) => call(fresh ? '?fresh=1' : '').then(setData).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.trim().toLowerCase();
    const digits = s.replace(/\D/g, '');
    const week = Date.now() - 7 * 864e5;
    return data.rows
      .filter((r) => !s || r.email.toLowerCase().includes(s) || (r.name || '').toLowerCase().includes(s) || (digits.length >= 3 && String(r.phone).replace(/\D/g, '').includes(digits)))
      .filter((r) => filter === 'all' || (filter === 'week' && new Date(r.createdAt) > week) || (filter === 'orders' && (r.studioOrders || r.filamentOrders))
        || (filter === 'credits' && r.balance > 0) || (filter === 'unconfirmed' && !r.confirmed) || (filter === 'admins' && r.isAdmin))
      .sort(SORTS[sort]);
  }, [data, q, sort, filter]);
  useEffect(() => setPage(1), [q, sort, filter]);
  const PER = 50;
  const shown = rows.slice(0, page * PER);

  const exportCsv = () => {
    const head = ['name', 'email', 'phone', 'provider', 'confirmed', 'signed_up', 'last_sign_in', 'credits', 'studio_orders', 'filament_orders', 'downloads'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((r) => [r.name, r.email, r.phone, r.provider, r.confirmed, r.createdAt, r.lastSignIn, r.balance, r.studioOrders, r.filamentOrders, r.downloads].map(esc).join(','));
    const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `3dstl-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const S = data?.summary;
  const stats = S ? [
    [tx('Accounts', 'الحسابات'), S.total],
    [tx('New today', 'الجدد اليوم'), S.today],
    [tx('This week', 'هذا الأسبوع'), S.week],
    [tx('This month', 'هذا الشهر'), S.month],
    [tx('Active (30 days)', 'النشطون (30 يوماً)'), S.active30],
    [tx('Ordered', 'طلبوا'), S.withOrders],
    [tx('Email confirmed', 'بريد مؤكَّد'), `${S.total ? Math.round((S.confirmed / S.total) * 100) : 0}%`],
    [tx('Credits held', 'الكريدت في الأرصدة'), S.credits.toLocaleString()],
  ] : [];

  return (
    <div className="sd-admin acc-page">
      <div className="acc-stats">
        {stats.map(([label, v]) => <div key={label} className="acc-stat"><b>{v}</b><small>{label}</small></div>)}
      </div>
      <section className="sd-box">
        <div className="sd-admin-head">
          <h6 className="m-0">{tx('Accounts', 'الحسابات')}{data ? ` (${rows.length})` : ''}</h6>
        </div>
        <div className="acc-tools">
          <div className="acc-tools-in">
            <input type="search" className="acc-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search name, email or phone', 'ابحث بالاسم أو البريد الإلكتروني أو الهاتف')} />
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="acc-select" aria-label={tx('Sort', 'ترتيب')}>
              <option value="new">{tx('Newest', 'الأجدد')}</option>
              <option value="active">{tx('Last active', 'آخر دخول')}</option>
              <option value="balance">{tx('Most credits', 'الأكثر كريدت')}</option>
              <option value="orders">{tx('Most orders', 'الأكثر طلبات')}</option>
              <option value="name">{tx('Name', 'الاسم')}</option>
            </select>
            <button className="sd-btn" onClick={() => load(true)}>{tx('Refresh', 'تحديث')}</button>
            <button className="sd-btn" onClick={exportCsv} disabled={!rows.length}>{tx('Export CSV', 'تنزيل CSV')}</button>
          </div>
        </div>
        <div className="sd-seg mb-2 flex-wrap">
          {[['all', tx('All', 'الكل')], ['week', tx('New this week', 'الجدد هذا الأسبوع')], ['orders', tx('Ordered', 'طلبوا')], ['credits', tx('Have credits', 'لديهم كريدت')],
            ['unconfirmed', tx('Unconfirmed', 'غير مؤكَّدين')], ['admins', tx('Admins', 'الأدمن')]].map(([k, l]) => (
            <button key={k} type="button" className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        {err && <p className="sd-error">{err}</p>}
        {!data && !err && <p className="sd-muted">{tx('Loading…', 'جارٍ التحميل…')}</p>}
        <div className="sd-table-wrap">
          <table className="sd-table acc-table">
            <thead>
              <tr>
                <th>{tx('Account', 'الحساب')}</th>
                <th>{tx('Phone', 'الهاتف')}</th>
                <th>{tx('Signed up', 'تاريخ التسجيل')}</th>
                <th>{tx('Last sign-in', 'آخر دخول')}</th>
                <th>{tx('Credits', 'كريدت')}</th>
                <th>{tx('Orders', 'طلبات')}</th>
                <th>{tx('Files', 'ملفات')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="acc-row" onClick={() => setOpen(r.id)}>
                  <td>
                    <div className="acc-who">
                      <Avatar r={r} />
                      <div className="min-w-0">
                        <div className="acc-name">{r.name || tx('No name', 'دون اسم')}{r.isAdmin && <span className="sd-chip ms-1">admin</span>}{!r.confirmed && <span className="acc-flag" title={tx('Email not confirmed', 'البريد الإلكتروني غير مؤكَّد')}>!</span>}</div>
                        <div className="sd-muted small text-truncate" dir="ltr">{r.email}</div>
                      </div>
                      <span className={`acc-prov acc-prov-${r.provider}`}>{tx(...(PROVIDER[r.provider] || [r.provider, r.provider]))}</span>
                    </div>
                  </td>
                  <td dir="ltr" className="text-nowrap">{r.phone || '—'}</td>
                  <td className="text-nowrap" title={fmt(r.createdAt)}>{fmtDay(r.createdAt)}</td>
                  <td className="text-nowrap" title={fmt(r.lastSignIn)}>{ago(r.lastSignIn, tx)}</td>
                  <td><b>{r.balance.toLocaleString()}</b></td>
                  <td>{r.studioOrders + r.filamentOrders || '—'}</td>
                  <td>{r.downloads || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {data && !rows.length && <p className="sd-muted text-center py-3 m-0">{tx('No matching accounts', 'لا توجد حسابات مطابقة')}</p>}
        {shown.length < rows.length && (
          <div className="text-center mt-2"><button className="sd-btn" onClick={() => setPage(page + 1)}>{tx(`Show more (${rows.length - shown.length})`, `عرض المزيد (${rows.length - shown.length})`)}</button></div>
        )}
      </section>
      {open && <Detail id={open} onClose={() => setOpen(null)} onChanged={() => load(true)} />}
    </div>
  );
}
