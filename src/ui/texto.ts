/* Tipografía del editor alineada con las fuentes estándar del PDF (Helvetica≈Arial, Times, Courier). */
import type { EstiloTexto, Fuente, ObjTexto } from '../core/tipos';
import { ajustarLineas, INTERLINEA } from '../core/exportar';

export const FAMILIA: Record<Fuente, string> = {
  sans: 'Arial, Helvetica, "Liberation Sans", sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", serif',
  mono: '"Courier New", Courier, "Liberation Mono", monospace'
};
export const NOMBRE_FUENTE: Record<Fuente, string> = { sans: 'Sin serifa (Helvetica)', serif: 'Con serifa (Times)', mono: 'Monoespaciada (Courier)' };

export const cssTexto = (e: EstiloTexto, zoom: number): React.CSSProperties => ({
  fontFamily: FAMILIA[e.fuente], fontSize: e.tam * zoom, lineHeight: INTERLINEA, color: e.color,
  fontWeight: e.negrita ? 700 : 400, fontStyle: e.cursiva ? 'italic' : 'normal', textAlign: e.alinear
});

let ctx: CanvasRenderingContext2D | null = null;
export function altoTexto(o: Pick<ObjTexto, 'texto' | 'estilo' | 'w'>): number {
  ctx ??= document.createElement('canvas').getContext('2d');
  const e = o.estilo; ctx!.font = `${e.cursiva ? 'italic ' : ''}${e.negrita ? 700 : 400} ${e.tam}px ${FAMILIA[e.fuente]}`;
  const n = ajustarLineas(o.texto, s => ctx!.measureText(s).width, o.w).length;
  return Math.max(1, n) * e.tam * INTERLINEA;
}
