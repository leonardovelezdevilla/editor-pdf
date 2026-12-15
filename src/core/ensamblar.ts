/* Arma las páginas del resultado sobre el PDF original, para no perder su índice, enlaces ni formulario.
   Lo que se quita se borra de verdad: ni la página ni lo que solo ella usaba quedan dentro del archivo. */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFObject, PDFPage, PDFRawStream, PDFRef, PDFStream, PDFString, decodePDFRawStream, popGraphicsState } from 'pdf-lib';

const N = (s: string) => PDFName.of(s);
const HEREDABLES = ['Resources', 'MediaBox', 'CropBox', 'Rotate'];

/** Deja en `pdf` solo las páginas pedidas y en ese orden. Las que se quitan dejan de existir en el archivo. */
export function reordenar(pdf: PDFDocument, indices: number[]): PDFPage[] {
  const todas = pdf.getPages();
  if (indices.length === todas.length && indices.every((v, i) => v === i)) return todas;
  const quedan = new Set(indices), fuera = todas.filter((_, i) => !quedan.has(i));
  if (fuera.length) quitarReferencias(pdf, fuera);
  // Al cambiar de rama en el árbol, la página perdería lo que hereda de ella.
  for (const p of todas) for (const k of HEREDABLES) { const v = p.node.getInheritableAttribute(N(k)); if (v && !p.node.get(N(k))) p.node.set(N(k), v); }
  for (let i = todas.length - 1; i >= 0; i--) pdf.removePage(i);
  pdf.catalog.delete(N('PageLabels'));
  const orden = indices.map(i => pdf.addPage(todas[i]));
  for (const p of fuera) for (const k of p.node.keys()) if (k !== N('Type')) p.node.delete(k); // si algo aún la nombra, encuentra una página vacía
  if (fuera.length) limpiarHuerfanos(pdf);
  return orden;
}

/** Resuelve un destino (directo o con nombre) a su lista [página, vista…]. */
function destinos(pdf: PDFDocument) {
  const ctx = pdf.context, nombrados = new Map<string, PDFObject | undefined>();
  const texto = (o: PDFObject | undefined) => (o instanceof PDFString || o instanceof PDFHexString || o instanceof PDFName ? o.decodeText() : null);
  pdf.catalog.lookupMaybe(N('Dests'), PDFDict)?.entries().forEach(([k, v]) => nombrados.set(k.decodeText(), v));
  const vistos = new Set<PDFDict>();
  const recorrer = (n: PDFDict | undefined) => {
    if (!n || vistos.has(n)) return; vistos.add(n);
    const pares = n.lookupMaybe(N('Names'), PDFArray);
    for (let i = 0; pares && i + 1 < pares.size(); i += 2) { const k = texto(pares.lookup(i)); if (k !== null) nombrados.set(k, pares.get(i + 1)); }
    const hijos = n.lookupMaybe(N('Kids'), PDFArray); for (let i = 0; hijos && i < hijos.size(); i++) recorrer(hijos.lookupMaybe(i, PDFDict));
  };
  recorrer(pdf.catalog.lookupMaybe(N('Names'), PDFDict)?.lookupMaybe(N('Dests'), PDFDict));
  return (o: PDFObject | undefined): PDFArray | null => {
    let d = o && ctx.lookup(o); const k = texto(d);
    if (k !== null) { const v = nombrados.get(k); d = v && ctx.lookup(v); }
    if (d instanceof PDFDict) d = d.lookup(N('D'));
    return d instanceof PDFArray ? d : null;
  };
}

function quitarReferencias(pdf: PDFDocument, fuera: PDFPage[]) {
  const ctx = pdf.context, refs = new Set<PDFRef>(fuera.map(p => p.ref));
  // Campos que solo estaban en esas páginas
  const widgets = new Set<PDFObject>(fuera.flatMap(p => p.node.Annots()?.asArray() ?? []));
  if (widgets.size && pdf.catalog.get(N('AcroForm'))) {
    const podar = (lista: PDFArray | undefined) => {
      if (!lista) return;
      for (let i = lista.size() - 1; i >= 0; i--) {
        const ref = lista.get(i), campo = ctx.lookupMaybe(ref, PDFDict); if (!campo) continue;
        const hijos = campo.lookupMaybe(N('Kids'), PDFArray);
        if (hijos) { podar(hijos); if (!hijos.size()) lista.remove(i); } else if (widgets.has(ref)) lista.remove(i);
      }
    };
    podar(pdf.catalog.lookupMaybe(N('AcroForm'), PDFDict)?.lookupMaybe(N('Fields'), PDFArray));
  }
  const destino = destinos(pdf);
  const vaFuera = (o: PDFObject | undefined) => { const d = destino(o); return !!d && d.size() > 0 && refs.has(d.get(0) as PDFRef); };
  const apuntaFuera = (x: PDFDict) => {
    if (x.get(N('Dest'))) return vaFuera(x.get(N('Dest')));
    const a = x.lookup(N('A')); return a instanceof PDFDict && a.get(N('S')) === N('GoTo') && vaFuera(a.get(N('D')));
  };
  // Enlaces hacia ellas
  for (const p of pdf.getPages()) {
    if (refs.has(p.ref)) continue; const an = p.node.Annots(); if (!an) continue;
    for (let i = an.size() - 1; i >= 0; i--) { const a = an.lookup(i); if (a instanceof PDFDict && a.get(N('Subtype')) === N('Link') && apuntaFuera(a)) an.remove(i); }
  }
  // Índice: se quitan sus entradas (si tienen subentradas vivas, quedan como título)
  const podarIndice = (padre: PDFDict, prof = 0): number => {
    const vivos: PDFRef[] = []; let total = 0; const vistosI = new Set<PDFObject>();
    for (let ref = padre.get(N('First')); ref instanceof PDFRef && !vistosI.has(ref); ) {
      vistosI.add(ref); const x = ctx.lookupMaybe(ref, PDFDict); if (!x) break;
      const sub = x.get(N('First')) && prof < 40 ? podarIndice(x, prof + 1) : 0, fueraX = apuntaFuera(x);
      if (!fueraX || sub) { if (fueraX) { x.delete(N('Dest')); x.delete(N('A')); } vivos.push(ref); total += 1 + sub; }
      ref = x.get(N('Next')) as PDFRef;
    }
    vivos.forEach((r, i) => {
      const x = ctx.lookup(r, PDFDict);
      if (i) x.set(N('Prev'), vivos[i - 1]); else x.delete(N('Prev'));
      if (i < vivos.length - 1) x.set(N('Next'), vivos[i + 1]); else x.delete(N('Next'));
    });
    if (vivos.length) {
      const cerrado = prof > 0 && (padre.lookup(N('Count')) as any)?.asNumber?.() < 0;
      padre.set(N('First'), vivos[0]); padre.set(N('Last'), vivos[vivos.length - 1]); padre.set(N('Count'), ctx.obj(cerrado ? -vivos.length : total));
    } else for (const k of ['First', 'Last', 'Count']) padre.delete(N(k));
    return vivos.length ? total : 0;
  };
  const indice = pdf.catalog.lookupMaybe(N('Outlines'), PDFDict);
  if (indice && !podarIndice(indice)) pdf.catalog.delete(N('Outlines'));
  if (vaFuera(pdf.catalog.get(N('OpenAction')))) pdf.catalog.delete(N('OpenAction'));
  // La estructura de accesibilidad puede repetir el texto de lo quitado.
  pdf.catalog.delete(N('StructTreeRoot')); pdf.catalog.delete(N('MarkInfo'));
}

/** Borra los objetos a los que ya no se llega desde el documento. */
function limpiarHuerfanos(pdf: PDFDocument) {
  const ctx = pdf.context, vivos = new Set<PDFRef>(), cola: (PDFObject | undefined)[] = [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt, ctx.trailerInfo.ID];
  while (cola.length) {
    const o = cola.pop(); if (!o) continue;
    if (o instanceof PDFRef) { if (!vivos.has(o)) { vivos.add(o); cola.push(ctx.lookup(o)); } }
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) cola.push(v);
    else if (o instanceof PDFArray) cola.push(...o.asArray());
    else if (o instanceof PDFStream) cola.push(o.dict);
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!vivos.has(ref)) ctx.delete(ref);
}

/* ---------- Copiar páginas de otro archivo ---------- */
/* copyPages sigue cualquier referencia: un enlace interno o el «/P» de una anotación meterían dentro del resultado
   copias completas de páginas que no se ven. Antes de copiar, los destinos pasan a ser números; después, vuelven a ser páginas. */
export async function copiarPaginas(out: PDFDocument, pdf: PDFDocument, indices: number[]): Promise<PDFPage[]> {
  const unicos = [...new Set(indices)].sort((a, b) => a - b), paginas = reordenar(pdf, unicos), ctx = pdf.context;
  const numero = new Map<PDFObject, number>(paginas.map((p, i) => [p.ref, i]));
  const ocultas = new Set((pdf.catalog.lookupMaybe(N('OCProperties'), PDFDict)?.lookupMaybe(N('D'), PDFDict)?.lookupMaybe(N('OFF'), PDFArray)?.asArray() ?? []));
  for (const r of ocultas) ctx.lookupMaybe(r, PDFDict)?.set(N('EPOculta'), ctx.obj(true));
  const destino = destinos(pdf);
  for (const p of paginas) {
    for (const k of ['B', 'AA', 'Thumb', 'StructParents']) p.node.delete(N(k));
    const an = p.node.Annots(); if (!an) continue;
    for (let i = an.size() - 1; i >= 0; i--) {
      const a = an.lookup(i); if (!(a instanceof PDFDict)) continue;
      a.delete(N('P')); a.delete(N('StructParent')); a.delete(N('AA'));
      if (a.get(N('Subtype')) !== N('Link')) continue;
      const acc = a.lookup(N('A')), interno = a.get(N('Dest')) ?? (acc instanceof PDFDict && acc.get(N('S')) === N('GoTo') ? acc.get(N('D')) : undefined);
      if (!interno) continue;
      const d = destino(interno), n = d && numero.get(d.get(0));
      if (d && n !== undefined && n !== null) { a.delete(N('A')); a.set(N('Dest'), ctx.obj([n, ...d.asArray().slice(1)] as any)); } else an.remove(i);
    }
  }
  const copias = await out.copyPages(pdf, indices.map(i => unicos.indexOf(i)));
  copias.forEach(p => {
    const an = p.node.Annots(); if (!an) return;
    for (let i = 0; i < an.size(); i++) {
      const a = an.lookup(i); if (!(a instanceof PDFDict) || a.get(N('Subtype')) !== N('Link')) continue;
      const d = a.lookupMaybe(N('Dest'), PDFArray), n = (d?.lookup(0) as any)?.asNumber?.();
      if (d && n !== undefined) d.set(0, copias[indices.indexOf(unicos[n])].ref);
    }
  });
  if (pdf.catalog.get(N('OCProperties'))) sumarCapas(out);
  return copias;
}
/* Las capas de las páginas copiadas se registran en el resultado: si no, lo que estaba oculto pasaría a verse. */
function sumarCapas(out: PDFDocument) {
  const ctx = out.context;
  let oc = out.catalog.lookupMaybe(N('OCProperties'), PDFDict);
  if (!oc) { oc = ctx.obj({ OCGs: [], D: {} }) as PDFDict; out.catalog.set(N('OCProperties'), oc); }
  const lista = (d: PDFDict, k: string) => { let a = d.lookupMaybe(N(k), PDFArray); if (!a) { a = ctx.obj([]) as PDFArray; d.set(N(k), a); } return a; };
  let D = oc.lookupMaybe(N('D'), PDFDict); if (!D) { D = ctx.obj({}) as PDFDict; oc.set(N('D'), D); }
  const ocgs = lista(oc, 'OCGs'), ya = new Set(ocgs.asArray());
  for (const [ref, o] of ctx.enumerateIndirectObjects()) {
    if (!(o instanceof PDFDict) || o.get(N('Type')) !== N('OCG') || ya.has(ref)) continue;
    ocgs.push(ref); if (o.get(N('EPOculta'))) { o.delete(N('EPOculta')); lista(D, 'OFF').push(ref); }
  }
}

/** Antes de guardar: ninguna página que no se ve queda dentro del archivo. */
export function cerrarLimpio(pdf: PDFDocument) {
  const vistas = new Set<PDFRef>(pdf.getPages().map(p => p.ref));
  for (const [ref, o] of pdf.context.enumerateIndirectObjects())
    if (o instanceof PDFDict && o.get(N('Type')) === N('Page') && !vistas.has(ref)) for (const k of o.keys()) if (k !== N('Type')) o.delete(k);
  // Al fijar un formulario, pdf-lib borra los campos pero deja la página apuntando a ellos.
  for (const p of pdf.getPages()) { const a = p.node.Annots(); if (a) for (let i = a.size() - 1; i >= 0; i--) if (!pdf.context.lookup(a.get(i))) a.remove(i); }
  limpiarHuerfanos(pdf);
}

/* ---------- Contenido que deja el estado gráfico abierto ---------- */
/** q sin cerrar (positivo) o Q de más (negativo) en el contenido de una página. */
export function estadoAbierto(p: PDFPage): number {
  const c = p.node.Contents(); if (!c) return 0;
  const partes = c instanceof PDFArray ? c.asArray().map(r => p.node.context.lookup(r)) : [c];
  let t = '';
  for (const s of partes) {
    if (!(s instanceof PDFStream)) continue;
    const b = s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents();
    for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
    t += '\n';
  }
  let hondo = 0, sobra = 0, i = 0;
  while (i < t.length) {
    const ch = t[i];
    if (ch === '%') { while (i < t.length && t[i] !== '\n' && t[i] !== '\r') i++; continue; }
    if (ch === '(') { let n = 1; i++; while (i < t.length && n) { if (t[i] === '\\') i++; else if (t[i] === '(') n++; else if (t[i] === ')') n--; i++; } continue; }
    if (ch === '<' && t[i + 1] !== '<') { const f = t.indexOf('>', i); i = f < 0 ? t.length : f + 1; continue; }
    if (/[\s<>[\]{})]/.test(ch)) { i++; continue; }
    let j = i + 1; while (j < t.length && !/[\s<>[\](){}/%]/.test(t[j])) j++;
    const op = t.slice(i, j); i = j;
    if (op === 'q') hondo++;
    else if (op === 'Q') { if (hondo) hondo--; else sobra++; }
    else if (op === 'ID') { const f = /\sEI(?=\s|$)/g; f.lastIndex = i; const m = f.exec(t); i = m ? m.index + 3 : t.length; }
  }
  return hondo || -sobra;
}

/** Deja el contenido de la página entre q … Q para que lo que se añada después no herede su estado. */
export function aislar(pg: PDFPage) {
  let abierto = 0; try { abierto = estadoAbierto(pg); } catch { /* contenido ilegible: se deja como está */ }
  for (let k = 0; k <= Math.max(0, -abierto); k++) pg.translateContent(0, 0);
  if (abierto > 0) pg.pushOperators(...Array.from({ length: abierto }, popGraphicsState));
}
