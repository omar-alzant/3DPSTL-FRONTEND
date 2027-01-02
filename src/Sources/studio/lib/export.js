// تصدير STL (ملف واحد أو ملف لكل لون) و 3MF متعدد الأجزاء لبرامج مثل Bambu Studio
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { zipSync, strToU8 } from 'fflate';
import { merge, volume, THREE } from './geo.js';
import bambuA1 from './bambuA1.json';
import { PRINTERS } from './printers.js';

export function download(data, filename, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const slug = (s) => (s || 'design').trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'design';

function stl(geometry) {
  const mesh = new THREE.Mesh(geometry);
  return new STLExporter().parse(mesh, { binary: true });
}

export function exportSTL(parts, name) {
  download(stl(merge(parts.map((p) => p.geometry))), `${slug(name)}.stl`);
}

/** ملف STL لكل لون داخل ZIP (للطباعة متعددة الألوان) */
export function exportSTLByColor(parts, name) {
  const byColor = new Map();
  for (const p of parts) {
    // نفس اللون بخامة أخرى (مثل جلدة TPU) = ملف لحاله
    const k = filKey(p);
    if (!byColor.has(k)) byColor.set(k, { label: p.name, list: [] });
    byColor.get(k).list.push(p.geometry);
  }
  const files = {};
  let i = 1;
  for (const [k, { label, list }] of byColor) {
    const [color, mat] = k.split('|');
    files[`${slug(name)}-${i++}-${slug(label)}-${color.replace('#', '')}${mat === 'PLA' ? '' : `-${mat}`}.stl`] = new Uint8Array(stl(merge(list)).buffer);
  }
  download(zipSync(files), `${slug(name)}-colors.zip`, 'application/zip');
}

/** one STL per part inside a ZIP (parts printed separately, then put together) */
export function exportSTLParts(parts, name) {
  const files = {};
  parts.forEach((p, i) => {
    if (!p.geometry) return;
    files[`${slug(name)}-${String(i + 1).padStart(2, '0')}-${slug(p.name)}-${(p.color || '').replace('#', '')}.stl`] = new Uint8Array(stl(p.geometry).buffer);
  });
  download(zipSync(files), `${slug(name)}-parts.zip`, 'application/zip');
}

/**
 * بعض الأدوات تعرض القطع مجمّعة، وعند التصدير تنتقل كل قطعة إلى مكانها على سرير الطباعة:
 * flip تقلبها (الوجه على السرير)، ثم spin تديرها بالدرجات حتى تتّسع، ثم place تنقلها.
 */
export const laidOut = (parts) => parts.map((p) => {
  if (!p.place || !p.geometry) return p;
  const g = p.geometry.clone();
  if (p.flip) g.rotateX(Math.PI);
  if (p.spin) g.rotateZ((p.spin * Math.PI) / 180);
  return { ...p, geometry: g.translate(...p.place) };
});

const xml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 3MF ملوّن متوافق مع Bambu Studio و Orca و PrusaSlicer:
 * - كائن واحد وشبكة واحدة، وكل مثلث يحمل لونه (pid/p1) — هذا ما يقرأه Bambu/Orca من ملفات 3MF
 *   غير الصادرة عنهما، ثم يطابق كل لون مع أقرب فيلامنت في القائمة.
 *   (البنية القديمة كانت تضع اللون على أجزاء داخل components، فيتجاهلها Bambu ويظهر الملف بلون واحد)
 * - ملف Slic3r_PE_model.config يقسم الشبكة إلى أجزاء (volume) لكل لون مع رقم الفيلامنت، لـ PrusaSlicer.
 */
export function build3MF(parts, name) {
  const colors = [];
  const byColor = new Map();
  for (const p of parts) {
    if (!p.geometry) continue;
    if (!byColor.has(p.color)) {
      byColor.set(p.color, { label: p.name, list: [] });
      colors.push(p.color);
    }
    byColor.get(p.color).list.push(p.geometry);
  }
  const verts = [];
  const tris = [];
  const volumes = [];
  colors.forEach((color, ci) => {
    const g = merge(byColor.get(color).list);
    const pos = g.attributes.position.array;
    // دمج الرؤوس المتطابقة داخل نفس اللون فقط (حتى تبقى الأجزاء منفصلة عند التلامس)
    const map = new Map();
    const idx = [];
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i].toFixed(4), y = pos[i + 1].toFixed(4), z = pos[i + 2].toFixed(4);
      const k = `${x},${y},${z}`;
      let vi = map.get(k);
      if (vi === undefined) {
        vi = verts.length;
        map.set(k, vi);
        verts.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
      }
      idx.push(vi);
    }
    const first = tris.length;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      if (a !== b && b !== c && a !== c) tris.push(`<triangle v1="${a}" v2="${b}" v3="${c}" pid="1" p1="${ci}"/>`);
    }
    if (tris.length > first) volumes.push({ first, last: tris.length - 1, ci, label: byColor.get(color).label });
  });

  const title = xml(name);
  const materials = colors
    .map((c, i) => `<base name="${xml(byColor.get(c).label || `color-${i + 1}`)}" displaycolor="${c.toUpperCase()}FF"/>`)
    .join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06">
<metadata name="Title">${title}</metadata>
<metadata name="Application">3DPSTL Studio</metadata>
<metadata name="slic3rpe:Version3mf">1</metadata>
<resources>
<basematerials id="1">${materials}</basematerials>
<object id="2" name="${title}" type="model" pid="1" pindex="0"><mesh><vertices>${verts.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object>
</resources>
<build><item objectid="2"/></build>
</model>`;

  const volumesXml = volumes
    .map(
      (v) => `  <volume firstid="${v.first}" lastid="${v.last}">
   <metadata type="volume" key="name" value="${xml(v.label || `color-${v.ci + 1}`)}"/>
   <metadata type="volume" key="volume_type" value="ModelPart"/>
   <metadata type="volume" key="extruder" value="${v.ci + 1}"/>
  </volume>`
    )
    .join('\n');
  const prusa = `<?xml version="1.0" encoding="UTF-8"?>
<config>
 <object id="2" instances_count="1">
  <metadata type="object" key="name" value="${title}"/>
${volumesXml}
 </object>
</config>`;

  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>'
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'
    ),
    '3D/3dmodel.model': strToU8(model),
    'Metadata/Slic3r_PE_model.config': strToU8(prusa),
  });
}

export function export3MF(parts, name) {
  download(build3MF(parts, name), `${slug(name)}.3mf`, 'model/3mf');
}

// ——— مشروع Bambu Studio (A1) بالألوان نفسها التي اختارها الزبون ———
// Bambu Studio يتجاهل ألوان ملفات 3MF العامة ويطابقها مع أقرب خيط عند المستخدم.
// لكن ملف المشروع الأصلي (بنفس بنية ما يحفظه Bambu Studio) يحمل قائمة الخيوط بألوانها في
// Metadata/project_settings.config، وكل جزء مربوط برقم خيطه في model_settings.config — فيفتح بالألوان الصحيحة.
// خيوط غير PLA: قيم تُكتب فوق قالب PLA لكل خيط (p.material على الجزء: 'TPU' أو 'PETG')
const MATERIALS = {
  TPU: {
    filament_type: 'TPU', filament_settings_id: 'Generic TPU @BBL A1', filament_ids: 'GFU99', filament_vendor: 'Generic',
    nozzle_temperature: '230', nozzle_temperature_initial_layer: '230', nozzle_temperature_range_low: '200', nozzle_temperature_range_high: '250',
    filament_max_volumetric_speed: '3.6', filament_density: '1.22', filament_flow_ratio: '1',
    cool_plate_temp: '35', cool_plate_temp_initial_layer: '35', hot_plate_temp: '45', hot_plate_temp_initial_layer: '45',
    textured_plate_temp: '45', textured_plate_temp_initial_layer: '45', temperature_vitrification: '30',
    fan_min_speed: '100', fan_max_speed: '100',
  },
  PETG: {
    filament_type: 'PETG', filament_settings_id: 'Generic PETG @BBL A1', filament_ids: 'GFG99', filament_vendor: 'Generic',
    nozzle_temperature: '250', nozzle_temperature_initial_layer: '250', nozzle_temperature_range_low: '220', nozzle_temperature_range_high: '270',
    filament_max_volumetric_speed: '12', filament_density: '1.27', filament_flow_ratio: '0.95',
    cool_plate_temp: '60', cool_plate_temp_initial_layer: '60', hot_plate_temp: '70', hot_plate_temp_initial_layer: '70',
    textured_plate_temp: '70', textured_plate_temp_initial_layer: '70', temperature_vitrification: '70',
    fan_min_speed: '20', fan_max_speed: '40', overhang_fan_speed: '90',
  },
};
const matOf = (p) => (MATERIALS[String(p.material || '').toUpperCase()] ? String(p.material).toUpperCase() : 'PLA');
// خيط لكل (لون + خامة): نفس اللون بخامتين = خيطان
const filKey = (p) => `${p.color}|${matOf(p)}`;

const uuid = (a, b) => `${a.toString(16).padStart(8, '0')}-61cb-4c03-9d28-${b.toString(16).padStart(12, '0')}`;

function meshXml(g) {
  const pos = g.attributes.position.array;
  const verts = [];
  const map = new Map();
  let tris = '';
  const idx = [];
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i].toFixed(4), y = pos[i + 1].toFixed(4), z = pos[i + 2].toFixed(4);
    const k = `${x},${y},${z}`;
    let vi = map.get(k);
    if (vi === undefined) {
      vi = verts.length;
      map.set(k, vi);
      verts.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
    }
    idx.push(vi);
  }
  let n = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    if (a !== b && b !== c && a !== c) {
      tris += `<triangle v1="${a}" v2="${b}" v3="${c}"/>`;
      n++;
    }
  }
  return { xml: `<mesh><vertices>${verts.join('')}</vertices><triangles>${tris}</triangles></mesh>`, faces: n };
}

/** printer = طابعة من printers.js (مع قالبها)، وبدونها Bambu A1 */
export function buildBambu3MF(parts, name, printer = PRINTERS[0]) {
  const template = printer.template || bambuA1;
  const own = !!printer.template; // قالب لطابعة غير A1
  const [midX, midY] = printer.center;
  const [stepX, stepY] = printer.bed.map((v) => v * 1.2);
  // ألوان المشروع (خيط لكل لون)، ومجموعات = كائنات منفصلة في السلايسر (p.group؛ بدونها كائن واحد)
  const colors = [];
  const groupKeys = [];
  const cells = new Map(); // group → Map(color → { label, list })
  for (const p of parts) {
    if (!p.geometry) continue;
    const fk = filKey(p);
    if (!colors.includes(fk)) colors.push(fk);
    const gk = p.group ?? 0;
    if (!cells.has(gk)) { cells.set(gk, new Map()); groupKeys.push(gk); }
    const m = cells.get(gk);
    if (!m.has(fk)) m.set(fk, { label: p.name, list: [] });
    m.get(fk).list.push(p.geometry);
  }
  // طابعة بعدة رؤوس (U1) تحتاج خيطاً معرّفاً لكل رأس، وإلا تعطّل برنامج التقطيع
  const heads = own ? template.base.nozzle_diameter.length : 1;
  while (colors.length && colors.length < heads) colors.push(colors[0]);
  const N = colors.length;
  const box = new THREE.Box3();
  const meshes = []; // { xml, faces, group, color, label }
  for (const gk of groupKeys) {
    for (const [c, { label, list }] of cells.get(gk)) {
      const g = merge(list);
      g.computeBoundingBox();
      box.union(g.boundingBox);
      meshes.push({ ...meshXml(g), group: gk, color: c, label, bounds: g.boundingBox.clone() });
    }
  }
  const M = meshes.length;
  const groups = groupKeys.map((gk, gi) => ({
    key: gk,
    id: M + 1 + gi,
    name: (parts.find((p) => (p.group ?? 0) === gk && p.groupName)?.groupName) || name,
    meshes: meshes.map((m, i) => ({ ...m, id: i + 1 })).filter((m) => m.group === gk),
    // p.plate = رقم الصفيحة (1 إن لم يُحدَّد)، وp.settings = إعدادات طباعة لهذا الكائن وحده
    plate: parts.find((p) => (p.group ?? 0) === gk && p.plate)?.plate || 1,
    settings: Object.assign({}, ...parts.filter((p) => (p.group ?? 0) === gk && p.settings).map((p) => p.settings)),
  }));
  const plates = Math.max(...groups.map((g) => g.plate));
  const title = xml(name);
  const today = new Date().toISOString().slice(0, 10);
  // وسط السرير والقاعدة على z = 0 (نفس الإزاحة لكل الكائنات فيبقى ترتيبها)
  const cx = (box.min.x + box.max.x) / 2, cy = (box.min.y + box.max.y) / 2;
  const one = `1 0 0 0 1 0 0 0 1 ${(midX - cx).toFixed(4)} ${(midY - cy).toFixed(4)} ${(-box.min.z).toFixed(4)}`;
  // أكثر من صفيحة: Bambu/Orca يرتّبانها شبكةً، والمسافة بينها 1.2 من عرض السرير
  const cols = Math.ceil(Math.sqrt(plates));
  const place = (g) => {
    if (plates === 1) return one;
    const k = g.plate - 1, c = g.boxOfPlate;
    return `1 0 0 0 1 0 0 0 1 ${(midX + (k % cols) * stepX - (c.min.x + c.max.x) / 2).toFixed(4)} ${(midY - Math.floor(k / cols) * stepY - (c.min.y + c.max.y) / 2).toFixed(4)} ${(-c.min.z).toFixed(4)}`;
  };
  const plateBox = new Map();
  for (const g of groups) {
    if (!plateBox.has(g.plate)) plateBox.set(g.plate, new THREE.Box3());
    g.boxOfPlate = plateBox.get(g.plate);
    g.meshes.forEach((m) => g.boxOfPlate.union(m.bounds));
  }
  // المساحة الفارغة حول القطع على السرير: لا نترك حافة التثبيت (brim) تخرج منه
  const free = (b) => Math.min(printer.bed[0] - (b.max.x - b.min.x), printer.bed[1] - (b.max.y - b.min.y)) / 2;
  const bigFlat = groups.some((g) => g.settings.brim_width);
  for (const g of groups) {
    if (!g.settings.brim_width) continue;
    const w = Math.max(0, Math.min(g.settings.brim_width, Math.floor(free(g.boxOfPlate) - 1)));
    g.settings = { ...g.settings, brim_width: w, ...(w ? {} : { brim_type: 'no_brim' }) };
  }
  const ns =
    'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';

  const objects = meshes
    .map((m, i) => `  <object id="${i + 1}" p:UUID="${uuid(i + 1, i + 1)}" type="model">\n   ${m.xml}\n  </object>`)
    .join('\n');
  const objFile = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" ${ns}>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <resources>
${objects}
 </resources>
 <build/>
</model>`;

  const mains = groups
    .map((g) => `  <object id="${g.id}" p:UUID="${uuid(g.id, 0)}" type="model">
   <components>
${g.meshes.map((m) => `    <component p:path="/3D/Objects/object_1.model" objectid="${m.id}" p:UUID="${uuid(0x10000 + m.id - 1, m.id)}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`).join('\n')}
   </components>
  </object>`)
    .join('\n');
  const items = groups
    .map((g, gi) => `  <item objectid="${g.id}" p:UUID="${uuid(0x20000 + gi, 2)}" transform="${place(g)}" printable="1"/>`)
    .join('\n');
  const mainFile = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" ${ns}>
 <metadata name="Application">BambuStudio-${own ? '01.10.00.00' : '02.07.01.57'}</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="CreationDate">${today}</metadata>
 <metadata name="ModificationDate">${today}</metadata>
 <metadata name="Title">${title}</metadata>
 <metadata name="Designer">3DPSTL Studio</metadata>
 <resources>
${mains}
 </resources>
 <build p:UUID="${uuid(0x20000, 1)}">
${items}
 </build>
</model>`;

  const objSettings = groups
    .map((g) => `  <object id="${g.id}">
    <metadata key="name" value="${xml(g.name)}"/>
    <metadata key="extruder" value="${colors.indexOf(g.meshes[0].color) + 1}"/>
${Object.entries(g.settings).map(([k, v]) => `    <metadata key="${k}" value="${xml(v)}"/>\n`).join('')}    <metadata face_count="${g.meshes.reduce((s, m) => s + m.faces, 0)}"/>
${g.meshes.map((m) => `    <part id="${m.id}" subtype="normal_part">
      <metadata key="name" value="${xml(m.label || `color-${colors.indexOf(m.color) + 1}`)}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
      <metadata key="extruder" value="${colors.indexOf(m.color) + 1}"/>
      <mesh_stat face_count="${m.faces}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>
    </part>`).join('\n')}
  </object>`)
    .join('\n');
  const instances = (n) => groups
    .filter((g) => g.plate === n)
    .map((g) => `    <model_instance>
      <metadata key="object_id" value="${g.id}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${100 + g.id}"/>
    </model_instance>`)
    .join('\n');
  const modelSettings = `<?xml version="1.0" encoding="UTF-8"?>
<config>
${objSettings}
${Array.from({ length: plates }, (_, i) => `  <plate>
    <metadata key="plater_id" value="${i + 1}"/>
    <metadata key="plater_name" value="${plates > 1 ? xml(groups.find((g) => g.plate === i + 1)?.name || '') : ''}"/>
    <metadata key="locked" value="false"/>
    <metadata key="filament_map_mode" value="Auto For Flush"/>
${instances(i + 1)}
  </plate>`).join('\n')}
  <assemble>
  </assemble>
</config>`;

  // إعدادات المشروع: قالب A1 + خيط PLA لكل لون بلونه
  const settings = { ...template.base };
  for (const [k, v] of Object.entries(template.perFilament)) settings[k] = Array(N).fill(v);
  settings.filament_colour = colors.map((k) => k.split('|')[0].toUpperCase() + 'FF');
  // خامة كل خيط (TPU / PETG فوق قالب PLA)
  colors.forEach((k, i) => {
    const over = (own ? template.materials : MATERIALS)[k.split('|')[1]];
    if (over) for (const [key, v] of Object.entries(over)) if (Array.isArray(settings[key])) settings[key][i] = v;
  });
  // صفيحة PEI تناسب PLA و PETG و TPU معاً (الصفيحة الباردة لا تناسب PETG)
  if (colors.some((k) => !k.endsWith('|PLA'))) settings.curr_bed_type = 'Textured PEI Plate';
  if (own) {
    // لوح كبير مسطّح: المروحة الجانبية تبرّد الأطراف فترتفع
    if (bigFlat && settings.additional_cooling_fan_speed) settings.additional_cooling_fan_speed = Array(N).fill('0');
    // لا مكان لبرج التنظيف بجانب القطع الكبيرة
    if ([...plateBox.values()].some((b) => free(b) < 30)) settings.enable_prime_tower = '0';
  }
  settings.filament_self_index = colors.map((_, i) => String(i + 1));
  settings.flush_volumes_matrix = [];
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) settings.flush_volumes_matrix.push(a === b ? '0' : '280');
  settings.different_settings_to_system = Array(N + 2).fill('');
  settings.inherits_group = Array(N + 2).fill('');
  // a tool can ask for its own print settings (e.g. vase mode, 100% infill for lithophanes)
  for (const p of parts) if (p.slicer) Object.assign(settings, p.slicer);

  return zipSync({
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="png" ContentType="image/png"/>\n <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>'
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>'
    ),
    '3D/_rels/3dmodel.model.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/Objects/object_1.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>'
    ),
    '3D/3dmodel.model': strToU8(mainFile),
    '3D/Objects/object_1.model': strToU8(objFile),
    'Metadata/model_settings.config': strToU8(modelSettings),
    'Metadata/project_settings.config': strToU8(JSON.stringify(settings, null, 4)),
    'Metadata/slice_info.config': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <header>\n    <header_item key="X-BBL-Client-Type" value="slicer"/>\n    <header_item key="X-BBL-Client-Version" value="02.07.01.57"/>\n  </header>\n</config>'
    ),
  });
}

export function exportBambu3MF(parts, name, printer) {
  download(buildBambu3MF(parts, name, printer), `${slug(name)}-${!printer || printer.id === 'a1' ? 'bambu' : printer.id}.3mf`, 'model/3mf');
}

/**
 * إحصاءات: الأبعاد، الحجم، الوزن التقريبي (PLA)، ومعطيات وقت الطباعة:
 * - printedVolume: حجم البلاستيك الفعلي (جدران صلبة + حشو جزئي)
 * - layers: عدد الطبقات بسماكة 0.2 مم
 * - swaps: عدد مرات تبديل الخيط (في كل طبقة: عدد ألوانها − 1، وأحياناً تبديل إضافي بين الطبقات)
 * الوقت نفسه يُحسب في pricing.js حسب إعدادات الإدارة (سرعة الطباعة، مدة التبديل، التحمية)
 */
export const LAYER = 0.2;
function surfaceArea(g) {
  const a = g.attributes.position.array;
  let s = 0;
  for (let i = 0; i < a.length; i += 9) {
    const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2];
    const vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
    s += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return s;
}

export function stats(parts) {
  const box = new THREE.Box3();
  let vol = 0;
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox);
    // a part printed as a single wall (vase mode): surface × wall width, undoing the infill factor below
    vol += p.vaseWall ? (surfaceArea(p.geometry) * p.vaseWall) / 0.75 : volume(p.geometry);
  }
  const size = new THREE.Vector3();
  box.getSize(size);
  // نسبة ملء تقريبية: الجدران صلبة والداخل 15%
  const printedVolume = vol * 0.75;
  const grams = (printedVolume / 1000) * 1.24;

  // الطبقات التي يظهر فيها كل لون
  const layers = Math.max(1, Math.ceil((size.z - 1e-6) / LAYER));
  const z0 = box.min.z;
  const byColor = new Map();
  for (const p of parts) {
    if (!byColor.has(p.color)) byColor.set(p.color, new Uint8Array(layers));
    const mark = byColor.get(p.color);
    const pos = p.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i += 9) {
      const a = pos[i + 2], b = pos[i + 5], c = pos[i + 8];
      const lo = Math.min(a, b, c) - z0, hi = Math.max(a, b, c) - z0;
      const l0 = Math.max(0, Math.floor(lo / LAYER + 1e-6)), l1 = Math.min(layers - 1, Math.ceil(hi / LAYER - 1e-6) - 1);
      for (let l = l0; l <= l1; l++) mark[l] = 1;
    }
  }
  let swaps = 0;
  let prev = null;
  const marks = [...byColor.values()];
  for (let l = 0; l < layers; l++) {
    const here = marks.map((m, i) => (m[l] ? i : -1)).filter((i) => i >= 0);
    if (!here.length) continue;
    swaps += here.length - 1;
    // نبدأ الطبقة باللون الأخير من الطبقة السابقة إن وُجد فيها، وإلا نحتاج تبديلاً إضافياً
    if (prev !== null && !here.includes(prev)) swaps++;
    prev = here.includes(prev) && here.length === 1 ? prev : here[here.length - 1];
  }
  return { size, volume: vol, grams, printedVolume, layers, swaps, colors: byColor.size };
}
