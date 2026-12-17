// Private tools: only people the admin added (Admin → Private tools) — and admins — get in.
// Not logged in → login page, then back here. Logged in but not on the list → a short "private" message.
// The server decides (GET /api/special-access/me); this only shows or hides the page.
import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../i18n/LanguageContext';
import { PageLoader } from './BrandSpinner';

const API = process.env.REACT_APP_API_URL || '';

export default function FeatureGuard({ feature, children }) {
  const { loading } = useAuth();
  const { tx } = useLang();
  const location = useLocation();
  const token = localStorage.getItem('token');
  const [state, setState] = useState('checking'); // checking | ok | no | login | error

  useEffect(() => {
    if (loading || !token) return undefined;
    let alive = true;
    fetch(`${API}/api/special-access/me?feature=${encodeURIComponent(feature)}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!alive) return;
        if (r.status === 401) return setState('login');
        const data = await r.json().catch(() => ({}));
        setState(r.ok ? (data.allowed ? 'ok' : 'no') : 'error');
      })
      .catch(() => alive && setState('error'));
    return () => { alive = false; };
  }, [loading, token, feature]);

  if (loading) return null;
  if (!token || state === 'login') {
    sessionStorage.setItem('afterLogin', location.pathname + location.search);
    return <Navigate to="/login" replace />;
  }
  if (state === 'checking') return <PageLoader text={tx('Checking access…', 'جارٍ التحقق من الصلاحية…')} />;
  if (state === 'ok') return children;
  return (
    <div className="private-gate">
      <h2>{state === 'error' ? tx('Could not check your access', 'تعذّر التحقق من صلاحيتك') : tx('This tool is private', 'هذه الأداة خاصة')}</h2>
      <p>
        {state === 'error'
          ? tx('Please check your connection and try again.', 'تحقق من اتصالك وحاول مجدداً.')
          : tx('Only people invited by 3DSTL can open it. If you were invited, log in with the same email you gave us.', 'لا يفتحها إلا من دعاهم 3DSTL. إذا وصلتك دعوة، سجّل الدخول بنفس الإيميل الذي أعطيتنا إياه.')}
      </p>
      <Link className="btn btn-primary mt-2" to="/">{tx('Back to the home page', 'العودة إلى الرئيسية')}</Link>
    </div>
  );
}
