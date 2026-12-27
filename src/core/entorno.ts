/* Diferencias entre los sitios donde vive el editor. En claude.ai la página corre en un marco aislado:
   no puede descargar, imprimir ni usar service worker por su cuenta, y sus recursos viajan empaquetados. */
export const EN_CLAUDE = import.meta.env.MODE === 'claude';

/* ---------- Ajustes pequeños (el almacenamiento puede estar bloqueado) ---------- */
const PREFIJO = 'editor-pdf-';
export function leerAjuste(k: string): string | null { try { return localStorage.getItem(PREFIJO + k); } catch { return null; } }
export function guardarAjuste(k: string, v: string): boolean { try { localStorage.setItem(PREFIJO + k, v); return true; } catch { return false; } }

/* ---------- Recursos ---------- */
const paquetes = new Map<string, Promise<Record<string, string>>>();
function paquete(nombre: string) {
  if (!paquetes.has(nombre)) paquetes.set(nombre, fetch(new URL(`./${nombre}.json`, document.baseURI)).then(r => { if (!r.ok) throw new Error('Recurso no disponible'); return r.json(); }).catch(e => { paquetes.delete(nombre); throw e; }));
  return paquetes.get(nombre)!;
}
/** Bytes de un recurso propio: archivo suelto o, en claude.ai, dentro de su paquete. */
export async function traerRecurso(url: string): Promise<Uint8Array> {
  if (EN_CLAUDE) {
    const ruta = new URL(url, document.baseURI).pathname, enPdfjs = ruta.lastIndexOf('/pdfjs/');
    if (ruta.includes('/ocr/')) return Uint8Array.from(atob((await paquete('ocr'))[ruta.split('/').pop()!]), c => c.charCodeAt(0));
    const p = await paquete(enPdfjs >= 0 ? 'recursos-pdf' : 'fuentes');
    const b64 = p[enPdfjs >= 0 ? ruta.slice(enPdfjs + 7) : ruta.split('/').pop()!];
    if (!b64) throw new Error('Recurso no disponible');
    return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  }
  const r = await fetch(url); if (!r.ok) throw new Error('Recurso no disponible');
  return new Uint8Array(await r.arrayBuffer());
}
/** Para pdf.js: mismas rutas que usaría por red, leídas del paquete. */
export class FabricaRecursos {
  constructor(private bases: Record<string, string | null>) {}
  fetch({ kind, filename }: { kind: string; filename: string }) { return traerRecurso(`${this.bases[kind]}${filename}`); }
}

/* ---------- Guardar archivos ---------- */
export class ErrorGuardar extends Error {}
type Descargas = { save(p: { filename: string; data: Blob }): Promise<unknown> };
const descargas: Promise<Descargas | null> | null = EN_CLAUDE ? Promise.resolve((window as any).claude?.use('downloads') ?? null).catch(() => null) : null;

/** descarga: el navegador la recibió, pero no dice si terminó o si la persona la canceló. nombre: el que se eligió al guardar. */
export interface Entregado { nombre: string; descarga: boolean }
/** Lo que se dice al terminar, sin asegurar que una descarga terminó. */
export const textoEntrega = (e: Entregado, guardado: string) => (e.descarga ? `Descarga iniciada: «${e.nombre}».` : guardado);
/** «informe.pdf» → «informe-editado.pdf», sin repetir «-editado» al volver a guardar lo que ya lo lleva. */
export const nombreEditado = (nombre: string) => (nombre || 'documento.pdf').replace(/(?:(?:-editado)+(?:\s*\(\d+\))?)?(?:\.pdf)?$/i, '-editado.pdf');

/** Entrega un archivo. Devuelve false si la persona cancela. */
export async function guardarArchivo(blob: Blob, nombre: string): Promise<Entregado | false> {
  if (descargas) {
    const d = await Promise.race([descargas, new Promise<null>(r => setTimeout(() => r(null), 15000))]);
    if (!d) throw new ErrorGuardar('Claude no permite guardar archivos en esta vista. Ábrelo en claude.ai con tu cuenta o usa el editor en velezdevilla.com/pdf.');
    try { await d.save({ filename: nombre, data: blob }); return { nombre, descarga: false }; }
    catch (e: any) {
      if (e?.code === 'declined') return false;
      throw new ErrorGuardar(e?.code === 'rate_limited' ? 'Ya hay una descarga esperando tu confirmación. Respóndela y vuelve a intentarlo.' : e?.code === 'too_large' ? 'El archivo es demasiado grande para guardarlo desde Claude. Usa «Comprimir».' : 'Claude no pudo guardar el archivo. Prueba otra vez o usa el editor en velezdevilla.com/pdf.');
    }
  }
  const w = window as any, ext = nombre.slice(nombre.lastIndexOf('.'));
  if (w.showSaveFilePicker) {
    const inicio = performance.now();
    try {
      const h = await w.showSaveFilePicker({ suggestedName: nombre, types: [{ description: ext === '.pdf' ? 'Documento PDF' : 'Archivo', accept: { [blob.type]: [ext] } }] });
      const s = await h.createWritable(); await s.write(blob); await s.close(); return { nombre: h.name || nombre, descarga: false };
    } catch (e: any) { if (e?.name === 'AbortError' && performance.now() - inicio > 300) return false; /* sin permiso para el selector, o se cerró solo antes de poder verse: descarga normal */ }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return { nombre, descarga: true };
}
