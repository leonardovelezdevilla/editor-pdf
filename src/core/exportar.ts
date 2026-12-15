/* Exportación: 1) MuPDF borra de verdad lo quitado, 2) pdf-lib arma páginas y dibuja los objetos nuevos. */
import {
  PDFDocument, PDFPage, StandardFonts, PDFFont, rgb, degrees, BlendMode, LineCapStyle,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList, PDFHexString, PDFName, PDFForm
} from 'pdf-lib';
import { SELLO, basesSello } from './relleno';
import type { Documento, Obj, ObjTexto, EstiloTexto, Pagina, Quitar } from './tipos';
import { archivo } from './pdf';
import { recurso, recortarImagen } from './recursos';
import { rotar } from './geometria';
import { redactarArchivo, estadoMotor, iniciarMotor, type Zona } from './motor';
import fontkit from '@pdf-lib/fontkit';
import { defFuente, bytesFuente, cargarFuente, familiaCss, type Variante } from './fuentes';

export interface Resultado { bytes: Uint8Array; avisos: string[] }

/* ---------- Geometría: espacio de vista -> espacio PDF ---------- */
interface Caja { x0: number; y0: number; x1: number; y1: number; r: number }
function aPdf(c: Caja, vx: number, vy: number): [number, number] {
  switch (((c.r % 360) + 360) % 360) {
    case 90: return [c.x0 + vy, c.y0 + vx];
    case 180: return [c.x1 - vx, c.y0 + vy];
    case 270: return [c.x1 - vy, c.y1 - vx];
    default: return [c.x0 + vx, c.y1 - vy];
  }
}
const angulo = (c: Caja) => ((c.r % 360) + 360) % 360;

function hexARgb(h: string) {
  const m = h.replace('#', ''); const n = parseInt(m.length === 3 ? m.split('').map(x => x + x).join('') : m, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/* ---------- Texto ---------- */
const NOMBRES: Record<string, StandardFonts> = {
  'sans00': StandardFonts.Helvetica, 'sans10': StandardFonts.HelveticaBold, 'sans01': StandardFonts.HelveticaOblique, 'sans11': StandardFonts.HelveticaBoldOblique,
  'serif00': StandardFonts.TimesRoman, 'serif10': StandardFonts.TimesRomanBold, 'serif01': StandardFonts.TimesRomanItalic, 'serif11': StandardFonts.TimesRomanBoldItalic,
  'mono00': StandardFonts.Courier, 'mono10': StandardFonts.CourierBold, 'mono01': StandardFonts.CourierOblique, 'mono11': StandardFonts.CourierBoldOblique
};
/* Posición de la línea base dentro de una línea de alto 1.2 (igual que el CSS del editor). */
export const BASE: Record<string, number> = { sans: 0.947, serif: 0.9375, mono: 0.867 };
export const INTERLINEA = 1.2;

interface FuentePdf { f: PDFFont; base: number }
const RESPALDO: Record<string, string> = { 'Sin serifa': 'sans', 'Con serifa': 'serif', Monoespaciada: 'mono', Manuscrita: 'sans' };
async function fuente(doc: PDFDocument, cache: Map<string, FuentePdf>, e: EstiloTexto, avisos: Set<string>): Promise<FuentePdf> {
  const v = `${+e.negrita}${+e.cursiva}` as Variante; const d = defFuente(e.fuente);
  const k = `${d.id}${v}`;
  if (cache.has(k)) return cache.get(k)!;
  let r: FuentePdf;
  if (d.estandar) r = { f: await doc.embedFont(NOMBRES[k]), base: BASE[d.id] };
  else {
    try {
      doc.registerFontkit(fontkit);
      const f = await doc.embedFont(await bytesFuente(d.id, v), { subset: true });
      r = { f, base: await baseCss(e) ?? baseFontkit(f) };
    } catch {
      avisos.add(`No se pudo cargar la fuente ${d.nombre}; se usó una estándar parecida.`);
      return fuente(doc, cache, { ...e, fuente: RESPALDO[d.grupo] }, avisos);
    }
  }
  cache.set(k, r); return r;
}
/* Línea base tal como la coloca el navegador (para que el PDF quede igual que en pantalla). */
async function baseCss(e: EstiloTexto): Promise<number | null> {
  if (typeof document === 'undefined') return null;
  await cargarFuente(e.fuente);
  const c = document.createElement('canvas').getContext('2d')!;
  c.font = `${e.cursiva ? 'italic ' : ''}${e.negrita ? 700 : 400} 100px ${familiaCss(e.fuente)}`;
  const m = c.measureText('Hg'); const a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent;
  if (!a) return null;
  return (INTERLINEA - (a + d) / 100) / 2 + a / 100;
}
function baseFontkit(f: PDFFont) { const asc = f.heightAtSize(100, { descender: false }) / 100, tot = f.heightAtSize(100) / 100; return (INTERLINEA - tot) / 2 + asc; }

function limpiar(f: PDFFont, t: string, avisos: Set<string>) {
  let s = ''; let juego: Set<number> | null = null;
  try { juego = new Set(f.getCharacterSet()); } catch { /* fuente estándar */ }
  for (const ch of t.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')) {
    let vale = true;
    if (ch === '\n') vale = true; else if (juego) vale = juego.has(ch.codePointAt(0)!); else { try { f.encodeText(ch); } catch { vale = false; } }
    if (vale) s += ch; else { s += '?'; avisos.add(`Algunos caracteres (como «${ch}») no existen en la fuente elegida y se cambiaron por «?».`); }
  }
  return s;
}

export function ajustarLineas(texto: string, medir: (s: string) => number, ancho: number): string[] {
  const out: string[] = [];
  for (const parrafo of texto.split('\n')) {
    const palabras = parrafo.split(/(\s+)/); let linea = '';
    for (const p of palabras) {
      const prueba = linea + p;
      if (linea && medir(prueba.trimEnd()) > ancho + 0.5 && p.trim()) { out.push(linea.trimEnd()); linea = p.trimStart(); }
      else linea = prueba;
    }
    out.push(linea.trimEnd());
  }
  return out;
}

async function dibujarTexto(doc: PDFDocument, pag: PDFPage, c: Caja, o: ObjTexto, cache: Map<string, FuentePdf>, avisos: Set<string>) {
  const { f, base } = await fuente(doc, cache, o.estilo, avisos); const tam = o.estilo.tam;
  const lineas = ajustarLineas(limpiar(f, o.texto, avisos), s => f.widthOfTextAtSize(s, tam), o.w);
  const th = (o.angulo ?? 0) * Math.PI / 180, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  lineas.forEach((l, i) => {
    const ancho = f.widthOfTextAtSize(l, tam);
    const dx = o.estilo.alinear === 'center' ? (o.w - ancho) / 2 : o.estilo.alinear === 'right' ? o.w - ancho : 0;
    let vx = o.x + dx, vy = o.y + tam * INTERLINEA * i + tam * base;
    if (th) { const ux = vx - cx, uy = vy - cy; vx = cx + ux * Math.cos(th) - uy * Math.sin(th); vy = cy + ux * Math.sin(th) + uy * Math.cos(th); }
    const [x, y] = aPdf(c, vx, vy);
    pag.drawText(l, { x, y, size: tam, font: f, color: hexARgb(o.estilo.color), rotate: degrees(angulo(c) - (o.angulo ?? 0)), opacity: o.opacidad ?? 1 });
  });
}

/* ---------- Objetos ---------- */
async function dibujarObjeto(doc: PDFDocument, pag: PDFPage, c: Caja, o: Obj, cache: Map<string, FuentePdf>, imgs: Map<string, any>, avisos: Set<string>) {
  // Giro propio del objeto, alrededor de su centro.
  const ang = o.angulo ?? 0, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const girado = (vx: number, vy: number): [number, number] => { const [a, b] = rotar(vx - cx, vy - cy, ang); return [cx + a, cy + b]; };
  const P = (vx: number, vy: number) => aPdf(c, ...girado(vx, vy));
  const rot = degrees(angulo(c) - ang);
  const [bx, by] = P(o.x, o.y + o.h); // esquina inferior izquierda del objeto
  switch (o.tipo) {
    case 'texto': return dibujarTexto(doc, pag, c, o, cache, avisos);
    case 'imagen': {
      const r = recurso(o.recurso); if (!r) return;
      const clave = o.recurso + (o.corte ? JSON.stringify(o.corte) : '');
      if (!imgs.has(clave)) { const f = o.corte ? await recortarImagen(r, o.corte) : r; imgs.set(clave, f.mime === 'image/jpeg' ? await doc.embedJpg(f.bytes) : await doc.embedPng(f.bytes)); }
      pag.drawImage(imgs.get(clave), { x: bx, y: by, width: o.w, height: o.h, rotate: rot });
      return;
    }
    case 'tapar': pag.drawRectangle({ x: bx, y: by, width: o.w, height: o.h, color: hexARgb(o.color), rotate: rot }); return;
    case 'marca': {
      if (o.modo === 'resaltar') { pag.drawRectangle({ x: bx, y: by, width: o.w, height: o.h, color: hexARgb(o.color), opacity: 0.45, blendMode: BlendMode.Multiply, rotate: rot }); return; }
      const yy = o.modo === 'subrayar' ? o.y + o.h - 1 : o.y + o.h / 2;
      const a = aPdf(c, o.x, yy), b = aPdf(c, o.x + o.w, yy);
      pag.drawLine({ start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] }, thickness: Math.max(1, o.h / 12), color: hexARgb(o.color) });
      return;
    }
    case 'forma': {
      const color = hexARgb(o.color), relleno = o.relleno ? hexARgb(o.relleno) : undefined;
      if (o.forma === 'rect') pag.drawRectangle({ x: bx, y: by, width: o.w, height: o.h, borderColor: color, borderWidth: o.grosor, color: relleno, rotate: rot });
      else if (o.forma === 'elipse') { const [ex, ey] = aPdf(c, cx, cy); pag.drawEllipse({ x: ex, y: ey, xScale: o.w / 2, yScale: o.h / 2, borderColor: color, borderWidth: o.grosor, color: relleno, rotate: rot }); }
      else {
        // línea/flecha: de (x,y) a (x+w,y+h); w/h pueden ser negativos
        const a = aPdf(c, o.x, o.y), b = aPdf(c, o.x + o.w, o.y + o.h);
        pag.drawLine({ start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] }, thickness: o.grosor, color, lineCap: LineCapStyle.Round });
        if (o.forma === 'flecha') {
          const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.max(8, o.grosor * 4);
          for (const s of [-1, 1]) { const t = ang + Math.PI + s * 0.45; pag.drawLine({ start: { x: b[0], y: b[1] }, end: { x: b[0] + L * Math.cos(t), y: b[1] + L * Math.sin(t) }, thickness: o.grosor, color, lineCap: LineCapStyle.Round }); }
        }
      }
      return;
    }
    case 'sello': {
      const k = o.w / o.w0, color = hexARgb(o.color), b = SELLO.borde / 2, r = SELLO.radio;
      const clave = 'sello:negrita';
      if (!cache.has(clave)) cache.set(clave, { f: await doc.embedFont(StandardFonts.HelveticaBold), base: 0 });
      const f = cache.get(clave)!.f;
      const [ox, oy] = P(o.x, o.y), X = o.w0 - b, Y = o.h0 - b;
      pag.drawSvgPath(`M ${b + r} ${b} H ${X - r} Q ${X} ${b} ${X} ${b + r} V ${Y - r} Q ${X} ${Y} ${X - r} ${Y} H ${b + r} Q ${b} ${Y} ${b} ${Y - r} V ${b + r} Q ${b} ${b} ${b + r} ${b} Z`,
        { x: ox, y: oy, scale: k, borderColor: color, borderWidth: SELLO.borde, rotate: rot });
      for (const [t, tam, base] of [[o.texto, SELLO.tam, basesSello.texto], [o.sub, SELLO.sub, basesSello.sub]] as const) {
        if (!t) continue;
        const s = limpiar(f, t, avisos), w = f.widthOfTextAtSize(s, tam * k);
        const [x, y] = P(o.x + (o.w - w) / 2, o.y + base * k);
        pag.drawText(s, { x, y, size: tam * k, font: f, color, rotate: rot });
      }
      return;
    }
    case 'tinta': {
      const [ox, oy] = aPdf(c, 0, 0);
      const sx = o.w / (o.w0 || 1), sy = o.h / (o.h0 || 1);
      const px = (i: number, t: number[]) => girado(o.x + t[i] * sx, o.y + t[i + 1] * sy).join(' ');
      for (const t of o.trazos) {
        if (t.length < 4) continue;
        let d = `M ${px(0, t)}`; for (let i = 2; i < t.length; i += 2) d += ` L ${px(i, t)}`;
        pag.drawSvgPath(d, { x: ox, y: oy, borderColor: hexARgb(o.color), borderWidth: o.grosor, rotate: degrees(angulo(c)), borderLineCap: LineCapStyle.Round });
      }
      return;
    }
    case 'nota': {
      const [x1, y1] = aPdf(c, o.x, o.y), [x2, y2] = aPdf(c, o.x + o.w, o.y + o.h);
      const col = hexARgb(o.color) as any;
      const anot = doc.context.obj({
        Type: 'Annot', Subtype: 'Text', Rect: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)],
        Contents: PDFHexString.fromText(o.texto), Name: 'Comment', C: [col.red, col.green, col.blue], F: 4, Open: false,
        T: PDFHexString.fromText('Nota'), M: PDFHexString.fromText(new Date().toISOString())
      });
      pag.node.addAnnot(doc.context.register(anot));
      return;
    }
  }
}

export class ErrorExportar extends Error {}

/* ---------- Formularios ---------- */
/* En una lista, cada opción puede tener un valor interno («MX») y un texto visible («México»).
   pdf-lib solo conoce el visible: se dibuja con él y se guarda el interno, que es lo que espera quien recibe el formulario. */
function elegirOpcion(form: PDFForm, c: PDFDropdown | PDFOptionList, valor: string) {
  if (!valor) { c.clear(); return; }
  const campo = c.acroField, opciones = campo.getOptions();
  const i = opciones.findIndex(o => o.value.decodeText() === valor);
  if (i < 0) { c.select(valor); return; }
  const visible = (opciones[i].display ?? opciones[i].value).decodeText();
  c.select(visible);
  if (visible === valor) return;
  c.defaultUpdateAppearances(form.getDefaultFont());
  campo.dict.set(PDFName.of('V'), opciones[i].value);
  if (c instanceof PDFOptionList) campo.dict.set(PDFName.of('I'), form.doc.context.obj([i])); else campo.dict.delete(PDFName.of('I'));
  form.markFieldAsClean(c.ref); // que no se vuelva a dibujar con el valor interno
}
function rellenar(pdf: PDFDocument, valores: Record<string, string | boolean>, avisos: Set<string>) {
  if (!Object.keys(valores).length) return;
  const form = pdf.getForm();
  for (const [nombre, valor] of Object.entries(valores)) {
    try {
      const c = form.getField(nombre);
      if (c instanceof PDFTextField) c.setText(String(valor).normalize('NFC'));
      else if (c instanceof PDFCheckBox) valor ? c.check() : c.uncheck();
      else if (c instanceof PDFDropdown || c instanceof PDFOptionList) elegirOpcion(form, c, String(valor));
      else if (c instanceof PDFRadioGroup) c.select(String(valor));
    } catch { avisos.add(`No se pudo escribir en el campo «${nombre}».`); }
  }
}

/* ---------- Tubería principal ---------- */
export async function exportarDocumento(d: Documento, op: { aplanarFormulario?: boolean } = {}): Promise<Resultado> {
  const avisos = new Set<string>();
  const objetosExtra: Obj[] = [];

  for (const p of d.paginas) if (p.origen.tipo === 'pdf' && archivo(p.origen.archivo).cifrado)
    throw new ErrorExportar(`«${archivo(p.origen.archivo).nombre}» sigue protegido y no se puede reescribir en este equipo.`);

  // 1) Borrado real con MuPDF. Cada página destino con zonas se redacta en una «variante» del archivo de origen:
  //    si una página está duplicada y solo se editó una copia, la otra no pierde nada.
  const porArchivo = new Map<string, Record<number, Zona[]>>();   // clave de variante → zonas por índice
  const clavePag = new Map<string, string>();                      // página destino → archivo o variante
  const variantes = new Map<string, { id: string; usados: Map<number, string> }[]>();
  const pagPorId = new Map(d.paginas.map(p => [p.id, p]));
  const zonasPag = new Map<string, Zona[]>();
  for (const q of d.quitar) {
    const p = pagPorId.get(q.pagina); if (!p) continue;
    if (p.origen.tipo !== 'pdf') { objetosExtra.push(taparCon(q)); continue; }
    (zonasPag.get(p.id) ?? zonasPag.set(p.id, []).get(p.id)!).push({ x: q.x, y: q.y, w: q.w, h: q.h, que: q.que });
  }
  for (const p of d.paginas) {
    if (p.origen.tipo !== 'pdf') continue;
    const zonas = zonasPag.get(p.id);
    if (!zonas) { clavePag.set(p.id, p.origen.archivo); continue; }
    const firma = JSON.stringify(zonas), lista = variantes.get(p.origen.archivo) ?? variantes.set(p.origen.archivo, []).get(p.origen.archivo)!;
    const ind = p.origen.indice;
    let v = lista.find(v => !v.usados.has(ind) || v.usados.get(ind) === firma);
    if (!v) { v = { id: `${p.origen.archivo}#${lista.length}`, usados: new Map() }; lista.push(v); }
    if (!v.usados.has(p.origen.indice)) { v.usados.set(p.origen.indice, firma); (porArchivo.get(v.id) ?? porArchivo.set(v.id, {}).get(v.id)!)[p.origen.indice] = zonas; }
    clavePag.set(p.id, v.id);
  }
  const archivoDe = (clave: string) => clave.split('#')[0];
  const bytesDe = new Map<string, Uint8Array>();
  if (porArchivo.size) {
    const ok = estadoMotor() === 'listo' || (await iniciarMotor());
    for (const [clave, zonas] of porArchivo) {
      const id = archivoDe(clave);
      try { if (!ok) throw new Error(); bytesDe.set(clave, await redactarArchivo(id, archivo(id).bytes, zonas)); }
      catch {
        avisos.add('El motor avanzado no está disponible: el contenido reemplazado se tapó con blanco en lugar de borrarse. Sigue existiendo debajo.');
        for (const q of d.quitar) if (clavePag.get(q.pagina) === clave) objetosExtra.push(taparCon(q));
        bytesDe.set(clave, archivo(id).bytes);
      }
    }
  }

  // 2) Documentos de origen en pdf-lib
  const origenes = new Map<string, PDFDocument>();
  const usados = [...new Set(d.paginas.flatMap(p => (p.origen.tipo === 'pdf' ? [clavePag.get(p.id)!] : [])))];
  for (const clave of usados) {
    const pdf = await PDFDocument.load(bytesDe.get(clave) ?? archivo(archivoDe(clave)).bytes, { ignoreEncryption: true, updateMetadata: false });
    origenes.set(clave, pdf);
  }

  // ¿Se puede trabajar sobre el original (conserva formularios, enlaces e índice)?
  const unico = usados.length === 1 ? usados[0] : null;
  const enSitio = !!unico && d.paginas.length === origenes.get(unico)!.getPageCount() &&
    d.paginas.every((p, i) => p.origen.tipo === 'pdf' && p.origen.indice === i);

  let out: PDFDocument; const paginasOut: PDFPage[] = [];
  if (enSitio) {
    out = origenes.get(unico!)!;
    rellenar(out, d.formulario, avisos);
    if (op.aplanarFormulario) try { out.getForm().flatten(); } catch { /* sin formulario */ }
    paginasOut.push(...out.getPages());
  } else {
    for (const [, pdf] of origenes) { rellenar(pdf, d.formulario, avisos); try { if (Object.keys(d.formulario).length || pdf.getForm().getFields().length) pdf.getForm().flatten(); } catch { /* nada */ } }
    out = await PDFDocument.create();
    // Una sola copia por origen: las fuentes e imágenes compartidas no se repiten en cada página.
    const copiadas = new Map<string, PDFPage[]>();
    for (const clave of usados) {
      const idx = d.paginas.filter(p => clavePag.get(p.id) === clave).map(p => (p.origen as { indice: number }).indice);
      copiadas.set(clave, await out.copyPages(origenes.get(clave)!, idx));
    }
    for (const p of d.paginas) {
      if (p.origen.tipo === 'pdf') paginasOut.push(out.addPage(copiadas.get(clavePag.get(p.id)!)!.shift()!));
      else if (p.origen.tipo === 'blanca') paginasOut.push(out.addPage([p.ancho, p.alto]));
      else {
        const pg = out.addPage([p.ancho, p.alto]); const r = recurso(p.origen.recurso)!;
        const img = r.mime === 'image/jpeg' ? await out.embedJpg(r.bytes) : await out.embedPng(r.bytes);
        pg.drawImage(img, { x: 0, y: 0, width: p.ancho, height: p.alto }); paginasOut.push(pg);
      }
    }
  }

  // 3) Giro y objetos
  const cache = new Map<string, FuentePdf>(); const imgs = new Map<string, any>();
  // Mismo orden que en pantalla: lo que tapa el original va debajo de todo; las notas, encima.
  const todos = [...objetosExtra, ...d.objetos];
  const orden = (o: Obj) => (o.tipo === 'nota' ? 1 : 0);
  for (let i = 0; i < d.paginas.length; i++) {
    const p = d.paginas[i], pg = paginasOut[i];
    const caja = cajaDe(pg, p);
    if (p.giro) pg.setRotation(degrees((p.rotPropia + p.giro) % 360));
    const objs = todos.filter(o => o.pagina === p.id).sort((a, b) => orden(a) - orden(b));
    // Aísla el contenido original (q … Q): si deja la matriz cambiada, lo nuevo no sale desplazado.
    if (objs.length && p.origen.tipo === 'pdf') pg.translateContent(0, 0);
    for (const o of objs) await dibujarObjeto(out, pg, caja, o, cache, imgs, avisos);
  }

  out.setProducer('Editor PDF'); out.setModificationDate(new Date());
  if (d.nombre) try { if (!out.getTitle()) out.setTitle(d.nombre.replace(/\.pdf$/i, '')); } catch { /* nada */ }
  let bytes: Uint8Array;
  try { bytes = await out.save({ useObjectStreams: true }); }
  catch {
    // Un campo de formulario con caracteres que su fuente no tiene: se guarda sin regenerar su apariencia.
    avisos.add('Algún campo del formulario tiene caracteres especiales que su fuente no admite; puede verse distinto en otros lectores.');
    bytes = await out.save({ useObjectStreams: true, updateFieldAppearances: false });
  }
  return { bytes, avisos: [...avisos] };
}

function cajaDe(pg: PDFPage, p: Pagina): Caja {
  // Igual que pdf.js: CropBox normalizado e intersecado con MediaBox.
  const norma = (b: { x: number; y: number; width: number; height: number }) =>
    ({ x0: Math.min(b.x, b.x + b.width), y0: Math.min(b.y, b.y + b.height), x1: Math.max(b.x, b.x + b.width), y1: Math.max(b.y, b.y + b.height) });
  const m = norma(pg.getMediaBox()); let c = m;
  try {
    const k = norma(pg.getCropBox());
    const i = { x0: Math.max(k.x0, m.x0), y0: Math.max(k.y0, m.y0), x1: Math.min(k.x1, m.x1), y1: Math.min(k.y1, m.y1) };
    if (i.x1 > i.x0 && i.y1 > i.y0) c = i;
  } catch { /* nada */ }
  return { ...c, r: p.origen.tipo === 'pdf' ? p.rotPropia : 0 };
}

/* Sin motor, lo quitado se tapa. Las zonas de texto son finas (para que el borrado real no toque las líneas vecinas);
   para taparlo hay que cubrir la línea completa, con acentos y colas de letras. */
export function zonaParaTapar(q: Pick<Quitar, 'x' | 'y' | 'w' | 'h' | 'que' | 'girado'>) {
  if (q.que !== 'texto' || q.girado) return { x: q.x, y: q.y, w: q.w, h: q.h };
  const lh = q.h / 0.6, ly = q.y - lh * 0.2;
  return { x: q.x - 1, y: ly - lh * 0.12, w: q.w + 2, h: lh * 1.22 };
}
function taparCon(q: Quitar): Obj {
  return { id: q.id + 't', tipo: 'tapar', pagina: q.pagina, ...zonaParaTapar(q), color: q.que === 'todo' ? '#000000' : '#ffffff' };
}

export { PDFName };
