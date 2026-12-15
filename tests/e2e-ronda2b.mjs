// Ronda 2, correcciones: PDF guardados (tablas, vecinas, giradas, datos sensibles) y uso (clic bajo marcas, formularios, pegar, cerrar, foco).
import { createRequire } from 'node:module';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { readFileSync, mkdirSync } from 'node:fs';
import * as mupdf from 'mupdf';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', M = 'tests/muestras/', OUT = 'tests/salida/'; mkdirSync(OUT, { recursive: true });
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch(), errores = [];
const pdf = async (fn, rot = 0) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), fb = await d.embedFont(StandardFonts.HelveticaBold), g = d.addPage([595, 842]); if (rot) g.setRotation(degrees(rot)); fn((x, y, s, size = 12, font = f) => g.drawText(s, { x, y, size, font }), f, fb, g); return { name: 'prueba.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }; };
async function nueva(f) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(); p.on('pageerror', e => errores.push(e.message));
  await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL);
  if (f) { await elegir(p, 'text=Elegir PDF', f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); } return p;
}
async function elegir(p, sel, f) { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await fc.setFiles(f); }
async function guardar(p, n) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('button:has-text("Guardar PDF")')]); await d.saveAs(OUT + n); return mupdf.Document.openDocument(readFileSync(OUT + n), 'application/pdf').asPDF(); }
const lineas = d => JSON.parse(d.loadPage(0).toStructuredText('preserve-whitespace').asJSON()).blocks.flatMap(b => (b.lines || []).map(l => ({ t: l.text.trim(), x: l.bbox.x, y: l.bbox.y, w: l.bbox.w, h: l.bbox.h })));
const mas = async (p, t) => { await p.click('.herr:has-text("Más")'); await p.click(`dialog button:has-text("${t}")`); };
async function reemplazar(p, q, por) { await mas(p, 'Buscar y reemplazar'); const i = p.locator('#f-reemplazar input[type=text]'); await i.nth(0).fill(q); await i.nth(1).fill(por); await p.waitForFunction(() => /Aparece \d/.test(document.querySelector('dialog[open]')?.innerText ?? '')); await p.click('dialog[open] .btn-primario'); await p.waitForSelector('dialog[open]', { state: 'detached' }); await p.waitForTimeout(250); }
const caja = p => p.locator('.pagina-marco[data-indice="0"]').boundingBox();
const escala = async (p, ancho = 595) => (await caja(p)).width / ancho;
async function arrastrar(p, x0, y0, x1, y1, ancho) { const c = await caja(p), k = await escala(p, ancho); await p.mouse.move(c.x + x0 * k, c.y + y0 * k); await p.mouse.down(); await p.mouse.move(c.x + x1 * k, c.y + y1 * k, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(150); }
const nObj = p => p.locator('.lienzo .obj').count();
async function caso(n, f) { if (process.argv[2] && !n.includes(process.argv[2])) return; try { await f(); } catch (e) { ok(false, `${n}: ${String(e.message).slice(0, 300)}`); } }

await caso('tabla', async () => {
  const p = await nueva(await pdf(t => { t(60, 780, 'Azucar rubia'); t(250, 780, '10'); t(440, 780, '8.50'); ['Juan Perez', 'Calle Las Flores 123', 'Lima', 'Peru'].forEach((s, i) => t(60, 700 - i * 13, s)); }));
  await reemplazar(p, 'Azucar', 'Sal'); await reemplazar(p, 'Lima', 'Cusco'); const l = lineas(await guardar(p, 'r2b-tabla.pdf')), en = s => l.find(x => x.t === s);
  ok(en('Sal rubia') && Math.abs(en('10')?.x - 250) < 2 && Math.abs(en('8.50')?.x - 440) < 2, 'reemplazar en una tabla no mueve las otras columnas');
  ok(['Juan Perez', 'Calle Las Flores 123', 'Cusco', 'Peru'].every(en) && Math.abs(en('Cusco').y - en('Calle Las Flores 123').y - 13) < 2, 'una dirección conserva sus líneas');
});
await caso('vecinas', async () => {
  for (const rot of [0, 90, 270]) {
    const p = await nueva(await pdf(t => ['Primera linea Agyj', 'Aqui vive Ana hoy', 'Tercera linea Agyj'].forEach((s, i) => t(60, 780 - i * 12, s, 12)), rot));
    await reemplazar(p, 'Ana', 'Eva'); const d = await guardar(p, `r2b-vecinas-${rot}.pdf`), s = lineas(d).map(x => x.t).join('|'); ok(/Primera linea Agyj/.test(s) && /Tercera linea Agyj/.test(s) && /vive Eva hoy/.test(s) && !/Ana/.test(s), `página a ${rot}°: cambiar una línea no borra las vecinas (${s})`);
  }
});
await caso('mixto', async () => {
  const p = await nueva(await pdf((t, f, fb) => { t(60, 780, 'El monto es '); t(60 + f.widthOfTextAtSize('El monto es ', 12), 780, '500 soles', 12, fb); t(60 + f.widthOfTextAtSize('El monto es ', 12) + fb.widthOfTextAtSize('500 soles', 12), 780, ' para el cliente.'); }));
  await reemplazar(p, 'cliente', 'comprador'); const d = await guardar(p, 'r2b-mixto.pdf'), j = JSON.parse(d.loadPage(0).toStructuredText('preserve-spans').asJSON()).blocks.flatMap(b => b.lines ?? []);
  ok(j.some(l => /500 soles/.test(l.text) && l.font.weight === 'bold'), 'cambiar una palabra conserva la negrita de las demás');
});
await caso('largo', async () => {
  const p = await nueva(await pdf((t, f) => { t(60, 780, 'Juan', 12); t(60, 765, 'Linea de abajo', 12); const s = 'INFORME ANUAL'; t((595 - f.widthOfTextAtSize(s, 20)) / 2, 600, s, 20); }));
  await reemplazar(p, 'Juan', 'Juan Carlos Rodriguez de la Torre'); await reemplazar(p, 'ANUAL', 'ANUAL DE ACTIVIDADES'); const l = lineas(await guardar(p, 'r2b-largo.pdf')), t = l.find(x => /INFORME/.test(x.t));
  ok(l.some(x => x.t === 'Juan Carlos Rodriguez de la Torre'), 'un texto más largo crece hacia el lado, sin pisar la línea de abajo'); ok(Math.abs(t.x + t.w / 2 - 297.5) < 3, 'un título centrado sigue centrado');
});
await caso('guion', async () => { const p = await nueva(await pdf(t => ['Toda la infor-', 'macion queda en el archivo'].forEach((s, i) => t(60, 780 - i * 14, s)))); await reemplazar(p, 'informacion', 'lista'); const s = lineas(await guardar(p, 'r2b-guion.pdf')).map(x => x.t).join(' '); ok(/Toda la lista queda en el archivo/.test(s), `encuentra palabras cortadas con guion (${s})`); });
await caso('giradas', async () => {
  for (const rot of [90, 270]) {
    const p = await nueva(await pdf(t => t(60, 780, 'Linea para probar la seleccion'), rot)), k = await escala(p, 842), c = await caja(p);
    await p.waitForFunction(() => document.querySelector('.textLayer span')); const r = await p.locator('.textLayer span').first().boundingBox(), x = (r.x - c.x) / k, y = (r.y - c.y) / k;
    ok(Math.abs(x - (rot === 90 ? 777 : 50)) < 8 && r.height > r.width * 5, `página a ${rot}°: la capa para seleccionar coincide con el texto (${x.toFixed(0)}, ${y.toFixed(0)})`);
    await p.click('.herr:has-text("Marcar")').catch(() => p.click('.herr:has-text("Resaltar")')); await p.click('.props button:has-text("Subrayar")'); const X = rot === 90 ? 783 : 59;
    await arrastrar(p, X, rot === 90 ? 62 : 533, X, rot === 90 ? 200 : 390, 842); const s = await p.evaluate(() => { const m = document.querySelector('.marca'); return m && { c: m.className, w: m.offsetWidth, h: m.offsetHeight }; }); ok(s && s.c.includes(`lado-${rot}`) && s.h > s.w * 4, `a ${rot}° el subrayado sigue la dirección del texto (${JSON.stringify(s)})`);
  }
});
await caso('trazo', async () => {
  const p = await nueva(await pdf(t => t(60, 780, 'Documento'))); await p.click('.herr:has-text("Dibujar")'); await arrastrar(p, 60, 300, 400, 300); await mas(p, 'Borrar datos sensibles'); await arrastrar(p, 150, 280, 250, 320);
  const d = await guardar(p, 'r2b-trazo.pdf'); let dentro = 0, fuera = 0; const pt = (x, y) => { const Y = 842 - y; if (x > 152 && x < 248 && (Math.abs(y - 300) < 15 || Math.abs(Y - 300) < 15)) dentro++; else if (x > 40 && x < 420) fuera++; };
  const dev = new mupdf.Device({ strokePath(path, s, m) { const f = (x, y) => pt(x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]); path.walk({ moveTo: f, lineTo: f, curveTo: (a, b, c, d, x, y) => f(x, y) }); } }); d.loadPage(0).run(dev, mupdf.Matrix.identity); dev.close();
  ok(!dentro && fuera > 2, `un trazo que entra en la zona sensible se corta (dentro ${dentro}, fuera ${fuera})`);
});
await caso('bajo marcas', async () => {
  const p = await nueva(M + 'informe.pdf'); await p.waitForSelector('.textLayer span'); const s = await p.locator('.textLayer span').first().boundingBox(); await p.click('.herr:has-text("Marcar")').catch(() => p.click('.herr:has-text("Resaltar")')); await p.click('.props button:has-text("Resaltar")');
  await p.mouse.move(s.x + 2, s.y + s.height / 2); await p.mouse.down(); await p.mouse.move(s.x + s.width - 4, s.y + s.height / 2, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.keyboard.press('v'); await p.waitForSelector('.textLayer span'); await p.waitForTimeout(200); ok(await nObj(p) === 1, 'resalta una línea');
  await p.mouse.move(s.x + 5, s.y + s.height / 2); await p.mouse.down(); await p.mouse.move(s.x + s.width * 0.6, s.y + s.height / 2, { steps: 5 }); await p.mouse.up(); ok((await p.evaluate(() => getSelection().toString())).length > 2, 'el texto resaltado se puede seleccionar');
  await p.keyboard.press('Escape'); await p.mouse.click(s.x + s.width * 0.8, s.y + s.height / 2); await p.waitForTimeout(150); ok(await p.locator('.obj[aria-selected=true], .obj.sel, .marco-sel, .asa').count() > 0 || /Resalt|Marca/.test(await p.locator('.props').innerText()), 'un clic elige el resaltado');
});
await caso('formulario', async () => {
  const p = await nueva(M + 'formulario.pdf'), i = p.locator('input.campo-form:not([type=checkbox]):not([type=radio])').first(); await i.click(); await p.keyboard.type('Rosa Díaz'); ok(/sin guardar/i.test(await p.locator('.archivo small').innerText()), 'lo escrito en un campo cuenta como cambio al momento');
  await p.keyboard.press('Control+s').catch(() => {}); await p.waitForTimeout(800); ok(await i.inputValue() === 'Rosa Díaz', 'guardar con Ctrl+S no pierde el campo');
  await i.press('Tab'); await i.click(); await p.keyboard.press('Control+z'); await p.waitForTimeout(150); ok(await i.inputValue() === '', 'Ctrl+Z deshace el campo entero de una vez');
});
await caso('pegar', async () => {
  const p = await nueva(M + 'informe.pdf'); await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'Texto pegado'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await p.waitForTimeout(400);
  ok(/Texto pegado/.test(await p.locator('.lienzo').innerText()) || await p.locator('.texto-editable').count() > 0, 'pegar texto crea un cuadro de texto');
});
await caso('cerrar', async () => {
  const p = await nueva(M + 'informe.pdf'); await mas(p, 'Cerrar documento'); await p.waitForSelector('text=Elegir PDF'); ok(true, 'cerrar sin cambios vuelve al inicio');
  await mas(p, 'x').catch(() => {}); await elegir(p, 'text=Elegir PDF', M + 'informe.pdf'); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(400); await p.keyboard.press('r'); await arrastrar(p, 200, 300, 300, 350); ok(await nObj(p) === 1, 'se puede volver a abrir'); await mas(p, 'Cerrar documento'); await p.waitForSelector('dialog[open]:has-text("cambios")'); ok(true, 'con cambios pregunta antes de cerrar');
});
await caso('foco', async () => { const p = await nueva(M + 'informe.pdf'); await mas(p, 'Buscar y reemplazar'); await p.keyboard.type('hola'); ok(await p.locator('#f-reemplazar input').first().inputValue() === 'hola', 'el diálogo abre con el cursor en su primer campo'); });
await caso('formas', async () => { const p = await nueva(M + 'informe.pdf'); await p.keyboard.press('r'); await arrastrar(p, 200, 400, 300, 450); const antes = await nObj(p); await arrastrar(p, 350, 500, 400, 550); ok(antes === 1 && await nObj(p) === 1, 'después de una forma vuelve a «Seleccionar»'); });
ok(!errores.length, 'sin errores de página ' + errores.join(' | ')); await b.close();
