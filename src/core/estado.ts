/* Estado del documento con historial (deshacer/rehacer). Cada acción produce un documento nuevo. */
import { conPaginas, type Documento, type Obj, type Pagina, type Quitar } from './tipos';

/** base: documento antes de una serie de cambios sin historial (un arrastre), para deshacerla en un solo paso. */
export interface Estado { doc: Documento; pasado: Documento[]; futuro: Documento[]; version: number; base: Documento | null }

export type Accion =
  | { t: 'cargar'; doc: Documento }
  | { t: 'agregar'; objs: Obj[]; quitar?: Quitar[]; borrar?: string[]; provisional?: boolean } // borrar: los que estos reemplazan; provisional: entra en el historial al confirmar
  | { t: 'reemplazar'; cambiados: Obj[]; nuevos: Obj[]; quitar: Quitar[] }
  | { t: 'cambiar'; id: string; cambios: Partial<Obj>; sinHistorial?: boolean; ajuste?: boolean } // ajuste: retoque automático (medidas al cargar una fuente), no es un cambio del usuario
  | { t: 'mover'; a: { id: string; x: number; y: number }[] } // varios a la vez, en un solo paso del historial
  | { t: 'borrar'; ids: string[] }
  | { t: 'orden'; ids: string[]; a: 'frente' | 'fondo' }
  | { t: 'quitar'; zonas: Quitar[] }
  | { t: 'noQuitar'; id: string }
  | { t: 'paginas'; paginas: Pagina[]; objetos?: Obj[]; quitar?: Quitar[] }
  | { t: 'formulario'; nombre: string; valor: string | boolean; sinHistorial?: boolean }
  | { t: 'cancelar' } // vuelve al estado previo a una serie de cambios sin historial
  | { t: 'descartarVacio'; id: string }
  | { t: 'terminarSinCambios'; id: string } // se abrió un párrafo del PDF y no se tocó: todo queda como estaba
  | { t: 'documento'; doc: Documento }
  | { t: 'confirmar' } // guarda en historial el estado previo a una serie de cambios sin historial
  | { t: 'deshacer' }
  | { t: 'rehacer' };

const LIMITE = 100;

export const docVacio = (): Documento => ({ nombre: '', paginas: [], objetos: [], quitar: [], formulario: {} });
/** ¿Lo único distinto es un texto que se acaba de abrir para editar (o uno nuevo, todavía vacío)? */
export const soloAbierto = (base: Documento, d: Documento, id: string) =>
  d.paginas === base.paginas && d.formulario === base.formulario && d.objetos.length === base.objetos.length + 1 && d.objetos.at(-1)!.id === id && base.objetos.every((o, i) => o === d.objetos[i]);
export const estadoInicial = (): Estado => ({ doc: docVacio(), pasado: [], futuro: [], version: 0, base: null });

function conHistorial(e: Estado, doc: Documento): Estado {
  const pasado = [...e.pasado, e.base ?? e.doc].slice(-LIMITE);
  return { doc, pasado, futuro: [], version: e.version + 1, base: null };
}

export function reductor(e: Estado, a: Accion): Estado {
  const d = e.doc;
  switch (a.t) {
    case 'cargar': return { doc: a.doc, pasado: [], futuro: [], version: e.version + 1, base: null };
    case 'agregar': {
      const doc = { ...d, objetos: [...(a.borrar?.length ? d.objetos.filter(o => !a.borrar!.includes(o.id)) : d.objetos), ...a.objs], quitar: a.quitar ? [...d.quitar, ...a.quitar] : d.quitar };
      return a.provisional ? { ...e, doc, version: e.version + 1, base: e.base ?? d } : conHistorial(e, doc);
    }
    case 'cancelar': return e.base ? { ...e, doc: e.base, version: e.version + 1, base: null } : e;
    case 'terminarSinCambios': return reductor(e, { t: e.base && !e.base.objetos.some(o => o.id === a.id) ? 'cancelar' : 'confirmar' });
    case 'descartarVacio': return e.base && !e.base.objetos.some(o => o.id === a.id) ? reductor(e, { t: 'cancelar' }) : reductor(e, { t: 'borrar', ids: [a.id] });
    case 'reemplazar': {
      const m = new Map(a.cambiados.map(o => [o.id, o]));
      return conHistorial(e, { ...d, objetos: [...d.objetos.map(o => m.get(o.id) ?? o).filter(o => o.tipo !== 'texto' || !m.has(o.id) || o.texto.trim()), ...a.nuevos], quitar: [...d.quitar, ...a.quitar] });
    }
    case 'cambiar': {
      const o = d.objetos.find(x => x.id === a.id) as any; if (!o || Object.entries(a.cambios).every(([k, v]) => Object.is(o[k], v))) return e;
      const objetos = d.objetos.map(o => (o.id === a.id ? ({ ...o, ...a.cambios } as Obj) : o));
      if (a.ajuste) return { ...e, doc: { ...d, objetos } };
      if (a.sinHistorial) return { ...e, doc: { ...d, objetos }, version: e.version + 1, base: e.base ?? d };
      return conHistorial(e, { ...d, objetos });
    }
    case 'mover': {
      const destinos = new Map(a.a.map(m => [m.id, m]));
      const objetos = d.objetos.map(o => { const m = destinos.get(o.id); return m && (Math.abs(m.x - o.x) > 0.01 || Math.abs(m.y - o.y) > 0.01) ? { ...o, x: m.x, y: m.y } : o; });
      return objetos.some((o, i) => o !== d.objetos[i]) ? conHistorial(e, { ...d, objetos }) : e;
    }
    case 'documento': return conHistorial(e, a.doc);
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
    case 'noQuitar': return conHistorial(e, { ...d, quitar: d.quitar.filter(q => q.id !== a.id) });
    case 'paginas': {
      const vivas = new Set(a.paginas.map(p => p.id));
      const objetos = (a.objetos ?? d.objetos).filter(o => vivas.has(o.pagina));
      return conHistorial(e, { ...conPaginas(d, a.paginas), objetos, quitar: (a.quitar ?? d.quitar).filter(q => vivas.has(q.pagina)) });
    }
    case 'formulario': {
      const doc = { ...d, formulario: { ...d.formulario, [a.nombre]: a.valor } };
      return a.sinHistorial ? { ...e, doc, version: e.version + 1, base: e.base ?? d } : conHistorial(e, doc);
    }
    case 'deshacer': {
      if (e.base) return { doc: e.base, pasado: e.pasado, futuro: [e.doc], version: e.version + 1, base: null };
      if (!e.pasado.length) return e;
      return { doc: e.pasado[e.pasado.length - 1], pasado: e.pasado.slice(0, -1), futuro: [e.doc, ...e.futuro], version: e.version + 1, base: null };
    }
    case 'rehacer': {
      if (!e.futuro.length) return e;
      return { doc: e.futuro[0], pasado: [...e.pasado, e.doc], futuro: e.futuro.slice(1), version: e.version + 1, base: null };
    }
  }
}
