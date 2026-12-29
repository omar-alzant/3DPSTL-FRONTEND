// «شاهد كيف تعمل»: فيديو قصير يشرح الأداة. يظهر كزر داخل صفحة الأداة، وكبطاقة في صفحة الاستوديو الرئيسية.
// لإضافة فيديو لأداة: ضع الملفات في public/media باسم <id>-guide-ar.mp4 و <id>-guide-en.mp4 (ومعها صورة .jpg لكل منهما)
// ثم أضف رقم الأداة ومدة الفيديو بالثواني إلى GUIDES.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from '../../i18n/LanguageContext';

const GUIDES = {
  'lit-name': { sec: 63 },
  'led-model': { sec: 53 },
};

const useGuide = (name) => {
  const { lang } = useLang();
  const l = lang === 'ar' ? 'ar' : 'en';
  return `/media/${name}-guide-${l}`;
};

function GuideModal({ src, title, onClose, children }) {
  const { tx } = useLang();
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sd-modal-bg" onClick={onClose}>
      <div className="sd-modal sd-guide-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="sd-x" onClick={onClose} aria-label={tx('Close', 'إغلاق')}>×</button>
        <h3>{title}</h3>
        <video key={src} src={`${src}.mp4`} poster={`${src}.jpg`} controls autoPlay muted playsInline preload="metadata" />
        {children}
      </div>
    </div>
  );
}

// بطاقة بصورة الفيديو لصفحة الاستوديو الرئيسية (file = بداية اسم الملف في public/media)
export function GuideCard({ file, toolId, title }) {
  const { tx } = useLang();
  const [open, setOpen] = useState(false);
  const src = useGuide(file);
  return (
    <>
      <button type="button" className="sd-guide-card" onClick={() => setOpen(true)}>
        <img src={`${src}.jpg`} alt="" loading="lazy" decoding="async" width="1280" height="720" />
        <span className="sd-guide-play" aria-hidden="true">▶</span>
        <span className="sd-guide-label">{title}</span>
      </button>
      {open && (
        <GuideModal src={src} title={title} onClose={() => setOpen(false)}>
          <Link className="sd-btn sd-primary sd-guide-go" to={`/studio/${toolId}`}>{tx('Open the tool', 'افتح الأداة')}</Link>
        </GuideModal>
      )}
    </>
  );
}

export default function GuideVideo({ toolId, title }) {
  const { tx } = useLang();
  const [open, setOpen] = useState(false);
  const src = useGuide(toolId);
  const g = GUIDES[toolId];
  if (!g) return null;
  return (
    <>
      <button type="button" className="sd-btn sd-ghost sd-guide-btn" onClick={() => setOpen(true)}>
        ▶ {tx(`Watch how it works (${g.sec} sec)`, `شاهد كيف تعمل (${g.sec} ثانية)`)}
      </button>
      {open && <GuideModal src={src} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}
