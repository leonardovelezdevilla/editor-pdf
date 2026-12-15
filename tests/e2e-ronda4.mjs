// Ronda 4: pegar textos largos, cerrar sin guardar, avisos de zona sensible, notas a la vista, deshacer, índice angosto, teclado en «Páginas».
import { createRequire } from 'node:module';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { readFileSync, mkdirSync } from 'node:fs';
import * as mupdf from 'mupdf';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', OUT = 'tests/salida/'; mkdirSync(OUT, { recursive: true });
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch(), errores = [];
const pdf = async (n, indice) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 0; i < n; i++) { const g = d.addPage([595, 842]); g.drawText(`Hoja ${i + 1} con un dato secreto y planos`, { x: 60, y: 780, size: 12, font: f }); g.drawText('Otra linea normal', { x: 60, y: 700, size: 12, font: f }); }
  if (indice) { const c = d.context, raiz = c.nextRef(), u = c.nextRef(); c.assign(u, c.obj({ Title: PDFString.of('Capitulo final'), Parent: raiz, Dest: [d.getPage(n - 1).ref, 'Fit'] })); c.assign(raiz, c.obj({ Type: 'Outlines', First: u, Last: u, Count: 1 })); d.catalog.set(PDFName.of('Outlines'), raiz); }
  return { name: 'prueba.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }; };
async function nueva(f, width = 1366) { const ctx = await b.newContext({ viewport: { width, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(); p.on('pageerror', e => errores.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); return p; }
async function guardar(p, n) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('.guardar')]); await d.saveAs(OUT + n); return mupdf.Document.openDocument(readFileSync(OUT + n), 'application/pdf').asPDF(); }
const texto = (d, i) => d.loadPage(i).toStructuredText('preserve-whitespace').asText();
const mas = async (p, t) => { await p.click('.herr:has-text("Más")'); await p.click(`dialog button:has-text("${t}")`); };
const pegar = (p, t) => p.evaluate(t => { const d = new DataTransfer(); d.setData('text/plain', t); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, t);
const enPag = async (p, x, y, i = 0) => { const c = await p.locator(`.pagina-marco[data-indice="${i}"]`).boundingBox(), k = c.width / 595; return [c.x + x * k, c.y + y * k]; };
const avisos = p => p.locator('.avisos').innerText();
const actual = p => p.evaluate(() => { const l = document.querySelector('.lienzo').getBoundingClientRect(); return [...document.querySelectorAll('.lienzo [data-indice]')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom > l.top + 20 && r.top < l.bottom - 20; }).map(e => +e.dataset.indice); });
const forma = async (p, i = 0) => { await p.keyboard.press('Escape'); await p.click('.herr:has-text("Formas")'); const [x, y] = await enPag(p, 100, 200, i); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 80, y + 50, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(250); };
async function caso(n, f) { if (process.argv[2] && !n.includes(process.argv[2])) return; try { await f(); } catch (e) { ok(false, `${n}: ${String(e.message).slice(0, 300)}`); } }

await caso('pegar', async () => {
  const L = Array.from({ length: 120 }, (_, i) => `Linea ${i + 1} del texto pegado desde otro programa para probar.`), p = await nueva(await pdf(2)); await pegar(p, L.join('\n')); await p.waitForTimeout(500); const av = await avisos(p), d = await guardar(p, 'r4-pegar.pdf'), n = d.countPages();
  let t = '', fuera = 0; for (let i = 1; i < n - 1; i++) { const s = JSON.parse(d.loadPage(i).toStructuredText().asJSON()); t += texto(d, i) + '\n'; fuera += s.blocks.flatMap(b => b.lines).filter(l => l.bbox.y + l.bbox.h > 842 || l.bbox.x + l.bbox.w > 595).length; }
  ok(L.every(l => t.includes(l)) && !fuera, `un texto de 120 líneas entra completo (${n} páginas, ${fuera} líneas fuera)`); ok(/páginas nuevas/.test(av), `y se avisa (${av.split('\n')[0]})`); ok(/Hoja 1/.test(texto(d, 0)) && /Hoja 2/.test(texto(d, n - 1)), 'las demás páginas siguen en orden');
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300); ok(await p.locator('.lienzo [data-indice]').count() === 2, 'se deshace en un solo paso');
  await pegar(p, L.slice(0, 35).join('\n')); await p.waitForTimeout(400); const e = await guardar(p, 'r4-pegar2.pdf'), s = [0, 1].map(i => texto(e, i)).join('\n'), m = Math.max(...[0, 1].flatMap(i => JSON.parse(e.loadPage(i).toStructuredText().asJSON()).blocks.flatMap(b => b.lines).map(l => l.bbox.y + l.bbox.h))); ok(e.countPages() === 2 && L.slice(0, 35).every(l => s.includes(l)) && m < 842, `uno mediano queda entero en la página (${m})`);
});
await caso('cerrar', async () => {
  for (let i = 0; i < 3; i++) { const p = await nueva(await pdf(3)); await forma(p); await p.waitForTimeout(2300); await mas(p, 'Cerrar documento'); await p.click('dialog[open] button:has-text("sin guardar")'); await p.waitForSelector('text=Elegir PDF'); await p.waitForTimeout(700); ok(!/Recuperar/.test(await p.locator('body').innerText()), 'cerrar sin guardar no ofrece recuperar'); await p.context().close(); }
});
await caso('sensible', async () => {
  const p = await nueva(await pdf(1)); await mas(p, 'Borrar datos sensibles'); const [x, y] = await enPag(p, 145, 48), [x1, y1] = await enPag(p, 185, 68); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); await p.keyboard.press('Escape');
  await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.bloque'); await p.mouse.click(...await enPag(p, 75, 59)); await p.waitForTimeout(300); ok(/parte marcada para borrar/.test(await avisos(p)), 'editar una línea con una zona sensible explica qué hacer');
  await mas(p, 'Buscar y reemplazar'); await p.locator('#f-reemplazar input[type=text]').nth(0).fill('planos'); await p.waitForTimeout(800); ok(/líneas con una parte marcada/.test(await p.locator('dialog[open]').innerText()), 'y buscar y reemplazar también');
});
await caso('nota', async () => {
  for (const w of [900, 390]) { const p = await nueva(await pdf(4), w); await p.click('.herr:has-text("Nota")'); const pt = await p.evaluate(() => { const l = document.querySelector('.lienzo').getBoundingClientRect(); for (let y = l.bottom - 50; y > l.top; y -= 10) if (document.elementFromPoint(l.left + l.width / 2, y)?.closest('.pagina-marco')) return [l.left + l.width / 2, y]; }); await p.mouse.click(...pt); await p.waitForTimeout(500); const n = await p.locator('.lienzo .nota-icono').boundingBox(), v = await p.locator('.lienzo').boundingBox(); ok(n && n.y + n.height <= v.y + v.height, `a ${w} px la nota nueva queda a la vista`); }
});
await caso('deshacer', async () => {
  const p = await nueva(await pdf(8)); await p.keyboard.press('t'); await p.mouse.click(...await enPag(p, 200, 300)); await p.waitForSelector('.texto-editable'); await p.keyboard.type('Nuevo texto'); await p.locator('.props button[aria-label*="egrita"], .props button[title*="egrita"]').first().click(); await p.waitForTimeout(150); await p.click('[aria-label="Deshacer"]'); await p.waitForTimeout(250); ok(await p.locator('.lienzo .obj-texto').count() === 0, 'un texto nuevo con negrita se deshace de una vez');
  await p.click('[aria-label="Rehacer"]'); await p.waitForTimeout(250); ok(/Nuevo texto/.test(await p.locator('.lienzo .obj-texto').innerText()), 'y se rehace'); await p.locator('.lienzo .obj-texto').click({ force: true }); const t = p.locator('.props input[type=number]').first(), v = await t.inputValue(); await t.focus(); await p.keyboard.press('ArrowUp'); const v2 = await t.inputValue(); await p.keyboard.press('Control+z'); await p.waitForTimeout(250); ok(v2 !== v && await t.inputValue() === v, `Ctrl+Z vale en un cuadro numérico (${v} → ${v2} → ${await t.inputValue()})`);
  const q = await nueva(await pdf(8)); await forma(q); await q.keyboard.press('Escape'); await q.keyboard.press('End'); await q.waitForTimeout(900); const antes = await actual(q); await q.keyboard.press('Control+z'); await q.waitForTimeout(900); ok(!antes.includes(0) && (await actual(q)).includes(0), `deshacer lleva a la página del cambio (${antes} → ${await actual(q)})`);
});
await caso('indice', async () => {
  for (const w of [1242, 900, 390]) { const p = await nueva(await pdf(6, true), w); await p.click('.abrir-mini'); await p.click('[role="tab"]:has-text("Índice")'); if (w === 900) await p.screenshot({ path: OUT + 'r4-indice.png' }); await p.click('.indice button:has-text("Capitulo final")'); await p.waitForTimeout(900); ok((await actual(p)).includes(5) && !await p.locator('.miniaturas').isVisible(), `a ${w} px el índice se abre, lleva al capítulo y se cierra`); }
  const p = await nueva(await pdf(2)); ok(!await p.locator('.abrir-mini').isVisible(), 'en pantallas anchas no hay botón de más');
});
await caso('teclado', async () => {
  const p = await nueva(await pdf(6)); await p.click('.herr:has-text("Páginas")'); await p.waitForSelector('.organizar'); await p.locator('.tarjeta-hoja').nth(1).click(); await p.locator('.tarjeta-hoja').nth(2).click(); await p.locator('[aria-label="Mover página 2 a la derecha"]').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(250); const d = await guardar(p, 'r4-mover.pdf'); ok(Array.from({ length: 6 }, (_, i) => texto(d, i).match(/Hoja (\d)/)[1]).join('') === '142356', 'con teclado, las elegidas se mueven juntas');
  await p.keyboard.press('Delete'); await p.waitForTimeout(250); ok(await p.locator('.tarjeta-hoja').count() === 4, 'Supr elimina las páginas elegidas'); await p.keyboard.press('Control+a'); ok(/4 seleccionadas/.test(await p.locator('.org-sel').innerText()), 'Ctrl+A elige todas las páginas'); await p.keyboard.press('Escape'); ok(/Ninguna/.test(await p.locator('.org-sel').innerText()), 'Esc quita la selección');
});
ok(!errores.length, 'sin errores de página ' + errores.join(' | ')); await b.close();
