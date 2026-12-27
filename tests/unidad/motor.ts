/* El motor de verdad (src/core/mupdf.worker.ts) en el mismo proceso, sin Web Worker. Sustituye a src/core/motor en las pruebas. */
import type { Zona } from '../../src/core/mupdf.worker';
const g = globalThis as any; let avisar: (m: any) => void = () => {};
const listo = new Promise<void>((ok, mal) => { avisar = m => (m.listo ? ok() : mal(new Error('El motor no carga'))); });
g.self = g; g.addEventListener ??= () => {}; g.postMessage = (m: any) => avisar(m);
await import('../../src/core/mupdf.worker'); await listo;

let n = 0; const cargados = new Set<string>();
const pedir = <T>(p: any) => new Promise<T>((ok, mal) => { avisar = m => (m.ok ? ok(m.r) : mal(new Error(m.error))); g.onmessage({ data: { n: ++n, p } }); });
const asegurar = async (id: string, bytes: Uint8Array) => { if (!cargados.has(id)) { await pedir({ op: 'cargar', id, bytes: bytes.slice() }); cargados.add(id); } };
export const estadoMotor = () => 'listo', iniciarMotor = async () => true;
export const redactarArchivo = async (id: string, b: Uint8Array, zonas: Record<number, Zona[]>) => { await asegurar(id, b); return pedir<Uint8Array>({ op: 'redactar', id, zonas }); };
export const leerZonas = async (id: string, b: Uint8Array, indice: number, zonas: Zona[]) => { await asegurar(id, b); return pedir<string[]>({ op: 'leer', id, indice, zonas }); };
export const borrarZonas = (bytes: Uint8Array, zonas: Record<number, Zona[]>, dichos: string[] = []) => pedir<any>({ op: 'borrar', bytes: bytes.slice(), zonas, dichos });
export const aplanar = (bytes: Uint8Array, anotaciones: boolean, campos: boolean) => pedir<Uint8Array>({ op: 'aplanar', bytes: bytes.slice(), anotaciones, campos });
