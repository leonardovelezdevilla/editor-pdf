/* Convierte texto original del PDF en texto editable (y las zonas que hay que borrar del original). */
import { aVista, deMarco } from '../core/pdf';
import { franja, parteDe, type BloqueTexto } from '../core/bloques';
import { nuevoId, type EstiloTexto, type ObjTexto, type Quitar } from '../core/tipos';
import { interlinea } from '../core/exportar';
import { altoTexto, anchoTexto, baseLinea } from './texto';

/** en: inicio en el marco del texto, si se coloca corrido respecto al original. */
export function objetoDeBloque(b: BloqueTexto, pagina: string, estilo: EstiloTexto, texto = b.texto, fondo?: string, en = b.marco.u): { o: ObjTexto; zonas: Quitar[]; colocar: (x: ObjTexto) => Partial<ObjTexto> } {
  const zonas: Quitar[] = b.filas.flatMap(f => {
    const m = f.marco, r = franja(m);
    const indices: Quitar[] = f.extra.filter(e => e.x + e.w / 2 > m.x - 1 && e.x + e.w / 2 < m.x + m.w + 1).map(e => ({ id: nuevoId('q'), pagina, que: 'texto', ...aVista(e, b.angulo), linea: aVista({ x: e.x - 0.5, y: e.y - e.h, w: e.w + 1, h: e.h * 2.8 }, b.angulo) }));
    return [...indices, { id: nuevoId('q'), pagina, que: 'texto', ...aVista({ x: r.x - 0.5, y: r.y, w: r.w + 1, h: r.h }, b.angulo), linea: aVista({ x: m.x - 1, y: m.y - m.h * 0.13, w: m.w + 2 + (b.oculto ? m.h * 0.2 : 0), h: m.h * 1.2 }, b.angulo), ...(b.oculto ? { fondo: fondo ?? '#ffffff' } : {}) } satisfies Quitar];
  });
  // Una línea suelta puede crecer hasta su vecina o el margen; un párrafo conserva su ancho.
  const suelto = b.filas.length === 1 || texto.includes('\n'), justo = estilo.alinear === 'justify' ? b.marco.w + 0.5 : b.marco.w * 1.04 + 2, base = b.filas[0].marco.y + b.filas[0].marco.h * 0.85 / 1.15, centro = en + b.marco.w / 2, izq = Math.max(...b.filas.map(f => f.izquierda)), der = Math.min(...b.filas.map(f => f.derecha));
  const cabe = estilo.alinear === 'center' ? 2 * Math.min(der - centro, centro - izq) : estilo.alinear === 'right' ? en + b.marco.w - izq : der - en;
  const w = !suelto ? justo : Math.max(justo, Math.min(cabe, texto === b.texto ? justo + estilo.tam * 15 : anchoTexto(texto, estilo) + 2));
  const u = estilo.alinear === 'center' ? centro - w / 2 : estilo.alinear === 'right' ? en + b.marco.w - w : en;
  const o: ObjTexto = { id: nuevoId(), tipo: 'texto', pagina, x: u, y: b.marco.v, w, h: b.marco.h, texto, estilo, deOriginal: true };
  // Texto girado (página con /Rotate): la caja se define en el marco del texto y se gira alrededor de su centro.
  const colocar = (x: ObjTexto): Partial<ObjTexto> => {
    const h = altoTexto(x), v = base - baseLinea(x.estilo) * x.estilo.tam; if (!b.angulo) return { h, y: v }; // la primera línea queda a la altura exacta de la original
    const [cx, cy] = deMarco(u + x.w / 2, v + h / 2, b.angulo);
    return { h, x: cx - x.w / 2, y: cy - h / 2, angulo: b.angulo };
  };
  Object.assign(o, colocar(o));
  return { o, zonas, colocar };
}

const veces = (t: string, re: RegExp) => t.match(re)?.length ?? 0;
export interface Reemplazo { objs: ObjTexto[]; zonas: Quitar[]; simple: boolean }
/** Cambia re por «por» tocando lo menos posible: el tramo, si no la línea y, si no cabe, el párrafo entero.
    Si el párrafo rehecho ocupara más líneas (y pisara lo de abajo), antes se alarga la línea o se reduce un poco su letra.
    simple: hubo que unificar la letra de un texto que mezclaba varias. */
export function reemplazarEnBloque(b: BloqueTexto, pagina: string, re: RegExp, por: string, color: (p: BloqueTexto) => string, fondo?: string): Reemplazo {
  const cambiar = (t: string) => t.replace(re, () => por), una = b.filas.length === 1;
  const poner = (r: Reemplazo, p: BloqueTexto, texto: string, en?: number) => { const x = objetoDeBloque(p, pagina, { ...p.estilo, color: color(p) }, texto, fondo, en); if (texto.trim()) r.objs.push(x.o); r.zonas.push(...x.zonas); };
  /** tope: hasta dónde puede llegar una línea. minimo: cuánto se acepta reducir la letra para que quepa (1 = nada). */
  const porFilas = (tope: number, minimo: number): Reemplazo | null => {
    const r: Reemplazo = { objs: [], zonas: [], simple: false };
    for (const f of b.filas) {
      const n = veces(f.texto, re); if (!n) continue;
      const fin = Math.max(Math.min(f.derecha, tope), f.marco.x + f.marco.w * 1.02);
      if (minimo === 1 && f.tramos.length > 1 && f.tramos.reduce((s, t) => s + veces(t.texto, re), 0) === n) {
        // Lo que va antes de la palabra no se toca; lo de después se corre lo necesario.
        let en: number | null = null;
        for (const t of f.tramos) {
          if (en === null && !veces(t.texto, re)) continue;
          const p = parteDe(b, f, [t]), texto = cambiar(t.texto), u: number = en ?? t.marco.x;
          poner(r, p, texto, u); en = u + anchoTexto(texto, p.estilo);
        }
        if (en !== null && en > fin) return null;
        continue;
      }
      const p = parteDe(b, f, f.tramos), texto = cambiar(f.texto), al = una ? p.estilo.alinear : b.estilo.alinear === 'justify' ? 'left' : b.estilo.alinear, m = f.marco, centro = m.x + m.w / 2;
      const sitio = Math.max(m.w * 1.02, al === 'center' ? 2 * Math.min(fin - centro, centro - f.izquierda) : al === 'right' ? m.x + m.w - f.izquierda : fin - m.x);
      const ancho = anchoTexto(texto, p.estilo), k = Math.min(1, sitio / Math.max(1, ancho)); if (k < minimo) return null;
      p.estilo = { ...p.estilo, alinear: al, tam: k < 1 ? Math.floor(p.estilo.tam * k * 10) / 10 : p.estilo.tam };
      r.simple ||= p.mixto; poner(r, p, texto);
    }
    return r;
  };
  const entero = (): Reemplazo => { const r: Reemplazo = { objs: [], zonas: [], simple: b.mixto }; poner(r, b, cambiar(b.texto)); return r; };
  // Una coincidencia partida entre dos líneas solo se puede cambiar rehaciendo el párrafo.
  if (b.filas.reduce((n, f) => n + veces(f.texto, re), 0) !== veces(b.texto, re)) return entero();
  // Un párrafo corrido se rehace entero si cabe en sus mismas líneas: así después se puede seguir editando como párrafo.
  const e = entero(), cabe = e.objs.every(o => o.h < b.filas.length * b.estilo.tam * interlinea(b.estilo) + 1);
  if (!una && cabe && !b.mixto && !b.oculto && !b.texto.includes('\n')) return e;
  const suelto = una || b.texto.includes('\n'), r = porFilas(suelto ? Infinity : b.marco.u + b.marco.w + b.estilo.tam * 0.5, 1); if (r) return r;
  if (!una && cabe) return e;
  return porFilas(Infinity, 1) ?? porFilas(Infinity, una ? 0.7 : 0.88) ?? e;
}
