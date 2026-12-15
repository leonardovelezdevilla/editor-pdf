/* Estado del documento con historial (deshacer/rehacer). Cada acción produce un documento nuevo. */
import type { Documento, Obj, Pagina, Quitar } from './tipos';

/** base: documento antes de una serie de cambios sin historial (un arrastre), para deshacerla en un solo paso. */
export interface Estado { doc: Documento; pasado: Documento[]; futuro: Documento[]; version: number; base: Documento | null }

export type Accion =
  | { t: 'cargar'; doc: Documento }
  | { t: 'agregar'; objs: Obj[]; quitar?: Quitar[] }
  | { t: 'cambiar'; id: string; cambios: Partial<Obj>; sinHistorial?: boolean }
  | { t: 'mover'; a: { id: string; x: number; y: number }[] } // varios a la vez, en un solo paso del historial
  | { t: 'borrar'; ids: string[] }
  | { t: 'orden'; ids: string[]; a: 'frente' | 'fondo' }
  | { t: 'quitar'; zonas: Quitar[] }
  | { t: 'paginas'; paginas: Pagina[]; objetos?: Obj[]; quitar?: Quitar[] }
  | { t: 'formulario'; nombre: string; valor: string | boolean }
  | { t: 'confirmar' } // guarda en historial el estado previo a una serie de cambios sin historial
  | { t: 'deshacer' }
  | { t: 'rehacer' };

const LIMITE = 100;

export const docVacio = (): Documento => ({ nombre: '', paginas: [], objetos: [], quitar: [], formulario: {} });
export const estadoInicial = (): Estado => ({ doc: docVacio(), pasado: [], futuro: [], version: 0, base: null });

function conHistorial(e: Estado, doc: Documento): Estado {
  const pasado = [...e.pasado, e.base ?? e.doc].slice(-LIMITE);
  return { doc, pasado, futuro: [], version: e.version + 1, base: null };
}

export function reductor(e: Estado, a: Accion): Estado {
  const d = e.doc;
  switch (a.t) {
    case 'cargar': return { doc: a.doc, pasado: [], futuro: [], version: e.version + 1, base: null };
    case 'agregar': return conHistorial(e, { ...d, objetos: [...d.objetos, ...a.objs], quitar: a.quitar ? [...d.quitar, ...a.quitar] : d.quitar });
    case 'cambiar': {
      const objetos = d.objetos.map(o => (o.id === a.id ? ({ ...o, ...a.cambios } as Obj) : o));
      if (a.sinHistorial) return { ...e, doc: { ...d, objetos }, version: e.version + 1, base: e.base ?? d };
      return conHistorial(e, { ...d, objetos });
    }
    case 'mover': {
      const destinos = new Map(a.a.map(m => [m.id, m]));
      const objetos = d.objetos.map(o => { const m = destinos.get(o.id); return m && (Math.abs(m.x - o.x) > 0.01 || Math.abs(m.y - o.y) > 0.01) ? { ...o, x: m.x, y: m.y } : o; });
      return objetos.some((o, i) => o !== d.objetos[i]) ? conHistorial(e, { ...d, objetos }) : e;
    }
    case 'confirmar': return e.base ? conHistorial(e, e.doc) : e;
    case 'borrar': {
      const ids = new Set(a.ids);
      return conHistorial(e, { ...d, objetos: d.objetos.filter(o => !ids.has(o.id)) });
    }
    case 'orden': {
      const ids = new Set(a.ids), esos = d.objetos.filter(o => ids.has(o.id)), resto = d.objetos.filter(o => !ids.has(o.id));
      const objetos = a.a === 'frente' ? [...resto, ...esos] : [...esos, ...resto];
      return esos.length && objetos.some((o, i) => o !== d.objetos[i]) ? conHistorial(e, { ...d, objetos }) : e;
    }
    case 'quitar': return conHistorial(e, { ...d, quitar: [...d.quitar, ...a.zonas] });
    case 'paginas': {
      const vivas = new Set(a.paginas.map(p => p.id));
      const objetos = (a.objetos ?? d.objetos).filter(o => vivas.has(o.pagina));
      return conHistorial(e, { ...d, paginas: a.paginas, objetos, quitar: (a.quitar ?? d.quitar).filter(q => vivas.has(q.pagina)) });
    }
    case 'formulario': return conHistorial(e, { ...d, formulario: { ...d.formulario, [a.nombre]: a.valor } });
    case 'deshacer': {
      if (!e.pasado.length) return e;
      return { doc: e.pasado[e.pasado.length - 1], pasado: e.pasado.slice(0, -1), futuro: [e.doc, ...e.futuro], version: e.version + 1, base: null };
    }
    case 'rehacer': {
      if (!e.futuro.length) return e;
      return { doc: e.futuro[0], pasado: [...e.pasado, e.doc], futuro: e.futuro.slice(1), version: e.version + 1, base: null };
    }
  }
}
