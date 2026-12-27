/* Exportación: 1) MuPDF borra de verdad lo quitado, 2) pdf-lib arma páginas y dibuja los objetos nuevos. */
import {
  PDFDocument, PDFPage, StandardFonts, PDFFont, rgb, degrees, BlendMode, LineCapStyle,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList, PDFHexString, PDFName, PDFForm
} from 'pdf-lib';
import { SELLO, basesSello } from './relleno';
import type { Documento, Obj, ObjTexto, ObjTinta, EstiloTexto, Pagina, Quitar } from './tipos';
import { nuevoId } from './tipos';
import { archivo } from './pdf';
import { recurso, recortarImagen } from './recursos';
import { rotar } from './geometria';
import { cerrarLimpio, copiarPaginas, aislar, podarRecursos, reordenar } from './ensamblar';
import { aplanar, borrarZonas, leerZonas, redactarArchivo, estadoMotor, iniciarMotor, type Zona } from './motor';
import fontkit from '@pdf-lib/fontkit';
import { ALFABETOS, bytesRespaldo, defFuente, bytesFuente, cargarFuente, familiaCss, type Variante } from './fuentes';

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
export const interlinea = (e: EstiloTexto) => e.interlinea ?? INTERLINEA;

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

/* Cada letra sale con la fuente elegida; si no la tiene, con una de respaldo; si ninguna la tiene (chino, emojis, símbolos), se dibuja como imagen. */
interface Compositor { texto: string; medir: (s: string) => number; dibujar: (pag: PDFPage, s: string, x: number, y: number, op: { color: string; rotate: number; opacity?: number }) => Promise<void>; base: number }
const normalizarTexto = (t: string) => t.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\u0000-\u0009\u000b-\u001f\u200b\ufeff]/g, '');
const juegos = new WeakMap<PDFFont, Set<number> | null>();
const NOMBRES_ESTANDAR = new Set<string>(Object.values(NOMBRES));
function tiene(f: PDFFont, ch: string): boolean {
  let juego = juegos.get(f);
  if (juego === undefined) { try { juego = new Set(f.getCharacterSet()); } catch { juego = null; } juegos.set(f, juego); }
  if (juego && !NOMBRES_ESTANDAR.has(f.name)) return juego.has(ch.codePointAt(0)!);
  try { f.encodeText(ch); return true; } catch { return false; }
}
async function componer(doc: PDFDocument, cache: Map<string, FuentePdf>, e: EstiloTexto, texto: string, avisos: Set<string>): Promise<Compositor> {
  const principal = await fuente(doc, cache, e, avisos), tam = e.tam, t = normalizarTexto(texto), de = new Map<string, PDFFont | null>();
  for (const ch of new Set(t)) {
    if (ch === '\n' || tiene(principal.f, ch)) { de.set(ch, principal.f); continue; }
    let f: PDFFont | null = null;
    for (const alfabeto of ALFABETOS) {
      const k = `respaldo:${defFuente(e.fuente).grupo}:${alfabeto}:${+e.negrita}`;
      if (!cache.has(k)) {
        try { doc.registerFontkit(fontkit); cache.set(k, { f: await doc.embedFont(await bytesRespaldo(e.fuente, alfabeto, e.negrita), { subset: true }), base: 0 }); } catch { continue; }
      }
      if (tiene(cache.get(k)!.f, ch)) { f = cache.get(k)!.f; break; }
    }
    de.set(ch, f);
  }
  const tramos = (s: string) => { const r: { f: PDFFont | null; s: string }[] = []; for (const ch of s) { const f = de.get(ch) ?? null, u = r[r.length - 1]; if (u && u.f === f) u.s += ch; else r.push({ f, s: ch }); } return r; };
  const css = (k: number) => `${e.cursiva ? 'italic ' : ''}${e.negrita ? 700 : 400} ${tam * k}px ${familiaCss(e.fuente)}`;
  const medida = (s: string, k: number) => { const c = document.createElement('canvas').getContext('2d')!; c.font = css(k); return c.measureText(s); };
  const ancho = (x: { f: PDFFont | null; s: string }) => (x.f ? x.f.widthOfTextAtSize(x.s, tam) : medida(x.s, 1).width);
  return {
    texto: t, base: principal.base, medir: s => tramos(s).reduce((w, x) => w + ancho(x), 0),
    dibujar: async (pag, s, x, y, op) => {
      const th = op.rotate * Math.PI / 180; let u = 0;
      for (const tr of tramos(s)) {
        const w = ancho(tr), px = x + u * Math.cos(th), py = y + u * Math.sin(th); u += w;
        if (tr.f) { pag.drawText(tr.s, { x: px, y: py, size: tam, font: tr.f, color: hexARgb(op.color), rotate: degrees(op.rotate), opacity: op.opacity ?? 1 }); continue; }
        if (!tr.s.trim()) continue;
        const k = Math.min(8, Math.max(2, 48 / tam)), m = medida(tr.s, k), sube = Math.ceil(m.actualBoundingBoxAscent) + 2, baja = Math.ceil(Math.max(0, m.actualBoundingBoxDescent)) + 2;
        const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w * k) + 4); c.height = sube + baja;
        const g = c.getContext('2d')!; g.font = css(k); g.fillStyle = op.color; g.fillText(tr.s, 0, sube);
        const img = await doc.embedPng(c.toDataURL('image/png')), b = baja / k;
        pag.drawImage(img, { x: px + b * Math.sin(th), y: py - b * Math.cos(th), width: c.width / k, height: c.height / k, rotate: degrees(op.rotate), opacity: op.opacity ?? 1 });
        avisos.add('Algunos símbolos poco comunes se guardaron como imagen: se ven igual, pero no se pueden buscar ni copiar.');
      }
    }
  };
}

export const ajustarLineas = (texto: string, medir: (s: string) => number, ancho: number): string[] => partirLineas(texto, medir, ancho).map(l => l.t);
/** Reparte un texto largo en trozos que caben en un alto dado, sin cortar líneas ni perder nada. */
export function repartirTexto(texto: string, medir: (s: string) => number, ancho: number, lineas: number): string[] {
  const ls = partirLineas(texto, medir, ancho), r: string[] = [];
  for (let i = 0; i < ls.length; i += lineas) r.push(ls.slice(i, i + lineas).map((l, k, t) => l.t + (k === t.length - 1 ? '' : l.sigue ? ' ' : '\n')).join(''));
  return r;
}
/** Una palabra mucho más ancha que el cuadro (un enlace largo), en trozos que caben. */
export function cortarPalabra(p: string, medir: (s: string) => number, ancho: number): string[] {
  const r: string[] = []; let t = ''; for (const c of p) { if (t && medir(t + c) > ancho) { r.push(t); t = ''; } t += c; } return [...r, t];
}
/** sigue: la línea se cortó por falta de sitio (solo esas se justifican). */
function partirLineas(texto: string, medir: (s: string) => number, ancho: number): { t: string; sigue: boolean }[] {
  const out: { t: string; sigue: boolean }[] = [];
  for (const parrafo of texto.split('\n')) {
    const palabras = parrafo.split(/(\s+)/).flatMap(p => (p.length > 20 && medir(p) > ancho * 1.3 ? cortarPalabra(p, medir, ancho) : [p])); let linea = '';
    for (const p of palabras) {
      const prueba = linea + p;
      if (linea && medir(prueba.trimEnd()) > ancho + 0.5 && p.trim()) { out.push({ t: linea.trimEnd(), sigue: true }); linea = p.trimStart(); }
      else linea = prueba;
    }
    out.push({ t: linea.trimEnd(), sigue: false });
  }
  return out;
}

async function dibujarTexto(doc: PDFDocument, pag: PDFPage, c: Caja, o: ObjTexto, cache: Map<string, FuentePdf>, avisos: Set<string>) {
  const t = await componer(doc, cache, o.estilo, o.texto, avisos), tam = o.estilo.tam;
  const lineas = partirLineas(t.texto, t.medir, o.w), alto = tam * interlinea(o.estilo), base = t.base + (interlinea(o.estilo) - INTERLINEA) / 2;
  const th = (o.angulo ?? 0) * Math.PI / 180, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i].t, ancho = t.medir(l);
    const dx = o.estilo.alinear === 'center' ? (o.w - ancho) / 2 : o.estilo.alinear === 'right' ? o.w - ancho : 0;
    const poner = async (s: string, dx: number) => {
      let vx = o.x + dx, vy = o.y + alto * i + tam * base;
      if (th) { const ux = vx - cx, uy = vy - cy; vx = cx + ux * Math.cos(th) - uy * Math.sin(th); vy = cy + ux * Math.sin(th) + uy * Math.cos(th); }
      const [x, y] = aPdf(c, vx, vy);
      await t.dibujar(pag, s, x, y, { color: o.estilo.color, rotate: angulo(c) - (o.angulo ?? 0), opacity: o.opacidad });
    };
    const huecos = l.split(' ').length - 1, extra = (o.w - ancho) / huecos;
    if (o.estilo.alinear !== 'justify' || !lineas[i].sigue || !huecos || extra <= 0) { await poner(l, dx); continue; }
    let u = 0; for (const s of l.split(/(?<= )/)) { await poner(s, u); u += t.medir(s) + extra; } // justificado: el sobrante se reparte entre las palabras
  }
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
      const r = recurso(o.recurso); if (!r) { avisos.add('Falta una imagen y no salió en el PDF. Vuelve a insertarla y guarda otra vez.'); return; }
      const clave = o.recurso + (o.corte ? JSON.stringify(o.corte) : '');
      if (!imgs.has(clave)) { const f = o.corte ? await recortarImagen(r, o.corte) : r; imgs.set(clave, f.mime === 'image/jpeg' ? await doc.embedJpg(f.bytes) : await doc.embedPng(f.bytes)); }
      pag.drawImage(imgs.get(clave), { x: bx, y: by, width: o.w, height: o.h, rotate: rot });
      return;
    }
    case 'tapar': pag.drawRectangle({ x: bx, y: by, width: o.w, height: o.h, color: hexARgb(o.color), rotate: rot }); return;
    case 'marca': {
      if (o.modo === 'resaltar') { pag.drawRectangle({ x: bx, y: by, width: o.w, height: o.h, color: hexARgb(o.color), opacity: 0.45, blendMode: BlendMode.Multiply, rotate: rot }); return; }
      // «Abajo» del texto: a la izquierda si está girado 90°, arriba si 180°, a la derecha si 270°.
      const lado = o.lado ?? 0, vertical = lado % 180 !== 0, grueso = vertical ? o.w : o.h, k = o.modo === 'tachar' ? grueso / 2 : lado === 90 || lado === 180 ? 1 : grueso - 1;
      const a = vertical ? aPdf(c, o.x + k, o.y) : aPdf(c, o.x, o.y + k), b = vertical ? aPdf(c, o.x + k, o.y + o.h) : aPdf(c, o.x + o.w, o.y + k);
      pag.drawLine({ start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] }, thickness: Math.max(1, grueso / 12), color: hexARgb(o.color) });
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
      const [ox, oy] = P(o.x, o.y), X = o.w0 - b, Y = o.h0 - b;
      pag.drawSvgPath(`M ${b + r} ${b} H ${X - r} Q ${X} ${b} ${X} ${b + r} V ${Y - r} Q ${X} ${Y} ${X - r} ${Y} H ${b + r} Q ${b} ${Y} ${b} ${Y - r} V ${b + r} Q ${b} ${b} ${b + r} ${b} Z`,
        { x: ox, y: oy, scale: k, borderColor: color, borderWidth: SELLO.borde, rotate: rot });
      for (const [t, tam, base] of [[o.texto, SELLO.tam, basesSello.texto], [o.sub, SELLO.sub, basesSello.sub]] as const) {
        if (!t) continue;
        const q = await componer(doc, cache, { fuente: 'sans', tam: tam * k, color: o.color, negrita: true, cursiva: false, alinear: 'left' }, t, avisos);
        const [x, y] = P(o.x + (o.w - q.medir(q.texto)) / 2, o.y + base * k);
        await q.dibujar(pag, q.texto, x, y, { color: o.color, rotate: angulo(c) - ang });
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
/* Clave de un campo: archivo y nombre, porque dos PDF unidos pueden tener campos que se llaman igual. */
export const claveCampo = (archivoId: string, nombre: string) => `${archivoId}\u0001${nombre}`;
async function rellenar(pdf: PDFDocument, archivoId: string, valores: Record<string, string | boolean>, avisos: Set<string>) {
  const mios = Object.entries(valores).flatMap(([k, v]) => { const i = k.indexOf('\u0001'); return i < 0 ? [[k, v] as const] : k.slice(0, i) === archivoId ? [[k.slice(i + 1), v] as const] : []; });
  if (!mios.length) return;
  const form = pdf.getForm();
  for (const [nombre, valor] of mios) {
    try {
      const c = form.getField(nombre);
      if (c instanceof PDFTextField) {
        const max = c.getMaxLength(); let t = normalizarTexto(String(valor));
        if (max !== undefined && [...t].length > max) { t = [...t].slice(0, max).join(''); avisos.add(`El campo «${nombre}» admite ${max} caracteres: se guardó solo el comienzo.`); }
        c.setText(t); await apariencia(pdf, form, c, t, c.isMultiline(), avisos);
      } else if (c instanceof PDFCheckBox) marcarCasilla(form, c, valor);
      else if (c instanceof PDFDropdown || c instanceof PDFOptionList) {
        elegirOpcion(form, c, String(valor));
        if (c instanceof PDFDropdown && form.fieldIsDirty(c.ref)) await apariencia(pdf, form, c, c.getSelected()[0] ?? '', false, avisos);
      } else if (c instanceof PDFRadioGroup) c.select(String(valor));
    } catch { avisos.add(`No se pudo escribir en el campo «${nombre}».`); }
  }
}
/* Varias casillas pueden compartir nombre («SÍ» / «NO»): se marca solo la elegida.
   Si el campo trae sus valores en /Opt, los estados se llaman 0, 1… y el valor elegido es el de esa lista. */
function marcarCasilla(form: PDFForm, c: PDFCheckBox, valor: string | boolean) {
  if (typeof valor === 'boolean') { valor ? c.check() : c.uncheck(); return; }
  const ws = c.acroField.getWidgets(), opciones = c.acroField.getExportValues() ?? [];
  const estados = ws.map(w => w.getOnValue()), esa = estados.findIndex((v, i) => !!v && opciones[i]?.decodeText() === valor);
  const si = estados[esa] ?? estados.find(v => v && (v.decodeText() === valor || v.asString() === `/${valor}`));
  if (valor && !si) { if (ws.length > 1) throw new Error('Ninguna casilla tiene ese valor'); c.check(); return; }
  const v = valor ? si! : PDFName.of('Off');
  c.acroField.dict.set(PDFName.of('V'), v);
  ws.forEach((w, i) => w.setAppearanceState(estados[i] === v && (esa < 0 || !valor || i === esa || opciones[i]?.decodeText() === valor) ? v : PDFName.of('Off')));
  form.markFieldAsDirty(c.ref);
}
/* Dibuja lo escrito en un campo. Si su letra no alcanza (otros alfabetos, símbolos), se compone aparte y solo para ese campo. */
async function apariencia(pdf: PDFDocument, form: PDFForm, c: PDFTextField | PDFDropdown, texto: string, varias: boolean, avisos: Set<string>) {
  try { c.defaultUpdateAppearances(form.getDefaultFont()); form.markFieldAsClean(c.ref); return; } catch { /* letras que no tiene */ }
  const da = c.acroField.getDefaultAppearance() ?? '', pt = +(da.match(/([\d.]+)\s+Tf/)?.[1] ?? 0);
  for (const w of c.acroField.getWidgets()) {
    const { width, height } = w.getRectangle(), tam = pt || (varias ? 12 : Math.min(12, Math.max(4, height * 0.7)));
    const tmp = await PDFDocument.create(), pg = tmp.addPage([Math.max(1, width), Math.max(1, height)]);
    await dibujarTexto(tmp, pg, { x0: 0, y0: 0, x1: width, y1: height, r: 0 }, { id: '', tipo: 'texto', pagina: '', x: 2, y: varias ? 2 : (height - tam * INTERLINEA) / 2, w: varias ? width - 4 : 1e5, h: height, texto, estilo: { fuente: 'sans', tam, color: '#000000', negrita: false, cursiva: false, alinear: 'left' } }, new Map(), avisos);
    const [x] = await pdf.embedPdf(await tmp.save()); await x.embed();
    w.setNormalAppearance(x.ref);
  }
  form.markFieldAsClean(c.ref);
}

/* Campos que el PDF marca como ocultos o que no se ven en pantalla. */
const OCULTO = 2 | 32;
const ocultos = (pdf: PDFDocument) => pdf.getForm().getFields().filter(c => c.acroField.getWidgets().some(w => ((w.dict.lookup(PDFName.of('F')) as any)?.asNumber?.() ?? 0) & OCULTO));
const tieneOcultos = (pdf: PDFDocument) => ocultos(pdf).length > 0;
const quitarOcultos = (pdf: PDFDocument) => ocultos(pdf).forEach(c => { try { pdf.getForm().removeField(c); } catch { /* campo mal formado */ } });

/* Un trazo a lápiz que entra en una zona de datos sensibles se corta: lo de dentro no llega al archivo. */
function cortarTrazos(o: ObjTinta, zonas: Quitar[]): ObjTinta {
  const sx = o.w / (o.w0 || 1), sy = o.h / (o.h0 || 1), cx = o.x + o.w / 2, cy = o.y + o.h / 2, m = o.grosor / 2 + 0.5;
  const dentro = (x: number, y: number) => { const [a, b] = rotar(o.x + x * sx - cx, o.y + y * sy - cy, o.angulo ?? 0), X = cx + a, Y = cy + b; return zonas.some(z => X > z.x - m && X < z.x + z.w + m && Y > z.y - m && Y < z.y + z.h + m); };
  const trazos: number[][] = [];
  for (const t of o.trazos) {
    let va: number[] = []; const soltar = () => { if (va.length >= 4) trazos.push(va); va = []; };
    for (let i = 0; i + 1 < t.length; i += 2) {
      const n = i ? Math.max(1, Math.ceil(Math.hypot((t[i] - t[i - 2]) * sx, (t[i + 1] - t[i - 1]) * sy) / 2)) : 1; // se mira cada 2 puntos, no solo en los extremos
      for (let k = 1; k <= n; k++) { const x = i ? t[i - 2] + (t[i] - t[i - 2]) * k / n : t[i], y = i ? t[i - 1] + (t[i + 1] - t[i - 1]) * k / n : t[i + 1]; if (dentro(x, y)) soltar(); else if (k === n || !va.length) va.push(x, y); else if (dentro(i ? t[i - 2] + (t[i] - t[i - 2]) * (k + 1) / n : x, i ? t[i - 1] + (t[i + 1] - t[i - 1]) * (k + 1) / n : y)) va.push(x, y); }
    }
    soltar();
  }
  return { ...o, trazos };
}

/* ---------- Tubería principal ---------- */
export async function exportarDocumento(d: Documento): Promise<Resultado> {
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
    const p = pagPorId.get(q.pagina); if (!p || q.que === 'todo') continue; // los datos sensibles se borran al final, sobre el resultado
    if (p.origen.tipo !== 'pdf') { objetosExtra.push(taparCon(q)); continue; }
    if (q.fondo) objetosExtra.push({ id: nuevoId(), tipo: 'tapar', pagina: q.pagina, ...(q.linea ?? { x: q.x, y: q.y, w: q.w, h: q.h }), color: q.fondo });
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
  // Las páginas sin borrados se toman de la misma variante que las editadas: así todo sale de un solo archivo y conserva índice y formulario.
  for (const p of d.paginas) {
    if (p.origen.tipo !== 'pdf' || zonasPag.has(p.id)) continue;
    const v = variantes.get(p.origen.archivo)?.[0]; if (v && !v.usados.has(p.origen.indice)) clavePag.set(p.id, v.id);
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
        for (const q of d.quitar) if (clavePag.get(q.pagina) === clave && !q.fondo) objetosExtra.push(taparCon(q));
        bytesDe.set(clave, archivo(id).bytes);
      }
    }
  }

  // 2) Se trabaja sobre el original que aporta más páginas (conserva su índice, enlaces y formulario); lo demás se copia en él.
  const cargar = (clave: string) => PDFDocument.load(bytesDe.get(clave) ?? archivo(archivoDe(clave)).bytes, { ignoreEncryption: true, updateMetadata: false });
  const cuenta = new Map<string, number>();
  for (const p of d.paginas) if (p.origen.tipo === 'pdf') cuenta.set(clavePag.get(p.id)!, (cuenta.get(clavePag.get(p.id)!) ?? 0) + 1);
  const base = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0];
  const tieneCampos = (pdf: PDFDocument) => { try { return !!pdf.catalog.get(PDFName.of('AcroForm')) && pdf.getForm().getFields().length > 0; } catch { return false; } };
  const out = base ? await cargar(base) : await PDFDocument.create();
  if (base) await rellenar(out, archivoDe(base), d.formulario, avisos);

  const propias = new Map<string, number>(), ajenas = new Map<string, Pagina[]>(), vistas = new Set<number>(); // id de página → índice en la base
  for (const p of d.paginas) {
    if (p.origen.tipo !== 'pdf') continue;
    const clave = clavePag.get(p.id)!;
    if (clave === base && !vistas.has(p.origen.indice)) { vistas.add(p.origen.indice); propias.set(p.id, p.origen.indice); }
    else (ajenas.get(clave) ?? ajenas.set(clave, []).get(clave)!).push(p);
  }
  const paginaDe = new Map<string, PDFPage>();
  let seQuito = d.quitar.length > 0 || !!d.marcadasFuera?.length; // hay contenido original que no debe quedar en el archivo
  const faltan = (pdf: PDFDocument, indices: Iterable<number>) => { if (new Set(indices).size < pdf.getPageCount()) seQuito = true; };
  if (base) {
    faltan(out, propias.values());
    const ids = d.paginas.filter(p => propias.has(p.id)).map(p => p.id);
    reordenar(out, ids.map(id => propias.get(id)!)).forEach((pg, i) => paginaDe.set(ids[i], pg));
  }
  for (const [clave, paginas] of ajenas) {
    const conValores = async () => { const x = await cargar(clave); await rellenar(x, archivoDe(clave), d.formulario, avisos); return x; };
    let pdf = await conValores(); // también las copias de una página de la base
    if (tieneCampos(pdf)) {
      try { if (tieneOcultos(pdf)) throw new Error('Campos ocultos'); pdf.getForm().flatten(); } // pdf-lib dibujaría también los ocultos; el motor no
      catch { try { pdf = await PDFDocument.load(await aplanar(await (await conValores()).save({ updateFieldAppearances: false }), false, true), { updateMetadata: false }); } catch { pdf = await conValores(); quitarOcultos(pdf); try { pdf.getForm().flatten(); } catch { /* se quedan como campos */ } } }
      avisos.add(archivoDe(clave) === (base && archivoDe(base)) ? 'En las páginas duplicadas, los campos del formulario quedaron fijos con lo que tienen escrito.' : `Los campos del formulario de «${archivo(archivoDe(clave)).nombre}» quedaron fijos con lo que tienen escrito.`);
    }
    faltan(pdf, paginas.map(p => (p.origen as { indice: number }).indice));
    // Una sola copia por origen: las fuentes e imágenes compartidas no se repiten en cada página.
    (await copiarPaginas(out, pdf, paginas.map(p => (p.origen as { indice: number }).indice))).forEach((pg, i) => paginaDe.set(paginas[i].id, pg));
  }
  const paginasOut: PDFPage[] = [];
  for (let i = 0; i < d.paginas.length; i++) {
    const p = d.paginas[i]; let pg = paginaDe.get(p.id);
    if (pg) { if (!propias.has(p.id)) out.insertPage(i, pg); }
    else {
      pg = out.insertPage(i, [p.ancho, p.alto]);
      if (p.origen.tipo === 'imagen') {
        const r = recurso(p.origen.recurso)!, img = r.mime === 'image/jpeg' ? await out.embedJpg(r.bytes) : await out.embedPng(r.bytes);
        pg.drawImage(img, { x: 0, y: 0, width: p.ancho, height: p.alto });
      }
    }
    paginasOut.push(pg);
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
    if (objs.length && p.origen.tipo === 'pdf') {
      aislar(pg);
    }
    // UserUnit (planos grandes): la vista mide en puntos reales y el contenido, en unidades de la página.
    const u = p.origen.tipo === 'pdf' ? (pg.node.lookup(PDFName.of('UserUnit')) as any)?.asNumber?.() || 1 : 1;
    const secretas = d.quitar.filter(q => q.pagina === p.id && q.que === 'todo');
    for (const o0 of objs) { const o = o0.tipo === 'tinta' && secretas.length ? cortarTrazos(o0, secretas) : o0; await dibujarObjeto(out, pg, caja, u === 1 ? o : escalado(o, 1 / u), cache, imgs, avisos); }
  }

  out.setProducer('Editor PDF'); out.setModificationDate(new Date());
  if (d.nombre) try { if (!out.getTitle()) out.setTitle(d.nombre.replace(/\.pdf$/i, '')); } catch { /* nada */ }
  let revisado = !seQuito || podarRecursos(out);
  cerrarLimpio(out);
  let bytes: Uint8Array;
  try { bytes = await out.save({ useObjectStreams: true }); }
  catch {
    // Un campo de formulario con caracteres que su fuente no tiene: se guarda sin regenerar su apariencia.
    avisos.add('Algún campo del formulario tiene caracteres especiales que su fuente no admite; puede verse distinto en otros lectores.');
    bytes = await out.save({ useObjectStreams: true, updateFieldAppearances: false });
  }
  // 4) Datos sensibles: se borran del resultado ya armado, para alcanzar también lo añadido, las fotos y los campos.
  const sensibles: Record<number, Zona[]> = {};
  d.paginas.forEach((p, i) => {
    const zs = d.quitar.filter(q => q.pagina === p.id && q.que === 'todo'); if (!zs.length) return;
    sensibles[i] = zs.map(({ x, y, w, h }) => ({ que: 'todo', ...(p.giro === 90 ? { x: p.alto - y - h, y: x, w: h, h: w } : p.giro === 180 ? { x: p.ancho - x - w, y: p.alto - y - h, w, h } : p.giro === 270 ? { x: y, y: p.ancho - x - w, w: h, h: w } : { x, y, w, h }) }));
  });
  const haySensibles = Object.keys(sensibles).length > 0, fuera = d.marcadasFuera ?? [];
  if (haySensibles || fuera.length) {
    try {
      const dichos: string[] = [];
      for (const f of fuera) { dichos.push(...f.textos); const a = f.archivo && archivo(f.archivo); if (a) dichos.push(...await leerZonas(a.id, a.bytes, f.indice, f.zonas.map(z => ({ ...z, que: 'todo' })))); }
      const r = await borrarZonas(bytes, sensibles, dichos); bytes = r.bytes;
      if (haySensibles) { // la foto entera puede seguir a nombre de otra página que no la dibuja
        const pdf = await PDFDocument.load(bytes, { updateMetadata: false }); revisado = podarRecursos(pdf); cerrarLimpio(pdf);
        bytes = await pdf.save({ useObjectStreams: true, updateFieldAppearances: false });
      }
      if (r.adjuntos) avisos.add(`Se quit${r.adjuntos === 1 ? 'ó 1 archivo adjunto' : `aron ${r.adjuntos} archivos adjuntos`} del PDF, porque podía${r.adjuntos === 1 ? '' : 'n'} repetir los datos borrados.`);
      if (r.escondidos) avisos.add('Junto a lo borrado sigue texto escondido detrás de otra celda, que no se ve pero se puede copiar. Deshaz, marca también la celda de al lado y guarda otra vez.');
      if (r.parciales) avisos.add('Un dibujo o logotipo quedó cubierto solo en parte, y su trazo completo sigue dentro del archivo. Si también es un dato sensible, marca una zona que lo cubra entero y guarda otra vez.');
    }
    catch { if (haySensibles) throw new ErrorExportar('Este equipo no puede cargar el motor que borra datos sensibles, así que no se guardó nada: solo quedarían tapados. Quita las zonas marcadas o guarda desde otro equipo.'); avisos.add('No se pudo revisar si el índice o las propiedades del PDF repiten los datos de las páginas que quitaste.'); }
    if (haySensibles && !revisado) avisos.add('Una parte del PDF no se pudo revisar por dentro: podría conservar una imagen de lo borrado. Para enviarlo con seguridad, usa «Guardar páginas como imágenes» en Más.');
    if (haySensibles) avisos.add('Datos borrados. Si se repetían en el índice o en las propiedades del PDF, también se quitaron. Revisa el nombre del archivo y las demás páginas.');
  }
  return { bytes, avisos: [...avisos] };
}

function escalado(o: Obj, k: number): Obj {
  const r = { ...o, x: o.x * k, y: o.y * k, w: o.w * k, h: o.h * k } as Obj;
  if (r.tipo === 'texto') r.estilo = { ...r.estilo, tam: r.estilo.tam * k };
  if (r.tipo === 'forma' || r.tipo === 'tinta') r.grosor *= k;
  return r;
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
export function zonaParaTapar(q: Pick<Quitar, 'x' | 'y' | 'w' | 'h' | 'que' | 'girado' | 'linea'>) {
  if (q.linea) return q.linea;
  if (q.que !== 'texto' || q.girado) return { x: q.x, y: q.y, w: q.w, h: q.h };
  const lh = q.h / 0.6, ly = q.y - lh * 0.2;
  return { x: q.x - 1, y: ly - lh * 0.12, w: q.w + 2, h: lh * 1.22 };
}
function taparCon(q: Quitar): Obj {
  return { id: q.id + 't', tipo: 'tapar', pagina: q.pagina, ...zonaParaTapar(q), color: q.que === 'todo' ? '#000000' : '#ffffff' };
}

export { PDFName };
