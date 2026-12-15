/* Autoguardado local en IndexedDB: si se cierra la pestaña, el trabajo se puede recuperar. */
import type { Documento } from './tipos';

export interface Copia {
  doc: Documento;
  archivos: { id: string; nombre: string; bytes: Uint8Array }[];
  recursos: { id: string; bytes: Uint8Array; mime: string; ancho?: number; alto?: number }[];
  fecha: number;
}

const BD = 'editor-pdf', ALMACEN = 'trabajo', CLAVE = 'actual';

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN);
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
}
async function tx<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  return new Promise((ok, mal) => { const t = db.transaction(ALMACEN, modo); const r = f(t.objectStore(ALMACEN)); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); t.oncomplete = () => db.close(); });
}

export const guardarCopia = (c: Copia) => tx('readwrite', s => s.put(c, CLAVE)).catch(() => undefined);
export const leerCopia = () => tx<Copia | undefined>('readonly', s => s.get(CLAVE)).catch(() => undefined);
export const borrarCopia = () => tx('readwrite', s => s.delete(CLAVE)).catch(() => undefined);
