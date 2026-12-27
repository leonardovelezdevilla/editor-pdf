/* Casillas y opciones que comparten nombre: se guarda la que se marcó. El valor es el que da pdf.js, igual que en la pantalla. */
import { expect, test, vi } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { abrir, archivos, doc, flujo, pag, pdf, poner } from './ayuda';
vi.mock('../../src/core/pdf', () => ({ archivo: (id: string) => archivos.get(id) }));
vi.mock('../../src/core/motor', () => import('./motor'));
const { exportarDocumento } = await import('../../src/core/exportar');
const { claveCampo } = await import('../../src/core/comun');

const hex = (s: string) => `<FEFF${[...s].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}>`, RADIO = 49152;
const campo = (ff: number, opt: string[] | null, estados: string[], v = 'Off') => pdf(['<</Type/Catalog/Pages 2 0 R/AcroForm<</Fields[4 0 R]/DA(/Helv 0 Tf 0 g)/DR<</Font<</Helv 7 0 R>>>>>>>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
  `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Annots[${estados.map((_, i) => `${8 + i} 0 R`).join(' ')}]/Resources<<>>>>`,
  `<</FT/Btn/Ff ${ff}/T(casado)/V/${v}/Kids[${estados.map((_, i) => `${8 + i} 0 R`).join(' ')}]${opt ? `/Opt[${opt.map(hex).join('')}]` : ''}>>`,
  flujo('/Type/XObject/Subtype/Form/BBox[0 0 16 16]', '0 0 16 16 re f'), flujo('/Type/XObject/Subtype/Form/BBox[0 0 16 16]', '0 0 16 16 re S'), '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ...estados.map((e, i) => `<</Type/Annot/Subtype/Widget/Parent 4 0 R/P 3 0 R/F 4/Rect[${60 + i * 100} 700 ${76 + i * 100} 716]/AS/${e === v ? e : 'Off'}/MK<</CA(4)>>/AP<</N<</${e} 5 0 R/Off 6 0 R>>>>>>`)]);
const valores = async (b: Uint8Array) => (await (await (await pdfjs.getDocument({ data: b.slice(), verbosity: 0 }).promise).getPage(1)).getAnnotations()).map((a: any) => (a.checkBox ? a.exportValue : a.buttonValue) as string);
const marcadas = (b: Uint8Array) => abrir(b).loadPage(0).getWidgets().map(w => w.getObject().get('AS').toString() !== '/Off');

test.each<[string, number, string[] | null, string[]]>([
  ['casillas con lista de valores', 0, ['SÍ', 'NO'], ['0', '1']], ['casillas con lista y el mismo estado', 0, ['SÍ', 'NO'], ['Yes', 'Yes']], ['casillas con lista y estados con nombre', 0, ['Casado', 'Soltero'], ['a', 'b']],
  ['tres casillas con lista', 0, ['A', 'B', 'C'], ['0', '1', '2']], ['casillas sin lista', 0, null, ['Si', 'No']], ['casillas con tilde en el nombre', 0, null, ['S#ED', 'No']],
  ['opciones con lista', RADIO, ['SÍ', 'NO'], ['0', '1']], ['opciones sin lista', RADIO, null, ['Si', 'No']]
])('%s', async (n, ff, opt, estados) => {
  const b = campo(ff, opt, estados), id = poner(n, b), vs = await valores(b); expect(new Set(vs).size).toBe(estados.length);
  for (const [i, v] of vs.entries()) {
    const r = await exportarDocumento(doc([pag('p', id)], { formulario: { [claveCampo(id, 'casado')]: v } }));
    expect(marcadas(r.bytes), `al marcar «${v}»`).toEqual(vs.map((_, k) => k === i)); expect(r.avisos).toEqual([]);
  }
});
test('cambiar de SÍ a NO, y desmarcar', async () => {
  const id = poner('cambio', campo(0, ['SÍ', 'NO'], ['0', '1'], '0')), con = async (v: string) => marcadas((await exportarDocumento(doc([pag('p', id)], { formulario: { [claveCampo(id, 'casado')]: v } }))).bytes);
  expect(await con('NO')).toEqual([false, true]); expect(await con('')).toEqual([false, false]);
});
test('un valor que ninguna casilla tiene no marca otra en silencio', async () => {
  const id = poner('raro', campo(0, ['SÍ', 'NO'], ['0', '1'])), r = await exportarDocumento(doc([pag('p', id)], { formulario: { [claveCampo(id, 'casado')]: 'QUIZÁ' } }));
  expect(marcadas(r.bytes)).toEqual([false, false]); expect(r.avisos.join()).toMatch(/No se pudo escribir en el campo «casado»/);
});
