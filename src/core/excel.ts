/* Pasa las tablas de un PDF a un libro de Excel: una hoja por página, con los números como números. */
import { Util } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { abrirPdf, aMarco, olvidarArchivo, paginaPdf } from './pdf';
import { claveCampo, exportarDocumento, interlinea } from './exportar';
import { camposDe } from '../ui/Formulario';
import { crearZip } from './zip';
import type { Documento } from './tipos';

interface Celda { x: number; x2: number; t: string }
type Fila = { y: number; celdas: Celda[] };

/* Lo que se edita en el editor también cuenta: se lee el texto de la página menos lo quitado, más lo añadido. */
async function filasDe(d: Documento, i: number): Promise<Fila[]> {
  const p = d.paginas[i], trozos: (Celda & { y: number; tam: number })[] = []; let giro = 0;
  if (p.origen.tipo === 'pdf') {
    const pg = await paginaPdf(p.origen.archivo, p.origen.indice), v = pg.getViewport({ scale: 1 }), zonas = d.quitar.filter(z => z.pagina === p.id && z.que !== 'imagen');
    const its = (await pg.getTextContent()).items.filter((x): x is TextItem => 'str' in x && !!x.str.trim()).map(x => { const m = Util.transform(v.transform, x.transform); return { x, m, ang: Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI) }; });
    // Solo la dirección principal del texto: los sellos o marcas de agua en diagonal no son parte de la tabla.
    const cuenta = new Map<number, number>(); its.forEach(q => cuenta.set(q.ang, (cuenta.get(q.ang) ?? 0) + q.x.str.length)); const ang = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; giro = ang;
    for (const q of its) {
      if (q.ang !== ang) continue; const tam = Math.hypot(q.m[2], q.m[3]), ancho = q.x.width * v.userUnit, t = ang * Math.PI / 180, cx = q.m[4] + Math.cos(t) * ancho / 2 + q.m[2] * 0.3, cy = q.m[5] + Math.sin(t) * ancho / 2 + q.m[3] * 0.3;
      if (zonas.some(z => cx > z.x && cx < z.x + z.w && cy > z.y && cy < z.y + z.h)) continue;
      const [u, b] = aMarco(q.m[4], q.m[5], ang); trozos.push({ x: u, x2: u + ancho, y: b, tam, t: q.x.str });
    }
  }
  // Lo escrito en los campos de un formulario también es parte de la página.
  for (const c of await camposDe(p)) {
    const v = (p.origen.tipo === 'pdf' ? d.formulario[claveCampo(p.origen.archivo, c.nombre)] : undefined) ?? d.formulario[c.nombre] ?? c.valorInicial, marcado = c.tipo === 'casilla' ? !!v : v === c.exportar;
    const t = c.tipo === 'casilla' || c.tipo === 'radio' ? (marcado ? 'X' : '') : c.tipo === 'lista' ? c.opciones?.find(o => o.v === v)?.t ?? String(v) : String(v), tam = c.tam || Math.min(12, c.h * 0.7); if (!t.trim()) continue;
    const [u, b] = aMarco(c.x + c.w / 2, c.y + c.h / 2, giro), ancho = giro % 180 ? c.h : c.w; trozos.push({ x: u - ancho / 2 + 2, x2: u + ancho / 2, y: b + (c.multilinea ? tam - (giro % 180 ? c.w : c.h) / 2 : tam * 0.35), tam, t: t.replace(/\s*\n\s*/g, ' ') });
  }
  for (const o of d.objetos) if (o.pagina === p.id && o.tipo === 'texto' && ((o.angulo ?? 0) - giro) % 360 === 0 && o.serie !== 'marca' && o.texto.trim()) { const [u, v] = aMarco(o.x + o.w / 2, o.y + o.h / 2, giro), x = u - o.w / 2, y = v - o.h / 2; o.texto.split('\n').forEach((t, k) => t.trim() && trozos.push({ x, x2: x + Math.min(o.w, t.length * o.estilo.tam * 0.5), y: y + o.estilo.tam * (0.95 + (interlinea(o.estilo) - 1.2) / 2 + interlinea(o.estilo) * k), tam: o.estilo.tam, t })); }
  trozos.sort((a, b) => a.y - b.y || a.x - b.x);
  const filas: (Fila & { tam: number; trozos: typeof trozos })[] = [];
  for (const t of trozos) { const f = filas.at(-1); if (f && Math.abs(f.y - t.y) < Math.min(f.tam, t.tam) * 0.5) f.trozos.push(t); else filas.push({ y: t.y, tam: t.tam, celdas: [], trozos: [t] }); }
  for (const f of filas) for (const t of f.trozos.sort((a, b) => a.x - b.x)) {
    const u = f.celdas.at(-1), hueco = u ? t.x - u.x2 : Infinity;
    if (u && hueco < t.tam * 0.7) { u.t += (hueco > t.tam * 0.15 && !/\s$/.test(u.t) && !/^\s/.test(t.t) ? ' ' : '') + t.t; u.x2 = Math.max(u.x2, t.x2); } else f.celdas.push({ x: t.x, x2: t.x2, t: t.t });
  }
  return filas;
}

/* Columnas: las celdas que se solapan en horizontal son la misma. Las anchas (títulos que abarcan varias) no juntan columnas. */
function columnas(filas: Fila[]): { x: number; x2: number }[] {
  const cs: { x: number; x2: number }[] = [];
  for (const c of filas.filter(f => f.celdas.length > 1).flatMap(f => f.celdas).sort((a, b) => (a.x2 - a.x) - (b.x2 - b.x))) {
    const t = cs.filter(k => c.x < k.x2 - 0.5 && c.x2 > k.x + 0.5);
    if (!t.length) cs.push({ x: c.x, x2: c.x2 }); else if (t.length === 1) { t[0].x = Math.min(t[0].x, c.x); t[0].x2 = Math.max(t[0].x2, c.x2); }
  }
  return cs.sort((a, b) => a.x - b.x);
}
/** Número si lo es sin duda. Los códigos (DNI, teléfonos, con ceros delante) se quedan como texto para no estropearlos. */
export function comoNumero(t: string): number | null {
  const s = t.trim().replace(/^\((.+)\)$/, '-$1').replace(/^[−–]/, '-'); if (s.replace(/\D/g, '').length > 11 || /^-?0\d/.test(s)) return null;
  if (/^-?\d+(\.\d+)?$/.test(s) || /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return +s.replace(/,/g, '');
  if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s) || /^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s)) return +s.replace(/\./g, '').replace(',', '.');
  return null;
}
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letra = (n: number): string => (n >= 26 ? letra(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + n % 26);

export async function aExcel(d: Documento, paginas: number[]): Promise<{ blob: Blob; filas: number }> {
  if (d.quitar.some(q => q.que === 'todo')) { // con datos sensibles marcados, se lee el PDF con ellos ya borrados
    const { bytes } = await exportarDocumento(d), { archivo: a, paginas: ps } = await abrirPdf(bytes, d.nombre);
    try { return await aExcel({ nombre: d.nombre, paginas: ps, objetos: [], quitar: [], formulario: {} }, paginas); } finally { olvidarArchivo(a.id); }
  }
  const hojas: { nombre: string; xml: string }[] = []; let total = 0;
  for (const i of paginas) {
    const filas = await filasDe(d, i); if (!filas.length) continue; const cols = columnas(filas), ancho: number[] = [];
    const cuerpo = filas.map((f, r) => {
      const de = new Map<number, string>();
      for (const c of f.celdas) { let k = cols.findIndex(q => c.x < q.x2 && c.x2 > q.x); if (k < 0) k = Math.max(0, cols.findLastIndex(q => q.x <= c.x)); while (de.has(k) && k < cols.length - 1 && f.celdas.length > 1) k++; de.set(k, de.has(k) ? `${de.get(k)} ${c.t}` : c.t); }
      return `<row r="${r + 1}">${[...de].sort((a, b) => a[0] - b[0]).map(([k, t0]) => { const t = t0.replace(/\s+/g, ' ').trim(), n = comoNumero(t); if (f.celdas.length > 1) ancho[k] = Math.max(ancho[k] ?? 8, Math.min(60, t.length + 2)); return n !== null ? `<c r="${letra(k)}${r + 1}"><v>${n}</v></c>` : `<c r="${letra(k)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(t)}</t></is></c>`; }).join('')}</row>`;
    }).join('');
    total += filas.length;
    hojas.push({ nombre: `Página ${i + 1}`, xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols.length ? `<cols>${cols.map((_, k) => `<col min="${k + 1}" max="${k + 1}" width="${ancho[k] ?? 10}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${cuerpo}</sheetData></worksheet>` });
  }
  const C = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const partes: [string, string][] = [
    ['[Content_Types].xml', `${C}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${C}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${C}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${hojas.map((h, i) => `<sheet name="${h.nombre}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${C}<Relationships xmlns="${P}/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`],
    ...hojas.map((h, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, h.xml])
  ];
  return { blob: new Blob([crearZip(partes.map(([nombre, t]) => ({ nombre, bytes: new TextEncoder().encode(t) })))], { type: `${T}.sheet` }), filas: hojas.length ? total : 0 };
}
