/* Lo que se borra no queda escondido dentro del archivo, y lo que otra página usa no se pierde. */
import { expect, test, vi } from 'vitest';
import { abrir, archivos, compartido, doc, flujo, foto, fotos, gris, pag, pdf, poner, quitar, texto, textos } from './ayuda';
vi.mock('../../src/core/pdf', () => ({ archivo: (id: string) => archivos.get(id) }));
vi.mock('../../src/core/motor', () => import('./motor'));
const { exportarDocumento } = await import('../../src/core/exportar');
const FOTO1 = [60, 122, 200, 120] as const; // caja de la foto 200 en la vista
const dos = (id: string) => [pag('p1', id), pag('p2', id, 1)];

test('datos sensibles sobre una foto: la original no queda a nombre de la otra página', async () => {
  const id = poner('a', compartido()), r = await exportarDocumento(doc(dos(id), { quitar: [quitar('p1', 'todo', 50, 110, 220, 140)] }));
  expect(fotos(r.bytes)).not.toContain(200); expect(fotos(r.bytes)).toContain(90);
  expect(gris(r.bytes, 0, 160, 180)).toBe(0); expect(gris(r.bytes, 1, 160, 480)).toBe(90); expect(textos(r.bytes)).toEqual(['Primera con foto', 'Segunda']);
});
test('borrar una imagen del PDF la saca del archivo', async () => {
  const id = poner('b', compartido()), r = await exportarDocumento(doc(dos(id), { quitar: [quitar('p1', 'imagen', FOTO1[0] + 0.5, FOTO1[1] + 0.5, FOTO1[2] - 1, FOTO1[3] - 1)] }));
  expect(fotos(r.bytes)).toEqual([90]); expect(gris(r.bytes, 0, 160, 180)).toBe(255);
});
test('eliminar una página se lleva sus fotos; dividir y extraer también', async () => {
  const id = poner('c', compartido());
  expect(fotos((await exportarDocumento(doc([pag('p2', id, 1)]))).bytes)).toEqual([90]);
  expect(fotos((await exportarDocumento(doc([pag('p1', id)]))).bytes)).toEqual([200]);
});
test('unir solo una página de otro PDF no trae las fotos de las demás', async () => {
  const a = poner('d1', compartido()), b = poner('d2', compartido()), r = await exportarDocumento(doc([...dos(a), pag('p3', b, 1)]));
  expect(fotos(r.bytes)).toEqual([90, 90, 200]);
});
test('una foto que otra página sí dibuja se conserva', async () => {
  const id = poner('e', compartido('q 200 0 0 120 60 300 cm /I2 Do Q')), r = await exportarDocumento(doc(dos(id), { quitar: [quitar('p1', 'imagen', 60.5, 422.5, 199, 119)] }));
  expect(fotos(r.bytes)).toEqual([90, 200]); expect(gris(r.bytes, 0, 160, 480)).toBe(255); expect(gris(r.bytes, 1, 160, 480)).toBe(90);
});
test('las fotos añadidas por el usuario y sus textos no se podan', async () => {
  const id = poner('f', compartido()), r = await exportarDocumento(doc(dos(id), { quitar: [quitar('p1', 'todo', 50, 110, 220, 140)], objetos: [texto('t1', 'p1', 'NUEVO', 400), texto('t2', 'p2', 'OTRO', 400)] }));
  expect(textos(r.bytes)).toEqual([expect.stringContaining('NUEVO'), expect.stringContaining('OTRO')]);
});
test('grupos, patrones, letras dibujadas y máscaras conservan lo que usan', async () => {
  // Página 1: foto suelta (la que se borra). Página 2: grupo sin recursos propios, grupo con ellos, patrón, letra Type3 y máscara; cada uno dibuja su foto.
  const b = pdf(['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources 7 0 R/Contents 4 0 R>>', flujo('', 'q 200 0 0 120 60 600 cm /I1 Do Q'),
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources 7 0 R/Contents 6 0 R>>',
    flujo('', '/G1 Do /G2 Do /Pattern cs /P1 scn 300 700 60 40 re f BT /T3 40 Tf 300 500 Td (a) Tj ET q /M1 gs 0 g 300 300 60 40 re f Q'),
    '<</Font<</T3 14 0 R>>/ExtGState<</M1 17 0 R/Sobra 19 0 R>>/Pattern<</P1 12 0 R>>/XObject<</I1 8 0 R/I2 9 0 R/I3 10 0 R/I4 16 0 R/G1 11 0 R/G2 13 0 R>>>>',
    foto(200), foto(20), foto(40), flujo('/Type/XObject/Subtype/Form/BBox[0 0 595 842]', 'q 60 0 0 40 100 700 cm /I2 Do Q'),
    flujo('/PatternType 1/PaintType 1/TilingType 1/BBox[0 0 60 40]/XStep 60/YStep 40/Resources<</XObject<</X 15 0 R/I1 8 0 R>>>>', 'q 60 0 0 40 0 0 cm /X Do Q'),
    flujo('/Type/XObject/Subtype/Form/BBox[0 0 595 842]/Resources<</XObject<</Y 10 0 R/I1 8 0 R>>>>', 'q 60 0 0 40 100 500 cm /Y Do Q'),
    '<</Type/Font/Subtype/Type3/FontBBox[0 0 1 1]/FontMatrix[1 0 0 1 0 0]/FirstChar 97/LastChar 97/Widths[1]/Encoding<</Differences[97/a]>>/CharProcs<</a 20 0 R>>>>',
    foto(60), foto(80), '<</SMask<</S/Luminosity/G 18 0 R>>>>',
    flujo('/Type/XObject/Subtype/Form/BBox[0 0 595 842]/Group<</S/Transparency/CS/DeviceRGB>>/Resources<</XObject<</Z 21 0 R>>>>', 'q 60 0 0 40 300 300 cm /Z Do Q'),
    '<</CA 0.5>>', flujo('', '1 0 d0 q 1 0 0 1 0 0 cm /I4 Do Q'), foto(255)]);
  const id = poner('g', b), antes = [[130, 122], [130, 322], [330, 122], [320, 322], [330, 522]].map(([x, y]) => gris(b, 1, x, y));
  for (const que of ['imagen', 'todo'] as const) {
    const r = await exportarDocumento(doc(dos(id), { quitar: [quitar('p1', que, 60.5, 122.5, 199, 119)] }));
    expect(fotos(r.bytes).filter(v => v === 200)).toEqual([]); expect(fotos(r.bytes)).toEqual(expect.arrayContaining([20, 40, 60, 80, 255]));
    expect([[130, 122], [130, 322], [330, 122], [320, 322], [330, 522]].map(([x, y]) => gris(r.bytes, 1, x, y))).toEqual(antes);
  }
  expect(antes.slice(0, 4)).toEqual([20, 40, 60, 80]);
});
test('un contenido ilegible no rompe el guardado ni se poda a ciegas', async () => {
  const b = pdf(['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources 7 0 R/Contents 4 0 R>>', flujo('', 'q 200 0 0 120 60 600 cm /I1 Do Q'),
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources 7 0 R/Contents 6 0 R>>', flujo('/Filter/Desconocido', 'xx'), '<</XObject<</I1 8 0 R/I2 9 0 R>>>>', foto(200), foto(90)]);
  const r = await exportarDocumento(doc(dos(poner('h', b)), { quitar: [quitar('p1', 'imagen', 60.5, 122.5, 199, 119)] }));
  expect(abrir(r.bytes).countPages()).toBe(2); expect(fotos(r.bytes)).toContain(90);
});
test('sin nada que borrar, el archivo conserva todo como estaba', async () => {
  const r = await exportarDocumento(doc(dos(poner('i', compartido())), { objetos: [texto('t', 'p1', 'HOLA')] })); expect(fotos(r.bytes)).toEqual([90, 200]);
});
