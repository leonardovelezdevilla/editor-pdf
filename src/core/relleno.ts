/* Rellenar a mano un formulario sin campos (o escaneado): marcas ✓ ✗ ●, fecha y sellos. */
import { nuevoId, type EstiloTexto, type Obj, type ObjSello } from './tipos';

export type QueRelleno = 'check' | 'cruz' | 'punto' | 'fecha' | 'sello';
export type FormatoFecha = 'corta' | 'guiones' | 'larga';
export interface Relleno { que: QueRelleno; tam: number; color: string; formato: FormatoFecha; texto: string; colorSello: string; conFecha: boolean }

export const RELLENO_INICIAL: Relleno = { que: 'check', tam: 14, color: '#1a1a1a', formato: 'corta', texto: 'APROBADO', colorSello: '#1d7444', conFecha: true };
export const SELLOS: [string, string][] = [['APROBADO', '#1d7444'], ['RECIBIDO', '#2f4bd1'], ['PAGADO', '#1d7444'], ['REVISADO', '#6a1b9a'], ['RECHAZADO', '#c62828'], ['BORRADOR', '#e65100'], ['COPIA', '#2f4bd1'], ['URGENTE', '#c62828']];

export function textoFecha(f: FormatoFecha, d = new Date()): string {
  const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0'), a = d.getFullYear();
  if (f === 'larga') return d.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
  return f === 'guiones' ? `${dd}-${mm}-${a}` : `${dd}/${mm}/${a}`;
}

/* ---------- Sello: medidas compartidas por la pantalla y la exportación ---------- */
export const SELLO = { tam: 22, sub: 10, margenX: 12, margenY: 7, borde: 2.5, radio: 6 };
let lienzo: CanvasRenderingContext2D | null = null;
export function anchoSello(t: string, tam: number): number {
  lienzo ??= document.createElement('canvas').getContext('2d')!;
  lienzo.font = `700 100px Arial, Helvetica, sans-serif`; // mismas medidas que Helvetica-Bold
  return lienzo.measureText(t).width * tam / 100;
}
export function medidasSello(texto: string, sub: string): { w0: number; h0: number } {
  return { w0: Math.max(60, anchoSello(texto, SELLO.tam), sub ? anchoSello(sub, SELLO.sub) : 0) + SELLO.margenX * 2, h0: SELLO.tam + (sub ? SELLO.sub + 5 : 0) + SELLO.margenY * 2 };
}
/** Líneas base del texto y de la fecha, medidas desde arriba en la caja w0×h0. */
export const basesSello = { texto: SELLO.margenY + SELLO.tam * 0.86, sub: SELLO.margenY + SELLO.tam + 5 + SELLO.sub * 0.78 };

/** Cambia el texto del sello conservando su escala y su centro. */
export function cambiosSello(o: ObjSello, texto: string, sub: string): Partial<ObjSello> {
  const k = o.w / o.w0, m = medidasSello(texto, sub), w = m.w0 * k, h = m.h0 * k;
  return { texto, sub, ...m, w, h, x: o.x + (o.w - w) / 2, y: o.y + (o.h - h) / 2 };
}

/** Objeto que se coloca al hacer clic en un punto. */
export function objetoRelleno(r: Relleno, pagina: string, pt: { x: number; y: number }, estilo: EstiloTexto): Obj {
  const id = nuevoId(), t = r.tam, caja = { x: pt.x - t / 2, y: pt.y - t / 2, w: t, h: t };
  const g = Math.max(1, t / 8);
  if (r.que === 'check') return { id, tipo: 'tinta', pagina, ...caja, w0: t, h0: t, trazos: [[0.12 * t, 0.55 * t, 0.4 * t, 0.84 * t, 0.9 * t, 0.16 * t]], color: r.color, grosor: g };
  if (r.que === 'cruz') return { id, tipo: 'tinta', pagina, ...caja, w0: t, h0: t, trazos: [[0.15 * t, 0.15 * t, 0.85 * t, 0.85 * t], [0.85 * t, 0.15 * t, 0.15 * t, 0.85 * t]], color: r.color, grosor: g };
  if (r.que === 'punto') { const d = t * 0.62; return { id, tipo: 'forma', forma: 'elipse', pagina, x: pt.x - d / 2, y: pt.y - d / 2, w: d, h: d, color: r.color, grosor: 1, relleno: r.color }; }
  if (r.que === 'fecha') {
    const texto = textoFecha(r.formato), e = { ...estilo, tam: t, color: r.color, alinear: 'left' as const, original: undefined };
    return { id, tipo: 'texto', pagina, x: pt.x, y: pt.y - t * 0.6, w: anchoSello(texto, t) * 1.15 + 6, h: t * 1.2, texto, estilo: e };
  }
  const sub = r.conFecha ? textoFecha('corta') : '', m = medidasSello(r.texto || ' ', sub);
  return { id, tipo: 'sello', pagina, x: pt.x - m.w0 / 2, y: pt.y - m.h0 / 2, w: m.w0, h: m.h0, ...m, texto: r.texto || ' ', sub, color: r.colorSello };
}
