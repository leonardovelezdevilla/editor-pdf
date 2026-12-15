/* Tipografía del editor: misma fuente y mismas medidas que se usarán en el PDF. */
import type { EstiloTexto, ObjTexto } from '../core/tipos';
import { ajustarLineas, BASE, INTERLINEA, interlinea, repartirTexto } from '../core/exportar';
import { familiaCss, defFuente } from '../core/fuentes';

export const nombreFuente = (id: string) => { const d = defFuente(id); return d.como ? `${d.nombre} (como ${d.como})` : d.nombre; };

export const cssTexto = (e: EstiloTexto, zoom: number): React.CSSProperties => ({
  fontFamily: familiaCss(e.fuente), fontSize: e.tam * zoom, lineHeight: interlinea(e), color: e.color, fontKerning: 'none',
  fontWeight: e.negrita ? 700 : 400, fontStyle: e.cursiva ? 'italic' : 'normal', textAlign: e.alinear
});

let ctx: CanvasRenderingContext2D | null = null;
export const fuenteCanvas = (e: EstiloTexto, tam = e.tam) => `${e.cursiva ? 'italic ' : ''}${e.negrita ? 700 : 400} ${tam}px ${familiaCss(e.fuente)}`;
/** Ancho de la línea más larga, con las mismas medidas que se usan al guardar. */
export function anchoTexto(texto: string, e: EstiloTexto): number {
  ctx ??= document.createElement('canvas').getContext('2d'); ctx!.font = fuenteCanvas(e); (ctx as any).fontKerning = 'none';
  return Math.max(0, ...texto.split('\n').map(t => ctx!.measureText(t).width));
}
/** Tiene una palabra mucho más ancha que el cuadro: en pantalla se corta igual que al guardar. */
export const palabraLarga = (o: Pick<ObjTexto, 'texto' | 'estilo' | 'w'>) => o.texto.split(/\s+/).some(p => p.length > 20 && anchoTexto(p, o.estilo) > o.w * 1.3);
export function altoTexto(o: Pick<ObjTexto, 'texto' | 'estilo' | 'w'>): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  const e = o.estilo; ctx!.font = fuenteCanvas(e); (ctx as any).fontKerning = 'none';
  const n = ajustarLineas(o.texto, s => ctx!.measureText(s).width, o.w).length;
  return Math.max(1, n) * e.tam * interlinea(e);
}
/** Trozos de un texto que caben cada uno en un cuadro de ese ancho y alto. */
export function trozosDeTexto(texto: string, e: EstiloTexto, w: number, alto: number): string[] {
  ctx ??= document.createElement('canvas').getContext('2d'); ctx!.font = fuenteCanvas(e); (ctx as any).fontKerning = 'none';
  return repartirTexto(texto, s => ctx!.measureText(s).width, w, Math.max(1, Math.floor(alto / (e.tam * interlinea(e)))));
}
/** Altura de la línea base dentro de la primera línea, en veces el tamaño de la letra. */
export function baseLinea(e: EstiloTexto): number {
  const d = defFuente(e.fuente), mas = (interlinea(e) - INTERLINEA) / 2; if (d.estandar && BASE[d.id]) return BASE[d.id] + mas;
  ctx ??= document.createElement('canvas').getContext('2d'); ctx!.font = fuenteCanvas(e, 100); const m = ctx!.measureText('Hg'), a = m.fontBoundingBoxAscent / 100, b = m.fontBoundingBoxDescent / 100;
  return (INTERLINEA - a - b) / 2 + a + mas;
}
