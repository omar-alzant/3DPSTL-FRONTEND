// قائمة منسدلة طويلة مع خانة بحث فوقها (مثل طرازات الهواتف).
// البحث يفهم الكتابة العربية واللاتينية، والأرقام العربية، وبلا مسافات: «ايفون ١٦ برو» = «iphone16pro».
import { useMemo, useRef, useState } from 'react';
import { useLang } from '../../i18n/LanguageContext';
import { useT } from '../i18n/index.js';

const WORDS = [
  [/سام?سون[غجق]|سامسنج/g, ' samsung '], [/[غجك]الا?كسي/g, ' galaxy '], [/[اي]?يفون/g, ' iphone '], [/ابل/g, ' apple '],
  [/شاومي|شياومي/g, ' xiaomi '], [/ريدمي/g, ' redmi '], [/نوت/g, ' note '], [/الترا/g, ' ultra '], [/برو/g, ' pro '],
  [/ماكس/g, ' max '], [/بلا?س/g, ' plus '], [/ميني/g, ' mini '], [/اير/g, ' air '], [/ايدج/g, ' edge '], [/(^| )اس(?= |\d|$)/g, ' s '], [/(^| )ايه(?= |\d|$)/g, ' a '],
];
export function normalize(text) {
  let s = String(text).toLowerCase()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/\+/g, ' plus ').replace(/✓/g, ' ');
  for (const [re, en] of WORDS) s = s.replace(re, en);
  return s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
/** كل كلمة في البحث يجب أن تظهر في اسم الخيار أو مجموعته */
export function matches(hay, query) {
  const h = normalize(hay), q = normalize(query);
  if (!q) return true;
  const glued = h.replace(/ /g, '');
  return glued.includes(q.replace(/ /g, '')) || q.split(' ').every((w) => glued.includes(w));
}

export default function SearchSelect({ id, options, value, onChange, children }) {
  const { tx } = useLang();
  const t = useT();
  const [q, setQ] = useState('');
  // الهاتف: لوحة المفاتيح والمعاينة تغطّيان النتائج، فيُفتح البحث على كامل الشاشة
  const [sheet, setSheet] = useState(false);
  const box = useRef(null);
  const found = useMemo(() => (q.trim() || sheet ? options.filter((o) => matches(`${o.group || ''} ${o.label} ${t(o.label)}`, q)) : null), [q, sheet, options, t]);
  const manual = options.find((o) => o.value === 'manual');
  const close = () => { setQ(''); setSheet(false); box.current?.blur(); };
  const pick = (v) => { onChange(v); close(); };
  return (
    <div className={`sd-search${sheet ? ' is-sheet' : ''}`}>
      <div className="sd-search-box">
        <input
          ref={box}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={q}
          aria-label={tx('Search the list', 'ابحث في القائمة')}
          aria-controls={`${id}-found`}
          placeholder={tx('Search: S24 Ultra, iPhone 16…', 'ابحث: S24 Ultra، آيفون 16…')}
          onFocus={() => { if (window.matchMedia('(max-width: 900px)').matches) setSheet(true); }}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
            if (e.key === 'Enter' && q.trim() && found?.length) { e.preventDefault(); pick(found[0].value); }
          }}
        />
        {(q || sheet) && <button type="button" className="sd-search-x" onClick={close} aria-label={tx('Close the search', 'أغلق البحث')}>×</button>}
      </div>
      <div id={`${id}-found`} aria-live="polite">
        {found?.length > 0 && (
          <ul className="sd-search-list">
            {found.map((o) => (
              <li key={o.value}>
                <button type="button" className={o.value === value ? 'on' : ''} aria-pressed={o.value === value} onClick={() => pick(o.value)}>
                  <bdi>{t(o.label)}</bdi>{o.group && <small>{t(o.group)}</small>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {found?.length === 0 && (
          <div className="sd-search-none">
            <span>{tx('We don’t have this one yet.', 'هذا الطراز غير موجود بعد.')}</span>
            {manual && <button type="button" className="sd-btn sd-ghost" onClick={() => pick('manual')}>{tx('Enter its size by hand', 'أدخل مقاسه يدوياً')}</button>}
          </div>
        )}
      </div>
      {!found && children}
    </div>
  );
}
