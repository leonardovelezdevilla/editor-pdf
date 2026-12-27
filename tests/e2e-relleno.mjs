// Rellenar (marcas, fecha, sellos), copiar y pegar entre páginas, menú, orden, imágenes originales, listas y autoguardado.
import { createRequire } from 'node:module';
import * as mupdf from 'mupdf';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/'; const OUT = 'tests/salida';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();
async function nueva() {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }); const p = await ctx.newPage(); p.errores = [];
  p.on('pageerror', e => p.errores.push(e.message)); p.on('console', m => m.type() === 'error' && !/fetching the script/.test(m.text()) && p.errores.push(m.text()));
  await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL); return p;
}
async function elegir(p, f) { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); }
async function abrir(p, f) { await elegir(p, f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); }
async function guardar(p, n) { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), p.click('button:has-text("Guardar PDF")')]); await dl.saveAs(`${OUT}/${n}`); return mupdf.Document.openDocument(readFileSync(`${OUT}/${n}`), 'application/pdf'); }
const texto = pg => pg.toStructuredText().asText();
const pintar = pg => { const px = pg.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false, true), d = px.getPixels(), s = px.getStride(), n = px.getNumberOfComponents(); return (x, y) => [...d.slice(Math.round(y) * s + Math.round(x) * n, Math.round(y) * s + Math.round(x) * n + 3)]; };
const cerca = (a, c, t = 40) => a.every((v, i) => Math.abs(v - c[i]) < t);
const capa = (p, i = 0) => p.locator(`.pagina-marco[data-indice="${i}"] .capa`).boundingBox();
const objs = (p, i) => p.locator(`.pagina-marco[data-indice="${i}"] .obj:not(.fantasma-obj .obj)`);
const limpio = (p, n) => ok(p.errores.length === 0, `${n} sin errores ${p.errores.join('|')}`);

// 1) Rellenar sobre un escaneado: marcas seguidas, fecha y sello
{
  const p = await nueva(); await abrir(p, 'tests/muestras/escaneado.pdf'); const c = await capa(p);
  await p.click('.herr:has-text("Rellenar")');
  await p.locator('.props input[type=range]').fill('24');
  await p.mouse.move(c.x + 90, c.y + 480); await p.mouse.move(c.x + 100, c.y + 500, { steps: 3 }); await p.waitForTimeout(100);
  ok(await p.locator('.fantasma-obj .obj').count() === 1, 'la marca se ve bajo el cursor antes de ponerla');
  await p.mouse.click(c.x + 100, c.y + 500); await p.mouse.click(c.x + 150, c.y + 500);
  await p.click('.opciones-relleno button:has-text("Equis")'); await p.mouse.click(c.x + 200, c.y + 500);
  await p.click('.opciones-relleno button:has-text("Punto")'); await p.mouse.click(c.x + 250, c.y + 500);
  ok(await objs(p, 0).count() === 4, 'cuatro marcas puestas seguidas');
  await p.click('.opciones-relleno button:has-text("Fecha")'); await p.mouse.click(c.x + 300, c.y + 500);
  await p.click('.herr:has-text("Rellenar")'); await p.click('.opciones-relleno button:has-text("Sello")'); await p.click('.sellos button:has-text("RECIBIDO")');
  await p.mouse.click(c.x + 300, c.y + 580);
  await p.screenshot({ path: `${OUT}/60-rellenar.png` });
  const pg = (await guardar(p, 'relleno-res.pdf')).loadPage(0), t = texto(pg), color = pintar(pg);
  const h = new Date(), hoy = `${String(h.getDate()).padStart(2, '0')}/${String(h.getMonth() + 1).padStart(2, '0')}/${h.getFullYear()}`;
  ok(t.split(hoy).length === 3, `la fecha de hoy está como texto y en el sello (${hoy})`); ok(/RECIBIDO/.test(t), 'el sello se exporta con su texto');
  ok(cerca(color(250, 500), [26, 26, 26]) && cerca(color(200, 500), [26, 26, 26]), 'punto y equis quedan donde se hizo clic');
  limpio(p, 'rellenar');
}
// 2) Copiar y pegar en otra página, menú y orden
{
  const p = await nueva(); await abrir(p, 'tests/muestras/informe.pdf'); let c = await capa(p);
  const forma = async (x, y, color) => { await p.keyboard.press('r'); await p.mouse.move(c.x + x, c.y + y); await p.mouse.down(); await p.mouse.move(c.x + x + 100, c.y + y + 60, { steps: 4 }); await p.mouse.up();
    await p.locator('.campo:has-text("Relleno") .color').nth(color).click(); await p.keyboard.press('v'); };
  await forma(350, 400, 2); await forma(400, 430, 1); // roja y, encima, azul
  const z = { x: c.x + 420, y: c.y + 445 };
  await p.mouse.click(z.x, z.y, { button: 'right' }); await p.waitForSelector('.menu');
  await p.screenshot({ path: `${OUT}/61-menu.png` });
  ok(await p.evaluate(() => document.activeElement?.getAttribute('role')) === 'menuitem', 'el menú toma el foco');
  await p.click('.menu button:has-text("Enviar al fondo")'); await p.waitForTimeout(100);
  ok(await p.locator('.menu').count() === 0, 'el menú se cierra al elegir');
  await p.keyboard.press('Control+A'); await p.keyboard.press('Control+C');
  await p.locator('.mini').nth(1).click(); await p.waitForTimeout(900);
  await p.keyboard.press('Control+V'); await p.waitForTimeout(200);
  ok(await objs(p, 1).count() === 2 && await objs(p, 0).count() === 2, 'Ctrl+C y Ctrl+V copian a otra página');
  await p.keyboard.press('Control+X'); await p.waitForTimeout(150); const tras = await objs(p, 1).count();
  await p.keyboard.press('Control+V'); await p.waitForTimeout(150);
  ok(tras === 0 && await objs(p, 1).count() === 2, 'cortar y pegar');
  c = await capa(p, 1); const y = Math.max(c.y + 30, 200);
  await p.keyboard.press('Escape'); await p.mouse.click(c.x + 60, y, { button: 'right' }); await p.click('.menu button:has-text("Pegar aquí")'); await p.waitForTimeout(150);
  ok(await objs(p, 1).count() === 4, 'pegar aquí desde el menú');
  const d = await guardar(p, 'copiar-res.pdf'), c0 = pintar(d.loadPage(0)), c1 = pintar(d.loadPage(1));
  ok(c0(420, 445)[0] > 150 && c0(420, 445)[2] < 100, 'el orden de capas se respeta al guardar'); ok(c1(420, 445)[0] > 150, 'lo pegado queda en la misma posición de la otra página');
  await p.keyboard.press('Control+Z'); await p.waitForTimeout(100); ok(await objs(p, 1).count() === 2, 'deshacer quita lo pegado'); limpio(p, 'copiar');
}
// 3) Imágenes originales: mover el logo no borra el fondo; las giradas conservan su giro
{
  const p = await nueva(); await abrir(p, 'tests/muestras/imagenes.pdf');
  await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.pagina-marco[data-indice="0"] .img-original', { timeout: 20000 });
  let c = await capa(p);
  await p.mouse.move(c.x + 180, c.y + 202); await p.mouse.down(); await p.mouse.move(c.x + 380, c.y + 202, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(600);
  ok(await p.locator('.pagina-marco[data-indice="0"] .img-original').count() === 1, 'el fondo se puede seguir editando');
  await p.keyboard.press('Escape'); await p.click('.herr:has-text("Editar texto")');
  await p.mouse.click(c.x + 150, c.y + 437); ok(await p.locator('.texto-editable').count() === 1, 'el texto sobre un fondo se puede editar'); await p.keyboard.press('Escape');
  for (const i of [1, 2]) {
    await p.locator(`.pagina-marco[data-indice="${i}"]`).scrollIntoViewIfNeeded(); const im = p.locator(`.pagina-marco[data-indice="${i}"] .img-original`); await im.waitFor({ timeout: 15000 });
    await im.scrollIntoViewIfNeeded(); await im.click(); await p.waitForTimeout(300);
  }
  await p.screenshot({ path: `${OUT}/62-imagenes.png` });
  const orig = mupdf.Document.openDocument(readFileSync('tests/muestras/imagenes.pdf'), 'application/pdf'), d = await guardar(p, 'imagenes-res.pdf');
  const c0 = pintar(d.loadPage(0));
  ok(cerca(c0(180, 202), [200, 225, 255], 12), 'donde estaba el logo se ve el fondo'); ok(cerca(c0(380, 202), [200, 30, 30]), 'el logo está en su nuevo lugar');
  ok(cerca(c0(305, 165), [200, 225, 255], 12), 'el logo conserva su transparencia');
  for (const i of [1, 2]) {
    const a = pintar(orig.loadPage(i)), z = pintar(d.loadPage(i)), [x0, y0, x1, y1] = orig.loadPage(i).getBounds(); let mal = 0;
    for (let y = y0 + 5; y < y1 - 5; y += 9) for (let x = x0 + 5; x < x1 - 5; x += 9) if (!cerca(a(x, y), z(x, y), 60)) mal++;
    ok(mal <= 4, `pág. ${i + 1}: la imagen girada queda igual al convertirla (${mal} puntos distintos)`);
  }
  // borrar de verdad: el logo eliminado no queda dentro del archivo
  const p2 = await nueva(); await abrir(p2, 'tests/muestras/imagenes.pdf'); await p2.click('.herr:has-text("Editar texto")'); await p2.waitForSelector('.img-original', { timeout: 20000 }); c = await capa(p2);
  await p2.mouse.click(c.x + 180, c.y + 202); await p2.keyboard.press('Delete'); const d2 = (await guardar(p2, 'sin-logo.pdf')).asPDF(); let anchos = 0;
  for (let i = 1; i < d2.countObjects(); i++) { const o = d2.newIndirect(i).resolve(); if (o.isDictionary() && o.get('Subtype').toString() === '/Image' && !o.get('SMask').isNull()) anchos++; }
  ok(anchos === 0, 'la imagen eliminada no queda guardada dentro del PDF'); limpio(p, 'imágenes');
}
// 4) Lista desplegable: guarda el valor interno y muestra el texto
{
  const p = await nueva(); await abrir(p, 'tests/muestras/lista.pdf'); await p.locator('select.campo-form').selectOption({ label: 'México' });
  const d = await guardar(p, 'lista-res.pdf'), campo = d.asPDF().getTrailer().get('Root', 'AcroForm', 'Fields', 0);
  ok(campo.get('V').asString() === 'MX', `la lista guarda el valor interno (${campo.get('V').asString()})`);
  const t = []; d.loadPage(0).getWidgets().forEach(w => t.push(w.toDisplayList().toStructuredText().asText().trim())); ok(/México/.test(t.join()), `y muestra el texto (${t.join()})`); limpio(p, 'lista');
}
// 5) Autoguardado: se recupera, se borra al guardar y no deja copia de lo protegido
{
  const claves = p => p.evaluate(() => new Promise(r => { const q = indexedDB.open('editor-pdf', 1); q.onupgradeneeded = () => q.result.createObjectStore('trabajo'); q.onsuccess = () => { const s = q.result.transaction('trabajo').objectStore('trabajo').getAllKeys(); s.onsuccess = () => { q.result.close(); r(s.result.map(String)); }; }; }));
  const marca = async p => { const c = await capa(p); await p.keyboard.press('r'); await p.mouse.move(c.x + 300, c.y + 300); await p.mouse.down(); await p.mouse.move(c.x + 380, c.y + 350, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(2200); };
  const p = await nueva(); p.on('dialog', d => d.accept()); await abrir(p, 'tests/muestras/informe.pdf'); await marca(p);
  ok((await claves(p)).length >= 2, 'hay copia mientras se trabaja');
  await p.goto(URL); await p.click('button:has-text("Recuperar")'); await p.waitForSelector('.pagina canvas');
  ok(await objs(p, 0).count() === 1, 'se recupera el trabajo'); await guardar(p, 'recuperado.pdf'); await p.waitForTimeout(2200);
  ok((await claves(p)).length >= 2, 'una descarga puede cancelarse: la copia se conserva'); await p.click('.avisos button:has-text("Borrar la copia")'); await p.waitForTimeout(500); ok((await claves(p)).length === 0, 'y se puede borrar'); limpio(p, 'autoguardado');
  const q = await nueva(); await elegir(q, 'tests/muestras/protegido.pdf'); await q.fill('dialog[open] input[type=password]', 'abc123'); await q.click('dialog[open] button:has-text("Abrir")'); await q.waitForSelector('.pagina canvas'); await q.waitForTimeout(500); await marca(q);
  ok((await claves(q)).length === 0 && /no se guarda en el navegador/.test(await q.locator('.avisos').innerText()), 'un PDF con contraseña no deja copia y se avisa');
}
await b.close();
