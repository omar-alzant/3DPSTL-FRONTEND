// Studio translation: templates and messages are written in Arabic; in English they go through the EN dictionary.
//   const t = useT();   t('الخط') → 'Font' (English) / 'الخط' (Arabic)
import { useCallback } from 'react';
import { useLang } from '../../i18n/LanguageContext';
import { EN } from './en.js';

// messages with numbers or letters inside
const DYN = [
  [/^ستخرج الأباجورة (\d+) مم طولاً — .*$/, (m) => `The lampshade would be ${m[1]} mm tall — make the diameter smaller or repeat the picture more`],
  [/^الحرف «(.+)» غير موجود في هذا الخط — .*$/, (m) => `The letter “${m[1]}” isn't in this font — try another font`],
  [/^المزهرية عرضها (\d+) مم — .*$/, (m) => `The vase would be ${m[1]} mm wide — bigger than the print bed; make the diameters smaller`],
  [/^القطع أكبر من سطح الطباعة \((\d+) مم\) — .*$/, (m) => `The parts are bigger than the print bed (${m[1]} mm) — choose “Frame only” or “Back only”`],
  [/^الرمز كثيف على هذا الحجم \(كل مربع ([\d.]+) مم\) — كبّر الحجم إلى (\d+) مم أو قصّر النص$/, (m) => `The code is too dense for this size (each square ${m[1]} mm) — make it ${m[2]} mm or shorten the text`],
  [/^المقاس أكبر من سطح الطباعة \((\d+) مم\) — الارتفاع الكلي مع المقابض (\d+) مم$/, (m) => `Too big for the print bed (${m[1]} mm) — total height with handles is ${m[2]} mm`],
  [/^تعذّر رسم الحرف «(.+)»$/, (m) => `Couldn't draw the letter “${m[1]}”`],
  [/^تعذّر تحميل الخط (.+)$/, (m) => `Couldn't load the font ${m[1]}`],
  [/^حرف (.+)$/, (m) => `Letter ${m[1]}`],
  [/^زر (.+)$/, (m) => `Key ${m[1]}`],
  [/^خرجت اللوحة (\d+)×(\d+) مم — .*$/, (m) => `The sign came out ${m[1]}×${m[2]} mm — bigger than the print bed; make the content narrower or try another shape`],
  [/^الإطار المطبوع أكبر من سرير الطابعة — صغّر العرض إلى (\d+) مم أو أقل$/, (m) => `The printed frame is bigger than the print bed — reduce the width to ${m[1]} mm or less`],
  [/^بلاطات (\d+)$/, (m) => `Tiles ${m[1]}`],
  [/^البطاقة (\d+)$/, (m) => `Card ${m[1]}`],
  [/^رابط البطاقة (\d+)$/, (m) => `Card ${m[1]} link`],
  [/^اسم تحت البطاقة (\d+)$/, (m) => `Name under card ${m[1]}`],
  [/^أيقونة خاصة للبطاقة (\d+) \(اختياري\)$/, (m) => `Own icon for card ${m[1]} (optional)`],
  [/^اكتب رابط البطاقة (\d+)$/, (m) => `Type the link for card ${m[1]}`],
  [/^الرمز كثيف على هذا الحجم — كبّر عرض اللوحة أو قلّل عدد البطاقات أو قصّر الرابط \((.*)\)$/, (m) => `The QR is too dense at this size — widen the sign, use fewer cards or a shorter link (${m[1]})`],
  [/^ضلع (\d+)$/, (m) => `Side ${m[1]}`],
  [/^لون (\d+)$/, (m) => `Colour ${m[1]}`],
  [/^عدد الحروف يجب أن يتساوى: الأمام (\d+) — الجانب (\d+)$/, (m) => `Both names need the same number of letters: front ${m[1]} — side ${m[2]}`],
];

export function trStudio(text, lang) {
  if (lang === 'ar' || text == null || typeof text !== 'string') return text;
  if (EN[text] != null) return EN[text];
  for (const [re, fn] of DYN) {
    const m = text.match(re);
    if (m) return fn(m);
  }
  return text;
}

export function useT() {
  const { lang } = useLang();
  return useCallback((text) => trStudio(text, lang), [lang]);
}
