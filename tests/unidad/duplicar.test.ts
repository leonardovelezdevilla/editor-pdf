/* Páginas duplicadas: lo que se cambia en una copia no aparece en las otras. */
import { expect, test, vi } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { abrir, archivos, doc, pag, poner, quitar, texto, textos } from './ayuda';
vi.mock('../../src/core/pdf', () => ({ archivo: (id: string) => archivos.get(id) }));
vi.mock('../../src/core/motor', () => import('./motor'));
const { exportarDocumento } = await import('../../src/core/exportar');

async function hoja(paginas: string[], op: { lista?: boolean; campo?: boolean; enlace?: boolean } = {}) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (const t of paginas) { const p = d.addPage([595, 842]); p.drawText(t, { x: 60, y: 700, size: 12, font: f }); if (op.lista) p.translateContent(0, 0);
    if (op.campo) { const c = d.getForm().createTextField('nombre'); c.setText('Ana'); c.addToPage(p, { x: 60, y: 600, width: 100, height: 20 }); }
    if (op.enlace) p.node.addAnnot(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 500, 160, 520], Border: [0, 0, 0], A: { S: 'URI', URI: 'https://ejemplo.invalid/' } } as any))); }
  return d.save();
}
const nota = (id: string, pagina: string) => ({ id, tipo: 'nota', pagina, x: 300, y: 300, w: 20, h: 20, texto: `nota ${pagina}`, color: '#ffd400' }) as const;

test.each([['contenido simple', {}], ['contenido en lista', { lista: true }], ['con formulario', { campo: true }], ['con enlace', { enlace: true }]])('tres copias, %s: cada una con lo suyo', async (n, op) => {
  const id = poner(n, await hoja(['Plantilla'], op)), ps = ['p1', 'p2', 'p3', 'p4'].map(p => pag(p, id));
  const r = await exportarDocumento(doc(ps, { objetos: [texto('a', 'p1', 'UNO'), texto('b', 'p2', 'DOS'), texto('c', 'p3', 'TRES'), nota('n', 'p2')] }));
  const ts = textos(r.bytes); ts.forEach(t => expect(t).toContain('Plantilla'));
  expect(ts.map(t => ['UNO', 'DOS', 'TRES'].filter(x => t.includes(x)))).toEqual([['UNO'], ['DOS'], ['TRES'], []]);
  const d = abrir(r.bytes); expect([0, 1, 2, 3].map(i => d.loadPage(i).getAnnotations().filter(a => a.getType() === 'Text').length)).toEqual([0, 1, 0, 0]);
  if ('enlace' in op) expect([0, 1, 2, 3].map(i => d.loadPage(i).getLinks().length)).toEqual([1, 1, 1, 1]);
});
test('un PDF de 5 páginas unido con otro duplicado: la numeración no se encima', async () => {
  const a = poner('cinco', await hoja(['1', '2', '3', '4', '5'].map(x => `A${x}`))), b = poner('anexo', await hoja(['B1'], { lista: true }));
  const ps = [...[0, 1, 2, 3, 4].map(i => pag(`a${i}`, a, i)), pag('b1', b), pag('b2', b)];
  const ts = textos((await exportarDocumento(doc(ps, { objetos: ps.map((p, i) => texto(`t${i}`, p.id, `Página ${i + 1} de 7`)) }))).bytes);
  expect(ts.map(t => t.match(/Página \d de 7/g))).toEqual(ps.map((_, i) => [`Página ${i + 1} de 7`]));
});
test('borrar datos sensibles en una copia no toca la otra', async () => {
  const id = poner('sens', await hoja(['DNI 45678912'])), ps = ['p1', 'p2', 'p3'].map(p => pag(p, id));
  for (const cual of ['p1', 'p2', 'p3']) {
    const ts = textos((await exportarDocumento(doc(ps, { quitar: [quitar(cual, 'todo', 50, 125, 200, 25)] }))).bytes);
    expect(ts.map(t => t.includes('45678912'))).toEqual(ps.map(p => p.id !== cual));
  }
});
