/* Tipografía del editor: misma fuente y mismas medidas que se usarán en el PDF. */
import type { EstiloTexto, ObjTexto } from '../core/tipos';
import { ajustarLineas, INTERLINEA } from '../core/exportar';
import { familiaCss, defFuente } from '../core/fuentes';

export const nombreFuente = (id: string) => { const d = defFuente(id); return d.como ? `${d.nombre} (como ${d.como})` : d.nombre; };

export const cssTexto = (e: EstiloTexto, zoom: number): React.CSSProperties => ({
  fontFamily: familiaCss(e.fuente), fontSize: e.tam * zoom, lineHeight: INTERLINEA, color: e.color, fontKerning: 'none',
  fontWeight: e.negrita ? 700 : 400, fontStyle: e.cursiva ? 'italic' : 'normal', textAlign: e.alinear
});

let ctx: CanvasRenderingContext2D | null = null;
export const fuenteCanvas = (e: EstiloTexto, tam = e.tam) => `${e.cursiva ? 'italic ' : ''}${e.negrita ? 700 : 400} ${tam}px ${familiaCss(e.fuente)}`;
/** Ancho de la línea más larga, con las mismas medidas que se usan al guardar. */
export function anchoTexto(texto: string, e: EstiloTexto): number {
  ctx ??= document.createElement('canvas').getContext('2d'); ctx!.font = fuenteCanvas(e); (ctx as any).fontKerning = 'none';
  return Math.max(0, ...texto.split('\n').map(t => ctx!.measureText(t).width));
}
export function altoTexto(o: Pick<ObjTexto, 'texto' | 'estilo' | 'w'>): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  const e = o.estilo; ctx!.font = fuenteCanvas(e); (ctx as any).fontKerning = 'none';
  const n = ajustarLineas(o.texto, s => ctx!.measureText(s).width, o.w).length;
  return Math.max(1, n) * e.tam * INTERLINEA;
}
