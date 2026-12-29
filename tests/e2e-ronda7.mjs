// Ronda 7: elegir texto con el ratón → «Editar» → escribir → salir, varias veces seguidas.
// Antes, tras la primera vez, la herramienta quedaba en «Editar texto» y ya no se podía elegir texto.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
const errores = []; p.on('pageerror', e => errores.push(e.message));
await p.addInitScript(() => { delete window.showSaveFilePicker; });
await p.goto(URL);
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]);
await fc.setFiles('tests/muestras/texto-largo.pdf');
await p.waitForSelector('.pagina canvas'); await p.waitForSelector('.pagina-marco[data-indice="0"] .textLayer span');
const herr = () => p.evaluate(() => [...document.querySelectorAll('.herr')].find(h => h.getAttribute('aria-pressed') === 'true' || h.classList.contains('activa'))?.textContent?.trim());
const cap = await p.locator('.pagina-marco[data-indice="0"] .capa').boundingBox();
for (let i = 0; i < 4; i++) {
  ok(await herr() === 'Seleccionar', `vuelta ${i + 1}: la herramienta es Seleccionar`);
  const sb = await p.locator('.pagina-marco[data-indice="0"] .textLayer span:not([hidden])').nth(2 + i * 4).boundingBox(), y = sb.y + sb.height / 2;
  await p.mouse.move(sb.x + 2, y); await p.mouse.down(); await p.mouse.move(sb.x + Math.min(sb.width - 2, 200), y, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(300);
  ok(await p.locator('.barra-texto').count() === 1, `vuelta ${i + 1}: se eligió texto y salió la barra`);
  if (!await p.locator('.barra-texto').count()) continue;
  await p.click('.barra-texto button:has-text("Editar")'); await p.waitForSelector('.texto-editable');
  await p.keyboard.type(' X'); await p.mouse.click(cap.x + 8, cap.y + cap.height - 8); await p.waitForTimeout(400);
}
// Si se cambia de herramienta a mano mientras se escribe, se respeta.
await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.pagina-marco[data-indice="0"] .bloque');
await p.locator('.pagina-marco[data-indice="0"] .bloque').first().click(); await p.waitForSelector('.texto-editable');
await p.mouse.click(cap.x + 8, cap.y + cap.height - 8); await p.waitForTimeout(400);
ok(await herr() === 'Editar texto', 'con «Editar texto» elegido a mano, sigue en esa herramienta tras editar');
// PDF con imagen de fondo (membrete o escaneo con texto encima): un clic en el margen no la convierte en foto.
const p2 = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); p2.on('pageerror', e => errores.push(e.message));
await p2.goto(URL);
const [fc2] = await Promise.all([p2.waitForEvent('filechooser'), p2.click('text=Elegir PDF')]);
await fc2.setFiles('tests/muestras/fondo.pdf');
await p2.waitForSelector('.pagina canvas'); await p2.click('.herr:has-text("Editar texto")');
await p2.waitForSelector('.pagina-marco[data-indice="0"] .bloque'); await p2.waitForTimeout(4000);
const c2 = await p2.locator('.pagina-marco[data-indice="0"] .capa').boundingBox();
ok(await p2.locator('.pagina-marco[data-indice="0"] .img-original').count() === 0, 'la imagen de fondo no se ofrece como foto para mover');
for (const [x, y] of [[0.5, 0.9], [0.03, 0.5], [0.5, 0.33]]) { await p2.mouse.click(c2.x + c2.width * x, c2.y + c2.height * y); await p2.waitForTimeout(300); }
ok(await p2.locator('.pagina-marco[data-indice="0"] .obj-imagen').count() === 0, 'clics en el margen y entre párrafos no crean una foto que tape la página');
for (let k = 0; k < 3; k++) {
  const bb = await p2.locator('.pagina-marco[data-indice="0"] .bloque').nth(k).boundingBox();
  await p2.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await p2.waitForTimeout(400);
  ok(await p2.locator('.texto-editable').count() === 1, `párrafo ${k + 1} sobre el fondo se abre para editar`);
  await p2.keyboard.type(' X'); await p2.mouse.click(c2.x + c2.width * 0.5, c2.y + c2.height * 0.95); await p2.waitForTimeout(400);
}
// Una foto movida encima del texto no impide editarlo.
const p3 = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage(); p3.on('pageerror', e => errores.push(e.message));
await p3.goto(URL);
const [fc3] = await Promise.all([p3.waitForEvent('filechooser'), p3.click('text=Elegir PDF')]);
await fc3.setFiles('tests/muestras/informe.pdf');
await p3.waitForSelector('.pagina canvas'); await p3.click('.herr:has-text("Editar texto")');
await p3.waitForSelector('.pagina-marco[data-indice="0"] .img-original', { timeout: 60000 });
const im = await p3.locator('.pagina-marco[data-indice="0"] .img-original').boundingBox(), bl3 = await p3.locator('.pagina-marco[data-indice="0"] .bloque').first().boundingBox();
await p3.mouse.move(im.x + 20, im.y + 20); await p3.mouse.down(); await p3.mouse.move(bl3.x + 10, bl3.y + 5, { steps: 8 }); await p3.mouse.up(); await p3.waitForTimeout(300);
await p3.mouse.click(bl3.x + bl3.width / 2, bl3.y + bl3.height / 2); await p3.waitForTimeout(400);
ok(await p3.locator('.texto-editable').count() === 1, 'con una foto movida encima, el texto de debajo se sigue editando');
ok(!errores.length, `sin errores (${errores.join(' | ')})`);
await b.close();
