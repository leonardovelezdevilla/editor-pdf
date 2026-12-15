// Ronda 3, PDF guardados: datos sensibles (comentarios, índice, edición posterior), tablas, listas, índices (m²) y fuentes mezcladas.
import { createRequire } from 'node:module';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { readFileSync, mkdirSync } from 'node:fs';
import * as mupdf from 'mupdf';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', OUT = 'tests/salida/'; mkdirSync(OUT, { recursive: true });
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch(), errores = [];
const pdf = async fn => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), fi = await d.embedFont(StandardFonts.HelveticaOblique), g = d.addPage([595, 842]); await fn((x, y, s, size = 12, font = f) => g.drawText(s, { x, y, size, font }), f, fi, g, d); return { name: 'prueba.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save({ useObjectStreams: false })) }; };
async function nueva(f) { const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(); p.on('pageerror', e => errores.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); return p; }
async function guardar(p, n) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('button:has-text("Guardar PDF")')]); await d.saveAs(OUT + n); return mupdf.Document.openDocument(readFileSync(OUT + n), 'application/pdf').asPDF(); }
const lineas = d => JSON.parse(d.loadPage(0).toStructuredText('preserve-whitespace').asJSON()).blocks.flatMap(b => (b.lines || []).map(l => ({ t: l.text.trim(), x: l.bbox.x, y: l.y, w: l.bbox.w }))).sort((a, b) => a.y - b.y || a.x - b.x);
const todo = d => lineas(d).map(l => l.t).join(' ').replace(/\s+/g, ' ');
function rastros(d, s) { const r = []; for (let i = 1; i < d.countObjects(); i++) { const o = d.newIndirect(i); let t = ''; try { t = o.resolve().toString(true, false); if (o.isStream()) t += Buffer.from(o.readStream().asUint8Array()).toString('latin1'); } catch { continue; } if (t.includes(s) || t.toLowerCase().includes(Buffer.from(s).toString('hex'))) r.push(i); } return r; }
const mas = async (p, t) => { await p.click('.herr:has-text("Más")'); await p.click(`dialog button:has-text("${t}")`); };
async function arrastrar(p, x0, y0, x1, y1) { const c = await p.locator('.pagina-marco').first().boundingBox(), k = c.width / 595; await p.mouse.move(c.x + x0 * k, c.y + y0 * k); await p.mouse.down(); await p.mouse.move(c.x + x1 * k, c.y + y1 * k, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200); }
const censurar = async (p, ...z) => { await mas(p, 'Borrar datos sensibles'); await arrastrar(p, ...z); await p.keyboard.press('Escape'); };
async function buscarR(p, q, por) { await mas(p, 'Buscar y reemplazar'); const i = p.locator('#f-reemplazar input[type=text]'); await i.nth(0).fill(q); await i.nth(1).fill(por); await p.waitForTimeout(900); return p.locator('dialog[open]').innerText(); }
async function reemplazar(p, q, por) { const t = await buscarR(p, q, por); if (!/Aparece \d/.test(t)) throw new Error(`no encuentra «${q}»`); await p.click('dialog[open] .btn-primario'); await p.waitForSelector('dialog[open]', { state: 'detached' }); await p.waitForTimeout(250); }
const abrirBloque = async (p, t) => { await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.bloque'); await p.locator(`.bloque[aria-label*="${t}"]`).first().click(); await p.waitForSelector('.texto-editable'); return p.locator('.texto-editable').innerText(); };
const fin = async (p, t) => { await p.keyboard.press('Control+End'); await p.keyboard.type(t); await p.keyboard.press('Escape'); await p.waitForTimeout(250); };
async function caso(n, f) { if (process.argv[2] && !n.includes(process.argv[2])) return; try { await f(); } catch (e) { ok(false, `${n}: ${String(e.message).slice(0, 300)}`); } }

await caso('comentarios', async () => {
  const f = await pdf((t, _f, _i, g, d) => { t(60, 780, 'Documento'); const as = [0, 1, 2, 3, 4].map(i => d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [100 + i * 30, 600, 120 + i * 30, 620], Contents: PDFString.of(`SECRETO${i}`) }))); as.push(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [500, 100, 520, 120], Contents: PDFString.of('RESPUESTA'), IRT: as[1] }))); g.node.set(PDFName.of('Annots'), d.context.obj(as)); });
  const p = await nueva(f); await censurar(p, 80, 200, 300, 260); const d = await guardar(p, 'r3b-notas.pdf'); ok(!rastros(d, 'SECRETO').length && !rastros(d, 'RESPUESTA').length, `se borran todos los comentarios de la zona y sus respuestas (quedan ${rastros(d, 'SECRETO').length})`);
});
await caso('editar despues', async () => {
  const f = () => pdf(t => { t(60, 780, 'Primera linea del contrato entre las partes firmantes aqui'); t(60, 764, 'El arrendatario Juan Perez Soto con DNI 45678912 declara su'); t(60, 748, 'conformidad con todo lo anterior.'); });
  const p = await nueva(await f()); await censurar(p, 270, 66, 345, 82); ok(/líneas con una parte marcada/i.test(await buscarR(p, 'Juan Perez Soto', 'Ana')), 'reemplazar no toca una línea con un dato sensible marcado'); await p.click('dialog[open] button:has-text("Cancelar")');
  await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.bloque'); ok(!(await p.locator('.bloque').evaluateAll(e => e.map(x => x.getAttribute('aria-label')).join())).includes('45678912'), 'ni se puede abrir para editar'); const d = await guardar(p, 'r3b-despues.pdf'); ok(!rastros(d, '45678912').length && /Juan Perez Soto/.test(todo(d)), 'el dato no queda en el archivo');
  const q = await nueva(await f()); await abrirBloque(q, 'Primera'); await fin(q, ' Fin'); await censurar(q, 60, 60, 420, 100); await q.keyboard.press('v'); await q.locator('.obj-texto').first().dblclick({ force: true }); await q.waitForTimeout(250); ok(await q.locator('.texto-editable').count() === 0, 'un texto ya editado tampoco se reescribe con una zona encima'); const e = await guardar(q, 'r3b-despues2.pdf'); ok(!rastros(e, '45678912').length, 'y el dato tampoco queda');
});
await caso('repetidos', async () => {
  const f = await pdf((t, _f, _i, g, d) => {
    t(60, 780, 'Ficha de Rosa Quispe Mamani'); t(60, 700, 'Otro texto'); d.setTitle('Ficha de Rosa Quispe Mamani'); d.setAuthor('Oficina');
    const raiz = d.context.nextRef(), uno = d.context.nextRef(), dos = d.context.nextRef(); d.context.assign(uno, d.context.obj({ Title: PDFString.of('Rosa Quispe Mamani - datos'), Parent: raiz, Next: dos, Dest: [g.ref, 'Fit'] })); d.context.assign(dos, d.context.obj({ Title: PDFString.of('Anexo'), Parent: raiz, Prev: uno, Dest: [g.ref, 'Fit'] })); d.context.assign(raiz, d.context.obj({ Type: 'Outlines', First: uno, Last: dos, Count: 2 })); d.catalog.set(PDFName.of('Outlines'), raiz);
    d.catalog.set(PDFName.of('Metadata'), d.context.register(d.context.stream('<x:xmpmeta><title>Ficha de Rosa Quispe Mamani</title></x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' })));
    const x = d.context.register(d.context.stream('/Span <</ActualText (Rosa Quispe Mamani)>> BDC EMC', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10] })); g.node.newXObject('Fx', x);
  });
  const p = await nueva(f); await censurar(p, 112, 48, 300, 70); const d = await guardar(p, 'r3b-repetidos.pdf'), o = d.loadOutline()?.map(x => x.title).join('|'); ok(!rastros(d, 'Quispe').length, `el dato se quita del índice, las propiedades y los grupos (${rastros(d, 'Quispe').length})`); ok(/Anexo/.test(o) && d.getMetaData('info:Author') === 'Oficina', `lo demás se conserva (${o})`);
});
await caso('indices', async () => {
  for (const sube of [0.33, 0.36, 0.4]) {
    const p = await nueva(await pdf((t, f) => { const s = 'El inmueble mide 250 m'; t(60, 780, s); const w = f.widthOfTextAtSize(s, 12); t(60 + w, 780 + 12 * sube, '2', 7); t(60 + w + 4, 780, ' segun la partida.'); })); await reemplazar(p, 'inmueble', 'local'); const s = todo(await guardar(p, 'r3b-m2.pdf')); ok(/El local mide 250 m²/.test(s) && !/²\s*2|2\s*²/.test(s.replace('250', '')) && /segun la partida/.test(s), `«m²» se conserva con elevación ${sube} (${s})`);
  }
});
await caso('tabla', async () => {
  const filas = [['Arroz extra', '10', '600.00'], ['Harina preparada', '4', '800.00'], ['Aceite', '2', '90.00'], ['Azucar rubia', '7', '55.00']];
  const p = await nueva(await pdf(t => filas.forEach((r, i) => r.forEach((s, k) => t([60, 300, 420][k], 700 - i * 17, s, 10))))), s = await abrirBloque(p, 'Arroz'); ok(s.trim() === 'Arroz extra', `una celda se abre sola (${JSON.stringify(s)})`); await fin(p, ' bien'); const l = lineas(await guardar(p, 'r3b-tabla.pdf'));
  ok(filas.every((r, i) => { const c = l.find(x => x.t.startsWith(r[0])); return c && Math.abs(c.y - (142 + i * 17)) < 1.2; }) && l.some(x => x.t === 'Arroz extra bien'), 'editarla no mueve las demás filas');
});
await caso('prosa en columnas', async () => {
  const A = ['La primera columna habla del', 'contrato de obra y de sus', 'condiciones para el pago.'], B = ['La segunda columna explica el', 'contrato de venta y todas las', 'garantias que da el vendedor.'];
  const p = await nueva(await pdf(t => { A.forEach((s, i) => t(60, 700 - i * 14, s)); B.forEach((s, i) => t(320, 700 - i * 14, s)); })), s = (await abrirBloque(p, 'primera')).replace(/\s+/g, ' ').trim(); ok(s === A.join(' '), `una columna de texto corrido sigue siendo un párrafo (${s})`);
});
await caso('listas', async () => {
  const p = await nueva(await pdf(t => { t(60, 720, 'El contratista se compromete a lo siguiente:'); t(60, 702, '1. Primer punto del acuerdo completo.'); t(60, 684, '2. Segundo punto del acuerdo, que es mas largo y ocupa'); t(60, 666, 'dos lineas.'); t(60, 630, '-'); t(78, 630, 'Entregar los planos firmados'); t(60, 612, '-'); t(78, 612, 'Pagar las cuotas a tiempo siempre'); }));
  ok((await abrirBloque(p, 'Primer')).trim() === '1. Primer punto del acuerdo completo.', 'cada punto numerado es su propio texto'); await fin(p, ' Si'); ok((await abrirBloque(p, 'Segundo')).replace(/\s+/g, ' ').trim().endsWith('dos lineas.'), 'un punto de dos líneas sigue unido'); await p.keyboard.press('Escape'); ok((await abrirBloque(p, 'Entregar')).trim() === 'Entregar los planos firmados', 'cada viñeta es su propio texto');
});
await caso('mezcla', async () => {
  const p = await nueva(await pdf((t, f, fi) => { t(60, 720, 'El contrato se firma con la empresa '); t(60 + f.widthOfTextAtSize('El contrato se firma con la empresa ', 12), 720, 'Servicios del', 12, fi); t(60, 704, 'Sur S.A.C.', 12, fi); t(60 + fi.widthOfTextAtSize('Sur S.A.C. ', 12), 704, 'y con sus representantes legales.'); }));
  ok(/Aparece 1 vez/.test(await buscarR(p, 'Servicios del Sur', 'x')), 'encuentra un nombre partido entre dos líneas con otra letra');
});
await caso('derecha', async () => {
  const p = await nueva(await pdf((t, f) => { const s = 'Lima, 5 de marzo'; t(535 - f.widthOfTextAtSize(s, 12), 780, s); t(60, 764, 'Texto de la carta que ocupa todo el ancho disponible de la pagina para probar.'); })); await abrirBloque(p, 'marzo'); await fin(p, ' de 2026'); const l = lineas(await guardar(p, 'r3b-derecha.pdf')), x = l.find(x => /Lima/.test(x.t)); ok(/de 2026$/.test(x.t) && Math.abs(x.x + x.w - 535) < 3, `una fecha a la derecha crece hacia la izquierda (${x.t}, ${(x.x + x.w).toFixed(0)})`);
});
await caso('enlace', async () => {
  const p = await nueva(await pdf((t, _f, _i, g, d) => { t(60, 780, 'Visita nuestra pagina'); g.node.set(PDFName.of('Annots'), d.context.obj([{ Type: 'Annot', Subtype: 'Link', Rect: [60, 776, 200, 792], A: { S: 'URI', URI: PDFString.of('https://example.com/') } }])); })); await reemplazar(p, 'pagina', 'web'); const d = await guardar(p, 'r3b-enlace.pdf'); ok(d.loadPage(0).getLinks().some(l => /example\.com/.test(l.getURI())), 'cambiar un texto conserva su enlace');
});
ok(!errores.length, 'sin errores de página ' + errores.join(' | ')); await b.close();
