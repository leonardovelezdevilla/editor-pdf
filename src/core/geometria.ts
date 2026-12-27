/* Geometría de los objetos: giro alrededor de su centro, cambios de tamaño con un punto fijo, recorte, alineación.
   Todo en el espacio de vista de la página (puntos, origen arriba-izquierda, giro en grados en sentido horario). */
import type { Corte, Obj, ObjImagen, Pagina, Quitar, Rect } from './tipos';

export const esLinea = (o: Obj) => o.tipo === 'forma' && (o.forma === 'linea' || o.forma === 'flecha');
/** Los que tienen giro propio. Las líneas se giran moviendo sus puntas; las marcas y notas siguen al texto. */
export const seGira = (o: Obj) => !esLinea(o) && o.tipo !== 'marca' && o.tipo !== 'nota';
export const angulo360 = (a: number) => ((Math.round(a * 10) / 10) % 360 + 360) % 360;

export function rotar(x: number, y: number, grados: number): [number, number] {
  if (!grados) return [x, y];
  const t = grados * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return [x * c - y * s, x * s + y * c];
}

/** Rectángulo recto que encierra al objeto tal como se ve. */
export function cajaDe(o: Obj): Rect {
  const w = Math.abs(o.w), h = Math.abs(o.h), x = Math.min(o.x, o.x + o.w), y = Math.min(o.y, o.y + o.h);
  if (!o.angulo) return { x, y, w, h };
  const t = o.angulo * Math.PI / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t)), W = w * c + h * s, H = w * s + h * c;
  return { x: x + (w - W) / 2, y: y + (h - H) / 2, w: W, h: H };
}
/** Texto con una parte marcada como dato sensible: si se reescribe, el dato se correría fuera de la zona y quedaría a la vista. */
export function bajoZona(o: Obj, quitar: Quitar[]): boolean {
  if (o.tipo !== 'texto') return false; const c = cajaDe(o), m = Math.min(o.estilo.tam * 0.3, c.w / 4, c.h / 4);
  return quitar.some(z => z.que === 'todo' && z.pagina === o.pagina && z.x < c.x + c.w - m && z.x + z.w > c.x + m && z.y < c.y + c.h - m && z.y + z.h > c.y + m);
}
export const AVISO_ZONA = 'Este texto tiene una parte marcada para borrar. Quita la zona con su ✕, cámbialo y vuelve a marcarla.';
export function union(cajas: Rect[]): Rect {
  const x = Math.min(...cajas.map(c => c.x)), y = Math.min(...cajas.map(c => c.y));
  return { x, y, w: Math.max(...cajas.map(c => c.x + c.w)) - x, h: Math.max(...cajas.map(c => c.y + c.h)) - y };
}

/** Nuevo tamaño dejando quieto un punto de la caja (ax, ay: 0 = izquierda/arriba, 1 = derecha/abajo), aunque esté girada. */
export function conTam(o: Obj, w: number, h: number, ax = 0, ay = 0): { w: number; h: number; x?: number; y?: number } {
  if (!o.angulo && !ax && !ay) return { w, h };
  const [a, b] = rotar((ax - 0.5) * (o.w - w), (ay - 0.5) * (o.h - h), o.angulo ?? 0);
  return { w, h, x: o.x + o.w / 2 + a - w / 2, y: o.y + o.h / 2 + b - h / 2 };
}

/** En una página girada por el usuario, lo nuevo se coloca derecho para quien mira. (ax, ay): punto de la caja que no se mueve. */
export function enderezar<T extends Obj>(o: T, giro: number, ax = 0.5, ay = 0.5): T {
  if (!giro || !seGira(o)) return o;
  const angulo = (360 - giro) % 360, px = (ax - 0.5) * o.w, py = (ay - 0.5) * o.h, [a, b] = rotar(px, py, angulo);
  return { ...o, angulo, x: o.x + px - a, y: o.y + py - b };
}
/** Un objeto colocado sobre la página tal como se ve (ya girada) pasa a coordenadas de la página, derecho para quien mira. */
export function desdeVista<T extends Obj>(o: T, p: Pagina): T {
  if (!p.giro) return o;
  const [W, H] = p.giro % 180 ? [p.alto, p.ancho] : [p.ancho, p.alto], [a, b] = rotar(o.x + o.w / 2 - W / 2, o.y + o.h / 2 - H / 2, -p.giro);
  return { ...o, x: a + p.ancho / 2 - o.w / 2, y: b + p.alto / 2 - o.h / 2, angulo: angulo360((o.angulo ?? 0) - p.giro) };
}
/** Lo mete entero en la página (si cabe). */
export function dentroDe<T extends Obj>(o: T, p: Pagina): T {
  const c = cajaDe(o), dx = Math.max(0, Math.min(c.x, p.ancho - c.w)) - c.x, dy = Math.max(0, Math.min(c.y, p.alto - c.h)) - c.y;
  return dx || dy ? { ...o, x: o.x + dx, y: o.y + dy } : o;
}

/* ---------- Recorte ---------- */
export const ENTERA: Corte = { x: 0, y: 0, w: 1, h: 1 };
/** Cambios para que la imagen muestre solo la parte c, sin que lo visible se mueva ni se deforme. */
export function recortada(o: ObjImagen, c: Corte): Partial<ObjImagen> {
  const k = o.corte ?? ENTERA, W = o.w / k.w, H = o.h / k.h, w = c.w * W, h = c.h * H;
  const [a, b] = rotar((c.x + c.w / 2 - k.x - k.w / 2) * W, (c.y + c.h / 2 - k.y - k.h / 2) * H, o.angulo ?? 0);
  return { w, h, x: o.x + o.w / 2 + a - w / 2, y: o.y + o.h / 2 + b - h / 2, corte: c.w > 0.999 && c.h > 0.999 ? undefined : c };
}

/* ---------- Alinear y repartir ---------- */
export type Alineacion = 'izquierda' | 'centro' | 'derecha' | 'arriba' | 'medio' | 'abajo' | 'repartirH' | 'repartirV';
const LADOS: Alineacion[] = ['arriba', 'derecha', 'abajo', 'izquierda'];
const CRUZADO: Partial<Record<Alineacion, Alineacion>> = { centro: 'medio', medio: 'centro', repartirH: 'repartirV', repartirV: 'repartirH' };
/** Traduce lo que se pide mirando la pantalla a la dirección dentro de una página girada. */
function enPagina(a: Alineacion, giro: number): Alineacion {
  const i = LADOS.indexOf(a);
  if (i >= 0) return LADOS[(i - giro / 90 + 4) % 4];
  return giro % 180 ? CRUZADO[a]! : a;
}
/** Nueva posición de cada objeto. Con marco (la página) se alinea a él; sin marco, entre sí. */
export function alinear(objs: Obj[], pedido: Alineacion, giro: number, marco?: Rect): { id: string; x: number; y: number }[] {
  const a = enPagina(pedido, giro), cs = objs.map(o => ({ o, c: cajaDe(o) })), m = marco ?? union(cs.map(x => x.c));
  const mover = (o: Obj, dx: number, dy: number) => ({ id: o.id, x: o.x + dx, y: o.y + dy });
  if (a === 'repartirH' || a === 'repartirV') {
    const [pos, tam] = a === 'repartirH' ? (['x', 'w'] as const) : (['y', 'h'] as const);
    const orden = [...cs].sort((p, q) => p.c[pos] + p.c[tam] / 2 - q.c[pos] - q.c[tam] / 2);
    const hueco = (m[tam] - orden.reduce((s, x) => s + x.c[tam], 0)) / Math.max(1, orden.length - 1);
    let en = m[pos];
    return orden.map(({ o, c }) => { const d = en - c[pos]; en += c[tam] + hueco; return pos === 'x' ? mover(o, d, 0) : mover(o, 0, d); });
  }
  return cs.map(({ o, c }) => {
    switch (a) {
      case 'izquierda': return mover(o, m.x - c.x, 0);
      case 'derecha': return mover(o, m.x + m.w - c.x - c.w, 0);
      case 'centro': return mover(o, m.x + m.w / 2 - c.x - c.w / 2, 0);
      case 'arriba': return mover(o, 0, m.y - c.y);
      case 'abajo': return mover(o, 0, m.y + m.h - c.y - c.h);
      default: return mover(o, 0, m.y + m.h / 2 - c.y - c.h / 2);
    }
  });
}

/** Zoom inicial: en pantallas angostas entra a lo ancho la página más ancha; en las demás, tamaño real. 108: riel, márgenes y barra de desplazamiento. */
export const zoomDePantalla = (paginas: Pagina[], ventana: number) => (ventana >= 760 ? 1
  : Math.max(0.25, Math.min(1, Math.floor((ventana - 108) / Math.max(...paginas.map(p => (p.giro % 180 ? p.alto : p.ancho))) * 100) / 100)));
