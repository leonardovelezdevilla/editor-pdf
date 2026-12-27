/* Autoguardado local en IndexedDB: si se cierra la pestaña, el trabajo se puede recuperar.
   Cada documento tiene su propia copia, así dos pestañas no se pisan. Los PDF e imágenes se guardan una sola vez (por id);
   en cada cambio solo se reescribe el documento. */
import type { Documento } from './tipos';

/** Archivos e imágenes que el documento usa ahora: lo de páginas ya quitadas no entra en la copia. */
export function enUso(d: Documento): Set<string> {
  return new Set([...d.paginas.flatMap(p => (p.origen.tipo === 'pdf' ? [p.origen.archivo] : p.origen.tipo === 'imagen' ? [p.origen.recurso] : [])), ...d.objetos.flatMap(o => (o.tipo === 'imagen' ? [o.recurso] : []))]);
}
/** Datos protegidos o marcados para borrar (también en páginas que luego se quitaron): no se dejan sin proteger en el navegador. */
export const sinCopia = (d: Documento, confidencial: (archivo: string) => boolean) =>
  d.quitar.some(q => q.que === 'todo') || !!d.marcadasFuera?.length || [...enUso(d)].some(confidencial);

interface Binario { id: string; bytes: Uint8Array }
export interface Copia {
  doc: Documento;
  archivos: (Binario & { nombre: string })[];
  recursos: (Binario & { mime: string; ancho?: number; alto?: number })[];
  fecha: number;
  /** Ya se entregó como descarga: queda un día por si la descarga se canceló. */
  descargado?: boolean;
}
export interface ResumenCopia { id: string; nombre: string; paginas: number; fecha: number; descargado?: boolean }
const UN_DIA = 24 * 60 * 60 * 1000;

const BD = 'editor-pdf', ALMACEN = 'trabajo', COPIA = 'copia:', ANTIGUA = 'actual', BIN = 'bin:', CANDADO = 'editor-pdf-';
const esCopia = (k: string) => k.startsWith(COPIA) || k === ANTIGUA;
const clave = (id: string) => (id === ANTIGUA ? ANTIGUA : COPIA + id);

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

/* Quita los binarios que ya no usa ninguna copia (de ninguna pestaña). */
function limpiar(s: IDBObjectStore) {
  const vivos = new Set<string>(), bins: string[] = [], r = s.openCursor();
  r.onsuccess = () => {
    const c = r.result;
    if (!c) { bins.filter(k => !vivos.has(k)).forEach(k => s.delete(k)); return; }
    const k = String(c.key);
    if (esCopia(k)) { const v = c.value as Copia; [...v.archivos, ...v.recursos].forEach(b => vivos.add(BIN + b.id)); } else if (k.startsWith(BIN)) bins.push(k);
    c.continue();
  };
}

/** Devuelve false si no se pudo guardar (sin espacio, navegación privada…). */
export const guardarCopia = (id: string, c: Copia): Promise<boolean> => enFila(() => tx<void>('readwrite', s => {
  const r = s.getAllKeys();
  r.onsuccess = () => {
    const hay = new Set(r.result.map(String));
    for (const b of [...c.archivos, ...c.recursos]) if (!hay.has(BIN + b.id)) s.put(b.bytes, BIN + b.id);
    const sinBytes = <B extends Binario>({ bytes: _, ...resto }: B) => resto;
    s.put({ doc: c.doc, archivos: c.archivos.map(sinBytes), recursos: c.recursos.map(sinBytes), fecha: c.fecha, descargado: c.descargado }, clave(id));
  };
})).then(() => true, () => false);

/** Copias que no pertenecen a un documento abierto ahora mismo en otra pestaña, de la más reciente a la más antigua. */
export async function listarCopias(): Promise<ResumenCopia[]> {
  await cola; // lo que se está guardando o borrando, primero
  const todas = await tx<ResumenCopia[]>('readonly', (s, listo) => {
    const lista: ResumenCopia[] = [], r = s.openCursor(); listo(lista);
    r.onsuccess = () => {
      const c = r.result; if (!c) return; const k = String(c.key);
      if (esCopia(k)) { const v = c.value as Copia; if (v?.doc?.paginas?.length) lista.push({ id: k === ANTIGUA ? ANTIGUA : k.slice(COPIA.length), nombre: v.doc.nombre, paginas: v.doc.paginas.length, fecha: v.fecha, descargado: v.descargado }); }
      c.continue();
    };
  }).catch(() => []) ?? [];
  let abiertas = new Set<string>();
  try { abiertas = new Set((await navigator.locks.query()).held?.map(l => l.name ?? '')); } catch { /* sin candados: se listan todas */ }
  const cerradas = todas.filter(c => !abiertas.has(CANDADO + c.id)), vencida = (c: ResumenCopia) => !!c.descargado && Date.now() - c.fecha > UN_DIA;
  cerradas.filter(vencida).forEach(c => borrarCopia(c.id));
  return cerradas.filter(c => !vencida(c)).sort((a, b) => b.fecha - a.fecha);
}

export const leerCopia = (id: string): Promise<Copia | undefined> => tx<Copia>('readonly', (s, listo) => {
  const r = s.get(clave(id));
  r.onsuccess = () => {
    const c = r.result as Copia | undefined; if (!c) return;
    // Las copias de versiones anteriores llevan los bytes dentro.
    for (const b of [...c.archivos, ...c.recursos]) if (!b.bytes) { const q = s.get(BIN + b.id); q.onsuccess = () => { b.bytes = q.result; }; }
    listo(c);
  };
}).then(c => (c && [...c.archivos, ...c.recursos].every(b => b.bytes) ? c : undefined), () => undefined);

export const borrarCopia = (id: string) => enFila(() => tx<void>('readwrite', s => { const r = s.delete(clave(id)); r.onsuccess = () => limpiar(s); })).catch(() => undefined);

/** Marca la copia como «en uso» mientras el documento siga abierto en esta pestaña. Devuelve cómo soltarla. */
/** ¿Está abierta en otra pestaña? */
export async function copiaOcupada(id: string) { try { return !!(await navigator.locks.query()).held?.some(l => l.name === CANDADO + id); } catch { return false; } }
export function ocuparCopia(id: string): () => void {
  let soltar = () => {};
  try { navigator.locks?.request(CANDADO + id, () => new Promise<void>(ok => { soltar = ok; })).catch(() => {}); } catch { /* navegador sin candados */ }
  return () => soltar();
}
