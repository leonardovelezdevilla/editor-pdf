/* Almacén de archivos binarios (PDF de origen e imágenes). No entra en el historial: nunca cambia. */
import { nuevoId } from './tipos';

export interface Recurso { bytes: Uint8Array; mime: string; url: string; ancho?: number; alto?: number }
const recursos = new Map<string, Recurso>();

export function guardarRecurso(bytes: Uint8Array, mime: string, id = nuevoId('r')): string {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  recursos.set(id, { bytes, mime, url });
  return id;
}
export const recurso = (id: string) => recursos.get(id);
export const todosLosRecursos = () => recursos;
export function limpiarRecursos() { recursos.forEach(r => URL.revokeObjectURL(r.url)); recursos.clear(); }

/* Convierte cualquier imagen que el navegador entienda a PNG o JPEG (lo que acepta pdf-lib). */
export async function importarImagen(archivo: Blob): Promise<{ id: string; ancho: number; alto: number }> {
  const bmp = await createImageBitmap(archivo);
  const { width: ancho, height: alto } = bmp;
  let bytes: Uint8Array, mime: string;
  if (archivo.type === 'image/png' || archivo.type === 'image/jpeg') {
    bytes = new Uint8Array(await archivo.arrayBuffer()); mime = archivo.type;
  } else {
    const c = new OffscreenCanvas(ancho, alto); c.getContext('2d')!.drawImage(bmp, 0, 0);
    const b = await c.convertToBlob({ type: 'image/png' }); bytes = new Uint8Array(await b.arrayBuffer()); mime = 'image/png';
  }
  bmp.close();
  const id = guardarRecurso(bytes, mime);
  Object.assign(recursos.get(id)!, { ancho, alto });
  return { id, ancho, alto };
}

export async function canvasARecurso(c: HTMLCanvasElement): Promise<string> {
  const b: Blob = await new Promise(r => c.toBlob(x => r(x!), 'image/png'));
  return guardarRecurso(new Uint8Array(await b.arrayBuffer()), 'image/png');
}
