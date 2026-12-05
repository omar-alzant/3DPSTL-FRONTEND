import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BsCoin, BsX } from 'react-icons/bs';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../i18n/LanguageContext';
import { getConfig } from '../studio/lib/api';
import '../Style/WelcomePromo.css';

// رسالة للزائر اللي مش مسجّل: «سجّل الدخول الآن واحصل على 1000 نقطة مجاناً»
// بتطلع بعد كم ثانية، وإذا سكّرها ما بترجع إلا بعد 3 أيام. الكمية من Admin → Studio Pricing (welcomeCredits).
const KEY = 'welcomePromoHiddenUntil';
const HIDE_DAYS = 3;
const SKIP = ['/login', '/register', '/admin', '/forgot', '/reset', '/filament'];

export default function WelcomePromo() {
  const { tx } = useLang();
  const { token, loading } = useAuth();
  const { pathname } = useLocation();
  const [amount, setAmount] = useState(null);
  const [show, setShow] = useState(false);

  const hidden = () => {
    try { return Date.now() < Number(localStorage.getItem(KEY) || 0); } catch { return false; }
  };

  useEffect(() => {
    if (loading || token || hidden()) return undefined;
    let alive = true;
    getConfig().then((c) => { if (alive) setAmount(Number(c.welcomeCredits ?? 1000)); });
    const t = setTimeout(() => alive && setShow(true), 4000);
    return () => { alive = false; clearTimeout(t); };
  }, [loading, token]);

  const close = () => {
    setShow(false);
    try { localStorage.setItem(KEY, String(Date.now() + HIDE_DAYS * 864e5)); } catch {}
  };

  if (loading || token || !show || !amount || SKIP.some((p) => pathname.startsWith(p))) return null;
  const n = String(amount);
  return (
    <div className="wpromo" role="dialog" aria-live="polite">
      <button type="button" className="wpromo-x" onClick={close} aria-label={tx('Close', 'إغلاق')}><BsX /></button>
      <div className="wpromo-coin"><BsCoin /></div>
      <div className="wpromo-body">
        <b>{tx(`Sign up now and get ${n} free credits`, `سجّل الدخول الآن واحصل على ${n} نقطة مجاناً`)}</b>
        <small>{tx('Use them to download your Studio designs.', 'استعملها لتنزيل تصاميمك من الاستوديو.')}</small>
        <div className="wpromo-btns">
          <Link to="/register" className="wpromo-go" onClick={() => setShow(false)}>{tx('Create account', 'أنشئ حساباً')}</Link>
          <Link to="/login" className="wpromo-login" onClick={() => setShow(false)}>{tx('Log in', 'تسجيل الدخول')}</Link>
        </div>
      </div>
    </div>
  );
}
