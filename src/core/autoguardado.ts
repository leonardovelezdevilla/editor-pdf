/* Autoguardado local en IndexedDB: si se cierra la pestaña, el trabajo se puede recuperar.
   Los PDF e imágenes se guardan una sola vez (por id); en cada cambio solo se reescribe el documento. */
import type { Documento } from './tipos';

interface Binario { id: string; bytes: Uint8Array }
export interface Copia {
  doc: Documento;
  archivos: (Binario & { nombre: string })[];
  recursos: (Binario & { mime: string; ancho?: number; alto?: number })[];
  fecha: number;
}

const BD = 'editor-pdf', ALMACEN = 'trabajo', CLAVE = 'actual', BIN = 'bin:';

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN);
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
}
/* Una transacción. Solo se da por buena cuando termina entera (la falta de espacio llega como «abort»). */
async function tx<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore, listo: (v: T) => void) => void): Promise<T | undefined> {
  const db = await abrir();
  try {
    return await new Promise<T | undefined>((ok, mal) => {
      const t = db.transaction(ALMACEN, modo); let valor: T | undefined;
      t.oncomplete = () => ok(valor); t.onabort = () => mal(t.error ?? new Error('Transacción cancelada')); t.onerror = () => mal(t.error);
      f(t.objectStore(ALMACEN), v => { valor = v; });
    });
  } finally { db.close(); }
}

// Guardar y borrar van en fila: un borrado nunca se adelanta a una escritura que estaba en marcha.
let cola: Promise<unknown> = Promise.resolve();
function enFila<T>(f: () => Promise<T>): Promise<T> { const p = cola.then(f, f); cola = p.catch(() => undefined); return p; }

/** Devuelve false si no se pudo guardar (sin espacio, navegación privada…). */
export const guardarCopia = (c: Copia): Promise<boolean> => enFila(() => tx<void>('readwrite', s => {
  const r = s.getAllKeys();
  r.onsuccess = () => {
    const hay = new Set(r.result.map(String)), binarios = [...c.archivos, ...c.recursos], vivos = new Set(binarios.map(b => BIN + b.id));
    for (const k of hay) if (k.startsWith(BIN) && !vivos.has(k)) s.delete(k);
    for (const b of binarios) if (!hay.has(BIN + b.id)) s.put(b.bytes, BIN + b.id);
    const sinBytes = <B extends Binario>({ bytes: _, ...resto }: B) => resto;
    s.put({ doc: c.doc, archivos: c.archivos.map(sinBytes), recursos: c.recursos.map(sinBytes), fecha: c.fecha }, CLAVE);
  };
})).then(() => true, () => false);

export const leerCopia = (): Promise<Copia | undefined> => tx<Copia>('readonly', (s, listo) => {
  const r = s.get(CLAVE);
  r.onsuccess = () => {
    const c = r.result as Copia | undefined; if (!c) return;
    // Las copias de versiones anteriores llevan los bytes dentro.
    for (const b of [...c.archivos, ...c.recursos]) if (!b.bytes) { const q = s.get(BIN + b.id); q.onsuccess = () => { b.bytes = q.result; }; }
    listo(c);
  };
}).then(c => (c && [...c.archivos, ...c.recursos].every(b => b.bytes) ? c : undefined), () => undefined);

export const borrarCopia = () => enFila(() => tx<void>('readwrite', s => { s.clear(); })).catch(() => undefined);
