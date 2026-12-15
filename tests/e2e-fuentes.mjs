// Fuentes: imitar la original al editar, imitar la de al lado al añadir, elegir fuente y copiar estilo.
import { createRequire } from 'node:module';
import * as mupdf from 'mupdf';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/'; const OUT = 'tests/salida';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }); const p = await ctx.newPage();
const errores = []; p.on('pageerror', e => errores.push(e.message));
await p.addInitScript(() => { delete window.showSaveFilePicker; localStorage.setItem('editor-pdf-tema', 'claro'); });
await p.goto(URL);
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles('tests/muestras/fuentes.pdf');
await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(600);
const capa = await p.locator('.pagina-marco[data-indice="0"] .capa').boundingBox();
const props = () => p.locator('.props').innerText();

// 1) Editar el párrafo en Calibri
await p.click('.herr:has-text("Editar texto")');
await p.waitForSelector('.pagina-marco[data-indice="0"] .bloque');
await p.locator('.pagina-marco[data-indice="0"] .bloque').first().click();
await p.waitForSelector('.texto-editable');
let t = await props();
ok(/Imita la fuente original Carlito/.test(t), 'al editar detecta la fuente original (Carlito)');
await p.keyboard.press('Control+A'); await p.keyboard.type('Carta reescrita con la misma letra.');
await p.click('.herr:has-text("Seleccionar")');

// 2) Añadir texto al costado de la nota azul en Cambria
await p.click('.herr:has-text("Añadir texto")');
await p.mouse.click(capa.x + 260, capa.y + 155);
await p.keyboard.type('Añadido al lado');
await p.keyboard.press('Escape'); await p.waitForTimeout(200);
await p.locator('.lienzo .obj-texto', { hasText: 'Añadido al lado' }).click();
t = await props();
ok(/Caladea/.test(t), 'el texto nuevo imita la fuente de al lado (Caladea)');
ok(await p.locator('.props input[type=number]').first().inputValue() === '13', 'y su tamaño (13 pt)');
const color = await p.locator('.lienzo .obj-texto', { hasText: 'Añadido al lado' }).locator('.texto-fijo').evaluate(e => getComputedStyle(e).color);
const [r, g, bl] = color.match(/\d+/g).map(Number); ok(bl > 150 && r < 80, `y su color azul (${color})`);
await p.screenshot({ path: `${OUT}/30-imita.png` });

// 3) Elegir otra fuente desde el selector
await p.click('.herr:has-text("Añadir texto")');
await p.mouse.click(capa.x + 100, capa.y + 450);
await p.keyboard.type('Texto en Lora'); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
await p.locator('.lienzo .obj-texto', { hasText: 'Texto en Lora' }).click();
await p.click('.fuente-btn'); await p.waitForSelector('.fuente-lista');
await p.screenshot({ path: `${OUT}/31-selector.png` });
await p.click('.fuente-lista [role="option"]:has-text("Lora")');
ok(/Lora/.test(await p.locator('.fuente-btn').innerText()), 'se elige Lora en el selector');

// 4) Copiar estilo: el texto en Lora copia el de la carta (Calibri)
await p.click('button:has-text("Copiar estilo de otro texto")');
await p.locator('.pagina-marco[data-indice="0"] .bloque').last().click().catch(async () => p.mouse.click(capa.x + 120, capa.y + 162));
await p.waitForTimeout(300);
await p.locator('.lienzo .obj-texto', { hasText: 'Texto en Lora' }).click();
ok(/Caladea/.test(await p.locator('.fuente-btn').innerText()), 'copiar estilo aplica la fuente del texto elegido');

// Guardar y verificar fuentes en el PDF
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('button:has-text("Guardar PDF")')]);
await dl.saveAs(`${OUT}/fuentes-resultado.pdf`);
const d = mupdf.Document.openDocument(readFileSync(`${OUT}/fuentes-resultado.pdf`), 'application/pdf');
const porTexto = {}; let linea = '', fuente = '';
d.loadPage(0).toStructuredText().walk({ beginLine() { linea = ''; }, onChar(c, o, f) { linea += c; fuente = f.getName(); }, endLine() { porTexto[linea] = fuente; } });
const buscar = s => Object.entries(porTexto).find(([k]) => k.includes(s))?.[1] ?? '';
ok(/Carlito/i.test(buscar('Carta reescrita')), `el párrafo reescrito usa Carlito en el PDF (${buscar('Carta reescrita')})`);
ok(!Object.keys(porTexto).some(k => k.includes('estimado cliente')), 'el párrafo original ya no está');
ok(/Caladea/i.test(buscar('Añadido al lado')), `el añadido usa Caladea (${buscar('Añadido al lado')})`);
ok(/Caladea/i.test(buscar('Texto en Lora')), `el de estilo copiado usa Caladea (${buscar('Texto en Lora')})`);
(await import('node:fs')).writeFileSync(`${OUT}/fuentes-p1.png`, d.loadPage(0).toPixmap(mupdf.Matrix.scale(1.5, 1.5), mupdf.ColorSpace.DeviceRGB, false, true).asPNG());
ok(errores.length === 0, 'sin errores ' + errores.join('|'));
await b.close();
