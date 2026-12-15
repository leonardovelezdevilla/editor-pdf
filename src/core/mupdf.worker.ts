/// <reference lib="webworker" />
/* Motor avanzado (MuPDF en WebAssembly) en un Web Worker: borrado real de texto e imágenes,
   vista previa exacta, extracción de imágenes originales, compresión y contraseñas. */
import type * as M from 'mupdf';

// Carga dinámica: si un filtro bloquea el WASM, el worker avisa del fallo en vez de romperse.
let mupdf: typeof M;
self.addEventListener('unhandledrejection', e => e.preventDefault());

export interface Zona { x: number; y: number; w: number; h: number; que: 'texto' | 'imagen' | 'todo' }
export interface ImagenOriginal { x: number; y: number; w: number; h: number; png: Uint8Array; ancho: number; alto: number }

const fuentes = new Map<string, Uint8Array>();

function abrir(id: string, clave?: string): M.PDFDocument {
  const bytes = fuentes.get(id); if (!bytes) throw new Error('Archivo no cargado en el motor');
  const doc = mupdf.Document.openDocument(bytes, 'application/pdf');
  if (doc.needsPassword() && !doc.authenticatePassword(clave ?? '')) throw new Error('Contraseña incorrecta');
  const pdf = doc.asPDF(); if (!pdf) throw new Error('No es un PDF');
  return pdf;
}

function redactar(pagina: M.PDFPage, zonas: Zona[]) {
  const pasos: [Zona['que'], boolean, number, number, number][] = [
    ['texto', false, mupdf.PDFPage.REDACT_IMAGE_NONE, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_REMOVE],
    ['imagen', false, mupdf.PDFPage.REDACT_IMAGE_REMOVE, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_NONE],
    ['todo', true, mupdf.PDFPage.REDACT_IMAGE_PIXELS, mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_COVERED, mupdf.PDFPage.REDACT_TEXT_REMOVE]
  ];
  for (const [que, negro, img, lin, txt] of pasos) {
    const zs = zonas.filter(z => z.que === que); if (!zs.length) continue;
    for (const z of zs) { const a = pagina.createAnnotation('Redact'); a.setRect([z.x, z.y, z.x + z.w, z.y + z.h]); a.update(); }
    pagina.applyRedactions(negro, img, lin, txt);
  }
}

type Pedido =
  | { op: 'cargar'; id: string; bytes: Uint8Array }
  | { op: 'imagenes'; id: string; indice: number }
  | { op: 'previa'; id: string; indice: number; zonas: Zona[]; escala: number }
  | { op: 'redactar'; id: string; zonas: Record<number, Zona[]> }
  | { op: 'comprimir'; bytes: Uint8Array }
  | { op: 'cifrar'; bytes: Uint8Array; usuario: string; propietario: string }
  | { op: 'descifrar'; bytes: Uint8Array; clave: string };

function atender(p: Pedido): unknown {
  switch (p.op) {
    case 'cargar': fuentes.set(p.id, p.bytes); return true;
    case 'imagenes': {
      const doc = abrir(p.id); const pag = doc.loadPage(p.indice);
      const res: ImagenOriginal[] = [];
      pag.toStructuredText('preserve-images').walk({
        onImageBlock(b, _m, img) {
          const w = b[2] - b[0], h = b[3] - b[1];
          if (w < 8 || h < 8) return;
          try { const px = img.toPixmap(); res.push({ x: b[0], y: b[1], w, h, png: px.asPNG(), ancho: img.getWidth(), alto: img.getHeight() }); px.destroy(); } catch { /* imagen no decodificable */ }
        }
      });
      pag.destroy(); doc.destroy();
      return res;
    }
    case 'previa': {
      const doc = abrir(p.id); const pag = doc.loadPage(p.indice);
      redactar(pag, p.zonas);
      const px = pag.toPixmap(mupdf.Matrix.scale(p.escala, p.escala), mupdf.ColorSpace.DeviceRGB, false, true);
      const png = px.asPNG(); px.destroy(); pag.destroy(); doc.destroy();
      return png;
    }
    case 'redactar': {
      const doc = abrir(p.id);
      for (const [i, zs] of Object.entries(p.zonas)) { const pag = doc.loadPage(+i); redactar(pag, zs); pag.destroy(); }
      const out = doc.saveToBuffer('garbage=compact,compress=yes').asUint8Array().slice(); doc.destroy();
      return out;
    }
    case 'comprimir': {
      const doc = mupdf.Document.openDocument(p.bytes, 'application/pdf').asPDF()!;
      const out = doc.saveToBuffer('garbage=deduplicate,compress=yes,compress-images=yes,compress-fonts=yes,clean=yes,sanitize=yes').asUint8Array().slice(); doc.destroy();
      return out;
    }
    case 'cifrar': {
      const doc = mupdf.Document.openDocument(p.bytes, 'application/pdf').asPDF()!;
      const op = `encrypt=aes-256,user-password=${p.usuario},owner-password=${p.propietario || p.usuario},permissions=-1,garbage=compact,compress=yes`;
      const out = doc.saveToBuffer(op).asUint8Array().slice(); doc.destroy();
      return out;
    }
    case 'descifrar': {
      const d = mupdf.Document.openDocument(p.bytes, 'application/pdf');
      if (d.needsPassword() && !d.authenticatePassword(p.clave)) throw new Error('Contraseña incorrecta');
      const out = d.asPDF()!.saveToBuffer('encrypt=none,garbage=compact').asUint8Array().slice(); d.destroy();
      return out;
    }
  }
}

self.onmessage = (e: MessageEvent<{ n: number; p: Pedido }>) => {
  const { n, p } = e.data;
  try {
    const r = atender(p);
    const transfer = r instanceof Uint8Array ? [r.buffer] : Array.isArray(r) ? r.map((x: any) => x.png?.buffer).filter(Boolean) : [];
    (self as unknown as Worker).postMessage({ n, ok: true, r }, transfer as Transferable[]);
  } catch (err: any) {
    (self as unknown as Worker).postMessage({ n, ok: false, error: String(err?.message ?? err) });
  }
};
import('mupdf').then(m => { mupdf = m; (self as unknown as Worker).postMessage({ listo: true }); }, () => (self as unknown as Worker).postMessage({ fallo: true }));
