import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TOOLS } from '../tools/index.js';
import { thumbnail } from '../lib/thumbs.js';
import { isToolEnabled } from '../lib/pricing.js';
import { useT } from '../i18n/index.js';
import { useLang } from '../../i18n/LanguageContext';
import { SPLIT_TOOL } from '../split/meta.js';
import { PLATE_TOOL } from '../plate/meta.js';
import { LED_TOOL } from '../led/meta.js';
import { GuideCard } from './GuideVideo.jsx';

// صور جاهزة مرسومة مسبقاً في public/studio-thumbs (سريعة وخفيفة)؛ إذا لم توجد صورة لأداة (أداة جديدة)
// نرسمها في المتصفح كما في السابق
const THUMBS_V = 2;
function Card({ tool }) {
  const tr = useT();
  const [img, setImg] = useState(`/studio-thumbs/${tool.id}.webp?v=${THUMBS_V}`);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!live) return undefined;
    let alive = true;
    thumbnail(tool).then((u) => alive && setImg(u)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [tool, live]);
  return (
    <Link className="sd-card" to={`/studio/${tool.id}`}>
      <div className="sd-card-img">
        {live && img.startsWith('/') ? <div className="sd-shimmer" />
          : <img src={img} alt={tr(tool.name)} loading="lazy" decoding="async" width="480" height="360" onError={() => { if (!live) setLive(true); }} />}
      </div>
      <div className="sd-card-body">
        <span className="sd-chip">{tr(tool.category)}</span>
        <h3>{tr(tool.name)}</h3>
        <p>{tr(tool.description)}</p>
      </div>
    </Link>
  );
}

export default function Gallery({ config }) {
  const { tx } = useLang();
  const tr = useT();
  const litName = TOOLS.find((t) => t.id === 'lit-name');
  const tools = TOOLS.filter((t) => isToolEnabled(config, t.id));
  return (
    <div className="sd-gallery">
      <section className="sd-hero">
        <span className="sd-kicker" dir="ltr">3DSTL Studio</span>
        <h1>{tx('Design your piece… and print it', 'صمّم قطعتك… واطبعها')}</h1>
        <p>{tx('Pick a ready template, type your name, adjust sizes and colours, see the 3D result instantly, then download the file or order the print.', 'اختر قالباً جاهزاً، اكتب اسمك وعدّل المقاسات والألوان، شاهد النتيجة ثلاثية الأبعاد فوراً، ثم حمّل الملف أو اطلب الطباعة.')}</p>
        <div className="sd-row">
          <Link className="sd-btn sd-ghost" to="/credits">{tx('My credits', 'رصيد الكريدت')}</Link>
          <Link className="sd-btn sd-ghost" to="/tools">{tx('Free tools', 'أدوات مجانية')}</Link>
        </div>
      </section>
      {['lit-name', LED_TOOL.id, SPLIT_TOOL.id].some((id) => isToolEnabled(config, id)) && (
        <section className="sd-guides">
          <h2 className="sd-section-title">{tx('Video guides', 'فيديوهات تعليمية')}</h2>
          <div className="sd-guides-row">
            {litName && isToolEnabled(config, litName.id) && <GuideCard file="lit-name" toolId={litName.id} title={tr(litName.name)} />}
            {isToolEnabled(config, LED_TOOL.id) && <GuideCard file="led-model" toolId={LED_TOOL.id} title={tx(LED_TOOL.name, LED_TOOL.nameAr)} />}
            {isToolEnabled(config, SPLIT_TOOL.id) && <GuideCard file="split" toolId={SPLIT_TOOL.id} title={tx(SPLIT_TOOL.name, SPLIT_TOOL.nameAr)} />}
          </div>
        </section>
      )}
      {isToolEnabled(config, SPLIT_TOOL.id) && (
        <Link className="sd-split-card" to={`/studio/${SPLIT_TOOL.id}`}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <path d="M60 10 103 35v50L60 110 17 85V35z" fill="#6a4dff" />
            <path d="M60 10 103 35 60 60 17 35z" fill="#8f7bff" />
            <path d="M60 60v50" stroke="#ffd43b" strokeWidth="4" strokeDasharray="6 5" />
            <path d="M17 35 60 60 103 35" fill="none" stroke="#ffd43b" strokeWidth="4" strokeDasharray="6 5" />
            <circle cx="60" cy="60" r="5" fill="#ff3b5c" /><circle cx="17" cy="35" r="5" fill="#ff3b5c" /><circle cx="103" cy="35" r="5" fill="#ff3b5c" />
          </svg>
          <div>
            <span className="sd-chip">{tx('New', 'جديد')}</span>
            <h3>{tx(SPLIT_TOOL.name, SPLIT_TOOL.nameAr)}</h3>
            <p>{tx('Upload your own STL or 3MF, draw a line around any area and cut it into its own part — then print every part in its own colour.', 'ارفع ملف STL أو 3MF الخاص بك، وارسم خطاً حول أي منطقة واقطعها كقطعة مستقلة — ثم اطبع كل قطعة بلونها.')}</p>
          </div>
        </Link>
      )}
      {isToolEnabled(config, PLATE_TOOL.id) && (
        <Link className="sd-split-card" to={`/studio/${PLATE_TOOL.id}`}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <path d="M10 80 60 104 110 80 60 56z" fill="#3b2f9a" />
            <path d="M24 66 46 77 46 51 24 40z" fill="#ffd43b" /><path d="M24 40 46 29 68 40 46 51z" fill="#ffe680" /><path d="M46 51 68 40 68 66 46 77z" fill="#e0b020" />
            <circle cx="82" cy="58" r="16" fill="#ff3b5c" /><circle cx="77" cy="53" r="5" fill="#ff8aa0" />
            <path d="M60 14v20M50 24h20" stroke="#8f7bff" strokeWidth="6" strokeLinecap="round" />
          </svg>
          <div>
            <span className="sd-chip">{tx('New', 'جديد')}</span>
            <h3>{tx(PLATE_TOOL.name, PLATE_TOOL.nameAr)}</h3>
            <p>{tx('Upload several STL, 3MF or OBJ files, put them on one bed, change size, colours and direction, then download one ready 3MF or STL.', 'ارفع عدّة ملفات STL أو 3MF أو OBJ، وضعها على سرير واحد، وغيّر المقاس والألوان والاتجاه، ثم نزّل ملف 3MF أو STL جاهزاً.')}</p>
          </div>
        </Link>
      )}
      {isToolEnabled(config, LED_TOOL.id) && (
        <Link className="sd-split-card" to={`/studio/${LED_TOOL.id}`}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="52" r="34" fill="#ffd43b" opacity=".25" /><circle cx="60" cy="52" r="20" fill="#ffd43b" opacity=".45" />
            <path d="M46 52a14 14 0 1 1 28 0c0 7-6 10-6 18H52c0-8-6-11-6-18z" fill="#fff6c8" stroke="#3b2f9a" strokeWidth="4" strokeLinejoin="round" />
            <path d="M52 78h16M54 86h12" stroke="#3b2f9a" strokeWidth="5" strokeLinecap="round" />
            <path d="M60 100c0 8 14 8 26 8" stroke="#ff3b5c" strokeWidth="4" fill="none" strokeLinecap="round" />
          </svg>
          <div>
            <span className="sd-chip">{tx('New', 'جديد')}</span>
            <h3>{tx(LED_TOOL.name, LED_TOOL.nameAr)}</h3>
            <p>{tx('Upload your STL, 3MF or OBJ and add LEDs: click where they go or hollow a pocket underneath, with channels for the wires and a wire hole, USB-C or battery box.', 'ارفع ملف STL أو 3MF أو OBJ وأضف إليه الإضاءة: اضغط على أماكن الـLED أو جوّف مكاناً من الأسفل، مع مجارٍ للأسلاك وثقب للشريط أو مدخل USB-C أو خانة بطارية.')}</p>
          </div>
        </Link>
      )}
      <h2 className="sd-section-title">{tx('Templates', 'الأدوات')}</h2>
      <div className="sd-grid">
        {tools.map((t) => (
          <Card key={t.id} tool={t} />
        ))}
      </div>
    </div>
  );
}
