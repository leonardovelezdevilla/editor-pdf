/* Quita del contenido de una página SOLO la imagen indicada.
   La redacción de MuPDF elimina toda imagen que toque la zona: con un logo sobre un fondo a página completa
   se llevaría también el fondo. Aquí se recorre el contenido, se sigue la matriz (q, Q, cm) y se omite
   el operador que dibuja la imagen buscada. */
import type * as M from 'mupdf';

type Matriz = [number, number, number, number, number, number];
export interface Caja { x: number; y: number; w: number; h: number }

/** Aplica primero a y después b. */
const por = (a: Matriz, b: Matriz): Matriz => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]
];
const cajaUnidad = (m: Matriz): Caja => {
  const xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]], ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]];
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};
const igual = (a: Caja, b: Caja) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.x + a.w - b.x - b.w) < 1 && Math.abs(a.y + a.h - b.y - b.h) < 1;

const esEspacio = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const esDelim = (c: number) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;

/** Devuelve el contenido sin la imagen y los nombres de XObject quitados y los que siguen en uso. */
export function filtrarContenido(b: Uint8Array, base: Matriz, buscada: Caja, esImagen: (nombre: string) => boolean) {
  const cortes: [number, number][] = [], quitados = new Set<string>(), usados = new Set<string>();
  let m = base; const pila: Matriz[] = [];
  let ops: { t: string; i: number }[] = []; let i = 0; const n = b.length;
  const texto = (a: number, z: number) => { let s = ''; for (let k = a; k < z; k++) s += String.fromCharCode(b[k]); return s; };
  while (i < n) {
    const c = b[i];
    if (esEspacio(c)) { i++; continue; }
    if (c === 37) { while (i < n && b[i] !== 10 && b[i] !== 13) i++; continue; } // comentario
    const ini = i;
    if (c === 40) { // (cadena)
      let prof = 0;
      do { if (b[i] === 92) i++; else if (b[i] === 40) prof++; else if (b[i] === 41) prof--; i++; } while (i < n && prof > 0);
      ops.push({ t: '()', i: ini }); continue;
    }
    if (c === 60 && b[i + 1] !== 60) { while (i < n && b[i] !== 62) i++; i++; ops.push({ t: '<>', i: ini }); continue; }
    if (c === 47) { i++; while (i < n && !esEspacio(b[i]) && !esDelim(b[i])) i++; ops.push({ t: texto(ini, i), i: ini }); continue; }
    if (esDelim(c)) { i += (c === 60 || c === 62) && b[i + 1] === c ? 2 : 1; ops.push({ t: texto(ini, i), i: ini }); continue; }
    while (i < n && !esEspacio(b[i]) && !esDelim(b[i])) i++;
    const t = texto(ini, i);
    if (/^[+-]?[\d.]/.test(t) || t === 'true' || t === 'false' || t === 'null') { ops.push({ t, i: ini }); continue; }
    // operador
    if (t === 'q') pila.push(m);
    else if (t === 'Q') m = pila.pop() ?? m;
    else if (t === 'cm') { const v = ops.slice(-6).map(o => parseFloat(o.t)); if (v.length === 6 && v.every(Number.isFinite)) m = por(v as Matriz, m); }
    else if (t === 'Do') {
      const o = ops[ops.length - 1];
      if (o) {
        const nombre = o.t.slice(1).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
        if (esImagen(nombre) && igual(cajaUnidad(m), buscada)) { cortes.push([o.i, i]); quitados.add(nombre); } else usados.add(nombre);
      }
    } else if (t === 'BI') { // imagen incrustada en el contenido: BI … ID datos EI
      while (i < n && !(b[i] === 73 && b[i + 1] === 68 && esEspacio(b[i - 1]) && esEspacio(b[i + 2]))) i++;
      i += 3;
      while (i < n && !(b[i] === 69 && b[i + 1] === 73 && esEspacio(b[i - 1]) && (i + 2 >= n || esEspacio(b[i + 2])))) i++;
      i += 2;
      if (igual(cajaUnidad(m), buscada)) cortes.push([ini, Math.min(i, n)]);
    }
    ops = [];
  }
  if (!cortes.length) return null;
  const sal = b.slice();
  for (const [a, z] of cortes) sal.fill(32, a, z); // se reemplaza por espacios: el resto no cambia de sitio
  return { contenido: sal, quitados: [...quitados].filter(x => !usados.has(x)) };
}

/** Quita la imagen de la página. Devuelve false si no se encontró (p. ej., está dentro de un formulario XObject). */
export function quitarImagen(doc: M.PDFDocument, pagina: M.PDFPage, caja: Caja): boolean {
  const obj = pagina.getObject();
  const cont = obj.get('Contents'); if (cont.isNull()) return false;
  const trozos: Uint8Array[] = [];
  if (cont.isArray()) cont.forEach(x => { trozos.push(x.readStream().asUint8Array().slice(), new Uint8Array([10])); });
  else trozos.push(cont.readStream().asUint8Array().slice());
  const todo = new Uint8Array(trozos.reduce((s, t) => s + t.length, 0)); let p = 0;
  for (const t of trozos) { todo.set(t, p); p += t.length; }

  const rec = obj.getInheritable('Resources'), xo = rec.isNull() ? rec : rec.get('XObject');
  const esImagen = (nombre: string) => !xo.isNull() && xo.get(nombre, 'Subtype').toString() === '/Image';
  const r = filtrarContenido(todo, pagina.getTransform() as Matriz, caja, esImagen);
  if (!r) return false;
  obj.put('Contents', doc.addStream(r.contenido, {}));

  // La imagen sale también de los recursos de esta página, para que no quede guardada dentro del archivo.
  // Un formulario sin recursos propios podría usar el mismo nombre: en ese caso se deja.
  let heredan = false;
  if (!xo.isNull()) xo.forEach(v => { if (v.get('Subtype').toString() === '/Form' && v.get('Resources').isNull()) heredan = true; });
  if (r.quitados.length && !heredan) {
    const copiar = (d: M.PDFObject) => { const c = doc.newDictionary(); d.forEach((v, k) => { c.put(k as string, v); }); return c; };
    const rec2 = copiar(rec), xo2 = copiar(xo);
    r.quitados.forEach(nombre => xo2.delete(nombre));
    rec2.put('XObject', xo2); obj.put('Resources', rec2);
  }
  return true;
}
