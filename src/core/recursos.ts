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
export function quitarRecursos(ids: string[]) { ids.forEach(id => { const r = recursos.get(id); if (r) { URL.revokeObjectURL(r.url); recursos.delete(id); } }); }
export function limpiarRecursos() { recursos.forEach(r => URL.revokeObjectURL(r.url)); recursos.clear(); }

/* Orientación EXIF de un JPEG (1 = normal). */
function orientacionExif(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 1;
    const marca = b[i + 1], largo = v.getUint16(i + 2);
    if (marca === 0xe1 && v.getUint32(i + 4) === 0x45786966) {
      const t = i + 10, le = v.getUint16(t) === 0x4949;
      const n = v.getUint16(t + v.getUint32(t + 4, le), le);
      for (let k = 0; k < n; k++) {
        const e = t + v.getUint32(t + 4, le) + 2 + k * 12;
        if (e + 10 > b.length) return 1;
        if (v.getUint16(e, le) === 0x0112) return v.getUint16(e + 8, le);
      }
      return 1;
    }
    if (marca === 0xda) return 1;
    i += 2 + largo;
  }
  return 1;
}

export class ErrorImagen extends Error {}
const ilegible = (nombre?: string) => new ErrorImagen(`No se pudo abrir ${nombre ? `«${nombre}»` : 'esa imagen'}. Usa una foto JPG o PNG${/\.hei[cf]$/i.test(nombre ?? '') ? ': las HEIC del iPhone hay que guardarlas antes como JPG' : ''}.`);

/* Convierte cualquier imagen que el navegador entienda a PNG o JPEG (lo que acepta pdf-lib). */
export async function importarImagen(archivo: Blob): Promise<{ id: string; ancho: number; alto: number }> {
  const bmp = await createImageBitmap(archivo).catch(() => { throw ilegible((archivo as File).name); });
  const { width: ancho, height: alto } = bmp;
  let bytes: Uint8Array, mime: string;
  const original = new Uint8Array(await archivo.arrayBuffer());
  // El tipo se mira en el contenido: una foto JPG llamada «.png» se ve bien, pero no se podría guardar en el PDF.
  const tipo = original[0] === 0x89 && original[1] === 0x50 ? 'image/png' : original[0] === 0xff && original[1] === 0xd8 ? 'image/jpeg' : '';
  const girada = tipo === 'image/jpeg' && orientacionExif(original) > 1;
  if (tipo && !girada) {
    bytes = original; mime = tipo;
  } else {
    // createImageBitmap ya aplica la orientación EXIF: se guarda la imagen tal como se ve.
    const c = new OffscreenCanvas(ancho, alto); c.getContext('2d')!.drawImage(bmp, 0, 0);
    mime = girada ? 'image/jpeg' : 'image/png';
    const b = await c.convertToBlob({ type: mime, quality: 0.92 }); bytes = new Uint8Array(await b.arrayBuffer());
  }
  bmp.close();
  const id = guardarRecurso(bytes, mime);
  Object.assign(recursos.get(id)!, { ancho, alto });
  return { id, ancho, alto };
}

/* Recorta de verdad los píxeles (para exportar): lo que queda fuera no viaja dentro del PDF. */
export async function recortarImagen(r: Recurso, c: { x: number; y: number; w: number; h: number }): Promise<{ bytes: Uint8Array; mime: string }> {
  const bmp = await createImageBitmap(new Blob([r.bytes as BlobPart], { type: r.mime }));
  const x = Math.round(c.x * bmp.width), y = Math.round(c.y * bmp.height);
  const w = Math.max(1, Math.round((c.x + c.w) * bmp.width) - x), h = Math.max(1, Math.round((c.y + c.h) * bmp.height) - y);
  const l = new OffscreenCanvas(w, h); l.getContext('2d')!.drawImage(bmp, -x, -y); bmp.close();
  const b = await l.convertToBlob({ type: r.mime, quality: 0.95 });
  return { bytes: new Uint8Array(await b.arrayBuffer()), mime: b.type };
}

export async function canvasARecurso(c: HTMLCanvasElement): Promise<string> {
  const b: Blob = await new Promise(r => c.toBlob(x => r(x!), 'image/png'));
  return guardarRecurso(new Uint8Array(await b.arrayBuffer()), 'image/png');
}
