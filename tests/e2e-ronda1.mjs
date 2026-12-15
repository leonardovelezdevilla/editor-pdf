// Fallos hallados por los revisores (ronda 1) y funciones nuevas: no perder trabajo, borrado real, formularios, unir, dividir…
import { createRequire } from 'node:module';
import * as mupdf from 'mupdf';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', M = 'tests/muestras/', OUT = 'tests/salida/';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();
const contexto = () => b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
async function nueva(f, ctx, pre) {
  ctx ??= await contexto(); const p = await ctx.newPage(); p.errores = [];
  p.on('pageerror', e => p.errores.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; }); await pre?.(p); await p.goto(URL);
  if (f) { await elegir(p, 'text=Elegir PDF', f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); } return p;
}
async function elegir(p, sel, f) { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await fc.setFiles(f); }
async function bajar(p, sel, n) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(sel)]); await d.saveAs(OUT + n); const bytes = readFileSync(OUT + n); return { nombre: d.suggestedFilename(), bytes, doc: /pdf$/.test(d.suggestedFilename()) && mupdf.Document.openDocument(bytes, 'application/pdf').asPDF() }; }
const guardar = (p, n) => bajar(p, 'button:has-text("Guardar PDF")', n);
const texto = (d, i = 0) => d.loadPage(i).toStructuredText().asText().replace(/\s+/g, ' ').trim();
const campos = (d, i = 0) => d.loadPage(i).getWidgets().map(w => `${w.getName()}=${w.getValue()}`);
const herr = (p, t) => p.click(`.herr:has-text("${t}")`), mas = async (p, t) => { await herr(p, 'Más'); await p.click(`dialog button:has-text("${t}")`); };
const capa = (p, i = 0) => p.locator(`.pagina-marco[data-indice="${i}"]`).boundingBox();
async function arrastrar(p, x0, y0, x1, y1) { const c = await capa(p); await p.mouse.move(c.x + x0, c.y + y0); await p.mouse.down(); await p.mouse.move(c.x + x1, c.y + y1, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(120); }
const rect = async (p, y = 300) => { await p.keyboard.press('r'); await arrastrar(p, 300, y, 400, y + 50); await p.keyboard.press('v'); };
const estado = p => p.locator('.archivo small').innerText();
const nObj = p => p.locator('.lienzo .obj').count();
// Busca un texto en TODOS los objetos del archivo, también dentro de lo comprimido y en hexadecimal (1 y 2 bytes por letra).
function rastros(bytes, s) {
  const d = mupdf.Document.openDocument(bytes, 'application/pdf').asPDF(), r = [], h1 = Buffer.from(s).toString('hex'), h2 = [...s].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
  for (let i = 1; i < d.countObjects(); i++) { const o = d.newIndirect(i); let t = ''; try { t = o.resolve().toString(true, false); if (o.isStream()) t += Buffer.from(o.readStream().asUint8Array()).toString('latin1'); } catch { continue; } const m = t.toLowerCase(); if (t.includes(s) || m.includes(h1) || m.includes(h2)) r.push(i); }
  return r;
}
async function caso(n, f) { try { await f(); } catch (e) { ok(false, `${n}: ${String(e.message).slice(0, 300)}`); } }

await caso('borrado', async () => {
  const p = await nueva(M + 'r1-secretos.pdf'); await mas(p, 'Borrar datos sensibles'); await arrastrar(p, 5, 5, 590, 765);
  const z = await guardar(p, 'r1-secretos.pdf'); const s = ['SECRETOACT', 'SECRETOTAG', 'SECRETOXOB', 'SECRETOANO', 'SECRETOURI', 'SECRETOCAM'].filter(x => rastros(z.bytes, x).length);
  ok(!s.length, `borrar datos sensibles no deja rastro en ningún objeto (${s.join(', ') || 'nada'})`);
  const q = await nueva(M + 'informe.pdf', null, async p => { await p.context().route('**/*.wasm', r => r.abort()); }); await mas(q, 'Borrar datos sensibles'); await arrastrar(q, 40, 30, 500, 140);
  let bajo = 0; q.on('download', () => bajo++); await q.click('button:has-text("Guardar PDF")'); await q.waitForSelector('.aviso-error', { timeout: 60000 }); ok(!bajo, 'sin motor no se guarda un PDF con los datos sin borrar: se avisa');
});
await caso('formularios', async () => {
  const p = await nueva(M + 'formulario.pdf'); await elegir(p, '.mini-agregar', M + 'formulario.pdf'); await p.waitForTimeout(900);
  const c = i => p.locator(`.pagina-marco[data-indice="${i}"] input.campo-form:not(.casilla)`).first();
  await c(0).fill('ANA'); await p.locator('.pagina-marco[data-indice="1"]').scrollIntoViewIfNeeded(); await p.waitForTimeout(400); ok(await c(1).inputValue() === '', 'dos copias del mismo formulario no mezclan sus datos'); await c(1).fill('LUIS');
  const z = await guardar(p, 'r1-dosform.pdf'); ok(campos(z.doc, 0).some(x => x.endsWith('=ANA')) && /LUIS/.test(texto(z.doc, 1) + campos(z.doc, 1)), 'cada copia conserva lo suyo en el PDF');
  const q = await nueva(M + 'r1-formA.pdf'); await q.fill('[aria-label="Campo nombre"]', 'Łódź → ✓'); const y = await guardar(q, 'r1-raro.pdf'); ok(campos(y.doc).includes('nombre=Łódź → ✓'), 'letras de otros idiomas y símbolos en un campo'); await q.waitForTimeout(800);
  await q.click('[aria-label="Campo nombre"]'); const [d] = await Promise.all([q.waitForEvent('download'), q.keyboard.press('Control+s')]); ok(!!d, 'Ctrl+S funciona mientras se escribe en un campo');
  await q.waitForTimeout(800); await mas(q, 'Dejar fijo'); const f = await bajar(q, 'text=Guardar copia final', 'r1-fijo.pdf'); ok(/-final\.pdf$/.test(f.nombre) && !f.doc.loadPage(0).getWidgets().length && q.errores.length === 0, 'dejar fijo: sin campos editables');
});
await caso('estructura', async () => {
  const p = await nueva(M + 'r1-completo.pdf'); await herr(p, 'Páginas'); await p.click('button[aria-label="Mover página 2 a la izquierda"]'); await p.click('.org-barra button:has-text("Listo")'); const z = await guardar(p, 'r1-orden.pdf'), r = z.doc.getTrailer().get('Root');
  ok(['Outlines', 'AcroForm', 'OCProperties'].every(k => !r.get(k).isNull()), 'reordenar conserva el índice, el formulario y las capas'); ok([0, 1, 2].some(i => z.doc.loadPage(i).getLinks().length), 'y los enlaces');
  const q = await nueva(M + 'r1-completo.pdf'); await herr(q, 'Páginas'); await q.click('button[aria-label="Eliminar página 1"]'); await q.click('.org-barra button:has-text("Listo")'); ok(!rastros((await guardar(q, 'r1-sin1.pdf')).bytes, 'SECRETO111').length, 'una página eliminada no queda escondida en el archivo');
  const u = await nueva(M + 'r1-uu.pdf'), ca = await capa(u); await herr(u, 'Añadir texto'); await u.mouse.click(ca.x + 120, ca.y + 300); await u.keyboard.type('UNIDAD'); await u.keyboard.press('Escape'); const w = await guardar(u, 'r1-uu.pdf'); ok(/UNIDAD/.test(texto(w.doc)), 'página con unidad de medida propia');
  const x = await nueva(M + 'r1-xref2.pdf'); ok(/se reparó/.test(await x.locator('.avisos').innerText()), 'un PDF dañado se repara al abrirlo y se avisa');
});
await caso('no perder trabajo', async () => {
  const ctx = await contexto(), A = await nueva(M + 'informe.pdf', ctx), B = await nueva(M + 'escaneado.pdf', ctx);
  for (const p of [A, B]) { await p.bringToFront(); await rect(p); await p.waitForTimeout(2300); }
  const C = await nueva(null, ctx); await C.waitForTimeout(500); ok(await C.locator('.copia').count() === 0, 'lo abierto en otra pestaña no se ofrece para recuperar');
  await A.close(); await B.close(); await C.reload(); await C.waitForSelector('.copia'); ok(await C.locator('.copia').count() === 2, 'dos pestañas cerradas: se recuperan las dos'); await C.click('.copia:has-text("informe") >> text=Recuperar'); await C.waitForSelector('.lienzo .obj'); ok(/sin guardar/.test(await estado(C)), 'lo recuperado figura sin guardar');
  await elegir(C, '.cabecera button:has-text("Abrir")', M + 'escaneado.pdf'); await C.waitForSelector('dialog[open]'); await C.click('text=Cancelar'); ok(await nObj(C) === 1, 'abrir otro pregunta antes, y cancelar conserva el trabajo');
  await elegir(C, '.cabecera button:has-text("Abrir")', M + 'escaneado.pdf'); const d = await bajar(C, 'text=Guardar y abrir', 'r1-antes.pdf'); await C.waitForFunction(() => /escaneado/.test(document.querySelector('.archivo strong')?.textContent)); ok(/informe/.test(d.nombre), 'guardar y abrir');
  const E = await nueva(); await elegir(E, 'text=Elegir PDF', ['informe', 'malo', 'escaneado'].map(n => ({ name: n + '.pdf', mimeType: 'application/pdf', buffer: n === 'malo' ? Buffer.from('hola') : readFileSync(M + n + '.pdf') }))); await E.waitForSelector('.pagina canvas'); await E.waitForTimeout(600);
  ok(await E.locator('.pagina').count() === 4 && /«malo.pdf»/.test(await E.locator('.avisos').innerText()), 'un archivo malo no impide abrir los buenos'); ok(/sin guardar/.test(await estado(E)), 'varios archivos unidos figuran sin guardar');
});
await caso('historial', async () => {
  const p = await nueva(M + 'informe.pdf'); await herr(p, 'Editar texto'); await p.waitForSelector('.bloque'); await p.locator('.bloque').nth(1).click(); await p.waitForSelector('.texto-editable'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await nObj(p) === 0 && /Sin cambios|Todo guardado/.test(await estado(p)), 'entrar a un párrafo y salir no cambia nada');
  const c = await capa(p); await p.keyboard.press('v'); await p.keyboard.press('t'); await p.mouse.click(c.x + 300, c.y + 600); await p.keyboard.press('Escape'); ok(await nObj(p) === 0 && /Sin cambios|Todo guardado/.test(await estado(p)), 'un texto vacío no deja rastro');
  await p.keyboard.press('t'); await p.mouse.click(c.x + 300, c.y + 600); await p.keyboard.type('uno'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('dos'); await p.keyboard.press('Escape'); await p.dblclick('.lienzo .obj-texto'); await p.keyboard.press('Escape'); ok(/^uno\n+dos$/.test(await p.locator('.lienzo .obj-texto').innerText()) && (await p.locator('.lienzo .obj-texto').evaluate(e => e.textContent)).split('\n').length === 3, 'las líneas en blanco no se duplican');
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+z'); ok(await nObj(p) === 0, 'deshacer quita el texto en un paso');
  await rect(p); const r = await p.locator('.props input[type=range]').boundingBox(); await p.mouse.move(r.x + 10, r.y + r.height / 2); await p.mouse.down(); await p.mouse.move(r.x + r.width - 5, r.y + r.height / 2, { steps: 30 }); await p.mouse.up(); await p.keyboard.press('Control+z'); await p.waitForTimeout(100); ok(await nObj(p) === 1 && /Grosor: 2 pt/.test(await p.locator('.props').innerText()), 'mover un deslizador es un solo paso');
  await p.mouse.move(c.x + 301, c.y + 320); await p.mouse.down(); await p.mouse.move(c.x + 400, c.y + 400, { steps: 4 }); await p.keyboard.press('Escape'); await p.waitForTimeout(100); await p.mouse.up(); ok(Math.abs((await p.locator('.lienzo .obj').boundingBox()).x - c.x - 300) < 4, 'Esc cancela un arrastre');
  await p.keyboard.press('n'); await p.mouse.click(c.x + 450, c.y + 600); await p.locator('.props textarea').fill('Comentario'); await p.mouse.click(c.x + 500, c.y + 700); const z = await guardar(p, 'r1-nota.pdf'); ok(rastros(z.bytes, 'Comentario').length > 0, 'la nota se conserva al hacer clic en la página');
  let n = 0; p.on('download', () => n++); await p.waitForTimeout(800); await p.dblclick('button:has-text("Guardar PDF")'); await p.waitForTimeout(1500); ok(n === 1, `doble clic en guardar descarga una vez (${n})`); ok(!p.errores.length, 'sin errores ' + p.errores.join('|'));
});
await caso('funciones nuevas', async () => {
  const p = await nueva(M + 'informe.pdf'); await p.waitForSelector('.textLayer span'); const t = await p.locator('.textLayer span:not(.markedContent)').nth(1).boundingBox();
  await p.mouse.move(t.x + 2, t.y + t.height / 2); await p.mouse.down(); await p.mouse.move(t.x + t.width * 0.7, t.y + t.height / 2, { steps: 6 }); await p.mouse.up(); ok(/El equipo completó/.test(await p.evaluate(() => String(getSelection()))), 'se puede elegir texto del PDF'); await p.click('.barra-texto button:has-text("Resaltar")'); ok(await nObj(p) === 1, 'y resaltarlo desde su barra');
  await mas(p, 'Buscar y reemplazar'); await p.locator('dialog input').nth(0).fill('planos'); await p.locator('dialog input').nth(1).fill('mapas'); await p.waitForFunction(() => /Aparece 1 vez/.test(document.querySelector('dialog')?.innerText)); await p.click('text=Reemplazar todo'); await p.waitForTimeout(700);
  const z = await guardar(p, 'r1-reemplazo.pdf'); ok(/revisión de mapas y/.test(texto(z.doc)) && !rastros(z.bytes, 'planos y firm').length, 'buscar y reemplazar');
  await mas(p, 'Dividir'); await p.click('text=Elegir páginas'); await p.locator('dialog input').fill('1-9'); ok(await p.locator('dialog .error-texto').count() === 1, 'dividir avisa si un número no existe'); await p.locator('dialog input').fill('1-2, 3'); const s = await bajar(p, 'text=Crear 2 PDF', 'r1-dividido.zip'); ok(/\.zip$/.test(s.nombre) && s.bytes.length > 1000, 'dividir da un solo ZIP');
  await mas(p, 'Comprimir'); await p.click('text=Ver cuánto baja'); await p.waitForFunction(() => document.querySelector('.resultado-tam')?.textContent); ok(true, 'comprimir dice el resultado antes de guardar: ' + await p.locator('.resultado-tam').innerText()); await p.keyboard.press('Escape');
  await herr(p, 'Páginas'); await p.click('button[aria-label="Girar página 1"]'); await p.click('.org-barra button:has-text("Listo")'); await mas(p, 'Numerar páginas'); await p.click('dialog button:has-text("Aplicar")'); await mas(p, 'Numerar páginas'); await p.click('dialog button:has-text("Aplicar")'); await p.waitForTimeout(300);
  const o = await p.locator('.pagina-marco[data-indice="0"] .obj-texto').last().boundingBox(), c = await capa(p); ok(o.width > o.height && o.y - c.y > c.height * 0.9, 'en una página girada el número sale derecho y abajo'); ok(await p.locator('.pagina-marco[data-indice="1"] .obj-texto').count() === 1, 'numerar otra vez reemplaza la numeración'); ok(!p.errores.length, 'sin errores ' + p.errores.join('|'));
});
await caso('vista', async () => {
  const p = await nueva(M + 'r1-completo.pdf'); await p.locator('.nav-pagina input').fill('3'); await p.keyboard.press('Enter'); await p.waitForTimeout(700); const n = () => p.locator('.nav-pagina input').inputValue(); for (let i = 0; i < 3; i++) await p.keyboard.press('Control+='); await p.waitForTimeout(300); ok(await n() === '3', 'el zoom no cambia de página'); await herr(p, 'Páginas'); await p.click('.org-barra button:has-text("Listo")'); await p.waitForTimeout(300); ok(await n() === '3', 'volver de «Páginas» sigue en la misma');
  for (const [w, h] of [[1366, 650], [900, 700], [390, 760]]) { const ctx = await b.newContext({ viewport: { width: w, height: h } }), q = await nueva(M + 'informe.pdf', ctx); const d = await q.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.querySelector('.riel').scrollHeight - document.querySelector('.riel').clientHeight]); ok(d[0] <= 0 && (h < 700 ? d[1] <= 60 : d[1] <= 0), `${w}×${h} sin desbordes (${d})`); }
});
await b.close();
