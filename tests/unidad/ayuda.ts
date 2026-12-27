/* Herramientas comunes: PDF de prueba escritos a mano y lectura del resultado con MuPDF. */
import * as mupdf from 'mupdf';
import type { Obj, Pagina, Quitar } from '../../src/core/tipos';

export const archivos = new Map<string, any>();
export const poner = (id: string, bytes: Uint8Array) => { archivos.set(id, { id, nombre: `${id}.pdf`, bytes }); return id; };
export const pag = (id: string, archivo: string, indice = 0): Pagina => ({ id, origen: { tipo: 'pdf', archivo, indice }, ancho: 595, alto: 842, rotPropia: 0, giro: 0 });
export const texto = (id: string, pagina: string, t: string, y = 300): Obj => ({ id, tipo: 'texto', pagina, x: 50, y, w: 300, h: 20, texto: t, estilo: { fuente: 'sans', tam: 12, color: '#000000', negrita: false, cursiva: false, alinear: 'left' } });
export const quitar = (pagina: string, que: Quitar['que'], x: number, y: number, w: number, h: number): Quitar => ({ id: `q${pagina}${que}${x}`, pagina, que, x, y, w, h });
export const doc = (paginas: Pagina[], mas: { objetos?: Obj[]; quitar?: Quitar[]; formulario?: Record<string, string | boolean> } = {}) => ({ nombre: 'prueba.pdf', paginas, objetos: [], quitar: [], formulario: {}, ...mas });

export const abrir = (b: Uint8Array) => mupdf.Document.openDocument(b, 'application/pdf').asPDF()!;
export const textos = (b: Uint8Array) => { const d = abrir(b); return Array.from({ length: d.countPages() }, (_, i) => d.loadPage(i).toStructuredText().asText().replace(/\s+/g, ' ').trim()); };
/** Valor (de 0 a 255) que más se repite en cada imagen guardada dentro del archivo: identifica las fotos lisas de prueba. */
export function fotos(b: Uint8Array): number[] {
  const d = abrir(b), r: number[] = [];
  for (let i = 1; i < d.countObjects(); i++) {
    const o = d.newIndirect(i); if (!o.isStream() || o.get('Subtype').toString() !== '/Image') continue;
    const n = new Array(256).fill(0); o.readStream().asUint8Array().forEach(v => n[v]++); r.push(n.indexOf(Math.max(...n)));
  }
  return r.sort((x, y) => x - y);
}
/** Gris (0 a 255) que se ve en un punto de la página. */
export function gris(b: Uint8Array, pagina: number, x: number, y: number) {
  const px = abrir(b).loadPage(pagina).toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceGray, false, true); return px.getPixels()[y * px.getStride() + x];
}

/** Escribe un PDF a partir de sus objetos (1 = catálogo). */
export function pdf(objs: (string | Buffer)[]): Uint8Array {
  let out = Buffer.from('%PDF-1.6\n'); const pos: number[] = [];
  objs.forEach((o, i) => { pos.push(out.length); out = Buffer.concat([out, Buffer.from(`${i + 1} 0 obj\n`), Buffer.from(o as any), Buffer.from('\nendobj\n')]); });
  const x = out.length;
  return new Uint8Array(Buffer.concat([out, Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(v => `${String(v).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`)]));
}
export const flujo = (dic: string, datos: string | Buffer) => { const b = Buffer.from(datos as any); return Buffer.concat([Buffer.from(`<<${dic}/Length ${b.length}>>\nstream\n`), b, Buffer.from('\nendstream')]); };
export const foto = (valor: number) => flujo('/Type/XObject/Subtype/Image/Width 60/Height 40/ColorSpace/DeviceRGB/BitsPerComponent 8', Buffer.alloc(7200, valor));

/** Dos páginas con una sola lista de recursos (como FPDF o jsPDF). Foto 200 solo en la primera; foto 90 en la segunda (y en ambas, si se pide). */
export const compartido = (extra1 = '', recursos = '', mas: (string | Buffer)[] = []) => pdf([
  '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>',
  '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources 7 0 R/Contents 4 0 R>>',
  flujo('', `BT /F1 12 Tf 60 780 Td (Primera con foto) Tj ET\nq 200 0 0 120 60 600 cm /I1 Do Q ${extra1}`),
  '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources 7 0 R/Contents 6 0 R>>',
  flujo('', 'BT /F1 12 Tf 60 780 Td (Segunda) Tj ET\nq 200 0 0 120 60 300 cm /I2 Do Q'),
  `<</Font<</F1 8 0 R>>/XObject<</I1 9 0 R/I2 10 0 R${recursos}>>>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', foto(200), foto(90), ...mas]);
