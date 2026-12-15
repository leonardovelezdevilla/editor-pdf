/* Modelo del documento. Todas las coordenadas de objetos están en el "espacio de vista":
   puntos PDF a escala 1, origen arriba-izquierda, con la rotación propia de la página ya aplicada
   (igual que pdf.js viewport({scale:1}) y que las coordenadas de MuPDF). */

export type Rect = { x: number; y: number; w: number; h: number };

/** Id de una fuente del catálogo (src/core/fuentes.ts). 'sans', 'serif' y 'mono' son las estándar del PDF. */
export type Fuente = string;

export interface EstiloTexto {
  fuente: Fuente;
  tam: number;
  color: string;
  negrita: boolean;
  cursiva: boolean;
  alinear: 'left' | 'center' | 'right' | 'justify';
  /** Distancia entre líneas, en veces el tamaño de la letra (1.2 si no se indica). */
  interlinea?: number;
  /** Nombre de la fuente original que se imita (solo informativo). */
  original?: string;
}

/** angulo: giro en grados (sentido horario) alrededor del centro de la caja. */
interface ObjBase extends Rect { id: string; pagina: string; angulo?: number }
/** Parte visible de una imagen recortada, en fracciones (0 a 1) de la imagen completa. */
export type Corte = Rect;

export interface ObjTexto extends ObjBase { tipo: 'texto'; texto: string; estilo: EstiloTexto; deOriginal?: boolean; opacidad?: number; serie?: 'numeracion' | 'marca' }
export interface ObjImagen extends ObjBase { tipo: 'imagen'; recurso: string; deOriginal?: boolean; corte?: Corte }
/* trazos relativos a (x,y) medidos sobre una caja w0×h0; se estiran a w×h al redimensionar */
export interface ObjTinta extends ObjBase { tipo: 'tinta'; trazos: number[][]; w0: number; h0: number; color: string; grosor: number }
export interface ObjMarca extends ObjBase { tipo: 'marca'; modo: 'resaltar' | 'subrayar' | 'tachar'; color: string; /** dirección del texto marcado (90, 180 o 270 en páginas con /Rotate) */ lado?: number }
export interface ObjForma extends ObjBase { tipo: 'forma'; forma: 'rect' | 'elipse' | 'linea' | 'flecha'; color: string; grosor: number; relleno: string | null }
export interface ObjNota extends ObjBase { tipo: 'nota'; texto: string; color: string }
export interface ObjTapar extends ObjBase { tipo: 'tapar'; color: string }

/* sello («APROBADO» y fecha) dibujado sobre una caja w0×h0 que se escala a w×h */
export interface ObjSello extends ObjBase { tipo: 'sello'; texto: string; sub: string; color: string; w0: number; h0: number }

export type Obj = ObjTexto | ObjImagen | ObjTinta | ObjMarca | ObjForma | ObjNota | ObjTapar | ObjSello;
export type TipoObj = Obj['tipo'];

/* Zonas del contenido original que se eliminan de verdad al exportar (redacción con MuPDF). */
/** girado: zona de una línea de texto que no es horizontal en la vista (se tapa tal cual). */
export interface Quitar extends Rect { id: string; pagina: string; que: 'texto' | 'imagen' | 'todo'; negro?: boolean; girado?: boolean; /** color con que se cubre la imagen de un escaneo */ fondo?: string; /** línea completa, para taparla cuando no se puede borrar (x, y, w, h son solo su franja central) */ linea?: Rect }

export type OrigenPagina =
  | { tipo: 'pdf'; archivo: string; indice: number }
  | { tipo: 'blanca' }
  | { tipo: 'imagen'; recurso: string };

export interface Pagina {
  id: string;
  origen: OrigenPagina;
  ancho: number; // tamaño en la vista (con la rotación propia aplicada)
  alto: number;
  rotPropia: number; // /Rotate original de la página
  giro: number; // giro añadido por el usuario (0, 90, 180, 270)
}

export interface Documento {
  nombre: string;
  paginas: Pagina[];
  objetos: Obj[];
  quitar: Quitar[];
  formulario: Record<string, string | boolean>;
  /** Datos marcados para borrar en páginas que ya no están: el índice y las propiedades del PDF podrían repetirlos. */
  marcadasFuera?: { archivo: string; indice: number; zonas: Rect[]; textos: string[] }[];
}
/** El documento solo con esas páginas, sin olvidar lo que estaba marcado como sensible en las demás. */
export function conPaginas(d: Documento, paginas: Pagina[]): Documento {
  const van = new Set(paginas.map(p => p.id)), fuera = d.paginas.flatMap(p => {
    const zs = van.has(p.id) ? [] : d.quitar.filter(q => q.pagina === p.id && q.que === 'todo'); if (!zs.length) return [];
    const textos = d.objetos.flatMap(o => (o.tipo === 'texto' && o.pagina === p.id && zs.some(z => z.x < o.x + o.w && z.x + z.w > o.x && z.y < o.y + o.h && z.y + z.h > o.y) ? [o.texto] : []));
    return [{ ...(p.origen.tipo === 'pdf' ? { archivo: p.origen.archivo, indice: p.origen.indice } : { archivo: '', indice: 0 }), zonas: zs.map(({ x, y, w, h }) => ({ x, y, w, h })), textos }];
  });
  return { ...d, paginas, ...(fuera.length ? { marcadasFuera: [...(d.marcadasFuera ?? []), ...fuera] } : {}) };
}

export type Herramienta =
  | 'seleccionar' | 'editar' | 'texto' | 'imagen' | 'resaltar' | 'subrayar' | 'tachar'
  | 'dibujar' | 'rect' | 'elipse' | 'linea' | 'flecha' | 'nota' | 'tapar' | 'censurar' | 'firma' | 'marcar';

export const ESTILO_TEXTO: EstiloTexto = { fuente: 'sans', tam: 14, color: '#1a1a1a', negrita: false, cursiva: false, alinear: 'left' };

let contador = 0;
export const nuevoId = (p = 'o') => `${p}${Date.now().toString(36)}${(contador++).toString(36)}`;
