// Prueba de punta a punta: abrir, editar texto original, mover foto original, añadir texto, dibujar, guardar y verificar el PDF.
import { createRequire } from 'node:module';
import * as mupdf from 'mupdf';
import { readFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = process.env.OUT || 'tests/salida'; mkdirSync(OUT, { recursive: true });
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
const p = await ctx.newPage();
const errores = []; p.on('pageerror', e => errores.push(e.message)); p.on('console', m => m.type() === 'error' && errores.push(m.text()));
await p.addInitScript(() => { delete window.showSaveFilePicker; localStorage.setItem('editor-pdf-tema', 'claro'); });
await p.goto(URL);
await p.screenshot({ path: `${OUT}/01-inicio.png` });

// Abrir
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]);
await fc.setFiles('tests/muestras/informe.pdf');
await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(800);
await p.screenshot({ path: `${OUT}/02-abierto.png` });
ok(await p.locator('.pagina').count() === 3, '3 páginas abiertas');

// Editar texto original
await p.click('.herr:has-text("Editar texto")');
await p.waitForSelector('.pagina-marco[data-indice="0"] .bloque');
const bloques = p.locator('.pagina-marco[data-indice="0"] .bloque');
ok(await bloques.count() >= 4, `bloques detectados: ${await bloques.count()}`);
const par = p.locator('.pagina-marco[data-indice="0"] .bloque').nth(1);
await par.click();
await p.waitForSelector('.texto-editable');
await p.keyboard.press('Control+A'); await p.keyboard.type('Texto NUEVO escrito por el editor de prueba.');
await p.click('.pagina-marco[data-indice="0"] .capa', { position: { x: 500, y: 60 } });
await p.waitForTimeout(400);
// Motor y foto original
await p.waitForFunction(() => document.querySelectorAll('.pagina-marco[data-indice="0"] .img-original').length > 0, null, { timeout: 60000 }).catch(() => {});
const nimg = await p.locator('.pagina-marco[data-indice="0"] .img-original').count();
ok(nimg === 1, `imagen original detectada (${nimg})`);
if (nimg) {
  const bx = await p.locator('.pagina-marco[data-indice="0"] .img-original').boundingBox();
  await p.mouse.move(bx.x + 40, bx.y + 40); await p.mouse.down(); await p.mouse.move(bx.x + 240, bx.y + 20, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(300);
}
await p.screenshot({ path: `${OUT}/03-editado.png` });

// Añadir texto
await p.click('.herr:has-text("Añadir texto")');
await p.click('.pagina-marco[data-indice="0"] .capa', { position: { x: 300, y: 700 } });
await p.keyboard.type('Añadido con ñ y tildes áéí');
await p.click('.herr:has-text("Seleccionar")'); await p.waitForTimeout(200);
// Dibujar
await p.click('.herr:has-text("Dibujar")');
const cap = await p.locator('.pagina-marco[data-indice="0"] .capa').boundingBox();
await p.mouse.move(cap.x + 350, cap.y + 600); await p.mouse.down(); for (let i = 0; i < 10; i++) await p.mouse.move(cap.x + 350 + i * 12, cap.y + 600 + (i % 2) * 20); await p.mouse.up();
// Resaltar sobre "Texto en Times"
await p.click('.herr:has-text("Resaltar")');
await p.waitForTimeout(300);
await p.mouse.move(cap.x + 58, cap.y + 197); await p.mouse.down(); await p.mouse.move(cap.x + 200, cap.y + 199, { steps: 5 }); await p.mouse.up();
await p.screenshot({ path: `${OUT}/04-anotado.png` });
// Deshacer / rehacer
await p.keyboard.press('Escape');
const antes = await p.locator('.lienzo .obj').count(); await p.keyboard.press('Control+z'); const tras = await p.locator('.lienzo .obj').count(); await p.keyboard.press('Control+y');
ok(tras === antes - 1 && await p.locator('.lienzo .obj').count() === antes, `deshacer/rehacer (${antes}→${tras}→${await p.locator('.lienzo .obj').count()})`);

// Guardar
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('button:has-text("Guardar PDF")')]);
const ruta = `${OUT}/resultado.pdf`; await dl.saveAs(ruta);
await p.screenshot({ path: `${OUT}/05-guardado.png` });

// Verificar el PDF
const doc = mupdf.Document.openDocument(readFileSync(ruta), 'application/pdf');
const t0 = doc.loadPage(0).toStructuredText().asText();
ok(doc.countPages() === 3, 'el PDF tiene 3 páginas');
ok(t0.includes('Texto NUEVO'), 'el texto nuevo está en el PDF');
ok(!t0.includes('contratos con los proveedores'), 'el texto original reemplazado ya no existe');
ok(t0.includes('Texto en Times que no se toca'), 'el texto no tocado sigue intacto');
ok(t0.includes('Añadido con ñ y tildes áéí'), 'texto añadido con acentos');
const imgs = []; doc.loadPage(0).toStructuredText('preserve-images').walk({ onImageBlock(bb) { imgs.push(bb); } });
ok(imgs.length === 1, `una sola imagen en la página 1 (${imgs.length})`);
if (imgs[0]) ok(imgs[0][0] > 150, `la imagen se movió a la derecha (x=${imgs[0][0].toFixed(0)})`);
ok(doc.loadPage(2).getBounds()[2] > 800, 'la página girada conserva su giro');
ok(errores.length === 0, 'sin errores en consola' + (errores.length ? ': ' + errores.join(' | ') : ''));
await b.close();
