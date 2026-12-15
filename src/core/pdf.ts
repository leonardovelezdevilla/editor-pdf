/* Carga y renderizado con pdf.js, y detección de bloques de texto originales. */
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { EstiloTexto, Pagina, Rect } from './tipos';
import { nuevoId } from './tipos';
import { fuenteParecida, nombreLegible, type DatosFuente } from './fuentes';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
const RECURSOS = new URL('./pdfjs/', document.baseURI).href;

export interface ArchivoPdf { id: string; nombre: string; bytes: Uint8Array; pdf: PDFDocumentProxy; tieneFormulario: boolean; cerrar: () => void }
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
    wasmUrl: RECURSOS + 'wasm/', iccUrl: RECURSOS + 'iccs/'
  });
  let pdf: PDFDocumentProxy;
  try { pdf = await tarea.promise; }
  catch (e: any) {
    if (e?.name === 'PasswordException') throw new ErrorContrasena(e.code === 2);
    throw e;
  }
  const paginas: Pagina[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    const v = p.getViewport({ scale: 1 });
    paginas.push({ id: nuevoId('p'), origen: { tipo: 'pdf', archivo: id, indice: i - 1 }, ancho: v.width, alto: v.height, rotPropia: p.rotate, giro: 0 });
  }
  let tieneFormulario = false;
  try { const campos = await pdf.getFieldObjects(); tieneFormulario = !!campos && (campos instanceof Map ? campos.size : Object.keys(campos).length) > 0; } catch { /* sin formulario */ }
  const a = { id, nombre, bytes, pdf, tieneFormulario, cerrar: () => { tarea.destroy(); } };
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
export interface BloqueTexto extends Rect { id: string; texto: string; estilo: EstiloTexto; lineas: Rect[] }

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

interface Linea extends Rect { texto: string; tam: number; fuente: string; familia: string; base: number }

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
    const ancho = i.width * v.scale;
    return { x: m[4], base: m[5], w: ancho, tam, texto: i.str, fuente: i.fontName, familia: estilos[i.fontName]?.fontFamily ?? '' };
  }).filter(f => f.tam > 1);
  frag.sort((a, b) => a.base - b.base || a.x - b.x);
  // 2) agrupar en líneas por línea base
  const lineas: Linea[] = [];
  for (const f of frag) {
    const l = lineas.find(l => Math.abs(l.base - f.base) < l.tam * 0.35 && f.x <= l.x + l.w + l.tam * 1.2 && f.x >= l.x - l.tam);
    if (l) {
      const hueco = f.x - (l.x + l.w);
      l.texto += (hueco > f.tam * 0.18 && !l.texto.endsWith(' ') && !f.texto.startsWith(' ') ? ' ' : '') + f.texto;
      l.w = Math.max(l.x + l.w, f.x + f.w) - l.x;
    } else if (f.texto.trim()) {
      lineas.push({ x: f.x, y: f.base - f.tam * 0.85, w: f.w, h: f.tam * 1.15, base: f.base, texto: f.texto, tam: f.tam, fuente: f.fuente, familia: f.familia });
    }
  }
  lineas.forEach(l => (l.texto = l.texto.replace(/\s+/g, ' ').trim()));
  // 3) agrupar líneas en párrafos
  lineas.sort((a, b) => a.y - b.y || a.x - b.x);
  const bloques: { lineas: Linea[] }[] = [];
  for (const l of lineas) {
    const b = bloques.find(b => {
      const u = b.lineas[b.lineas.length - 1];
      const salto = l.base - u.base;
      return Math.abs(u.tam - l.tam) < 0.6 && u.fuente === l.fuente && salto > 0 && salto < u.tam * 1.75 && Math.abs(l.x - b.lineas[0].x) < u.tam * 2.5;
    });
    if (b) b.lineas.push(l); else bloques.push({ lineas: [l] });
  }
  return bloques.filter(b => b.lineas.some(l => l.texto)).map(b => {
    const x = Math.min(...b.lineas.map(l => l.x)), y = Math.min(...b.lineas.map(l => l.y));
    const x2 = Math.max(...b.lineas.map(l => l.x + l.w)), y2 = Math.max(...b.lineas.map(l => l.y + l.h));
    const p = b.lineas[0];
    const d = datosFuente(pagina, p.fuente, p.familia);
    const tam = Math.round(p.tam * 10) / 10;
    // Une líneas: si la línea anterior termina en guion, sin espacio.
    let texto = '';
    b.lineas.forEach((l, i) => { texto += i === 0 ? l.texto : (texto.endsWith('-') ? l.texto : ' ' + l.texto); });
    return { id: nuevoId('b'), x, y, w: x2 - x, h: y2 - y, texto, lineas: b.lineas.map(({ x, y, w, h }) => ({ x, y, w, h })),
      estilo: { fuente: fuenteParecida(d), tam, color: '#000000', negrita: d.negrita, cursiva: d.cursiva, alinear: 'left' as const, original: nombreLegible(d.nombre) || undefined } };
  });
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
