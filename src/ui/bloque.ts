/* Convierte un párrafo original del PDF en un texto editable (y las zonas que hay que borrar del original). */
import { deMarco, type BloqueTexto } from '../core/pdf';
import { nuevoId, type EstiloTexto, type ObjTexto, type Quitar } from '../core/tipos';
import { altoTexto } from './texto';

export function objetoDeBloque(b: BloqueTexto, pagina: string, estilo: EstiloTexto, texto = b.texto, fondo = '#ffffff'): { o: ObjTexto; zonas: Quitar[]; colocar: (x: ObjTexto) => Partial<ObjTexto> } {
  const zonas: Quitar[] = b.lineas.map(l => b.oculto ? { id: nuevoId('q'), pagina, x: l.x - 1, y: l.y - l.h * 0.13, w: l.w + 2, h: l.h * 1.15 + 1, que: 'texto', girado: !!b.angulo, fondo }
    : b.angulo
    ? { id: nuevoId('q'), pagina, ...l, que: 'texto', girado: true }
    : { id: nuevoId('q'), pagina, x: l.x - 0.5, y: l.y + l.h * 0.2, w: l.w + 1, h: l.h * 0.6, que: 'texto' });
  const o: ObjTexto = { id: nuevoId(), tipo: 'texto', pagina, x: b.x, y: b.y, w: b.marco.w * 1.04 + 2, h: b.marco.h, texto, estilo, deOriginal: true };
  // Texto girado (página con /Rotate): la caja se define en el marco del texto y se gira alrededor de su centro.
  const colocar = (x: ObjTexto): Partial<ObjTexto> => {
    const h = altoTexto(x);
    if (!b.angulo) return { h };
    const [cx, cy] = deMarco(b.marco.u + x.w / 2, b.marco.v + h / 2, b.angulo);
    return { h, x: cx - x.w / 2, y: cy - h / 2, angulo: b.angulo };
  };
  Object.assign(o, colocar(o));
  return { o, zonas, colocar };
}
