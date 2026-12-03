import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BsCart3 } from 'react-icons/bs';
import { useCartCount } from '../lib/filamentCart';
import { useLang } from '../i18n/LanguageContext';

// سلة الفيلامنت بالشريط العلوي — بتبيّن بكل الصفحات أول ما يكون فيها شي، والضغط عليها بيفتح صفحة الطلب
export default function FilamentCartBadge({ onClick }) {
  const { tx } = useLang();
  const n = useCartCount();
  const { pathname } = useLocation();
  if (!n || pathname.startsWith('/filament/checkout')) return null;
  return (
    <Link to="/filament/checkout" onClick={onClick} className="fcart-badge" title={tx('Filament cart — tap to check out', 'سلة الفيلامنت — اضغط لتكمّل الطلب')}>
      <BsCart3 />
      <span className="fcart-num">{n > 99 ? '99+' : n}</span>
    </Link>
  );
}
