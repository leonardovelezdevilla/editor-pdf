/* Cliente del motor avanzado. Se carga bajo demanda; si el navegador o la red lo bloquean,
   el editor sigue funcionando en modo básico (tapar con blanco en vez de borrar de verdad). */
import type { Zona, ImagenOriginal } from './mupdf.worker';
export type { Zona, ImagenOriginal };

type Estado = 'apagado' | 'cargando' | 'listo' | 'fallo';
let estado: Estado = 'apagado';
let worker: Worker | null = null;
let listo: Promise<boolean> | null = null;
let n = 0;
const pendientes = new Map<number, { ok: (v: any) => void; mal: (e: Error) => void }>();
const cargados = new Set<string>();
const oyentes = new Set<(e: Estado) => void>();

export const estadoMotor = () => estado;
export function alCambiarMotor(f: (e: Estado) => void) { oyentes.add(f); return () => { oyentes.delete(f); }; }
/* Tras un fallo se puede volver a intentar (por ejemplo, al recuperar la conexión). */
function fallar() { worker?.terminate(); worker = null; listo = null; cargados.clear(); poner('fallo'); }
function poner(e: Estado) { estado = e; oyentes.forEach(f => f(e)); }

export function iniciarMotor(): Promise<boolean> {
  if (listo) return listo;
  poner('cargando');
  listo = new Promise<boolean>(res => {
    try {
      worker = new Worker(new URL('./mupdf.worker.ts', import.meta.url), { type: 'module' });
    } catch { fallar(); res(false); return; }
    const plazo = setTimeout(() => { fallar(); res(false); }, 60000);
    worker.onmessage = e => {
      const d = e.data;
      if (d.listo) { clearTimeout(plazo); poner('listo'); res(true); return; }
      if (d.fallo) { clearTimeout(plazo); fallar(); res(false); return; }
      const p = pendientes.get(d.n); if (!p) return; pendientes.delete(d.n);
      d.ok ? p.ok(d.r) : p.mal(new Error(d.error));
    };
    worker.onerror = e => { e.preventDefault(); clearTimeout(plazo); fallar(); res(false); pendientes.forEach(p => p.mal(new Error('Motor no disponible'))); pendientes.clear(); };
  });
  return listo;
}

async function pedir<T>(p: any, transfer: Transferable[] = []): Promise<T> {
  if (!(await iniciarMotor()) || !worker) throw new Error('Motor avanzado no disponible');
  return new Promise<T>((ok, mal) => { const k = ++n; pendientes.set(k, { ok, mal }); worker!.postMessage({ n: k, p }, transfer); });
}

async function asegurar(id: string, bytes: Uint8Array) {
  if (cargados.has(id)) return;
  await pedir({ op: 'cargar', id, bytes: bytes.slice() });
  cargados.add(id);
}

export async function imagenesOriginales(id: string, bytes: Uint8Array, indice: number) {
  await asegurar(id, bytes); return pedir<ImagenOriginal[]>({ op: 'imagenes', id, indice });
}
export async function vistaPrevia(id: string, bytes: Uint8Array, indice: number, zonas: Zona[], escala: number) {
  await asegurar(id, bytes); return pedir<Uint8Array>({ op: 'previa', id, indice, zonas, escala });
}
export async function redactarArchivo(id: string, bytes: Uint8Array, zonas: Record<number, Zona[]>) {
  await asegurar(id, bytes); return pedir<Uint8Array>({ op: 'redactar', id, zonas });
}
/** ppp: resolución máxima de las fotos; 0 = sin perder calidad. */
export const comprimir = (bytes: Uint8Array, ppp: number) => pedir<Uint8Array>({ op: 'comprimir', bytes: bytes.slice(), ppp });
/** dichos: textos marcados en páginas que no van en este archivo, para quitarlos también del índice y las propiedades. */
export const borrarZonas = (bytes: Uint8Array, zonas: Record<number, Zona[]>, dichos: string[] = []) => pedir<{ bytes: Uint8Array; parciales: number; adjuntos: number; escondidos: number }>({ op: 'borrar', bytes: bytes.slice(), zonas, dichos });
/** Lo que se lee en unas zonas de una página original. */
export async function leerZonas(id: string, bytes: Uint8Array, indice: number, zonas: Zona[]) { await asegurar(id, bytes); return pedir<string[]>({ op: 'leer', id, indice, zonas }); }
export const aplanar = (bytes: Uint8Array, anotaciones: boolean, campos: boolean) => pedir<Uint8Array>({ op: 'aplanar', bytes: bytes.slice(), anotaciones, campos });
export const cifrar = (bytes: Uint8Array, usuario: string, propietario: string) => pedir<Uint8Array>({ op: 'cifrar', bytes: bytes.slice(), usuario, propietario });
export const descifrar = (bytes: Uint8Array, clave: string) => pedir<Uint8Array>({ op: 'descifrar', bytes: bytes.slice(), clave });
