/// <reference lib="webworker" />
/* Motor avanzado (MuPDF en WebAssembly) en un Web Worker: borrado real de texto e imágenes,
   vista previa exacta, extracción de imágenes originales, compresión y contraseñas. */
import type * as M from 'mupdf';
import { quitarImagen } from './quitar-imagen';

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

/* Imagen tal como se ve en la página: aplica su giro o espejo y su máscara de transparencia. */
function imagenVista(img: M.Image, m: M.Matrix, w: number, h: number): Uint8Array {
  const mascara = img.getMask();
  const recta = Math.abs(m[1]) < 0.01 && Math.abs(m[2]) < 0.01 && m[0] > 0 && m[3] > 0;
  if (recta && !mascara) { const px = img.toPixmap(); const png = px.asPNG(); px.destroy(); return png; }
  const densidad = Math.max(img.getWidth() / Math.hypot(m[0], m[1]), img.getHeight() / Math.hypot(m[2], m[3]));
  const k = Math.min(densidad, 4000 / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const x = Math.min(0, m[0]) + Math.min(0, m[2]) + m[4], y = Math.min(0, m[1]) + Math.min(0, m[3]) + m[5];
  const ctm: M.Matrix = [m[0] * W / w, m[1] * H / h, m[2] * W / w, m[3] * H / h, (m[4] - x) * W / w, (m[5] - y) * H / h];
  const px = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, W, H], true); px.clear();
  const dev = new mupdf.DrawDevice(mupdf.Matrix.identity, px);
  if (mascara) dev.clipImageMask(mascara, ctm);
  if (img.getImageMask()) dev.fillImageMask(img, ctm, mupdf.ColorSpace.DeviceGray, [0], 1); else dev.fillImage(img, ctm, 1);
  if (mascara) dev.popClip();
  dev.close(); dev.destroy();
  const png = px.asPNG(); px.destroy(); return png;
}

function redactar(doc: M.PDFDocument, pagina: M.PDFPage, zonas: Zona[]) {
  // Cambiar un texto no debe quitar el enlace que tiene encima.
  const escritas = pagina.getObject().get('Annots'); if (escritas.isArray()) for (let i = 0; i < escritas.length; i++) if (!escritas.get(i).isIndirect() && escritas.get(i).isDictionary()) escritas.put(i, doc.addObject(escritas.get(i)));
  const anots = () => { const a = pagina.getObject().get('Annots'), r: number[] = []; if (a.isArray()) for (let i = 0; i < a.length; i++) if (a.get(i).isIndirect()) r.push(a.get(i).asIndirect()); return r; };
  const sensible = zonas.some(z => z.que === 'todo'), enlaces = sensible ? [] : anots().filter(n => doc.newIndirect(n).get('Subtype').toString() === '/Link');
  redactarZonas(doc, pagina, zonas);
  const quedan = new Set(anots()), faltan = enlaces.filter(n => !quedan.has(n)); if (!faltan.length) return;
  const o = pagina.getObject(); if (!o.get('Annots').isArray()) o.put('Annots', doc.newArray());
  faltan.forEach(n => o.get('Annots').push(doc.newIndirect(n)));
}
function redactarZonas(doc: M.PDFDocument, pagina: M.PDFPage, zonas: Zona[]) {
  // Imágenes: primero se quita exactamente la pedida (la zona viene con 0,5 pt de margen por lado).
  zonas = zonas.filter(z => {
    if (z.que !== 'imagen') return true;
    try { return !quitarImagen(doc, pagina, { x: z.x - 0.5, y: z.y - 0.5, w: z.w + 1, h: z.h + 1 }); } catch { return true; }
  });
  const pasos: [Zona['que'], boolean, number, number, number][] = [
    ['texto', false, mupdf.PDFPage.REDACT_IMAGE_NONE, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_REMOVE],
    // Si no se pudo aislar (imagen dentro de un grupo), se borran solo sus píxeles para no llevarse un fondo.
    ['imagen', false, mupdf.PDFPage.REDACT_IMAGE_PIXELS, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_NONE],
    ['todo', true, mupdf.PDFPage.REDACT_IMAGE_PIXELS, mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_COVERED, mupdf.PDFPage.REDACT_TEXT_REMOVE]
  ];
  for (const [que, negro, img, lin, txt] of pasos) {
    const zs = zonas.filter(z => z.que === que); if (!zs.length) continue;
    for (const z of zs) { const a = pagina.createAnnotation('Redact'); a.setRect([z.x, z.y, z.x + z.w, z.y + z.h]); a.update(); }
    pagina.applyRedactions(negro, img, lin, txt);
  }
}

/* Lo que se lee dentro de las zonas, antes de borrarlo: frases y números largos, para buscarlos donde el PDF los repite. */
const llano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
function textoEnZonas(pagina: M.PDFPage, zonas: Zona[]): string[] {
  const r = new Set<string>(); let l = ''; const soltar = () => { const t = llano(l); l = ''; if (t.length >= 4) r.add(t); for (const n of t.match(/[\w.-]*\d[\w.-]*/g) ?? []) if (n.replace(/\D/g, '').length >= 5) r.add(n.replace(/[.-]+$/, '')); };
  try {
    pagina.toStructuredText('preserve-whitespace').walk({
      onChar(c, _o, _f, _t, q) { const x = (q[0] + q[2] + q[4] + q[6]) / 4, y = (q[1] + q[3] + q[5] + q[7]) / 4; if (zonas.some(z => x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h)) l += c; else if (l) soltar(); },
      endLine: soltar
    });
  } catch { /* página sin texto legible */ }
  return [...r];
}
/* El índice y las propiedades del documento suelen repetir títulos y nombres. */
function limpiarRepetidos(doc: M.PDFDocument, dichos: string[]) {
  if (!dichos.length) return; const repite = (t: string) => { const x = llano(t); return dichos.some(d => x.includes(d)); };
  const raiz = doc.getTrailer().get('Root'), info = doc.getTrailer().get('Info'), visto = new Set<number>();
  const rama = (o: M.PDFObject) => { for (let n = o; n.isDictionary() && !(n.isIndirect() && visto.has(n.asIndirect())); n = n.get('Next')) { if (n.isIndirect()) visto.add(n.asIndirect()); const t = n.get('Title'); if (t.isString() && repite(t.asString())) n.put('Title', doc.newString('(borrado)')); rama(n.get('First')); } };
  try { rama(raiz.get('Outlines').get('First')); } catch { /* índice mal formado */ }
  if (info.isDictionary()) { const ks: string[] = []; info.forEach((v, k) => { if (v.isString() && repite(v.asString())) ks.push(String(k)); }); ks.forEach(k => info.delete(k)); }
  const xmp = raiz.get('Metadata'); if (xmp.isStream()) { const t = new TextDecoder().decode(xmp.readStream().asUint8Array()).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)); if (repite(t) || repite(t.replace(/<[^>]*>/g, ' '))) raiz.delete('Metadata'); }
}

/* Borra todo lo que toca las zonas: campos (con su valor), comentarios, texto, píxeles y textos alternativos. */
function borrarSensible(doc: M.PDFDocument, pagina: M.PDFPage, zonas: Zona[]) {
  const toca = (b: M.Rect) => zonas.some(z => b[0] < z.x + z.w && b[2] > z.x && b[1] < z.y + z.h && b[3] > z.y);
  const dichos = textoEnZonas(pagina, zonas);
  for (const w of [...pagina.getWidgets()]) { // copia: al borrar, la lista original se acorta y se saltaría uno de cada dos
    if (!toca(w.getBounds())) continue;
    let c = w.getObject();
    for (let n = 0; n < 8 && c.isDictionary(); n++) { const padre = c.get('Parent'); for (const k of ['V', 'DV', 'RV', 'AP', 'MK', 'TU', 'Opt', 'I']) c.delete(k); if (!c.get('T').isNull() || !padre.isDictionary()) break; c = padre; }
    pagina.deleteAnnotation(w);
  }
  // Comentarios: los que tocan la zona y, con ellos, sus respuestas (que conservarían dentro el comentario borrado).
  const notas = [...pagina.getAnnotations()].filter(a => a.getType() !== 'Redact'), num = (o: M.PDFObject) => (o.isIndirect() ? o.asIndirect() : -1);
  const fuera = new Set(notas.filter(a => toca(a.getBounds())));
  for (let antes = -1; antes !== fuera.size;) { antes = fuera.size; const ns = new Set([...fuera].map(a => num(a.getObject())).filter(n => n > 0)); for (const a of notas) if (!fuera.has(a) && ns.has(num(a.getObject().get('IRT')))) fuera.add(a); }
  for (const a of fuera) pagina.deleteAnnotation(a);
  redactar(doc, pagina, zonas);
  limpiarRepetidos(doc, dichos);
  const obj = pagina.getObject(); obj.delete('Thumb'); obj.delete('PieceInfo');
  // «ActualText» y «Alt» guardan el mismo texto junto al contenido.
  const quitarAlt = (d: M.PDFObject) => { if (d.isDictionary()) { d.delete('ActualText'); d.delete('Alt'); d.delete('E'); } };
  const cont = obj.get('Contents'), partes = cont.isArray() ? Array.from({ length: cont.length }, (_, i) => cont.get(i)) : [cont];
  // También dentro de los grupos (Form XObject), que pueden contener otros.
  const vistos = new Set<number>(), recursos = (r: M.PDFObject) => {
    if (!r.isDictionary()) return; const props = r.get('Properties'); if (props.isDictionary()) props.forEach(quitarAlt);
    const xs = r.get('XObject'); if (xs.isDictionary()) xs.forEach(x => { if (!x.isIndirect() || vistos.has(x.asIndirect()) || !x.isStream() || x.get('Subtype').toString() !== '/Form') return; vistos.add(x.asIndirect()); partes.push(x); recursos(x.get('Resources')); });
  };
  recursos(obj.getInheritable('Resources'));
  for (const s of partes) {
    if (!s.isStream()) continue;
    const b = s.readStream().asUint8Array(); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
    const u = t.replace(/\/(ActualText|Alt)\s*(<[0-9A-Fa-f\s]*>|\((?:\\[\s\S]|[^\\()])*\))/g, '');
    if (u !== t) s.writeStream(Uint8Array.from(u, ch => ch.charCodeAt(0)));
  }
}

/* Dibujos complejos (logotipos, letras hechas con curvas) que una zona cubre solo en parte: su trazo sigue en el archivo.
   Rayas, recuadros y fondos no revelan nada y no se cuentan. */
function dibujosEnParte(pagina: M.PDFPage, zonas: Zona[]) {
  let n = 0;
  const mirar = (path: M.Path, m: M.Matrix) => {
    let pasos = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const pt = (x: number, y: number) => { const X = x * m[0] + y * m[2] + m[4], Y = x * m[1] + y * m[3] + m[5]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); };
    path.walk({ moveTo(x, y) { pt(x, y); pasos++; }, lineTo(x, y) { pt(x, y); pasos++; }, curveTo(a, b, c, d, x, y) { pt(a, b); pt(c, d); pt(x, y); pasos += 2; } });
    if (pasos > 8 && zonas.some(z => x0 < z.x + z.w && x1 > z.x && y0 < z.y + z.h && y1 > z.y)) n++;
  };
  const dev = new mupdf.Device({ fillPath: (p, _r, m) => mirar(p, m), strokePath: (p, _s, m) => mirar(p, m) });
  try { pagina.run(dev, mupdf.Matrix.identity); } catch { /* página dañada */ }
  dev.close(); dev.destroy(); return n;
}

/* Baja la resolución de las fotos que superan la pedida (puntos por pulgada, según el tamaño al que se ven) y las pasa a JPEG.
   No toca máscaras, transparencias por color ni escaneos en blanco y negro, que ya son ligeros. */
function reducirImagenes(doc: M.PDFDocument, ppp: number) {
  const visto = new Map<string, [number, number]>(); // «ancho×alto» en píxeles → mayor tamaño al que se muestra, en puntos
  for (let i = 0; i < doc.countPages(); i++) {
    const pag = doc.loadPage(i);
    const dev = new mupdf.Device({ fillImage(img, m) {
      const k = `${img.getWidth()}x${img.getHeight()}`, v = visto.get(k) ?? [0, 0];
      visto.set(k, [Math.max(v[0], Math.hypot(m[0], m[1])), Math.max(v[1], Math.hypot(m[2], m[3]))]);
    } });
    try { pag.run(dev, mupdf.Matrix.identity); } catch { /* página dañada: sus fotos se quedan como están */ }
    dev.close(); dev.destroy(); pag.destroy();
  }
  for (let n = 1; n < doc.countObjects(); n++) {
    try {
      const o = doc.newIndirect(n);
      if (!o.isStream() || o.get('Subtype').toString() !== '/Image' || o.get('ImageMask').toString() === 'true' || o.get('Mask').isArray()) continue;
      if (o.get('SMaskInData').isNumber() && o.get('SMaskInData').asNumber()) continue; // JPEG 2000 con la transparencia dentro
      if (o.get('BitsPerComponent').isNumber() && o.get('BitsPerComponent').asNumber() === 1) continue;
      const filtro = o.get('Filter').toString(); if (/CCITT|JBIG2/.test(filtro)) continue;
      const W = o.get('Width').asNumber(), H = o.get('Height').asNumber(), v = visto.get(`${W}x${H}`); if (!v) continue;
      const k = Math.min(1, Math.max(v[0] / 72 * ppp / W, v[1] / 72 * ppp / H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
      const img = doc.loadImage(o), gris = !!img.getColorSpace()?.isGray();
      const px = new mupdf.Pixmap(gris ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false); px.clear(255);
      const dev = new mupdf.DrawDevice(mupdf.Matrix.identity, px); dev.fillImage(img, [w, 0, 0, h, 0, 0], 1); dev.close(); dev.destroy();
      const jpg = px.asJPEG(ppp > 120 ? 75 : 65, false); px.destroy(); img.destroy();
      if (jpg.length > o.readRawStream().getLength() * 0.9) continue; // sin ganancia clara: se deja la original
      o.put('Width', w); o.put('Height', h); o.put('BitsPerComponent', 8); o.put('ColorSpace', doc.newName(gris ? 'DeviceGray' : 'DeviceRGB'));
      for (const k of ['DecodeParms', 'Decode', 'Intent']) o.delete(k);
      o.writeRawStream(jpg); o.put('Filter', doc.newName('DCTDecode'));
    } catch { /* imagen que no se puede leer: se deja como está */ }
  }
}

type Pedido =
  | { op: 'cargar'; id: string; bytes: Uint8Array }
  | { op: 'imagenes'; id: string; indice: number }
  | { op: 'previa'; id: string; indice: number; zonas: Zona[]; escala: number }
  | { op: 'redactar'; id: string; zonas: Record<number, Zona[]> }
  | { op: 'borrar'; bytes: Uint8Array; zonas: Record<number, Zona[]> }
  | { op: 'comprimir'; bytes: Uint8Array; ppp: number }
  | { op: 'aplanar'; bytes: Uint8Array; anotaciones: boolean; campos: boolean }
  | { op: 'cifrar'; bytes: Uint8Array; usuario: string; propietario: string }
  | { op: 'descifrar'; bytes: Uint8Array; clave: string };

function atender(p: Pedido): unknown {
  switch (p.op) {
    case 'cargar': fuentes.set(p.id, p.bytes); return true;
    case 'imagenes': {
      const doc = abrir(p.id); const pag = doc.loadPage(p.indice);
      const res: ImagenOriginal[] = [];
      pag.toStructuredText('preserve-images').walk({
        onImageBlock(b, m, img) {
          const w = b[2] - b[0], h = b[3] - b[1];
          if (w < 8 || h < 8) return;
          try { res.push({ x: b[0], y: b[1], w, h, png: imagenVista(img, m, w, h), ancho: img.getWidth(), alto: img.getHeight() }); } catch { /* imagen no decodificable */ }
        }
      });
      pag.destroy(); doc.destroy();
      return res;
    }
    case 'previa': {
      const doc = abrir(p.id); const pag = doc.loadPage(p.indice);
      redactar(doc, pag, p.zonas);
      const px = pag.toPixmap(mupdf.Matrix.scale(p.escala, p.escala), mupdf.ColorSpace.DeviceRGB, false, true);
      const png = px.asPNG(); px.destroy(); pag.destroy(); doc.destroy();
      return png;
    }
    case 'redactar': {
      const doc = abrir(p.id);
      for (const [i, zs] of Object.entries(p.zonas)) { const pag = doc.loadPage(+i); redactar(doc, pag, zs); pag.destroy(); }
      const out = doc.saveToBuffer('garbage=compact,compress=yes').asUint8Array().slice(); doc.destroy();
      return out;
    }
    case 'borrar': {
      const doc = mupdf.Document.openDocument(p.bytes, 'application/pdf').asPDF()!;
      let parciales = 0;
      for (const [i, zs] of Object.entries(p.zonas)) { const pag = doc.loadPage(+i) as M.PDFPage; borrarSensible(doc, pag, zs); parciales += dibujosEnParte(pag, zs); pag.destroy(); }
      const raiz = doc.getTrailer().get('Root'); raiz.delete('StructTreeRoot'); raiz.delete('MarkInfo'); // la estructura de accesibilidad repite el texto
      const out = doc.saveToBuffer('garbage=compact,compress=yes').asUint8Array().slice(); doc.destroy();
      return { bytes: out, parciales };
    }
    case 'comprimir': {
      const doc = mupdf.Document.openDocument(p.bytes, 'application/pdf').asPDF()!;
      if (p.ppp) reducirImagenes(doc, p.ppp);
      const out = doc.saveToBuffer('garbage=deduplicate,compress=yes,compress-images=yes,compress-fonts=yes,clean=yes,sanitize=yes').asUint8Array().slice(); doc.destroy();
      return out;
    }
    case 'aplanar': {
      const doc = mupdf.Document.openDocument(p.bytes, 'application/pdf').asPDF()!;
      doc.bake(p.anotaciones, p.campos);
      const out = doc.saveToBuffer('garbage=compact,compress=yes').asUint8Array().slice(); doc.destroy();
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
