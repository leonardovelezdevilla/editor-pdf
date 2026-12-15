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
  /** Superíndices y subíndices: se escriben con su carácter propio, y del original se borran aparte porque quedan fuera de la franja. */
  extra: Rect[];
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

interface Frag { extra?: Rect; espacio?: boolean; x: number; base: number; w: number; tam: number; ang: number; texto: string; fuente: string; familia: string }
interface Linea { x: number; x2: number; base: number; tam: number; ang: number; renglon: Linea[]; frags: Frag[]; fila: Fila }

/** Franja central de una línea: basta para borrar sus letras sin tocar las de las líneas vecinas, por juntas que estén. */
export const franja = (m: Rect): Rect => ({ x: m.x, y: m.y + m.h * 0.3, w: m.w, h: m.h * 0.3 });
const ALTOS: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '(': '⁽', ')': '⁾', n: 'ⁿ', o: 'º', a: 'ª' };
const BAJOS: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '(': '₍', ')': '₎' };
/* «m²», «1.er», «H₂O»: letra chica, subida o bajada, pegada a otra mayor. Pasa a ser parte de ese texto. */
function indices(frag: Frag[]) {
  for (const f of frag) {
    const n = frag.find(n => n !== f && !n.extra && n.ang === f.ang && f.tam < n.tam * 0.88 && Math.abs(n.base - f.base) < n.tam * 0.6 && Math.abs(n.base - f.base) > n.tam * 0.06 && (Math.abs(f.x - n.x - n.w) < n.tam * 0.25 || Math.abs(n.x - f.x - f.w) < n.tam * 0.15)); if (!n) continue;
    const tabla = f.base < n.base ? ALTOS : BAJOS, t = f.texto.trim(); if (t.length > 6) continue;
    f.extra = { x: f.x, y: f.base - f.tam * 0.5, w: f.w, h: f.tam * 0.35 };
    if ([...t].every(c => tabla[c])) f.texto = [...t].map(c => tabla[c]).join('');
    f.base = n.base; f.tam = n.tam; f.fuente = n.fuente; f.familia = n.familia;
  }
}
const VINETA = /^([•◦▪‣·●○■□–—*-]|[\uF000-\uF0FF]|\(?(\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)]-?)(\s|$)/, SOLO_VINETA = /^([•◦▪‣·●○■□–—*-]|[\uF000-\uF0FF]|\(?(\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)]-?)$/;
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
  const frag: Frag[] = []; let espacio = false; // había un espacio justo antes, aunque el hueco sea pequeño
  for (const i of contenido.items) {
    if (!('str' in i)) continue; if (!i.str.trim()) { espacio ||= !!i.str; continue; } const tras = espacio; espacio = false; const it = i as TextItem;
    const m = pdfjs.Util.transform(v.transform, it.transform), tam = Math.hypot(m[2], m[3]); if (tam <= 1) continue;
    const ang = (Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI) + 360) % 360, [x, base] = aMarco(m[4], m[5], ang);
    frag.push({ x, base, w: Math.abs(it.width) * v.userUnit, tam, ang, texto: it.str, espacio: tras, fuente: it.fontName, familia: familias[it.fontName]?.fontFamily ?? '' });
  }
  indices(frag);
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
  // Texto justificado: huecos anchos pero todos iguales, no son columnas. Se mira cada trozo del renglón entre sus huecos mayores (puede haber varias columnas).
  const topes = (r: Frag[], m = new Map<Frag, number>()): Map<Frag, number> => {
    const hs = r.slice(1).map((f, i) => f.x - r[i].x - r[i].w), max = Math.max(0, ...hs), tam = r[0].tam, letras = r.every(f => /\p{L}{2}/u.test(f.texto));
    const parejo = hs.length > (letras ? 1 : 2) && max < tam * 1.4 && max - Math.min(...hs) < tam * 0.12;
    if (parejo || max <= tam * 0.8) { r.forEach(f => m.set(f, parejo ? 1.4 : 0.8)); return m; }
    const k = hs.indexOf(max) + 1; topes(r.slice(0, k), m); topes(r.slice(k), m); m.set(r[k], 0.8); return m;
  };
  for (const r of renglones) {
    r.sort((a, b) => a.x - b.x); const propias: Linea[] = [], tope = topes(r);
    for (const f of r) {
      const l = propias.find(l => { const h = f.x - l.x2; return h <= Math.min(l.tam, f.tam) * tope.get(f)! && h >= -Math.max(l.tam, f.tam); });
      if (l) { l.frags.push(f); l.x2 = Math.max(l.x2, f.x + f.w); if (f.w > l.x2 - l.x - f.w) l.tam = f.tam; } else propias.push({ x: f.x, x2: f.x + f.w, base: f.base, tam: f.tam, ang: f.ang, renglon: propias, frags: [f], fila: null as unknown as Fila });
    }
    lineas.push(...propias);
  }

  // 3) Filas con sus tramos y el sitio libre a cada lado.
  for (const l of lineas) {
    const tramos: Tramo[] = []; let fin = l.x;
    for (const f of l.frags) {
      const e = estiloDe(f), u = tramos[tramos.length - 1], esp = f.x - fin > f.tam * (f.espacio ? 0.04 : 0.18) ? ' ' : '', t = f.texto.replace(/\s+/g, ' ');
      const marco = { x: f.x, y: f.base - f.tam * 0.85, w: f.w, h: f.tam * 1.15 };
      if (u && esp && !u.texto.endsWith(' ') && !t.startsWith(' ')) u.texto += ' ';
      if (u && mismaLetra(u.estilo, e)) { u.texto += t; u.marco.w = Math.max(u.marco.x + u.marco.w, f.x + f.w) - u.marco.x; } else tramos.push({ texto: t, marco, estilo: e });
      fin = f.x + f.w;
    }
    l.fila = { texto: tramos.map(t => t.texto).join('').replace(/\s+/g, ' ').trim(), marco: { x: l.x, y: l.base - l.tam * 0.85, w: l.x2 - l.x, h: l.tam * 1.15 }, tramos, izquierda: 0, derecha: 0, centrada: false, extra: l.frags.flatMap(f => f.extra ?? []) };
  }
  for (const l of lineas) {
    const esq = [[0, 0], [v.width, v.height]].map(([x, y]) => aMarco(x, y, l.ang)[0]), u0 = Math.min(...esq), u1 = Math.max(...esq), otras = lineas.filter(o => o !== l && o.ang === l.ang);
    const margen = Math.min(72, Math.max(12, Math.min(l.x, ...otras.map(o => o.x)) - u0)), vecinas = otras.filter(o => Math.abs(o.base - l.base) < (o.tam + l.tam) * 0.45);
    l.fila.derecha = Math.max(l.x2, Math.min(u1 - margen, ...vecinas.filter(o => o.x >= l.x2 - 1).map(o => o.x - l.tam * 0.4)));
    l.fila.izquierda = Math.min(l.x, Math.max(u0 + margen, ...vecinas.filter(o => o.x2 <= l.x + 1).map(o => o.x2 + l.tam * 0.4)));
    l.fila.centrada = Math.abs((l.x + l.x2) / 2 - (u0 + u1) / 2) < 2 && l.x2 - l.x < (u1 - u0) * 0.75 && !otras.some(o => Math.abs(o.x - l.x) < 1);
  }

  // 4) Párrafos. Dos renglones con celdas cortas en la misma columna son filas de una tabla, no un párrafo.
  const corta = (l: Linea) => l.fila.texto.length < 18, tabla = (a: Linea, b: Linea) => a.renglon.length > 1 && b.renglon.length > 1 && a.renglon.some(p => corta(p) && b.renglon.some(q => corta(q) && p.x < q.x2 + 2 && p.x2 > q.x - 2));
  const item = (l: Linea, u: Linea, g: Linea[]) => { // empieza un punto de una lista
    const izq = l.renglon[l.renglon.indexOf(l) - 1]; if (izq && SOLO_VINETA.test(izq.fila.texto)) return true;
    return VINETA.test(l.fila.texto) && (VINETA.test(g[0].fila.texto) || /[.;:,]$|\s[yo]$/.test(u.fila.texto) || /^[^\p{L}\d(]/u.test(l.fila.texto));
  };
  // Un índice (m², CO₂) o una palabra más grande separan un poco su línea, y una frase que sigue en minúscula tras una línea llena es la misma: ese salto no corta.
  const holgada = (u: Linea, l: Linea, borde: number) => [u, l].some(x => x.frags.some(f => f.extra || f.tam > x.tam + 0.6)) || (/^\p{Ll}/u.test(l.fila.texto) && u.x2 > borde - u.tam * 5 && !/[.:;]$/.test(u.fila.texto));
  const grupos: Linea[][] = [];
  for (const l of lineas.sort((a, b) => a.ang - b.ang || a.base - b.base || a.x - b.x)) {
    const g = grupos.find(g => {
      const u = g[g.length - 1], salto = l.base - u.base;
      return u.ang === l.ang && Math.abs(u.tam - l.tam) < 0.6 && l.frags.some(f => g.some(m => m.frags.some(n => n.fuente === f.fuente))) && !g.some(m => tabla(m, l)) && !(l.renglon.length > 1 && u.renglon.length === 1 && g.length > 1 && l.renglon.some(q => q !== l && corta(q)) && salto > (u.base - g[g.length - 2].base) * 1.08 && !holgada(u, l, Math.max(...g.map(m => m.x2)))) && !item(l, u, g) && salto > u.tam * 0.8 && salto < u.tam * 1.75 && l.x < Math.max(...g.map(m => m.x2)) && l.x2 > Math.min(...g.map(m => m.x))
        && (Math.min(Math.abs(l.x - g[0].x), Math.abs(l.x - u.x)) < u.tam * 2.5 || (g.length === 1 && l.x < u.x && u.x - l.x < u.tam * 4.5 && u.x2 > l.x2 - l.tam * 3)); // o con sangría en la primera línea
    });
    if (g) g.push(l); else grupos.push([l]);
  }
  // Un salto claramente mayor que los demás separa dos textos (filas de una tabla con descripciones de varias líneas).
  for (let k = 0; k < grupos.length; k++) {
    const g = grupos[k], ss = g.slice(1).map((l, i) => l.base - g[i].base), min = Math.min(...ss); const borde = Math.max(...g.map(l => l.x2)); if (g.length < 3) continue;
    const i = ss.findIndex((s, i) => s > min * 1.2 && s - min > 1.5 && !holgada(g[i], g[i + 1], borde)); if (i >= 0) grupos.splice(k, 1, g.slice(0, i + 1), g.slice(i + 1)), k--;
  }
  // Solo texto horizontal o girado en ángulo recto (el inclinado no se puede reescribir con fiabilidad).
  return grupos.filter(g => g[0].ang % 90 === 0).map(g => armar(nuevoId('b'), g.map(l => l.fila), g[0].ang, oculto));
}

function armar(id: string, filas: Fila[], angulo: number, oculto: boolean): BloqueTexto {
  const ms = filas.map(f => f.marco), u = Math.min(...ms.map(m => m.x)), vv = Math.min(...ms.map(m => m.y)), w = Math.max(...ms.map(m => m.x + m.w)) - u, h = Math.max(...ms.map(m => m.y + m.h)) - vv;
  const tramos = filas.flatMap(f => f.tramos), peso = (e: EstiloTexto) => tramos.reduce((s, t) => s + (mismaLetra(t.estilo, e) ? t.texto.length : 0), 0);
  const e = tramos.reduce((a, t) => (peso(t.estilo) > peso(a) ? t.estilo : a), tramos[0].estilo);
  const varia = (xs: number[]) => Math.max(...xs) - Math.min(...xs), izq = varia(ms.map(m => m.x)), der = varia(ms.map(m => m.x + m.w)), cen = varia(ms.map(m => m.x + m.w / 2));
  const alinear = filas.length === 1 ? (filas[0].centrada ? 'center' : filas[0].derecha - u - w < 1 && u - filas[0].izquierda > 40 ? 'right' : 'left') : izq > 3 && cen < 1.5 ? 'center' : izq > 3 && der < 1.5 ? 'right' : filas.length > 2 && varia(ms.slice(0, -1).map(m => m.x + m.w)) < 1.5 && ms[ms.length - 1].x + ms[ms.length - 1].w < u + w + 0.5 ? 'justify' : 'left';
  // Distancia entre líneas del original, si es regular.
  const bases = ms.map(m => m.y + m.h * 0.85 / 1.15), saltos = bases.slice(1).map((b, i) => b - bases[i]), salto = saltos.length && varia(saltos) < e.tam * 0.2 ? Math.round((bases[bases.length - 1] - bases[0]) / saltos.length / e.tam * 1000) / 1000 : 0;
  // Si la primera palabra de la línea siguiente cabía en esta, el salto era a propósito (direcciones, listas). En cajas estrechas, siempre.
  // De la línea más larga no hay esa prueba: si le sobraba sitio hasta el margen y lo demás también va suelto, son líneas independientes.
  const corte = filas.map((f, i): boolean | null => {
    if (!i) return null; const a = ms[i - 1], t = f.texto, palabra = ms[i].w * (t.split(' ')[0].length / Math.max(1, t.length)) * (/^\p{Ll}/u.test(t) ? 1.3 : 1) + e.tam * 0.3; // el ancho es una estimación: si sigue en minúscula, con más margen
    if (w < e.tam * 11 && alinear !== 'justify') return true;
    if (palabra < (alinear === 'left' || alinear === 'justify' ? u + w - a.x - a.w : w - a.w)) return true;
    return alinear !== 'justify' && a.w > w - 1 && /^[^\p{Ll}]/u.test(t) && !/[,;-]$/.test(filas[i - 1].texto) && palabra < filas[i - 1].derecha - a.x - a.w ? null : false;
  });
  // Líneas cortas con mucho sitio libre a la derecha, y ninguna sigue en minúscula: una dirección, un membrete, una firma.
  if (alinear !== 'justify' && filas.length > 1 && w < (Math.min(...filas.map(f => f.derecha)) - u) * 0.6 && !filas.slice(1).some(f => /^\p{Ll}/u.test(f.texto)) && !filas.slice(0, -1).some(f => /(,|\s(de|del|la|las|el|los|en|para|por|con|y|e|o|u|a|al|que|su|un|una))$/i.test(f.texto))) corte.fill(true, 1);
  const otros = corte.slice(1).filter(c => c !== null), sueltas = !otros.includes(false);
  let texto = filas[0].texto;
  for (let i = 1; i < filas.length; i++) {
    const t = filas[i].texto;
    if (/\p{L}-$/u.test(texto) && /^\p{Ll}/u.test(t)) texto = texto.slice(0, -1) + t; // palabra cortada con guion
    else texto += ((corte[i] ?? sueltas) ? '\n' : ' ') + t;
  }
  return { id, oculto, ...aVista({ x: u, y: vv, w, h }, angulo), angulo, marco: { u, v: vv, w, h }, texto, filas, lineas: ms.map(m => aVista(m, angulo)), estilo: { ...e, alinear, ...(salto > 0.7 ? { interlinea: salto } : {}) }, mixto: tramos.some(t => !mismaLetra(t.estilo, e)) };
}

/** Parte de un párrafo (un tramo o una fila) como si fuera un párrafo propio. */
export const parteDe = (b: BloqueTexto, f: Fila, tramos: Tramo[]): BloqueTexto => {
  const x = tramos[0].marco.x, u = tramos[tramos.length - 1].marco, entera = tramos.length === f.tramos.length;
  return armar(nuevoId('b'), [{ ...f, tramos, texto: tramos.map(t => t.texto).join(''), centrada: f.centrada && entera, marco: entera ? f.marco : { x, y: Math.min(...tramos.map(t => t.marco.y)), w: u.x + u.w - x, h: Math.max(...tramos.map(t => t.marco.h)) } }], b.angulo, b.oculto);
};

/* Una línea con un dato sensible marcado no se puede editar: el dato se correría fuera de la zona. */
const secreta = (b: BloqueTexto, f: Fila, zs: Quitar[]) => { const r = aVista(franja(f.marco), b.angulo); return zs.some(z => z.que === 'todo' && z.x < r.x + r.w && z.x + z.w > r.x && z.y < r.y + r.h && z.y + z.h > r.y); };
/** Textos de las líneas protegidas por una zona sensible; con un punto, solo la que está debajo. */
export const lineasProtegidas = (bloques: BloqueTexto[], zonas: Quitar[], pt?: { x: number; y: number }): string[] => bloques.flatMap(b => b.filas.filter(f => {
  if (!secreta(b, f, zonas)) return false; if (!pt) return true; const r = aVista(f.marco, b.angulo); return pt.x >= r.x - 2 && pt.x <= r.x + r.w + 2 && pt.y >= r.y - 2 && pt.y <= r.y + r.h + 2;
}).map(f => f.texto));

/** Lo que queda de los párrafos después de quitar las zonas ya editadas o borradas. */
export function bloquesVivos(bloques: BloqueTexto[], zonas: Quitar[]): BloqueTexto[] {
  const zs = zonas.filter(z => z.que !== 'imagen'); if (!zs.length) return bloques;
  return bloques.flatMap(b => {
    if (!zs.some(z => z.x < b.x + b.w && z.x + z.w > b.x && z.y < b.y + b.h && z.y + z.h > b.y)) return [b];
    const vive = (t: Tramo) => {
      const m = franja(t.marco), r = aVista({ x: m.x, y: m.y + m.h * 0.35, w: Math.max(m.w, 0.1), h: m.h * 0.3 }, b.angulo);
      return !zs.some(z => Math.max(0, Math.min(z.x + z.w, r.x + r.w) - Math.max(z.x, r.x)) * Math.max(0, Math.min(z.y + z.h, r.y + r.h) - Math.max(z.y, r.y)) > r.w * r.h * 0.3);
    };
    const filas = b.filas.map(f => ({ f, ts: secreta(b, f, zs) ? [] : f.tramos.filter(vive) }));
    if (filas.every(x => x.ts.length === x.f.tramos.length)) return [b];
    const grupos: Fila[][] = [[]];
    for (const { f, ts } of filas) { if (!ts.length) { grupos.push([]); continue; } if (ts.length === f.tramos.length) { grupos[grupos.length - 1].push(f); continue; }
      // Los tramos que ya no son vecinos quedan como textos separados.
      const partes: Tramo[][] = []; f.tramos.forEach((t, k) => { if (!ts.includes(t)) return; if (k && ts.includes(f.tramos[k - 1])) partes[partes.length - 1].push(t); else partes.push([t]); });
      partes.forEach(p => grupos.push([{ ...f, centrada: false, ...recorte(p) }])); grupos.push([]);
    }
    return grupos.filter(g => g.length).map((g, i) => armar(`${b.id}-${i}`, g, b.angulo, b.oculto));
  });
}
const recorte = (ts: Tramo[]) => { const x = ts[0].marco.x, u = ts[ts.length - 1].marco; return { tramos: ts, texto: ts.map(t => t.texto).join('').replace(/\s+/g, ' ').trim(), marco: { x, y: ts[0].marco.y, w: u.x + u.w - x, h: ts[0].marco.h } }; };
