/* Reconocimiento de texto (OCR) en páginas escaneadas, con Tesseract en el propio navegador.
   El texto reconocido se escribe invisible sobre la imagen: la página se ve igual, pero se puede buscar, copiar, resaltar y corregir. */
import { PDFDocument, PDFName, StandardFonts, PDFOperator, PDFNumber, PDFHexString } from 'pdf-lib';
import type { Worker } from 'tesseract.js';
import type { Documento, Pagina } from './tipos';
import { abrirPdf, archivo, paginaPdf, renderizar } from './pdf';
import { recurso } from './recursos';
import { aislar } from './ensamblar';
import { claveCampo } from './exportar';
import { EN_CLAUDE, traerRecurso } from './entorno';

const BASE = new URL('./ocr', document.baseURI).href;
/* Mismo almacén y clave que usa Tesseract.js (idb-keyval). */
const dejarIdioma = (bytes: Uint8Array) => new Promise<void>((ok, mal) => {
  const r = indexedDB.open('keyval-store'); r.onupgradeneeded = () => r.result.createObjectStore('keyval'); r.onerror = () => mal(r.error);
  r.onsuccess = () => { const t = r.result.transaction('keyval', 'readwrite'); t.objectStore('keyval').put(bytes, './spa.traineddata'); t.oncomplete = () => { r.result.close(); ok(); }; t.onerror = t.onabort = () => mal(t.error); };
});
export class Cancelado extends Error {}
export interface Avance { hechas: number; total: number; parte: number; preparando: boolean }

/** Páginas que no tienen texto propio (escaneos y fotos). */
export async function paginasSinTexto(paginas: Pagina[]): Promise<Pagina[]> {
  const r: Pagina[] = [];
  for (const p of paginas) {
    if (p.origen.tipo === 'imagen') r.push(p);
    else if (p.origen.tipo === 'pdf') try {
      const pg = await paginaPdf(p.origen.archivo, p.origen.indice), t = (await pg.getTextContent()).items.map(i => ('str' in i ? i.str : '')).join('').replace(/\s/g, '');
      if (t.length < 8 && (await pg.getOperatorList()).fnArray.length > 0) r.push(p);
    } catch { /* ilegible */ }
  }
  return r;
}

interface Palabra { t: string; x: number; y: number; ancho: number; tam: number; cos: number; sin: number } // en unidades de la página del PDF

/** Devuelve el documento con las páginas reconocidas (apuntan a archivos nuevos: deshacer vuelve a los de antes). */
export async function reconocer(d: Documento, cuales: Pagina[], avance: (a: Avance) => void, señal: AbortSignal): Promise<{ doc: Documento; palabras: number }> {
  let hechas = 0; const avisar = (parte: number, preparando = false) => avance({ hechas, total: cuales.length, parte, preparando });
  const parar = () => { if (señal.aborted) throw new Cancelado(); };
  avisar(0, true);
  let worker: Worker | null = null; const matar = () => { worker?.terminate(); }; señal.addEventListener('abort', matar);
  const nuevosTemporales: string[] = [];
  try {
    // Las fotos pasan primero a ser páginas de PDF.
    const origen = new Map<string, { archivo: string; indice: number }>(), fotos = cuales.filter(p => p.origen.tipo === 'imagen');
    if (fotos.length) {
      const f = await PDFDocument.create();
      for (const p of fotos) { const r = recurso((p.origen as { recurso: string }).recurso)!, im = r.mime === 'image/jpeg' ? await f.embedJpg(r.bytes) : await f.embedPng(r.bytes); f.addPage([p.ancho, p.alto]).drawImage(im, { x: 0, y: 0, width: p.ancho, height: p.alto }); }
      const { archivo: a } = await abrirPdf(await f.save(), 'fotos.pdf'); nuevosTemporales.push(a.id);
      fotos.forEach((p, i) => origen.set(p.id, { archivo: a.id, indice: i }));
    }
    for (const p of cuales) if (p.origen.tipo === 'pdf') origen.set(p.id, p.origen);

    const { createWorker } = await import('tesseract.js');
    // En claude.ai el idioma viaja empaquetado: se deja en el almacén local donde Tesseract lo busca antes de pedirlo por red.
    if (EN_CLAUDE) await dejarIdioma(await traerRecurso(`${BASE}/spa.traineddata.gz`)); parar();
    let fallo: (e: unknown) => void = () => {}; const roto = new Promise<never>((_, mal) => { fallo = mal; }); roto.catch(() => {}); // Tesseract no rechaza su promesa si falla al arrancar
    const creado = createWorker('spa', 1, {
      langPath: BASE,
      workerPath: `${BASE}/worker.min.js`, corePath: BASE, workerBlobURL: false, cacheMethod: EN_CLAUDE ? 'readOnly' : 'none',
      logger: m => { if (m.status === 'recognizing text') avisar(m.progress); }, errorHandler: e => fallo(e)
    });
    worker = await Promise.race([creado, roto, new Promise<never>((_, mal) => señal.addEventListener('abort', () => mal(new Cancelado())))]); parar();

    const leidas = new Map<string, Map<number, Palabra[]>>(); let total = 0;
    for (const p of cuales) {
      const o = origen.get(p.id)!, del = leidas.get(o.archivo) ?? leidas.set(o.archivo, new Map()).get(o.archivo)!; avisar(0);
      if (!del.has(o.indice)) {
        const pg = await paginaPdf(o.archivo, o.indice), rotation = (pg.rotate + p.giro) % 360; // tal como la ve la persona, para leerla derecha
        const v1 = pg.getViewport({ scale: 1, rotation }), scale = Math.min(300 / 72, 3800 / Math.max(v1.width, v1.height)), v = pg.getViewport({ scale, rotation });
        const c = document.createElement('canvas'); await renderizar(pg, c, scale, false, rotation).promise; parar();
        const { data } = await Promise.race([worker.recognize(c, {}, { blocks: true, text: false }), new Promise<never>((_, mal) => señal.addEventListener('abort', () => mal(new Cancelado())))]);
        c.width = c.height = 0;
        const ps: Palabra[] = [], pt = (x: number, y: number) => v.convertToPdfPoint(x, y) as [number, number];
        const [ax, ay] = pt(0, 0), [bx, by] = pt(100, 0), k = Math.hypot(bx - ax, by - ay) / 100, cos = (bx - ax) / k / 100, sin = (by - ay) / k / 100;
        for (const b of data.blocks ?? []) for (const par of b.paragraphs) {
          const lineas = par.lines.map(l => ({ ...l, words: l.words.filter(w => w.confidence > 25 && w.text.trim()) })).filter(l => l.words.length);
          const tams = lineas.map(l => l.rowAttributes.rowHeight / 0.84).sort((a, b) => a - b), tam = Math.round(tams[tams.length >> 1] * k * 2) / 2; // igual en todo el párrafo
          for (const l of lineas) {
            const base = (l.baseline.y0 + l.baseline.y1) / 2;
            l.words.forEach((w, i) => { const sig = l.words[i + 1], [x, y] = pt(w.bbox.x0, base); ps.push({ t: w.text + (sig ? ' ' : ''), x, y, ancho: ((sig ? sig.bbox.x0 : w.bbox.x1) - w.bbox.x0) * k, tam: Math.max(3, tam), cos, sin }); });
          }
        }
        del.set(o.indice, ps); total += ps.length;
      }
      hechas++; avisar(0); parar();
    }
    if (!total) return { doc: d, palabras: 0 };

    // Se escribe el texto y cada archivo cambiado se abre como uno nuevo.
    const cambio = new Map<string, string>();
    for (const [id, paginas] of leidas) {
      if (![...paginas.values()].some(p => p.length)) continue;
      const a = archivo(id), pdf = await PDFDocument.load(a.bytes, { ignoreEncryption: true, updateMetadata: false }), fuente = await pdf.embedFont(StandardFonts.Helvetica);
      for (const [indice, ps] of paginas) {
        if (!ps.length) continue; const pg = pdf.getPage(indice); aislar(pg);
        const nombre = pg.node.newFontDictionary('OCR', fuente.ref), n = (x: number) => PDFNumber.of(Math.round(x * 1000) / 1000), op = (s: string, ...a: any[]) => PDFOperator.of(s as any, a), ops: PDFOperator[] = [op('q'), op('BT'), op('Tr', n(3))];
        for (const w of ps) {
          let s = w.t, cod: PDFHexString | null = null;
          try { cod = fuente.encodeText(s); } catch { s = [...s].filter(ch => { try { fuente.encodeText(ch); return true; } catch { return false; } }).join(''); if (s.trim()) cod = fuente.encodeText(s); }
          if (!cod) continue;
          const tz = Math.min(400, Math.max(20, 100 * w.ancho / fuente.widthOfTextAtSize(s, w.tam)));
          ops.push(op('Tf', PDFName.of(nombre.asString().slice(1)), n(w.tam)), op('Tz', n(tz)), op('Tm', n(w.cos), n(w.sin), n(-w.sin), n(w.cos), n(w.x), n(w.y)), op('Tj', cod));
        }
        pg.pushOperators(...ops, op('ET'), op('Q'));
      }
      const { archivo: b } = await abrirPdf(await pdf.save({ updateFieldAppearances: false }), a.nombre); b.confidencial = a.confidencial; cambio.set(id, b.id);
    }
    parar();
    const paginas = d.paginas.map(p => {
      const o = origen.get(p.id) ?? (p.origen.tipo === 'pdf' ? p.origen : null), nuevo = o && cambio.get(o.archivo); if (!o || !nuevo) return p;
      return { ...p, origen: { tipo: 'pdf' as const, archivo: nuevo, indice: o.indice } };
    });
    const formulario = Object.fromEntries(Object.entries(d.formulario).map(([k, v]) => { const i = k.indexOf('\u0001'), n = i > 0 ? cambio.get(k.slice(0, i)) : undefined; return [n ? claveCampo(n, k.slice(i + 1)) : k, v]; }));
    return { doc: { ...d, paginas, formulario }, palabras: total };
  } catch (e) { if (señal.aborted) throw new Cancelado(); throw e; }
  finally { señal.removeEventListener('abort', matar); (worker as Worker | null)?.terminate(); }
}
