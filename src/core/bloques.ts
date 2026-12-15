/* Agrupa el texto de una página del PDF en párrafos editables.
   Cada párrafo conserva sus filas y, dentro de ellas, los tramos con distinta letra: así se puede cambiar una palabra sin rehacer lo demás. */
import * as pdfjs from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { aMarco, aVista, datosFuente } from './pdf';
import { fuenteParecida, nombreLegible } from './fuentes';
import { nuevoId, type EstiloTexto, type Quitar, type Rect } from './tipos';

/* Los rectángulos «marco» están en el marco del propio texto (derecho aunque la página esté girada); los demás, en la vista. */
export interface Tramo { texto: string; marco: Rect; estilo: EstiloTexto }
export interface Fila {
  texto: string; marco: Rect; tramos: Tramo[];
  /** Hasta dónde puede crecer sin pisar a su vecino ni salirse del margen, hacia cada lado. */
  izquierda: number; derecha: number;
  /** Línea suelta centrada en la página (un título). */
  centrada: boolean;
}
export interface BloqueTexto extends Rect {
  id: string; texto: string; estilo: EstiloTexto; lineas: Rect[]; filas: Fila[];
  /** Texto girado respecto a la vista (p. ej. página con /Rotate): ángulo en grados y caja en el marco del propio texto. */
  angulo: number; marco: { u: number; v: number; w: number; h: number };
  /** Texto invisible sobre un escaneo: al editarlo hay que cubrir también la imagen. */
  oculto: boolean;
  /** Mezcla letras distintas (una palabra en negrita, por ejemplo). */
  mixto: boolean;
}

interface Frag { x: number; base: number; w: number; tam: number; ang: number; texto: string; fuente: string; familia: string }
interface Linea { x: number; x2: number; base: number; tam: number; ang: number; frags: Frag[]; fila: Fila }

/** Franja central de una línea: basta para borrar sus letras sin tocar las de las líneas vecinas, por juntas que estén. */
export const franja = (m: Rect): Rect => ({ x: m.x, y: m.y + m.h * 0.3, w: m.w, h: m.h * 0.3 });
const mismaLetra = (a: EstiloTexto, b: EstiloTexto) => a.original === b.original && a.fuente === b.fuente && a.negrita === b.negrita && a.cursiva === b.cursiva && Math.abs(a.tam - b.tam) < 0.3;

export async function bloquesDeTexto(pagina: PDFPageProxy): Promise<BloqueTexto[]> {
  const v = pagina.getViewport({ scale: 1 });
  const contenido = await pagina.getTextContent();
  let oculto = false;
  try {
    const { fnArray, argsArray } = await pagina.getOperatorList(); let modo = 0, visibles = 0, invisibles = 0;
    fnArray.forEach((f, i) => { if (f === pdfjs.OPS.setTextRenderingMode) modo = argsArray[i][0]; else if (f === pdfjs.OPS.showText) modo === 3 ? invisibles++ : visibles++; });
    oculto = invisibles > 0 && invisibles > visibles * 4;
  } catch { /* solo afecta a la detección de la fuente */ }
  const familias = contenido.styles as Record<string, { fontFamily: string }>;

  // 1) Fragmentos en el marco del propio texto. Los espacios sueltos no cuentan: pdf.js les da el ancho de todo el hueco, y unirían columnas.
  const frag: Frag[] = [];
  for (const i of contenido.items) {
    if (!('str' in i) || !i.str.trim()) continue; const it = i as TextItem;
    const m = pdfjs.Util.transform(v.transform, it.transform), tam = Math.hypot(m[2], m[3]); if (tam <= 1) continue;
    const ang = (Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI) + 360) % 360, [x, base] = aMarco(m[4], m[5], ang);
    frag.push({ x, base, w: Math.abs(it.width) * v.userUnit, tam, ang, texto: it.str, fuente: it.fontName, familia: familias[it.fontName]?.fontFamily ?? '' });
  }
  frag.sort((a, b) => a.ang - b.ang || a.base - b.base || a.x - b.x);

  const estilos = new Map<string, EstiloTexto>();
  const estiloDe = (f: Frag): EstiloTexto => {
    const k = `${f.fuente}|${Math.round(f.tam * 10)}`; let e = estilos.get(k);
    if (!e) { const d = datosFuente(pagina, f.fuente, f.familia); estilos.set(k, e = { fuente: fuenteParecida(d), tam: Math.round(f.tam * 10) / 10, color: '#000000', negrita: d.negrita, cursiva: d.cursiva, alinear: 'left', original: nombreLegible(d.nombre) || undefined }); }
    return e;
  };

  // 2) Renglones (misma altura) y, dentro de cada uno, líneas separadas por huecos anchos: columnas y celdas de tablas.
  const renglones: Frag[][] = [];
  for (const f of frag) { const r = renglones[renglones.length - 1]; if (r && r[0].ang === f.ang && Math.abs(r[0].base - f.base) < Math.max(r[0].tam, f.tam) * 0.35) r.push(f); else renglones.push([f]); }
  const lineas: Linea[] = [];
  for (const r of renglones) {
    r.sort((a, b) => a.x - b.x); const propias: Linea[] = [];
    // Texto justificado: huecos anchos pero todos iguales, no son columnas.
    const hs = r.slice(1).map((f, i) => f.x - r[i].x - r[i].w), parejo = hs.length > 2 && Math.max(...hs) < r[0].tam * 1.4 && Math.max(...hs) - Math.min(...hs) < r[0].tam * 0.12, tope = parejo ? 1.4 : 0.8;
    for (const f of r) {
      const l = propias.find(l => { const h = f.x - l.x2; return h <= Math.min(l.tam, f.tam) * tope && h >= -Math.max(l.tam, f.tam); });
      if (l) { l.frags.push(f); l.x2 = Math.max(l.x2, f.x + f.w); if (f.w > l.x2 - l.x - f.w) l.tam = f.tam; } else propias.push({ x: f.x, x2: f.x + f.w, base: f.base, tam: f.tam, ang: f.ang, frags: [f], fila: null as unknown as Fila });
    }
    lineas.push(...propias);
  }

  // 3) Filas con sus tramos y el sitio libre a cada lado.
  for (const l of lineas) {
    const tramos: Tramo[] = []; let fin = l.x;
    for (const f of l.frags) {
      const e = estiloDe(f), u = tramos[tramos.length - 1], esp = f.x - fin > f.tam * 0.18 ? ' ' : '', t = f.texto.replace(/\s+/g, ' ');
      const marco = { x: f.x, y: f.base - f.tam * 0.85, w: f.w, h: f.tam * 1.15 };
      if (u && esp && !u.texto.endsWith(' ') && !t.startsWith(' ')) u.texto += ' ';
      if (u && mismaLetra(u.estilo, e)) { u.texto += t; u.marco.w = Math.max(u.marco.x + u.marco.w, f.x + f.w) - u.marco.x; } else tramos.push({ texto: t, marco, estilo: e });
      fin = f.x + f.w;
    }
    l.fila = { texto: tramos.map(t => t.texto).join('').replace(/\s+/g, ' ').trim(), marco: { x: l.x, y: l.base - l.tam * 0.85, w: l.x2 - l.x, h: l.tam * 1.15 }, tramos, izquierda: 0, derecha: 0, centrada: false };
  }
  for (const l of lineas) {
    const esq = [[0, 0], [v.width, v.height]].map(([x, y]) => aMarco(x, y, l.ang)[0]), u0 = Math.min(...esq), u1 = Math.max(...esq), otras = lineas.filter(o => o !== l && o.ang === l.ang);
    const margen = Math.min(72, Math.max(12, Math.min(l.x, ...otras.map(o => o.x)) - u0)), vecinas = otras.filter(o => Math.abs(o.base - l.base) < (o.tam + l.tam) * 0.45);
    l.fila.derecha = Math.max(l.x2, Math.min(u1 - margen, ...vecinas.filter(o => o.x >= l.x2 - 1).map(o => o.x - l.tam * 0.4)));
    l.fila.izquierda = Math.min(l.x, Math.max(u0 + margen, ...vecinas.filter(o => o.x2 <= l.x + 1).map(o => o.x2 + l.tam * 0.4)));
    l.fila.centrada = Math.abs((l.x + l.x2) / 2 - (u0 + u1) / 2) < 2 && l.x2 - l.x < (u1 - u0) * 0.75 && !otras.some(o => Math.abs(o.x - l.x) < 1);
  }

  // 4) Párrafos
  const grupos: Linea[][] = [];
  for (const l of lineas.sort((a, b) => a.ang - b.ang || a.base - b.base || a.x - b.x)) {
    const g = grupos.find(g => {
      const u = g[g.length - 1], salto = l.base - u.base;
      return u.ang === l.ang && Math.abs(u.tam - l.tam) < 0.6 && u.frags[0].fuente === l.frags[0].fuente && salto > 0 && salto < u.tam * 1.75 && Math.abs(l.x - g[0].x) < u.tam * 2.5;
    });
    if (g) g.push(l); else grupos.push([l]);
  }
  // Solo texto horizontal o girado en ángulo recto (el inclinado no se puede reescribir con fiabilidad).
  return grupos.filter(g => g[0].ang % 90 === 0).map(g => armar(nuevoId('b'), g.map(l => l.fila), g[0].ang, oculto));
}

function armar(id: string, filas: Fila[], angulo: number, oculto: boolean): BloqueTexto {
  const ms = filas.map(f => f.marco), u = Math.min(...ms.map(m => m.x)), vv = Math.min(...ms.map(m => m.y)), w = Math.max(...ms.map(m => m.x + m.w)) - u, h = Math.max(...ms.map(m => m.y + m.h)) - vv;
  const tramos = filas.flatMap(f => f.tramos), peso = (e: EstiloTexto) => tramos.reduce((s, t) => s + (mismaLetra(t.estilo, e) ? t.texto.length : 0), 0);
  const e = tramos.reduce((a, t) => (peso(t.estilo) > peso(a) ? t.estilo : a), tramos[0].estilo);
  const varia = (xs: number[]) => Math.max(...xs) - Math.min(...xs), izq = varia(ms.map(m => m.x)), der = varia(ms.map(m => m.x + m.w)), cen = varia(ms.map(m => m.x + m.w / 2));
  const alinear = filas.length === 1 ? (filas[0].centrada ? 'center' : 'left') : izq > 3 && cen < 1.5 ? 'center' : izq > 3 && der < 1.5 ? 'right' : filas.length > 2 && varia(ms.slice(0, -1).map(m => m.x + m.w)) < 1.5 && ms[ms.length - 1].x + ms[ms.length - 1].w < u + w + 0.5 ? 'justify' : 'left';
  // Distancia entre líneas del original, si es regular.
  const bases = ms.map(m => m.y + m.h * 0.85 / 1.15), saltos = bases.slice(1).map((b, i) => b - bases[i]), salto = saltos.length && varia(saltos) < e.tam * 0.2 ? Math.round((bases[bases.length - 1] - bases[0]) / saltos.length / e.tam * 1000) / 1000 : 0;
  // Si la primera palabra de la línea siguiente cabía en esta, el salto era a propósito (direcciones, listas). En cajas estrechas, siempre.
  let texto = filas[0].texto;
  for (let i = 1; i < filas.length; i++) {
    const a = ms[i - 1], t = filas[i].texto, palabra = ms[i].w * (t.split(' ')[0].length / Math.max(1, t.length)), libre = alinear === 'left' || alinear === 'justify' ? u + w - a.x - a.w : w - a.w;
    if (/\p{L}-$/u.test(texto) && /^\p{Ll}/u.test(t)) texto = texto.slice(0, -1) + t; // palabra cortada con guion
    else texto += ((w < e.tam * 11 && alinear !== 'justify') || palabra + e.tam * 0.3 < libre ? '\n' : ' ') + t;
  }
  return { id, oculto, ...aVista({ x: u, y: vv, w, h }, angulo), angulo, marco: { u, v: vv, w, h }, texto, filas, lineas: ms.map(m => aVista(m, angulo)), estilo: { ...e, alinear, ...(salto > 0.7 ? { interlinea: salto } : {}) }, mixto: tramos.some(t => !mismaLetra(t.estilo, e)) };
}

/** Parte de un párrafo (un tramo o una fila) como si fuera un párrafo propio. */
export const parteDe = (b: BloqueTexto, f: Fila, tramos: Tramo[]): BloqueTexto => {
  const x = tramos[0].marco.x, u = tramos[tramos.length - 1].marco, entera = tramos.length === f.tramos.length;
  return armar(nuevoId('b'), [{ ...f, tramos, texto: tramos.map(t => t.texto).join(''), centrada: f.centrada && entera, marco: entera ? f.marco : { x, y: Math.min(...tramos.map(t => t.marco.y)), w: u.x + u.w - x, h: Math.max(...tramos.map(t => t.marco.h)) } }], b.angulo, b.oculto);
};

/** Lo que queda de los párrafos después de quitar las zonas ya editadas o borradas. */
export function bloquesVivos(bloques: BloqueTexto[], zonas: Quitar[]): BloqueTexto[] {
  const zs = zonas.filter(z => z.que !== 'imagen'); if (!zs.length) return bloques;
  return bloques.flatMap(b => {
    if (!zs.some(z => z.x < b.x + b.w && z.x + z.w > b.x && z.y < b.y + b.h && z.y + z.h > b.y)) return [b];
    const vive = (t: Tramo) => {
      const m = franja(t.marco), r = aVista({ x: m.x, y: m.y + m.h * 0.35, w: Math.max(m.w, 0.1), h: m.h * 0.3 }, b.angulo);
      return !zs.some(z => Math.max(0, Math.min(z.x + z.w, r.x + r.w) - Math.max(z.x, r.x)) * Math.max(0, Math.min(z.y + z.h, r.y + r.h) - Math.max(z.y, r.y)) > r.w * r.h * 0.3);
    };
    const filas = b.filas.map(f => ({ f, ts: f.tramos.filter(vive) }));
    if (filas.every(x => x.ts.length === x.f.tramos.length)) return [b];
    const grupos: Fila[][] = [[]];
    for (const { f, ts } of filas) { if (!ts.length) { grupos.push([]); continue; } grupos[grupos.length - 1].push(ts.length === f.tramos.length ? f : { ...f, centrada: false, ...recorte(ts) }); }
    return grupos.filter(g => g.length).map((g, i) => armar(`${b.id}-${i}`, g, b.angulo, b.oculto));
  });
}
const recorte = (ts: Tramo[]) => { const x = ts[0].marco.x, u = ts[ts.length - 1].marco; return { tramos: ts, texto: ts.map(t => t.texto).join('').replace(/\s+/g, ' ').trim(), marco: { x, y: ts[0].marco.y, w: u.x + u.w - x, h: ts[0].marco.h } }; };
