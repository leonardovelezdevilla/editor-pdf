/* Guardar, copia automática, historial y ajustes de pantalla. */
import { afterEach, expect, test, vi } from 'vitest';
import { guardarArchivo, nombreEditado, textoEntrega } from '../../src/core/entorno';
import { enUso, sinCopia } from '../../src/core/autoguardado';
import { estadoInicial, reductor, soloAbierto } from '../../src/core/estado';
import { patronBusqueda } from '../../src/core/reemplazo';
import { zoomDePantalla } from '../../src/core/geometria';
import { doc, pag, quitar, texto } from './ayuda';

const blob = new Blob(['x'], { type: 'application/pdf' }), nadie = () => false;
afterEach(() => vi.unstubAllGlobals());
function navegador(selector?: () => Promise<any>) {
  const clic = vi.fn(); vi.stubGlobal('window', { showSaveFilePicker: selector }); vi.useFakeTimers({ toFake: ['setTimeout'] });
  vi.stubGlobal('document', { createElement: () => ({ click: clic, remove() {} }), body: { append() {} } }); return clic;
}
test('una descarga no se da por guardada', async () => {
  const clic = navegador(), r = await guardarArchivo(blob, 'a-editado.pdf');
  expect(clic).toHaveBeenCalledOnce(); expect(r).toEqual({ nombre: 'a-editado.pdf', descarga: true }); expect(textoEntrega(r as any, 'PDF guardado.')).toBe('Descarga iniciada: «a-editado.pdf».');
});
test('con selector: el nombre es el que se eligió, y cancelar no guarda ni descarga', async () => {
  const w = { write: vi.fn(), close: vi.fn() }; navegador(async () => ({ name: 'contrato.pdf', createWritable: async () => w }));
  expect(await guardarArchivo(blob, 'a-editado.pdf')).toEqual({ nombre: 'contrato.pdf', descarga: false }); expect(w.close).toHaveBeenCalled();
  const clic = navegador(async () => { for (const t = performance.now(); performance.now() - t < 320;); throw Object.assign(new Error(), { name: 'AbortError' }); }); expect(await guardarArchivo(blob, 'a.pdf')).toBe(false); expect(clic).not.toHaveBeenCalled();
});
test('si el selector se cierra solo, sin llegar a verse, se descarga', async () => {
  const clic = navegador(async () => { throw Object.assign(new Error(), { name: 'AbortError' }); });
  expect(await guardarArchivo(blob, 'a.pdf')).toEqual({ nombre: 'a.pdf', descarga: true }); expect(clic).toHaveBeenCalledOnce();
});
test.each([['informe.pdf', 'informe-editado.pdf'], ['informe-editado.pdf', 'informe-editado.pdf'], ['informe-editado-editado.PDF', 'informe-editado.pdf'], ['informe-editado (1).pdf', 'informe-editado.pdf'], ['informe (1).pdf', 'informe (1)-editado.pdf'], ['sin extension', 'sin extension-editado.pdf'], ['', 'documento-editado.pdf']])('nombre: «%s» → «%s»', (a, b) => expect(nombreEditado(a)).toBe(b));

test('un documento con datos marcados no deja copia, tampoco si luego se quita esa página', () => {
  let e = reductor(estadoInicial(), { t: 'cargar', doc: doc([pag('p1', 'a'), pag('p2', 'a', 1)], { objetos: [texto('o', 'p1', 'DNI 45678912')] }) }); expect(sinCopia(e.doc, nadie)).toBe(false);
  e = reductor(e, { t: 'quitar', zonas: [quitar('p1', 'todo', 40, 290, 300, 40)] }); expect(sinCopia(e.doc, nadie)).toBe(true);
  const sin = reductor(e, { t: 'paginas', paginas: [e.doc.paginas[1]] }); expect(sinCopia(sin.doc, nadie)).toBe(true);
  expect(sinCopia(reductor(reductor(sin, { t: 'deshacer' }), { t: 'deshacer' }).doc, nadie)).toBe(false);
});
test('un PDF con contraseña no entra en la copia, ni cuando ya no se usan sus páginas', () => {
  const d = doc([pag('p1', 'abierto'), pag('p2', 'secreto')]), confidencial = (id: string) => id === 'secreto';
  expect(sinCopia(d, confidencial)).toBe(true); const solo = { ...d, paginas: [d.paginas[0]] }; expect(sinCopia(solo, confidencial)).toBe(false); expect([...enUso(solo)]).toEqual(['abierto']);
});
test('abrir un texto para editarlo no cuenta como cambio', () => {
  const base = doc([pag('p1', 'a')], { objetos: [texto('x', 'p1', 'ya estaba')] }), e = reductor(reductor(estadoInicial(), { t: 'cargar', doc: base }), { t: 'agregar', objs: [texto('n', 'p1', 'Título')], quitar: [quitar('p1', 'texto', 0, 0, 9, 9)], provisional: true });
  expect(e.base).toBe(base); expect(soloAbierto(base, e.doc, 'n')).toBe(true);
  expect(reductor(e, { t: 'terminarSinCambios', id: 'n' }).doc).toBe(base); expect(soloAbierto(base, { ...e.doc, objetos: [{ ...base.objetos[0], x: 9 }, e.doc.objetos[1]] }, 'n')).toBe(false);
});
test('solo palabras completas', () => {
  const cuenta = (t: string, q: string, entera: boolean) => t.match(patronBusqueda(q, false, entera))?.length ?? 0, t = 'Sol, solicitud y girasol. El sol del Sol_1 y soló.';
  expect([cuenta(t, 'sol', false), cuenta(t, 'sol', true)]).toEqual([6, 2]); expect(cuenta('año añoso', 'año', true)).toBe(1); expect(cuenta('S/ 50 y S/ 500', 'S/ 50', true)).toBe(1); expect(cuenta('(a) y a)', '(a)', true)).toBe(1); expect(cuenta('San\nIsidro', 'san isidro', true)).toBe(1);
});
test('en el teléfono la página entra entera a lo ancho', () => {
  const a4 = pag('p', 'a'), ancha = { ...a4, ancho: 842, alto: 595 };
  for (const w of [360, 390, 500]) { expect(zoomDePantalla([a4], w) * 595).toBeLessThanOrEqual(w - 108); expect(zoomDePantalla([a4, ancha], w) * 842).toBeLessThanOrEqual(w - 108); }
  expect(zoomDePantalla([a4], 1366)).toBe(1);
});
