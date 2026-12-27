/* Lo que la pantalla comparte con la exportación, aparte para no cargar pdf-lib al abrir el editor. */
import type { Documento, EstiloTexto, Quitar } from './tipos';

/* Posición de la línea base dentro de una línea de alto 1.2 (igual que el CSS del editor). */
export const BASE: Record<string, number> = { sans: 0.947, serif: 0.9375, mono: 0.867 };
export const INTERLINEA = 1.2;
export const interlinea = (e: EstiloTexto) => e.interlinea ?? INTERLINEA;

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
export function partirLineas(texto: string, medir: (s: string) => number, ancho: number): { t: string; sigue: boolean }[] {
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

export class ErrorExportar extends Error {}
/* Clave de un campo: archivo y nombre, porque dos PDF unidos pueden tener campos que se llaman igual. */
export const claveCampo = (archivoId: string, nombre: string) => `${archivoId}\u0001${nombre}`;
/* Sin motor, lo quitado se tapa. Las zonas de texto son finas (para que el borrado real no toque las líneas vecinas);
   para taparlo hay que cubrir la línea completa, con acentos y colas de letras. */
export function zonaParaTapar(q: Pick<Quitar, 'x' | 'y' | 'w' | 'h' | 'que' | 'girado' | 'linea'>) {
  if (q.linea) return q.linea;
  if (q.que !== 'texto' || q.girado) return { x: q.x, y: q.y, w: q.w, h: q.h };
  const lh = q.h / 0.6, ly = q.y - lh * 0.2;
  return { x: q.x - 1, y: ly - lh * 0.12, w: q.w + 2, h: lh * 1.22 };
}

/** Exportar trae pdf-lib y las fuentes: se carga aparte, en cuanto el editor queda libre. */
export const cargarExportar = () => import('./exportar');
export const exportarDocumento = async (d: Documento) => (await cargarExportar()).exportarDocumento(d);
