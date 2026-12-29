// «شاهد كيف تعمل»: زر يفتح فيديو قصير يشرح الأداة.
// لإضافة فيديو لأداة: ضع الملفات في public/media باسم <id>-guide-ar.mp4 و <id>-guide-en.mp4 (ومعها صورة .jpg لكل منهما)
// ثم أضف رقم الأداة ومدة الفيديو بالثواني إلى GUIDES.
import { useEffect, useState } from 'react';
import { useLang } from '../../i18n/LanguageContext';

const GUIDES = {
  'lit-name': { ar: 63, en: 63 },
};

export default function GuideVideo({ toolId, title }) {
  const { tx, lang } = useLang();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const g = GUIDES[toolId];
  if (!g) return null;
  const l = lang === 'ar' ? 'ar' : 'en';
  const src = `/media/${toolId}-guide-${l}`;
  return (
    <>
      <button type="button" className="sd-btn sd-ghost sd-guide-btn" onClick={() => setOpen(true)}>
        ▶ {tx(`Watch how it works (${g.en} sec)`, `شاهد كيف تعمل (${g.ar} ثانية)`)}
      </button>
      {open && (
        <div className="sd-modal-bg" onClick={() => setOpen(false)}>
          <div className="sd-modal sd-guide-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="sd-x" onClick={() => setOpen(false)} aria-label={tx('Close', 'إغلاق')}>×</button>
            <h3>{title}</h3>
            <video key={l} src={`${src}.mp4`} poster={`${src}.jpg`} controls autoPlay muted playsInline preload="metadata" />
          </div>
        </div>
      )}
    </>
  );
}
