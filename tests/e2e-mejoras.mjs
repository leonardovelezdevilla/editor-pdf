// Girar, recortar, seleccionar con recuadro, alinear y «Página X de Y». La pantalla y el PDF exportado se comparan píxel a píxel.
import { createRequire } from 'node:module';
import * as mupdf from 'mupdf';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', OUT = 'tests/salida';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();
async function nueva(f) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(); p.errores = [];
  p.on('pageerror', e => p.errores.push(e.message)); p.on('console', m => m.type() === 'error' && !/fetching the script/.test(m.text()) && p.errores.push(m.text()));
  await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(600); return p;
}
async function guardar(p, n) { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 90000 }), p.click('button:has-text("Guardar PDF")')]); await dl.saveAs(`${OUT}/${n}`); return mupdf.Document.openDocument(readFileSync(`${OUT}/${n}`), 'application/pdf'); }
const capa = (p, i = 0) => p.locator(`.pagina-marco[data-indice="${i}"]`).boundingBox();
const objs = (p, i) => p.locator(`.pagina-marco[data-indice="${i}"] .obj`);
const caja = async l => { const c = await l.boundingBox(); return { ...c, cx: c.x + c.width / 2, cy: c.y + c.height / 2 }; };
async function arrastrar(p, x0, y0, x1, y1) { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 3 }); await p.mouse.move(x1, y1, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(80); }
const limpio = (p, n) => ok(p.errores.length === 0, `${n} sin errores ${p.errores.join('|')}`);
// Puntos distintos (con 2 px de tolerancia por el suavizado de bordes) entre lo que se ve y el PDF, en una zona de la página visible.
// Un color vale si está entre los que hay alrededor en el PDF: en los bordes el navegador mezcla los dos colores vecinos.
async function comparar(p, d, i, nombre) {
  await p.keyboard.press('Escape'); await p.mouse.move(700, 20);
  await p.addStyleTag({ content: '.nav-pagina,.avisos{visibility:hidden}' }); await p.waitForTimeout(300);
  const c = await capa(p, i), l = await p.locator('.lienzo').boundingBox(), y0 = Math.max(0, Math.ceil(l.y - c.y)) + 4, y1 = Math.min(c.height, l.y + l.height - c.y) - 4;
  const png = await p.screenshot({ path: `${OUT}/${nombre}.png`, clip: { x: Math.round(c.x), y: Math.round(c.y + y0), width: Math.floor(c.width), height: Math.floor(y1 - y0) } });
  const a = new mupdf.Image(png).toPixmap(), z = d.loadPage(i).toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false, true);
  const lee = m => { const px = m.getPixels(), s = m.getStride(), n = m.getNumberOfComponents(); return (x, y) => { const o = y * s + x * n; return [px[o], px[o + 1], px[o + 2]]; }; }, A = lee(a), Z = lee(z);
  let mal = 0, total = 0; const W = Math.min(a.getWidth(), z.getWidth()), H = Math.min(a.getHeight(), z.getHeight() - y0);
  for (let y = 3; y < H - 3; y += 2) for (let x = 3; x < W - 3; x += 2) {
    const v = A(x, y); total++; const min = [255, 255, 255], max = [0, 0, 0];
    for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) Z(x + k, y + j + y0).forEach((q, m) => { min[m] = Math.min(min[m], q); max[m] = Math.max(max[m], q); });
    const igual = v.every((q, m) => q > min[m] - 40 && q < max[m] + 40);
    if (!igual) mal++;
  }
  ok(mal / total < 0.0005, `${nombre}: el PDF queda igual que la pantalla (${mal} de ${total} puntos distintos)`);
}
// Foto de prueba con cuatro colores
const foto = await (async () => { const q = await b.newPage({ viewport: { width: 400, height: 200 } });
  await q.setContent('<body style="margin:0;display:grid;grid-template:100px 100px/200px 200px"><i style="background:#d22"></i><i style="background:#2a4"></i><i style="background:#24d"></i><i style="background:#fb0"></i>');
  const buffer = await q.screenshot(); await q.close(); return { name: 'foto.png', mimeType: 'image/png', buffer }; })();
async function ponerFoto(p) { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.herr:has-text("Añadir imagen")')]); await fc.setFiles(foto); await p.waitForSelector('.obj-imagen.sel'); await p.waitForTimeout(100); }

// 1) Girar y recortar
{
  const p = await nueva('tests/muestras/escaneado.pdf'), im = p.locator('.lienzo .obj-imagen');
  await ponerFoto(p); let c = await caja(im); await arrastrar(p, c.cx, c.cy, c.cx + 60, c.cy + 260); c = await caja(im);
  const g = await caja(p.locator('.asa-giro'));
  await arrastrar(p, g.cx, g.cy, c.cx + 100, c.cy - 100 * Math.sqrt(3)); // 30°
  const campo = p.locator('.fila-giro input'); ok(Math.abs(+await campo.inputValue() - 30) <= 1, `el asa gira la imagen (${await campo.inputValue()}°)`);
  const se = await caja(p.locator('.asa-nw')), antes = await caja(p.locator('.asa-se')); await arrastrar(p, se.cx, se.cy, se.cx - 20, se.cy - 30);
  const tras = await caja(p.locator('.asa-se')); ok(Math.hypot(antes.cx - tras.cx, antes.cy - tras.cy) < 1.5, 'al agrandar una imagen girada, la esquina opuesta no se mueve');
  await im.dblclick(); await p.waitForSelector('.recorte');
  const w = await caja(p.locator('.corte-w')); await arrastrar(p, w.cx, w.cy, w.cx + 70, w.cy + 40);
  await p.screenshot({ path: `${OUT}/70-recortar.png` });
  const izq = +await p.locator('.campo:has-text("Izquierda") input').inputValue(); ok(izq > 10 && izq < 60, `el asa recorta por la izquierda (${izq} %)`);
  await p.locator('.campo:has-text("Izquierda") input').fill('50'); await p.locator('.campo:has-text("Arriba") input').fill('25'); await p.click('button:has-text("Listo")');
  ok(await p.locator('.recorte').count() === 0 && await p.locator('.recortada').count() > 0, 'el recorte se aplica');
  await p.screenshot({ path: `${OUT}/71-recortada.png` });
  const d = await guardar(p, 'girar-res.pdf'); await comparar(p, d, 0, '72-girada-y-recortada');
  const pdf = d.asPDF(), anchos = []; for (let i = 1; i < pdf.countObjects(); i++) { const o = pdf.newIndirect(i).resolve(); if (o.isDictionary() && String(o.get('Subtype')) === '/Image') anchos.push(`${o.get('Width')}x${o.get('Height')}`); }
  ok(anchos.includes('200x150') && !anchos.includes('400x200'), `lo recortado no queda dentro del PDF (${anchos.join(', ')})`);
  await p.keyboard.press('Control+z'); await p.waitForTimeout(80); ok(await p.locator('.lienzo .recortada').count() === 0, 'deshacer quita el recorte en un paso'); await p.keyboard.press('Control+y');
  await im.click(); await p.click('button:has-text("Quitar recorte")'); ok(await p.locator('.lienzo .recortada').count() === 0, 'quitar el recorte recupera la imagen completa');
  await im.dblclick(); await p.waitForSelector('.recorte'); await p.keyboard.press('Escape'); ok(await p.locator('.recorte').count() === 0 && await p.locator('.lienzo .recortada').count() === 0, 'Esc cancela el recorte');
  limpio(p, 'girar y recortar');
}
// 2) Todos los tipos girados se exportan igual
{
  const p = await nueva('tests/muestras/escaneado.pdf'), c = await capa(p), girar = async g => { await p.locator('.fila-giro input').fill(String(g)); await p.keyboard.press('Tab'); };
  const relleno = async (t, x, y) => { await p.keyboard.press('Escape'); await p.keyboard.press('m'); await p.click(`.opciones-relleno button:has-text("${t}")`); await p.mouse.click(c.x + x, c.y + y); await p.keyboard.press('Escape'); await p.mouse.click(c.x + x, c.y + y); };
  await p.keyboard.press('m'); await p.locator('.props input[type=range]').fill('40');
  await relleno('Visto', 100, 560); await girar(120); await relleno('Sello', 420, 560); await girar(-25);
  await relleno('Fecha', 160, 560); await girar(40);
  await p.keyboard.press('Escape'); await p.keyboard.press('r'); await p.click('button[aria-label="Círculo"]'); await arrastrar(p, c.x + 60, c.y + 420, c.x + 200, c.y + 460); await girar(60);
  await p.keyboard.press('Escape'); await p.keyboard.press('r'); await p.click('button[aria-label="Rectángulo"]'); await arrastrar(p, c.x + 300, c.y + 400, c.x + 440, c.y + 440); await girar(15);
  const d = await guardar(p, 'girados-res.pdf'); await comparar(p, d, 0, '73-todos-girados'); limpio(p, 'giros');
}
// 3) Página girada por el usuario: lo nuevo sale derecho y las flechas van hacia donde indican
{
  const p = await nueva('tests/muestras/informe.pdf');
  await p.click('.herr:has-text("Páginas")'); await p.locator('.tarjeta').first().locator('button[aria-label*="irar"]').first().click(); await p.click('.herr:has-text("Seleccionar")'); await p.waitForTimeout(700);
  const c = await capa(p); ok(c.width > c.height, 'la página está girada');
  const hoja = await caja(p.locator('.pagina-marco[data-indice="0"] .pagina')), mh = await caja(p.locator('.mini-hoja').first()), mi = await caja(p.locator('.mini-hoja > div').first());
  ok(Math.abs(hoja.cy - c.y - c.height / 2) < 1 && Math.abs(mh.cy - mi.cy) < 1, 'la página girada y su miniatura quedan en su sitio');
  await p.keyboard.press('t'); await p.mouse.click(c.x + 420, c.y + 420); await p.keyboard.type('Texto derecho'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  const t = await caja(p.locator('.lienzo .obj-texto')); ok(t.width > t.height * 3 && Math.abs(t.x - c.x - 420) < 6 && Math.abs(t.cy - c.y - 420) < 8, 'el texto nuevo sale derecho y donde se hizo clic');
  await p.locator('.lienzo .obj-texto').click(); const a = await caja(p.locator('.lienzo .obj-texto')); await p.keyboard.press('Shift+ArrowRight'); await p.keyboard.press('Shift+ArrowDown'); const z = await caja(p.locator('.lienzo .obj-texto'));
  ok(Math.abs(z.x - a.x - 10) < 1 && Math.abs(z.y - a.y - 10) < 1, 'las flechas mueven según la pantalla');
  await p.click('button[aria-label="Alinear a la derecha"]'); const r = await caja(p.locator('.lienzo .obj-texto')); ok(Math.abs(r.x + r.width - c.x - c.width) < 1.5, 'alinear a la derecha va a la derecha de la pantalla');
  await p.click('button[aria-label="Alinear al centro"]'); await p.keyboard.press('Escape');
  await p.locator('.lienzo .obj-texto').dblclick(); ok(await p.locator('.texto-editable').count() === 1, 'doble clic en un texto permite escribir'); await p.keyboard.press('End'); await p.keyboard.type(' ya'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  ok(/Texto derecho ya/.test(await p.locator('.lienzo .obj-texto').innerText()), 'y conserva lo escrito');
  await p.keyboard.press('m'); await p.click('.opciones-relleno button:has-text("Sello")'); await p.mouse.click(c.x + 200, c.y + 480); await ponerFoto(p); const f = await caja(p.locator('.lienzo .obj-imagen')); ok(f.width > f.height * 1.8, 'la imagen nueva sale derecha');
  const d = await guardar(p, 'pagina-girada-res.pdf'); await comparar(p, d, 0, '74-pagina-girada'); limpio(p, 'página girada');
}
// 4) Recuadro de selección, alinear, repartir y mover en grupo
{
  const p = await nueva('tests/muestras/escaneado.pdf'), c = await capa(p), o = objs(p, 0);
  for (const [x, y, w, h] of [[60, 420, 60, 30], [200, 450, 80, 40], [420, 480, 50, 50]]) { await p.keyboard.press('r'); await arrastrar(p, c.x + x, c.y + y, c.x + x + w, c.y + y + h); await p.keyboard.press('Escape'); }
  await arrastrar(p, c.x + 40, c.y + 400, c.x + 300, c.y + 470); ok(await p.locator('.lienzo .obj.sel').count() === 2, 'el recuadro elige lo que toca');
  ok(await p.locator('.asa').count() === 0, 'con varios elegidos no hay asas de tamaño');
  await p.keyboard.down('Shift'); await arrastrar(p, c.x + 400, c.y + 470, c.x + 500, c.y + 540); await p.keyboard.up('Shift'); ok(await p.locator('.lienzo .obj.sel').count() === 3, 'con Mayús se suman');
  await p.screenshot({ path: `${OUT}/75-varios.png` });
  await p.click('button[aria-label="Alinear arriba"]'); await p.click('button[aria-label="Repartir a lo ancho"]');
  const k = []; for (let i = 0; i < 3; i++) k.push(await caja(o.nth(i)));
  ok(k.every(x => Math.abs(x.y - k[0].y) < 0.6), 'alinear arriba'); const h1 = k[1].x - k[0].x - k[0].width, h2 = k[2].x - k[1].x - k[1].width; ok(Math.abs(h1 - h2) < 0.8, `repartir deja huecos iguales (${h1.toFixed(1)} y ${h2.toFixed(1)})`);
  await arrastrar(p, k[0].cx, k[0].cy, c.x - 200, k[0].cy); const m = []; for (let i = 0; i < 3; i++) m.push(await caja(o.nth(i)));
  ok(Math.abs((m[2].x - m[0].x) - (k[2].x - k[0].x)) < 0.8, 'contra el borde, el grupo conserva su disposición');
  await p.keyboard.press('Control+z'); await p.keyboard.press('Control+z'); await p.waitForTimeout(60); ok(Math.abs((await caja(o.nth(1))).x - c.x - 200) < 1.5, 'cada acción se deshace en un paso');
  await p.mouse.click(c.x + 300, c.y + 620); ok(await p.locator('.lienzo .obj.sel').count() === 0, 'un clic en un hueco quita la selección'); limpio(p, 'alinear');
}
// 5) Página X de Y
{
  const p = await nueva('tests/muestras/informe.pdf'), n = p.locator('.nav-pagina input'), v = async () => +await n.inputValue();
  ok(/de 3/.test(await p.locator('.nav-pagina').innerText()) && await v() === 1, 'muestra Página 1 de 3');
  await n.click(); await n.fill('2'); await p.keyboard.press('Enter'); await p.waitForTimeout(900); ok(await v() === 2 && Math.abs((await capa(p, 1)).y - 52) < 60, 'escribir 2 lleva a la página 2');
  await n.click(); await n.fill('99'); await p.keyboard.press('Enter'); await p.waitForTimeout(900); ok(await v() === 3 && await p.locator('[aria-label="Página siguiente"]').isDisabled(), 'un número de más lleva a la última');
  await p.keyboard.press('Home'); await p.waitForTimeout(900); ok(await v() === 1, 'Inicio vuelve a la primera');
  await p.mouse.move(640, 400); await p.mouse.wheel(0, 9000); await p.waitForTimeout(500); ok(await v() === 3, 'al bajar hasta el final marca la última');
  await p.locator('.zoom-val').waitFor(); for (let i = 0; i < 6; i++) await p.keyboard.press('Control+-'); await p.waitForTimeout(300); await p.keyboard.press('Home'); await p.waitForTimeout(600); await p.click('[aria-label="Página siguiente"]'); await p.waitForTimeout(800); ok(await v() === 2, 'con varias páginas a la vista, también');
  await p.screenshot({ path: `${OUT}/76-paginas.png` }); limpio(p, 'navegación');
  const q = await nueva('tests/muestras/escaneado.pdf'); ok(await q.locator('.nav-pagina').count() === 0, 'con una sola página no aparece');
}
await b.close();
