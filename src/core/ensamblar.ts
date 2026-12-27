/* Arma las páginas del resultado sobre el PDF original, para no perder su índice, enlaces ni formulario.
   Lo que se quita se borra de verdad: ni la página ni lo que solo ella usaba quedan dentro del archivo. */
import { PDFArray, PDFContext, PDFDict, PDFDocument, PDFFlateStream, PDFHexString, PDFName, PDFObject, PDFPage, PDFRawStream, PDFRef, PDFStream, PDFString, decodePDFRawStream, popGraphicsState } from 'pdf-lib';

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
  copias.forEach((p, i) => { if (indices.indexOf(indices[i]) !== i) independizar(p); });
  if (pdf.catalog.get(N('OCProperties'))) sumarCapas(out);
  return copias;
}
/* Al copiar dos veces la misma página, pdf-lib comparte entre las copias el contenido, los recursos y las anotaciones:
   lo que se añadiera a una saldría en la otra. La repetida se queda con los suyos (las fotos y fuentes siguen siendo comunes). */
function independizar(p: PDFPage) {
  const n = p.node, ctx = n.context, c = ctx.lookup(n.get(N('Contents')));
  const copia = (o: PDFObject) => { const s = ctx.lookup(o); return s instanceof PDFStream ? ctx.register(s.clone(ctx)) : o; };
  if (c instanceof PDFArray) n.set(N('Contents'), ctx.obj(c.asArray().map(copia))); else if (c instanceof PDFStream) n.set(N('Contents'), copia(n.get(N('Contents'))!));
  const r = n.Resources();
  if (r) { const d = r.clone(ctx); for (const [k, v] of d.entries()) { const x = ctx.lookup(v); if (x instanceof PDFDict) d.set(k, x.clone(ctx)); } n.set(N('Resources'), d); }
  const an = n.Annots(); if (!an) return;
  const nuevas = new Map<PDFObject, PDFRef>(), lista = an.asArray().map(o => { const a = ctx.lookup(o); if (!(a instanceof PDFDict)) return o; const ref = ctx.register(a.clone(ctx)); nuevas.set(o, ref); return ref; });
  for (const ref of nuevas.values()) { const a = ctx.lookup(ref, PDFDict); for (const k of ['Popup', 'Parent', 'IRT']) { const x = nuevas.get(a.get(N(k))!); if (x) a.set(N(k), x); } } // las respuestas siguen a su comentario
  n.set(N('Annots'), ctx.obj(lista));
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

/* ---------- Lo que una página ya no dibuja ---------- */
/* Muchos programas dan a todas las páginas una misma lista de recursos: la foto borrada de una seguiría dentro del archivo
   porque otra, que no la dibuja, todavía la nombra. Aquí cada página, grupo y patrón se queda solo con lo que usa. */
const USOS: Record<string, string> = { Do: 'XObject', gs: 'ExtGState', scn: 'Pattern', SCN: 'Pattern' };
interface Uso { nombres: Set<string>; claro: boolean } // nombres: «XObject/I1»; claro: todo se pudo leer

/** Quita de los recursos lo que ningún contenido usa. Devuelve false si algo no se pudo leer (ahí no se toca nada). */
export function podarRecursos(pdf: PDFDocument): boolean {
  const ctx = pdf.context, hechos = new Map<PDFDict, Uso>(), quitados = new Set<PDFObject>(); let todo = true;
  /* Analiza un contenido con sus recursos y los recorta. Devuelve los nombres que buscan quienes no tienen recursos propios:
     los toman de quien los dibuja, así que también cuentan como usados allí. */
  const analizar = (contenidos: (PDFObject | undefined)[], res: PDFDict | undefined, poner: (r: PDFDict) => void, sueltos: PDFStream[] = []): Uso => {
    const uso: Uso = { nombres: new Set(), claro: true }, arriba: Uso = { nombres: new Set(), claro: true }, leidos = new Set<PDFObject>(), porVer: string[] = [];
    const usa = (n: string, hereda: boolean) => { if (hereda) arriba.nombres.add(n); if (!uso.nombres.has(n)) { uso.nombres.add(n); porVer.push(n); } };
    const leer = (c: PDFObject | undefined, hereda: boolean) => {
      const o = c && ctx.lookup(c); if (o && leidos.has(o)) return; if (o) leidos.add(o);
      const t = textoContenido(ctx, c); if (t === null) { uso.claro = false; return; }
      operadores(t, (op, antes) => { if (USOS[op] && antes[0] === '/') usa(`${USOS[op]}${antes}`, hereda); });
    };
    /* Grupo, patrón o letra dibujada: con recursos propios se analiza aparte; sin ellos, cuenta como parte de esto. */
    const pieza = (d: PDFDict, partes: PDFObject[]) => {
      const suyos = d.lookup(N('Resources')); if (!(suyos instanceof PDFDict)) { partes.forEach(x => leer(x, true)); return; }
      let r = hechos.get(d);
      if (!r) { hechos.set(d, { nombres: new Set(), claro: true }); r = analizar(partes, suyos, n => d.set(N('Resources'), n)); hechos.set(d, r); }
      r.nombres.forEach(n => usa(n, true)); if (!r.claro) uso.claro = false;
    };
    const flujo = (o: PDFObject | undefined) => { if (o instanceof PDFStream && (o.dict.get(N('Subtype')) === N('Form') || o.dict.has(N('PatternType')))) pieza(o.dict, [o]); };
    const de = (tipo: string) => { const d = res?.lookup(N(tipo)); return d instanceof PDFDict ? d : undefined; };
    contenidos.forEach(c => leer(c, false)); sueltos.forEach(x => pieza(x.dict, [x]));
    de('Font')?.keys().forEach(k => { // letras hechas con dibujos
      const f = de('Font')!.lookup(k), ps = f instanceof PDFDict && f.get(N('Subtype')) === N('Type3') ? f.lookup(N('CharProcs')) : null; if (ps instanceof PDFDict) pieza(f as PDFDict, ps.values());
    });
    while (porVer.length) {
      const [tipo, nombre] = porVer.pop()!.split(/\/(.*)/s), o = de(tipo)?.lookup(N(nombre));
      if (tipo === 'ExtGState') { const m = o instanceof PDFDict ? o.lookup(N('SMask')) : null; if (m instanceof PDFDict) flujo(m.lookup(N('G'))); } else flujo(o);
    }
    arriba.claro = uso.claro; if (!uso.claro) todo = false;
    if (res && uso.claro) {
      let nuevo: PDFDict | null = null;
      for (const tipo of ['XObject', 'ExtGState', 'Pattern']) {
        const usados = new Set([...uso.nombres].flatMap(n => (n.startsWith(`${tipo}/`) ? [N(n.slice(tipo.length + 1))] : [])));
        const d = de(tipo), sobran = d?.keys().filter(k => !usados.has(k)) ?? []; if (!d || !sobran.length) continue;
        nuevo ??= res.clone(ctx); const queda = d.clone(ctx); // copia: esa lista puede ser también de otras páginas
        sobran.forEach(k => { if (tipo === 'XObject') quitados.add(d.get(k)!); queda.delete(k); }); nuevo.set(N(tipo), queda);
      }
      if (nuevo) poner(nuevo);
    }
    return arriba;
  };
  for (const p of pdf.getPages()) {
    const n = p.node, aps: PDFStream[] = [], ap = (o: PDFObject | undefined) => { if (o instanceof PDFStream) aps.push(o); else if (o instanceof PDFDict) for (const k of o.keys()) ap(o.lookup(k)); };
    n.Annots()?.asArray().forEach(r => { const a = ctx.lookup(r); if (a instanceof PDFDict) ap(a.lookup(N('AP'))); });
    const res = n.getInheritableAttribute(N('Resources')), r = res && ctx.lookup(res);
    analizar([n.get(N('Contents'))], r instanceof PDFDict ? r : undefined, x => n.set(N('Resources'), x), aps);
  }
  // La estructura de accesibilidad puede apuntar a una imagen que ya nadie dibuja.
  if (quitados.size) for (const [, o] of ctx.enumerateIndirectObjects()) if (o instanceof PDFDict && o.get(N('Type')) === N('OBJR') && quitados.has(o.get(N('Obj'))!)) o.delete(N('Obj'));
  return todo;
}

/* ---------- Contenido que deja el estado gráfico abierto ---------- */
/** Contenido de una página o de un grupo como texto (un carácter por byte). null: no se puede leer. */
function textoContenido(ctx: PDFContext, c: PDFObject | undefined): string | null {
  const o = c && ctx.lookup(c); if (!o) return '';
  let t = '';
  for (const s of o instanceof PDFArray ? o.asArray().map(r => ctx.lookup(r)) : [o]) {
    if (!(s instanceof PDFStream)) continue;
    let b: Uint8Array;
    try { b = s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s instanceof PDFFlateStream ? s.getUnencodedContents() : s.getContents(); } catch { return null; }
    for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
    t += '\n';
  }
  return t;
}
/** Recorre los operadores de un contenido. antes: lo escrito justo antes de cada uno (su último dato). */
function operadores(t: string, f: (op: string, antes: string) => void) {
  let i = 0, antes = '';
  while (i < t.length) {
    const ch = t[i];
    if (ch === '%') { while (i < t.length && t[i] !== '\n' && t[i] !== '\r') i++; continue; }
    if (ch === '(') { let n = 1; i++; while (i < t.length && n) { if (t[i] === '\\') i++; else if (t[i] === '(') n++; else if (t[i] === ')') n--; i++; } continue; }
    if (ch === '<' && t[i + 1] !== '<') { const f = t.indexOf('>', i); i = f < 0 ? t.length : f + 1; continue; }
    if (/[\s\0<>[\]{})]/.test(ch)) { i++; continue; }
    let j = i + 1; while (j < t.length && !/[\s\0<>[\](){}/%]/.test(t[j])) j++;
    const op = t.slice(i, j); i = j;
    f(op, antes); antes = op;
    if (op === 'ID') { const f = /\sEI(?=\s|$)/g; f.lastIndex = i; const m = f.exec(t); i = m ? m.index + 3 : t.length; }
  }
}
/** q sin cerrar (positivo) o Q de más (negativo) en el contenido de una página. */
export function estadoAbierto(p: PDFPage): number {
  let hondo = 0, sobra = 0;
  operadores(textoContenido(p.node.context, p.node.get(N('Contents'))) ?? '', op => { if (op === 'q') hondo++; else if (op === 'Q') { if (hondo) hondo--; else sobra++; } });
  return hondo || -sobra;
}

/** Deja el contenido de la página entre q … Q para que lo que se añada después no herede su estado. */
export function aislar(pg: PDFPage) {
  let abierto = 0; try { abierto = estadoAbierto(pg); } catch { /* contenido ilegible: se deja como está */ }
  for (let k = 0; k <= Math.max(0, -abierto); k++) pg.translateContent(0, 0);
  if (abierto > 0) pg.pushOperators(...Array.from({ length: abierto }, popGraphicsState));
}
