// Ronda 3: color a zoom bajo, interlineado y justificado, párrafo entero tras reemplazar, búsqueda, Excel, mover páginas, foco.
import { createRequire } from 'node:module';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as mupdf from 'mupdf';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', M = 'tests/muestras/', OUT = 'tests/salida/'; mkdirSync(OUT, { recursive: true });
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch(), errores = [];
const pdf = async fn => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); fn((g, x, y, s, size = 12, o = {}) => g.drawText(s, { x, y, size, font: f, ...o }), f, d); return { name: 'prueba.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }; };
async function nueva(f) { const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(); p.on('pageerror', e => errores.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); return p; }
async function guardar(p, n) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('button:has-text("Guardar PDF")')]); await d.saveAs(OUT + n); return mupdf.Document.openDocument(readFileSync(OUT + n), 'application/pdf').asPDF(); }
const lineas = (d, i = 0) => JSON.parse(d.loadPage(i).toStructuredText('preserve-whitespace').asJSON()).blocks.flatMap(b => (b.lines || []).map(l => ({ t: l.text.trim(), x: l.bbox.x, y: l.y, w: l.bbox.w }))).sort((a, b) => a.y - b.y || a.x - b.x);
const mas = async (p, t) => { await p.click('.herr:has-text("Más")'); await p.click(`dialog button:has-text("${t}")`); };
async function reemplazar(p, q, por) { await mas(p, 'Buscar y reemplazar'); const i = p.locator('#f-reemplazar input[type=text]'); await i.nth(0).fill(q); await i.nth(1).fill(por); await p.waitForFunction(() => /Aparece \d/.test(document.querySelector('dialog[open]')?.innerText ?? '')); await p.click('dialog[open] .btn-primario'); await p.waitForSelector('dialog[open]', { state: 'detached' }); await p.waitForTimeout(250); }
const editar = async (p, n, fin) => { await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.bloque'); await p.locator('.bloque').nth(n).click(); await p.waitForSelector('.texto-editable'); await p.keyboard.press('Control+End'); await p.keyboard.type(fin); await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
async function caso(n, f) { if (process.argv[2] && !n.includes(process.argv[2])) return; try { await f(); } catch (e) { ok(false, `${n}: ${String(e.message).slice(0, 300)}`); } }
// Párrafo justificado como el de un procesador de textos: 12 pt con 20 pt entre líneas.
const PARR = ['El presente informe resume los avances del proyecto durante', 'el primer trimestre del año, con énfasis en las obras que se', 'entregaron a tiempo y en las que requieren una ampliación', 'de plazo.'];
const justo = (t, f, g, y) => PARR.forEach((s, i) => { const ps = s.split(' '), w = f.widthOfTextAtSize(s, 12), e = i < 3 ? (360 - w) / (ps.length - 1) : 0; let x = 60; ps.forEach(q => { t(g, x, y - i * 20, q); x += f.widthOfTextAtSize(q + ' ', 12) + e; }); });

await caso('color', async () => {
  for (const [z, n] of [[4, '48 %'], [6, '33 %']]) {
    const p = await nueva(await pdf((t, f, d) => t(d.addPage([595, 842]), 60, 700, 'Texto negro pequeño para editar', 9))); for (let i = 0; i < z; i++) await p.click('[aria-label="Alejar"]'); await p.waitForTimeout(400); await editar(p, 0, ' bien');
    const c = new Set(), d = await guardar(p, 'r3-color.pdf'); const dev = new mupdf.Device({ fillText(t, m, cs, col) { c.add(col.map(v => Math.round(v * 255)).join()); } }); d.loadPage(0).run(dev, mupdf.Matrix.identity); dev.close(); ok(c.size === 1 && /^0(,0)*$/.test([...c][0]), `editar al ${n} conserva el negro (${[...c].join(' | ')})`);
  }
});
await caso('parrafo', async () => {
  const p = await nueva(await pdf((t, f, d) => { const g = d.addPage([595, 842]); justo(t, f, g, 700); t(g, 60, 600, 'Texto siguiente'); })); await editar(p, 0, ' Fin'); await p.screenshot({ path: OUT + 'r3-parrafo.png' });
  const l = lineas(await guardar(p, 'r3-parrafo.pdf')), ys = [...new Set(l.map(x => Math.round(x.y)))], der = Math.max(...l.filter(x => Math.round(x.y) === ys[0]).map(x => x.x + x.w));
  ok(Math.abs(ys[0] - 142) < 1.1 && Math.abs(ys[1] - ys[0] - 20) < 1.1 && Math.abs(ys[3] - 202) < 1.6 && ys.length === 5, `editar un párrafo conserva la altura de sus líneas (${ys})`); ok(Math.abs(der - 420) < 2, `y sigue justificado (${der.toFixed(1)})`);
});
await caso('reemplazo', async () => {
  const p = await nueva(await pdf((t, f, d) => justo(t, f, d.addPage([595, 842]), 700))); await reemplazar(p, 'avances', 'progresos'); ok(await p.locator('.lienzo .obj').count() === 1, 'tras reemplazar, el párrafo sigue siendo uno solo'); await p.waitForTimeout(300);
  const s = lineas(await guardar(p, 'r3-reemplazo.pdf')).map(x => x.t).join(' ').replace(/\s+/g, ' '); ok(/resume los progresos del proyecto/.test(s) && /de plazo\./.test(s), 'y no pierde texto');
});
await caso('busqueda', async () => {
  const p = await nueva(await pdf((t, f, d) => { const g = d.addPage([595, 842]); t(g, 60, 780, 'Arriba'); t(g, 60, 40, 'Palabra escondida'); })); await p.fill('#buscar', 'escondida'); await p.press('#buscar', 'Enter'); await p.waitForTimeout(1200);
  const r = await p.locator('.resultado.actual').first().boundingBox(); ok(r && r.y > 60 && r.y < 740, `la búsqueda muestra el primer resultado aunque esté al pie (${r?.y.toFixed(0)})`);
});
await caso('excel', async () => {
  const xls = async (p, n) => { await mas(p, 'Pasar tablas'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('dialog button:has-text("Crear Excel")')]); await d.saveAs(OUT + n); return execFileSync('python', ['-I', '-c', "import zipfile,sys;sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read('xl/worksheets/sheet1.xml'))", OUT + n]).toString('utf8'); };
  const p = await nueva(await pdf((t, f, d) => { const g = d.addPage([595, 842]); [['Producto', 'Total'], ['Arroz', '340.00'], ['Leche', '55.00']].forEach((r, i) => r.forEach((s, k) => t(g, 100 + i * 20, 100 + k * 200, s, 12, { rotate: degrees(90) }))); }));
  await reemplazar(p, '340.00', '999.00'); const h = await xls(p, 'r3-acostada.xlsx'); ok(/>999</.test(h) && />55</.test(h) && !/340/.test(h), 'lo editado en una página acostada llega al Excel');
  const q = await nueva(M + 'formulario.pdf'); const i = q.locator('input.campo-form:not([type=checkbox]):not([type=radio])').first(); await i.fill('Rosa Díaz'); await i.blur(); ok(/Rosa Díaz/.test(await xls(q, 'r3-formulario.xlsx')), 'los campos rellenados llegan al Excel');
});
await caso('paginas', async () => {
  const cinco = await pdf((t, f, d) => { for (let i = 1; i <= 5; i++) t(d.addPage([595, 842]), 60, 700, `Hoja ${i}`); }), orden = d => Array.from({ length: d.countPages() }, (_, i) => lineas(d, i)[0].t.slice(-1)).join('');
  const ir = async (p, a, c, lado) => { const A = await p.locator('.tarjeta').nth(a).boundingBox(), C = await p.locator('.tarjeta').nth(c).boundingBox(); await p.mouse.move(A.x + A.width / 2, A.y + 60); await p.mouse.down(); await p.mouse.move(C.x + C.width * lado, C.y + 60, { steps: 12 }); await p.waitForTimeout(80); await p.mouse.up(); await p.waitForTimeout(200); };
  const p = await nueva(cinco); await p.click('.herr:has-text("Páginas")'); await p.waitForSelector('.rejilla'); await ir(p, 0, 2, 0.1); ok(orden(await guardar(p, 'r3-a.pdf')) === '21345', 'arrastrar hacia adelante deja la página donde indica la línea'); await ir(p, 0, 4, 0.9); ok(orden(await guardar(p, 'r3-b.pdf')) === '13452', 'se puede soltar al final');
  await p.locator('.tarjeta-hoja').nth(1).click(); await p.locator('.tarjeta-hoja').nth(3).click(); await ir(p, 3, 0, 0.1); const o = orden(await guardar(p, 'r3-c.pdf')); ok(o === '35142', `las seleccionadas se mueven juntas (${o})`);
  await p.locator('.tarjeta').nth(0).locator('[title="Girar"]').click(); await p.waitForTimeout(200); const m = await p.locator('.tarjeta .mini-hoja').first().boundingBox(); ok(m.width <= 151 && m.height < m.width, `una hoja girada cabe en su sitio (${m.width.toFixed(0)}×${m.height.toFixed(0)})`);
});
await caso('teclado', async () => {
  const p = await nueva(M + 'informe.pdf'); await p.keyboard.press('e'); await p.waitForSelector('.bloque'); await p.locator('.bloque').nth(1).focus(); await p.keyboard.press('Enter'); await p.waitForSelector('.texto-editable'); await p.keyboard.type('X'); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  ok(await p.evaluate(() => !!document.activeElement.closest('[data-obj]')), 'al terminar con Esc el foco sigue en ese texto'); await p.locator('.bloque').nth(1).focus(); await p.keyboard.press('Enter'); await p.waitForSelector('.texto-editable'); await p.keyboard.press('Escape'); await p.waitForTimeout(250); ok(await p.evaluate(() => !!document.activeElement.closest('[data-bloque], [data-obj]')), 'también si no se cambió nada');
  await p.click('[aria-label="Ver la página completa"]'); await p.waitForTimeout(700); const r = await p.locator('.pagina-marco').first().boundingBox(); ok(r.y > 45 && r.y + r.height < 775, `«Ver la página completa» la muestra entera (${r.y.toFixed(0)} a ${(r.y + r.height).toFixed(0)})`); await p.screenshot({ path: OUT + 'r3-completa.png' });
});
ok(!errores.length, 'sin errores de página ' + errores.join(' | ')); await b.close();
