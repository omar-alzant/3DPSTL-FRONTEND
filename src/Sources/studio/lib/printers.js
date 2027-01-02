// الطابعات التي يخرج لها ملف 3MF جاهزاً (المقاس والإعدادات والحرارة).
// قالب كل طابعة يُحمَّل عند الحاجة فقط حتى لا يثقل الموقع. A1 هو القالب الأصلي داخل export.js.
export const PRINTERS = [
  { id: 'a1', name: 'Bambu Lab A1', bed: [256, 256], center: [128, 128], maxColors: 16 },
  { id: 'k1max', name: 'Creality K1 Max', bed: [300, 300], center: [150, 150], maxColors: 16, single: true, load: () => import('./crealityK1Max.json') },
  { id: 'u1', name: 'Snapmaker U1', bed: [270, 270], center: [135.5, 136], maxColors: 4, load: () => import('./snapmakerU1.json') },
];

export const getPrinter = (id) => PRINTERS.find((p) => p.id === id) || PRINTERS[0];

/** الطابعة مع قالبها */
export async function loadPrinter(id) {
  const p = getPrinter(id);
  if (!p.load) return p;
  const m = await p.load();
  return { ...p, template: m.default || m };
}

const KEY = 'sdPrinter';
export const savedPrinter = () => { try { return getPrinter(localStorage.getItem(KEY)).id; } catch { return PRINTERS[0].id; } };
export const savePrinter = (id) => { try { localStorage.setItem(KEY, id); } catch {} };

/** ما الذي لا يناسب هذه الطابعة في القطع (بعد laidOut)؟ 'size' | 'colors' | 'swap' | null */
export function printerIssue(parts, printer) {
  const plates = new Map(); // رقم الصفيحة → حدودها وخيوطها
  const all = new Set();
  // الصفيحة مكتوبة على قطعة واحدة من المجموعة أحياناً
  const plateOf = new Map();
  for (const p of parts) if (p.plate) plateOf.set(p.group ?? 0, p.plate);
  for (const p of parts) {
    if (!p.geometry) continue;
    const k = plateOf.get(p.group ?? 0) || 1;
    if (!plates.has(k)) plates.set(k, { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, c: new Set() });
    const b = plates.get(k);
    p.geometry.computeBoundingBox();
    const { min, max } = p.geometry.boundingBox;
    b.x0 = Math.min(b.x0, min.x); b.x1 = Math.max(b.x1, max.x);
    b.y0 = Math.min(b.y0, min.y); b.y1 = Math.max(b.y1, max.y);
    const f = `${p.color}|${p.material || ''}`;
    b.c.add(f); all.add(f);
  }
  const list = [...plates.values()];
  if (list.some((b) => b.x1 - b.x0 > printer.bed[0] || b.y1 - b.y0 > printer.bed[1])) return 'size';
  if (all.size > printer.maxColors) return 'colors';
  if (printer.single && list.some((b) => b.c.size > 1)) return 'swap';
  return null;
}
