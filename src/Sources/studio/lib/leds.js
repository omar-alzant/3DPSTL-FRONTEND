// قياسات الإضاءة المشتركة بين أدوات الاستوديو: أنواع الـLED ومصادر الكهرباء (بالمليمتر، مع خلوص للطباعة).

// LED توضع في نقطة على سطح المجسّم (تقب أو جيب)
export const POINT_LEDS = {
  led5: { label: 'LED عادي 5 مم', hole: 5.3, depth: 8, shape: 'round' },
  led3: { label: 'LED عادي 3 مم', hole: 3.3, depth: 5.5, shape: 'round' },
  ws2812: { label: 'WS2812 (قطعة دائرية 10 مم)', hole: 10.4, depth: 3.8, shape: 'round' },
  ws5050: { label: 'WS2812B 5050 (مربّع 5 مم)', hole: 7.6, depth: 2.6, shape: 'round' },
  ring: { label: 'حلقة LED', hole: 32.6, depth: 4, shape: 'round', sized: true },
};

// مصادر الضوء داخل تجويف من الأسفل: قطر وارتفاع التجويف المقترحان
export const CAVITY_LEDS = {
  tealight: { label: 'شمعة LED (tea light)', d: 39.5, h: 18 },
  puck: { label: 'ديسك LED (puck light)', d: 62, h: 22, sized: true },
  ring: { label: 'حلقة LED', d: 34, h: 10, sized: true },
  strip: { label: 'شريط LED ملفوف', d: 50, h: 40, sized: true },
  ws2812: { label: 'WS2812 أو LED صغير', d: 22, h: 12, sized: true },
};

// عرض شريط الـLED
export const STRIPS = {
  strip5: { label: 'شريط 5 مم', w: 5.6 },
  strip8: { label: 'شريط 8 مم', w: 8.6 },
  strip10: { label: 'شريط 10 مم', w: 10.6 },
  strip12: { label: 'شريط 12 مم', w: 12.6 },
};

// محوّلات الكهرباء المتوفّرة عادةً (واط)
const SUPPLIES = [6, 12, 24, 36, 48, 60, 100, 150, 200, 300, 400, 600];
/** أصغر محوّل يكفي مع هامش أمان 25% */
export const supplyFor = (watts) => SUPPLIES.find((w) => w >= watts * 1.25) || Math.ceil((watts * 1.25) / 100) * 100;

// الكهرباء: تقب شريط، مدخل USB-C، أو خانة بطارية (مع غطاء)
export const POWERS = {
  wire: { label: 'تقب لشريط الكهرباء' },
  usbc: { label: 'مدخل USB-C', open: [9.6, 3.8], board: [13, 2, 10] },
  cr2032: { label: 'بطارية زر CR2032', box: [24, 24, 6] },
  aa2: { label: 'بطاريتان AA', box: [33, 55, 17] },
  aaa3: { label: '3 بطاريات AAA', box: [39, 48, 13] },
  b18650: { label: 'بطارية 18650', box: [23, 72, 22] },
};
export const isBattery = (k) => !!POWERS[k]?.box;

export const powerOptions = (withNone = true) => [
  ...(withNone ? [{ value: 'none', label: 'بدون (أوصلها بنفسي)' }] : []),
  ...Object.entries(POWERS).map(([value, v]) => ({ value, label: v.label })),
];
