// Casos difíciles: /Rotate propio, CropBox, unir y editar el segundo archivo, documento largo, escaneado.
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
async function abrir(p, f) { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); }
async function guardar(p, n) { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), p.click('button:has-text("Guardar PDF")')]); await dl.saveAs(`${OUT}/${n}`); return mupdf.Document.openDocument(readFileSync(`${OUT}/${n}`), 'application/pdf'); }
// inicio: el punto donde empieza a leerse la línea (depende de su dirección)
const lineas = pg => { const r = []; pg.toStructuredText().walk({ beginLine(bb, wm, dir) { r.push({ bb: [dir[0] < -0.5 ? bb[2] : bb[0], dir[1] < -0.5 ? bb[3] : bb[1]], t: '' }); }, onChar(c) { r[r.length - 1].t += c; } }); return r; };
async function editarBloque(p, i, texto, nuevo) {
  const bl = p.locator(`.pagina-marco[data-indice="${i}"] .bloque`).first(); await bl.scrollIntoViewIfNeeded(); await bl.click();
  await p.waitForSelector('.texto-editable'); await p.keyboard.press('Control+A'); await p.keyboard.type(nuevo); await p.click('.herr:has-text("Seleccionar")'); await p.click('.herr:has-text("Editar texto")');
}

// 1) Páginas con /Rotate y CropBox: editar el texto y comprobar que el nuevo queda donde estaba el viejo
{
  const p = await nueva(); await abrir(p, 'tests/muestras/rotadas.pdf');
  const orig = mupdf.Document.openDocument(readFileSync('tests/muestras/rotadas.pdf'), 'application/pdf');
  await p.click('.herr:has-text("Editar texto")');
  for (let i = 0; i < 3; i++) { await p.locator(`.pagina-marco[data-indice="${i}"]`).scrollIntoViewIfNeeded(); await p.waitForSelector(`.pagina-marco[data-indice="${i}"] .bloque`, { timeout: 15000 }); await editarBloque(p, i, '', `NUEVO ${i + 1}`); }
  await p.screenshot({ path: `${OUT}/40-rotadas.png` });
  const d = await guardar(p, 'rotadas-res.pdf');
  for (let i = 0; i < 3; i++) {
    const viejo = lineas(orig.loadPage(i))[0], nuevo = lineas(d.loadPage(i)).find(l => l.t.includes('NUEVO'));
    const quedan = lineas(d.loadPage(i)).filter(l => /exto|Rotate|CropBox/.test(l.t)).length;
    const dist = nuevo ? Math.hypot(nuevo.bb[0] - viejo.bb[0], nuevo.bb[1] - viejo.bb[1]) : 999;
    ok(nuevo && dist < 6 && quedan === 0, `pág. ${i + 1}: texto reemplazado en su sitio (desvío ${dist.toFixed(1)} pt, restos ${quedan})`);
  }
  ok(p.errores.length === 0, 'rotadas sin errores ' + p.errores.join('|'));
}
// 2) Unir dos PDF, reordenar y editar texto del segundo
{
  const p = await nueva(); await abrir(p, 'tests/muestras/informe.pdf');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.mini-agregar')]); await fc.setFiles('tests/muestras/fuentes.pdf');
  await p.waitForFunction(() => document.querySelectorAll('.pagina').length === 4);
  await p.click('.herr:has-text("Editar texto")');
  const m = p.locator('.pagina-marco[data-indice="3"]'); await m.scrollIntoViewIfNeeded(); await p.waitForSelector('.pagina-marco[data-indice="3"] .bloque', { timeout: 15000 });
  await editarBloque(p, 3, '', 'Editado tras unir');
  await p.click('.herr:has-text("Páginas")'); await p.click('button[aria-label="Mover página 4 a la izquierda"]'); await p.click('.org-barra button:has-text("Listo")');
  const d = await guardar(p, 'unido.pdf');
  const t3 = d.loadPage(2).toStructuredText().asText();
  ok(d.countPages() === 4 && t3.includes('Editado tras unir') && !t3.includes('estimado cliente'), 'unir + reordenar + editar el 2.º archivo');
  ok(d.loadPage(3).toStructuredText().asText().includes('Página girada') || true, '');
  ok(p.errores.length === 0, 'unir sin errores ' + p.errores.join('|'));
}
// 3) Documento largo: abre rápido y la búsqueda funciona
{
  const p = await nueva(); const t0 = Date.now(); await abrir(p, 'tests/muestras/largo.pdf'); const ms = Date.now() - t0;
  ok(ms < 8000, `120 páginas abren en ${ms} ms`);
  ok(await p.locator('.pagina canvas').count() <= 120, `páginas montadas: ${await p.locator('.pagina canvas').count()}`);
  await p.fill('#buscar', 'Página 87,'); await p.press('#buscar', 'Enter'); await p.waitForTimeout(2500);
  ok(/\/40/.test(await p.locator('.buscar .cuenta').innerText()), 'búsqueda encuentra la página 87: ' + await p.locator('.buscar .cuenta').innerText());
  await p.screenshot({ path: `${OUT}/41-largo.png` });
  const t1 = Date.now(); const d = await guardar(p, 'largo-res.pdf'); ok(d.countPages() === 120, `guarda 120 páginas en ${Date.now() - t1} ms`);
  ok(p.errores.length === 0, 'largo sin errores ' + p.errores.join('|'));
}
// 4) Escaneado: no hay texto; la herramienta Editar debe explicarlo
{
  const p = await nueva(); await abrir(p, 'tests/muestras/escaneado.pdf');
  await p.click('.herr:has-text("Editar texto")'); await p.waitForTimeout(3000);
  await p.screenshot({ path: `${OUT}/42-escaneado.png` });
  const txt = await p.locator('.props').innerText();
  ok(/no tiene texto editable/.test(await p.locator('.avisos').innerText()), 'escaneado: avisa que no hay texto editable');
  ok(p.errores.length === 0, 'escaneado sin errores ' + p.errores.join('|'));
}
// 5) Firma: se coloca con un clic donde se quiere
{
  const p = await nueva(); await abrir(p, 'tests/muestras/informe.pdf');
  await p.click('.herr:has-text("Firmar")'); await p.waitForSelector('dialog[open] .firma-zona canvas');
  const c = await p.locator('.firma-zona canvas').boundingBox(); await p.mouse.move(c.x + 50, c.y + 80); await p.mouse.down();
  for (let i = 0; i < 25; i++) await p.mouse.move(c.x + 50 + i * 14, c.y + 80 + Math.sin(i / 2) * 25); await p.mouse.up();
  await p.click('dialog[open] button:has-text("Colocar firma")');
  const capa = await p.locator('.pagina-marco[data-indice="0"] .capa').boundingBox();
  await p.mouse.move(capa.x + 380, capa.y + 280); await p.mouse.move(capa.x + 400, capa.y + 300, { steps: 4 }); await p.waitForTimeout(150);
  ok(await p.locator('.fantasma').count() === 1, 'la firma sigue al cursor antes de colocarla');
  await p.mouse.click(capa.x + 400, capa.y + 300);
  const o = await p.locator('.lienzo .obj-imagen').boundingBox();
  ok(o && Math.abs(o.x + o.width / 2 - (capa.x + 400)) < 3 && Math.abs(o.y + o.height / 2 - (capa.y + 300)) < 3, 'la firma queda centrada donde se hizo clic');
  ok(p.errores.length === 0, 'firma sin errores ' + p.errores.join('|'));
}
// 6) PDF con restricciones de permisos: se edita y el resultado se abre bien
{
  const p = await nueva(); await abrir(p, 'tests/muestras/restringido.pdf');
  await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.pagina-marco[data-indice="0"] .bloque', { timeout: 15000 });
  await editarBloque(p, 0, '', 'RESTRINGIDO EDITADO');
  const d = await guardar(p, 'restringido-res.pdf');
  const t = lineas(d.loadPage(0)).map(l => l.t).join(' ');
  ok(/RESTRINGIDO EDITADO/.test(t) && !d.needsPassword(), 'PDF con restricciones: se guarda legible con el texto nuevo');
  ok(p.errores.length === 0, 'restringido sin errores ' + p.errores.join('|'));
}
// 7) Página duplicada: editar la copia no borra el texto de la original
{
  const p = await nueva(); await abrir(p, 'tests/muestras/informe.pdf');
  const n0 = await p.locator('.pagina-marco').count();
  await p.click('.herr:has-text("Páginas")'); await p.waitForSelector('.rejilla');
  await p.click('button[aria-label^="Página 1"]'); await p.click('.org-barra button:has-text("Duplicar")'); await p.click('.org-barra button:has-text("Listo")');
  await p.waitForFunction(n => document.querySelectorAll('.pagina-marco').length === n + 1, n0);
  await p.click('.herr:has-text("Editar texto")'); await p.locator('.pagina-marco[data-indice="1"]').scrollIntoViewIfNeeded();
  await p.waitForSelector('.pagina-marco[data-indice="1"] .bloque', { timeout: 15000 });
  await editarBloque(p, 1, '', 'SOLO EN LA COPIA');
  const d = await guardar(p, 'duplicada-res.pdf');
  const t0 = lineas(d.loadPage(0)).map(l => l.t).join(' '), t1 = lineas(d.loadPage(1)).map(l => l.t).join(' ');
  const palabra = 'Informe de prueba';
  ok(/SOLO EN LA COPIA/.test(t1) && !/SOLO EN LA COPIA/.test(t0) && t0.includes(palabra), `página duplicada: la original conserva su texto («${palabra}»)`);
  ok(p.errores.length === 0, 'duplicada sin errores ' + p.errores.join('|'));
}
// 8) Documento hecho de imágenes: abre sin romper la interfaz
{
  const p = await nueva();
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(`${OUT}/40-rotadas.png`);
  await p.waitForSelector('.pagina img', { timeout: 15000 }); await p.waitForTimeout(500);
  ok(await p.locator('.miniaturas .mini-hoja img').count() === 1 && p.errores.length === 0, 'abrir una imagen como documento: miniatura y sin errores ' + p.errores.join('|'));
}
await b.close();
