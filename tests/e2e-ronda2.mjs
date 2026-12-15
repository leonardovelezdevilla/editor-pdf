// Ronda 2: tablas a Excel e índice.
import { createRequire } from 'node:module';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', M = 'tests/muestras/', OUT = 'tests/salida/';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();
async function nueva(f) { const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(); p.errores = []; p.on('pageerror', e => p.errores.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(600); return p; }
const x = await PDFDocument.create(), f = await x.embedFont(StandardFonts.Helvetica), g = x.addPage([595, 842]);
const filas = [['Código', 'Descripción del producto', 'Cant.', 'Precio', 'Total'], ['01234567', 'Cemento gris 42,5 kg & cía <A>', '12', '28.50', '342.00'], ['A-200', 'Fierro corrugado', '1,250', '31.90', '39,875.00'], ['00310', 'Arena', '', '55.00', '(110.00)'], ['987654321012', 'Ladrillo', '3', '-4.5', '1.234,56']], xs = [50, 130, 320, 390, 470];
g.drawText('Presupuesto de obra - Lima 2026, cuadro resumen general de partidas y precios', { x: 50, y: 780, size: 13, font: f });
filas.forEach((r, i) => r.forEach((t, k) => { if (t) g.drawText(t, { x: k < 2 ? xs[k] : xs[k] + 55 - f.widthOfTextAtSize(t, 10), y: 740 - i * 20, size: 10, font: f }); }));
g.drawText('BORRADOR', { x: 120, y: 400, size: 60, font: f, rotate: degrees(45), opacity: 0.2 });
const p = await nueva({ name: 'cuadro.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await x.save()) });
await p.click('.herr:has-text("Más")'); await p.click('dialog button:has-text("Pasar tablas")'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('dialog button:has-text("Crear Excel")')]); await d.saveAs(OUT + 'cuadro.xlsx'); ok(d.suggestedFilename() === 'cuadro.xlsx', 'crea el Excel');
const hoja = execFileSync('python', ['-I', '-c', `import zipfile,xml.dom.minidom,sys
z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
[xml.dom.minidom.parseString(z.read(n)) for n in z.namelist()]
sys.stdout.buffer.write(z.read('xl/worksheets/sheet1.xml'))`, OUT + 'cuadro.xlsx']).toString('utf8');
const celda = r => { const m = hoja.match(new RegExp(`<c r="${r}"(?: t="inlineStr")?>(?:<v>([^<]*)</v>|<is><t[^>]*>([^<]*)</t></is>)`)); return m ? (m[1] !== undefined ? +m[1] : m[2]) : null; };
const esperado = { A2: 'Código', B2: 'Descripción del producto', E2: 'Total', A3: '01234567', B3: 'Cemento gris 42,5 kg &amp; cía &lt;A&gt;', C3: 12, D3: 28.5, E3: 342, C4: 1250, E4: 39875, A5: '00310', C5: null, D5: 55, E5: -110, A6: '987654321012', D6: -4.5, E6: 1234.56 };
const mal = Object.entries(esperado).filter(([r, v]) => celda(r) !== v).map(([r, v]) => `${r}: ${celda(r)} ≠ ${v}`); ok(!mal.length, 'filas, columnas, números y códigos en su sitio ' + mal.join(' | ')); ok(!/BORRADOR/.test(hoja), 'la marca de agua no entra en la tabla');
const q = await nueva(M + 'r1-completo.pdf'); await q.click('.miniaturas [role=tab]:has-text("Índice")'); const e = q.locator('.indice button'); ok(await e.count() > 0, `muestra el índice (${await e.allInnerTexts()})`); await e.last().click(); await q.waitForTimeout(700); const n = (await e.last().locator('small').innerText()); ok(await q.locator('.nav-pagina input').inputValue() === n, 'y lleva a la página'); await q.screenshot({ path: OUT + 'indice.png' });
ok(!p.errores.length && !q.errores.length, 'sin errores ' + [...p.errores, ...q.errores].join('|')); await b.close();
