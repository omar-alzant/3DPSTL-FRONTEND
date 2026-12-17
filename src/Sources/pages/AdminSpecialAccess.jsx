// Admin → Private tools: who may open the private tools (first one: the toe separator editor).
// Add a person by email — it works even before they make an account: as soon as they register or log in
// with that email, the tool opens for them. Removing them closes it the next time they open the page.
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../i18n/LanguageContext';

const API = process.env.REACT_APP_API_URL || '';
const auth = () => {
  try { const t = localStorage.getItem('token'); return t ? { Authorization: `Bearer ${t}` } : {}; } catch { return {}; }
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const day = (d) => (d ? new Date(d).toLocaleDateString() : '—');

export default function AdminSpecialAccess() {
  const { tx, lang } = useLang();
  const [features, setFeatures] = useState({});
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [feature, setFeature] = useState('separators');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API}/api/admin/special-access`, { headers: auth() });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'failed');
      setFeatures(data.features || {});
      setRows(data.rows || []);
      setError('');
    } catch (e) {
      setError(tx('Could not load the list. Did you run DB/special_access.sql in Supabase?', 'تعذّر تحميل القائمة. هل شغّلت DB/special_access.sql في Supabase؟'));
    } finally {
      setLoading(false);
    }
  }, [tx]);

  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) { setError(tx('Please enter a valid email.', 'أدخل إيميلاً صحيحاً.')); return; }
    setSaving(true);
    try {
      const r = await fetch(`${API}/api/admin/special-access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ email: clean, note, feature }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'failed');
      setEmail(''); setNote(''); setError('');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(row) {
    if (!window.confirm(tx(`Remove ${row.email}? They will no longer be able to open the tool.`, `إزالة ${row.email}؟ لن يتمكن من فتح الأداة بعد الآن.`))) return;
    const r = await fetch(`${API}/api/admin/special-access/${row.id}`, { method: 'DELETE', headers: auth() });
    if (r.ok) setRows((list) => list.filter((x) => x.id !== row.id));
    else setError(tx('Could not remove.', 'تعذّرت الإزالة.'));
  }

  function copyInvite(row) {
    const f = features[row.feature];
    const link = `${window.location.origin}${f?.path || '/'}`;
    const text = lang === 'ar'
      ? `مرحباً، أصبح بإمكانك استعمال ${f?.ar || 'الأداة'} على موقع 3DSTL:\n${link}\nسجّل الدخول (أو أنشئ حساباً) بهذا الإيميل: ${row.email}`
      : `Hello, you can now use the ${f?.en || 'tool'} on the 3DSTL website:\n${link}\nLog in (or create an account) with this email: ${row.email}`;
    navigator.clipboard?.writeText(text).then(() => { setCopied(row.id); setTimeout(() => setCopied(null), 2000); });
  }

  const name = (k) => (features[k] ? tx(features[k].en, features[k].ar) : k);

  return (
    <div className="container-fluid px-0">
      <p className="text-muted">
        {tx('Only the people on this list (and admins) can open the private tools. Add them by email — they can make their account before or after.',
          'لا يفتح الأدوات الخاصة إلا من في هذه القائمة (والأدمن). أضفهم بالإيميل — يمكنهم إنشاء حسابهم قبل الإضافة أو بعدها.')}
      </p>

      <div className="d-flex flex-wrap gap-2 mb-3">
        {Object.entries(features).map(([k, f]) => (
          <Link key={k} className="btn btn-outline-primary btn-sm" to={f.path}>{tx('Open', 'افتح')} {name(k)} ↗</Link>
        ))}
      </div>

      <form className="row g-2 align-items-end mb-3" onSubmit={add}>
        <div className="col-12 col-md-4">
          <label className="form-label" htmlFor="pa-email">{tx('Email', 'الإيميل')}</label>
          <input id="pa-email" type="email" className="form-control" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required />
        </div>
        <div className="col-12 col-md-3">
          <label className="form-label" htmlFor="pa-note">{tx('Note (who is this?)', 'ملاحظة (من هذا؟)')}</label>
          <input id="pa-note" className="form-control" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={tx('e.g. client — silicone separators', 'مثلاً: زبونة — فواصل سيليكون')} />
        </div>
        <div className="col-8 col-md-3">
          <label className="form-label" htmlFor="pa-tool">{tx('Tool', 'الأداة')}</label>
          <select id="pa-tool" className="form-select" value={feature} onChange={(e) => setFeature(e.target.value)}>
            {Object.keys(features).map((k) => <option key={k} value={k}>{name(k)}</option>)}
          </select>
        </div>
        <div className="col-4 col-md-2">
          <button type="submit" className="btn btn-primary w-100" disabled={saving}>{saving ? '…' : tx('+ Add', '+ أضف')}</button>
        </div>
      </form>

      {error && <div className="alert alert-danger py-2">{error}</div>}

      {loading ? (
        <p className="text-muted">{tx('Loading…', 'جارٍ التحميل…')}</p>
      ) : !rows.length ? (
        <p className="text-muted">{tx('Nobody added yet.', 'لم تتم إضافة أحد بعد.')}</p>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm align-middle">
            <thead>
              <tr>
                <th>{tx('Email', 'الإيميل')}</th>
                <th>{tx('Note', 'ملاحظة')}</th>
                <th>{tx('Tool', 'الأداة')}</th>
                <th>{tx('Account', 'الحساب')}</th>
                <th>{tx('Added', 'أُضيف')}</th>
                <th>{tx('Last opened', 'آخر فتح')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td dir="ltr">{r.email}{r.name ? <div className="small text-muted">{r.name}</div> : null}</td>
                  <td>{r.note || '—'}</td>
                  <td>{name(r.feature)}</td>
                  <td>{r.hasAccount ? tx('Yes', 'نعم') : <span className="text-muted">{tx('Not yet', 'ليس بعد')}</span>}</td>
                  <td>{day(r.created_at)}</td>
                  <td>{day(r.last_used_at)}</td>
                  <td className="text-end text-nowrap">
                    <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => copyInvite(r)}>
                      {copied === r.id ? tx('Copied ✓', 'تم النسخ ✓') : tx('Copy invite', 'انسخ الدعوة')}
                    </button>
                    <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => remove(r)}>{tx('Remove', 'إزالة')}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
