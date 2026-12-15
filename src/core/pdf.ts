/* Carga y renderizado con pdf.js, y detección de bloques de texto originales. */
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { EstiloTexto, Pagina, Rect } from './tipos';
import { nuevoId } from './tipos';
import { EN_CLAUDE, FabricaRecursos } from './entorno';
import { fuenteParecida, nombreLegible, type DatosFuente } from './fuentes';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const RECURSOS = new URL('./pdfjs/', document.baseURI).href;

/** confidencial: se abrió con contraseña, no se guarda copia sin proteger en el navegador.
    cifrado: el PDF sigue cifrado (pdf-lib no lo puede reescribir hasta descifrarlo). */
export interface ArchivoPdf { id: string; nombre: string; bytes: Uint8Array; pdf: PDFDocumentProxy; tieneFormulario: boolean; cifrado: boolean; confidencial: boolean; cerrar: () => void }
const archivos = new Map<string, ArchivoPdf>();
export const archivo = (id: string) => archivos.get(id)!;
export const todosLosArchivos = () => archivos;
export function cerrarArchivos() { archivos.forEach(a => a.cerrar()); archivos.clear(); }
export function olvidarArchivo(id: string) { archivos.get(id)?.cerrar(); archivos.delete(id); }

export class ErrorContrasena extends Error { constructor(public incorrecta: boolean) { super('contraseña'); } }

export async function abrirPdf(bytes: Uint8Array, nombre: string, contrasena?: string, id = nuevoId('a')): Promise<{ archivo: ArchivoPdf; paginas: Pagina[] }> {
  const tarea = pdfjs.getDocument({
    data: bytes.slice(), password: contrasena, fontExtraProperties: true,
    cMapUrl: RECURSOS + 'cmaps/', cMapPacked: true, standardFontDataUrl: RECURSOS + 'standard_fonts/',
    wasmUrl: RECURSOS + 'wasm/', iccUrl: RECURSOS + 'iccs/',
    ...(EN_CLAUDE ? { useWorkerFetch: false, BinaryDataFactory: FabricaRecursos as any } : {})
  });
  let pdf: PDFDocumentProxy;
  try { pdf = await tarea.promise; }
  catch (e: any) {
    tarea.destroy();
    if (e?.name === 'PasswordException') throw new ErrorContrasena(e.code === 2);
    throw e;
  }
  let cifrado = false;
  try { cifrado = !!((await pdf.getMetadata()).info as any)?.EncryptFilterName; } catch { /* nada */ }
  const paginas: Pagina[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    const v = p.getViewport({ scale: 1 });
    paginas.push({ id: nuevoId('p'), origen: { tipo: 'pdf', archivo: id, indice: i - 1 }, ancho: v.width, alto: v.height, rotPropia: p.rotate, giro: 0 });
  }
  let tieneFormulario = false;
  try { const campos = await pdf.getFieldObjects(); tieneFormulario = !!campos && (campos instanceof Map ? campos.size : Object.keys(campos).length) > 0; } catch { /* sin formulario */ }
  const a = { id, nombre, bytes, pdf, tieneFormulario, cifrado, confidencial: !!contrasena, cerrar: () => { tarea.destroy(); } };
  archivos.get(id)?.cerrar();
  archivos.set(id, a);
  return { archivo: a, paginas };
}

export async function paginaPdf(archivoId: string, indice: number): Promise<PDFPageProxy> {
  return archivo(archivoId).pdf.getPage(indice + 1);
}

/* Renderiza en un canvas a la escala indicada (en píxeles de dispositivo). Devuelve la tarea para poder cancelarla. */
export function renderizar(pagina: PDFPageProxy, canvas: HTMLCanvasElement, escala: number, formularios = false) {
  const v = pagina.getViewport({ scale: escala });
  canvas.width = Math.floor(v.width); canvas.height = Math.floor(v.height);
  return pagina.render({ canvas, viewport: v, annotationMode: formularios ? pdfjs.AnnotationMode.ENABLE_FORMS : pdfjs.AnnotationMode.ENABLE });
}

/* ---------- Bloques de texto originales ---------- */
export interface BloqueTexto extends Rect {
  id: string; texto: string; estilo: EstiloTexto; lineas: Rect[];
  /** Texto girado respecto a la vista (p. ej. página con /Rotate): ángulo en grados y caja en el marco del propio texto. */
  angulo: number; marco: { u: number; v: number; w: number; h: number };
}

/* Fuente real de cada fragmento: pdf.js la deja en commonObjs al preparar la página. */
function datosFuente(pagina: PDFPageProxy, id: string, familia: string): DatosFuente {
  let f: any = null;
  try { if (pagina.commonObjs.has(id)) f = pagina.commonObjs.get(id); } catch { /* sin datos */ }
  const nombre: string = f?.name || f?.fallbackName || familia || '';
  const n = nombre.toLowerCase();
  return {
    nombre,
    negrita: !!(f?.bold || f?.black) || /bold|black|heavy|semibold|demi/.test(n),
    cursiva: !!f?.italic || /italic|oblique/.test(n),
    serif: f ? !!f.isSerifFont : /serif/.test(familia) && !/sans/.test(familia),
    mono: f ? !!f.isMonospace : /mono/.test(familia)
  };
}

interface Linea extends Rect { texto: string; tam: number; fuente: string; familia: string; base: number; ang: number }

export async function bloquesDeTexto(pagina: PDFPageProxy): Promise<BloqueTexto[]> {
  const v = pagina.getViewport({ scale: 1 });
  const contenido = await pagina.getTextContent();
  try { await pagina.getOperatorList(); } catch { /* solo afecta a la detección de la fuente */ }
  const estilos = contenido.styles as Record<string, { fontFamily: string }>;
  const items = contenido.items.filter((i): i is TextItem => 'str' in i && i.str.trim().length > 0 || ('str' in i && (i as TextItem).str === ' '));
  // 1) items -> fragmentos en coordenadas de vista
  const frag = items.filter(i => i.str.length).map(i => {
    const m = pdfjs.Util.transform(v.transform, i.transform);
    const tam = Math.hypot(m[2], m[3]);
    // Dirección del texto en la vista; se trabaja en el marco del propio texto (girado -ang).
    const ang = Math.round(Math.atan2(m[1], m[0]) * 180 / Math.PI);
    const [u, b] = aMarco(m[4], m[5], ang);
    const ancho = Math.abs(i.width) * v.scale;
    return { x: u, base: b, w: ancho, tam, ang, texto: i.str, fuente: i.fontName, familia: estilos[i.fontName]?.fontFamily ?? '' };
  }).filter(f => f.tam > 1);
  frag.sort((a, b) => a.ang - b.ang || a.base - b.base || a.x - b.x);
  // 2) agrupar en líneas por línea base
  const lineas: Linea[] = [];
  for (const f of frag) {
    const l = lineas.find(l => l.ang === f.ang && Math.abs(l.base - f.base) < l.tam * 0.35 && f.x <= l.x + l.w + l.tam * 1.2 && f.x >= l.x - l.tam);
    if (l) {
      const hueco = f.x - (l.x + l.w);
      l.texto += (hueco > f.tam * 0.18 && !l.texto.endsWith(' ') && !f.texto.startsWith(' ') ? ' ' : '') + f.texto;
      l.w = Math.max(l.x + l.w, f.x + f.w) - l.x;
    } else if (f.texto.trim()) {
      lineas.push({ x: f.x, y: f.base - f.tam * 0.85, w: f.w, h: f.tam * 1.15, base: f.base, texto: f.texto, tam: f.tam, fuente: f.fuente, familia: f.familia, ang: f.ang });
    }
  }
  lineas.forEach(l => (l.texto = l.texto.replace(/\s+/g, ' ').trim()));
  // 3) agrupar líneas en párrafos
  lineas.sort((a, b) => a.ang - b.ang || a.y - b.y || a.x - b.x);
  const bloques: { lineas: Linea[] }[] = [];
  for (const l of lineas) {
    const b = bloques.find(b => {
      const u = b.lineas[b.lineas.length - 1];
      const salto = l.base - u.base;
      return u.ang === l.ang && Math.abs(u.tam - l.tam) < 0.6 && u.fuente === l.fuente && salto > 0 && salto < u.tam * 1.75 && Math.abs(l.x - b.lineas[0].x) < u.tam * 2.5;
    });
    if (b) b.lineas.push(l); else bloques.push({ lineas: [l] });
  }
  // Solo texto horizontal o girado en ángulo recto (el inclinado no se puede reescribir con fiabilidad).
  return bloques.filter(b => b.lineas.some(l => l.texto) && b.lineas[0].ang % 90 === 0).map(b => {
    const p = b.lineas[0], ang = p.ang;
    const u = Math.min(...b.lineas.map(l => l.x)), vv = Math.min(...b.lineas.map(l => l.y));
    const u2 = Math.max(...b.lineas.map(l => l.x + l.w)), v2 = Math.max(...b.lineas.map(l => l.y + l.h));
    const caja = aVista({ x: u, y: vv, w: u2 - u, h: v2 - vv }, ang);
    const d = datosFuente(pagina, p.fuente, p.familia);
    const tam = Math.round(p.tam * 10) / 10;
    // Une líneas: si la línea anterior termina en guion, sin espacio.
    let texto = '';
    b.lineas.forEach((l, i) => { texto += i === 0 ? l.texto : (texto.endsWith('-') ? l.texto : ' ' + l.texto); });
    return { id: nuevoId('b'), ...caja, angulo: ang, marco: { u, v: vv, w: u2 - u, h: v2 - vv }, texto, lineas: b.lineas.map(l => aVista(l, ang)),
      estilo: { fuente: fuenteParecida(d), tam, color: '#000000', negrita: d.negrita, cursiva: d.cursiva, alinear: 'left' as const, original: nombreLegible(d.nombre) || undefined } };
  });
}

/* Giro entre la vista y el marco del texto (y hacia abajo, ángulos en sentido horario). */
export function aMarco(x: number, y: number, ang: number): [number, number] {
  if (!ang) return [x, y];
  const t = ang * Math.PI / 180; return [x * Math.cos(t) + y * Math.sin(t), -x * Math.sin(t) + y * Math.cos(t)];
}
export function deMarco(u: number, v: number, ang: number): [number, number] {
  if (!ang) return [u, v];
  const t = ang * Math.PI / 180; return [u * Math.cos(t) - v * Math.sin(t), u * Math.sin(t) + v * Math.cos(t)];
}
/** Caja del marco del texto → caja alineada en la vista. */
function aVista(r: Rect, ang: number): Rect {
  if (!ang) return { x: r.x, y: r.y, w: r.w, h: r.h };
  const ps = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([u, v]) => deMarco(u, v, ang));
  const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

/* Búsqueda: devuelve rectángulos (espacio de vista) de cada coincidencia por página. */
export async function buscarEnPagina(pagina: PDFPageProxy, consulta: string): Promise<Rect[]> {
  const q = normalizar(consulta); if (!q) return [];
  const v = pagina.getViewport({ scale: 1 });
  const contenido = await pagina.getTextContent();
  const res: Rect[] = [];
  for (const i of contenido.items as TextItem[]) {
    if (!('str' in i)) continue;
    const s = normalizar(i.str); let k = s.indexOf(q);
    if (k < 0) continue;
    const m = pdfjs.Util.transform(v.transform, i.transform); const tam = Math.hypot(m[2], m[3]);
    const porCar = i.str.length ? (i.width * v.scale) / i.str.length : 0;
    while (k >= 0) { res.push({ x: m[4] + porCar * k, y: m[5] - tam * 0.9, w: porCar * q.length, h: tam * 1.15 }); k = s.indexOf(q, k + 1); }
  }
  return res;
}
const normalizar = (s: string) => s.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '');
