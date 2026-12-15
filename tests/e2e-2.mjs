// Formularios, contraseña, organizar páginas y modo PC bloqueada.
import { createRequire } from 'node:module';
import * as mupdf from 'mupdf';
import { readFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const OUT = 'tests/salida'; mkdirSync(OUT, { recursive: true });
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();

async function nueva(opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const p = await ctx.newPage(); p.errores = [];
  p.on('pageerror', e => p.errores.push(e.message));
  await p.addInitScript(() => { delete window.showSaveFilePicker; localStorage.setItem('editor-pdf-tema', 'claro'); });
  if (opts.bloqueada) {
    // Simula un filtro corporativo: todo lo que no sea el propio sitio se bloquea, y además el WASM.
    await ctx.route('**/*', r => { const u = r.request().url(); if (!u.startsWith(URL) || (opts.sinWasm && u.endsWith('.wasm'))) { p.bloqueadas = (p.bloqueadas || 0) + 1; return r.abort(); } return r.continue(); });
  }
  await p.goto(URL); return p;
}
async function abrir(p, f) { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); }
async function guardar(p, nombre) { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('button:has-text("Guardar PDF")')]); const r = `${OUT}/${nombre}`; await dl.saveAs(r); return mupdf.Document.openDocument(readFileSync(r), 'application/pdf'); }

// 1. Formulario
{
  const p = await nueva(); await abrir(p, 'tests/muestras/formulario.pdf');
  await p.waitForSelector('.campo-form');
  await p.fill('input.campo-form:not(.casilla)', 'María Pérez Ñúñez');
  await p.check('input.casilla');
  await p.screenshot({ path: `${OUT}/10-formulario.png` });
  const d = await guardar(p, 'formulario-lleno.pdf');
  const w = d.loadPage(0).getWidgets();
  const v = Object.fromEntries(w.map(x => [x.getName(), x.getValue()]));
  ok(v.nombre === 'María Pérez Ñúñez', `campo de texto guardado (${v.nombre})`);
  ok(v.acepta && v.acepta !== 'Off', `casilla marcada (${v.acepta})`);
  ok(p.errores.length === 0, 'formulario sin errores ' + p.errores.join('|'));
}
// 2. Contraseña
{
  const p = await nueva(); await abrir(p, 'tests/muestras/protegido.pdf');
  await p.waitForSelector('dialog[open] input[type=password]');
  await p.fill('dialog[open] input[type=password]', 'mala'); await p.click('dialog[open] button:has-text("Abrir")');
  await p.waitForSelector('dialog[open] .error-texto'); ok(true, 'avisa contraseña incorrecta');
  await p.fill('dialog[open] input[type=password]', 'abc123'); await p.click('dialog[open] button:has-text("Abrir")');
  await p.waitForSelector('.pagina canvas'); ok(await p.locator('.pagina').count() === 3, 'abre con la contraseña correcta');
  const d = await guardar(p, 'desprotegido.pdf');
  ok(!d.needsPassword(), 'el PDF guardado ya no pide contraseña');
  ok(p.errores.length === 0, 'contraseña sin errores ' + p.errores.join('|'));
}
// 3. Organizar: girar, borrar, reordenar, página en blanco
{
  const p = await nueva(); await abrir(p, 'tests/muestras/informe.pdf');
  await p.waitForSelector('.pagina canvas');
  await p.click('.herr:has-text("Páginas")'); await p.waitForSelector('.rejilla');
  await p.click('button[aria-label="Mover página 2 a la izquierda"]');
  await p.click('button[aria-label="Girar página 1"]');
  await p.click('button[aria-label="Eliminar página 3"]');
  await p.click('.org-barra button:has-text("Página en blanco")');
  await p.screenshot({ path: `${OUT}/11-organizar.png` });
  await p.click('.org-barra button:has-text("Listo")');
  const d = await guardar(p, 'organizado.pdf');
  ok(d.countPages() === 3, `3 páginas tras borrar una y añadir una en blanco (${d.countPages()})`);
  const t = i => d.loadPage(i).toStructuredText().asText();
  ok(t(0).includes('Segunda página'), 'la página 2 pasó a ser la primera');
  ok(d.loadPage(0).getObject().get('Rotate').valueOf() === 90, 'la primera página quedó girada');
  ok(t(1).includes('Informe de prueba'), 'la antigua página 1 es la segunda');
  ok(t(2).trim() === '', 'la última es la página en blanco');
  ok(p.errores.length === 0, 'organizar sin errores ' + p.errores.join('|'));
}
// 4. PC bloqueada: sin dominios externos y sin WASM
{
  const p = await nueva({ bloqueada: true, sinWasm: true }); await abrir(p, 'tests/muestras/informe.pdf');
  await p.waitForSelector('.pagina canvas');
  await p.click('.herr:has-text("Editar texto")');
  await p.waitForSelector('.estado-motor.error', { timeout: 70000 });
  ok(true, 'sin WASM: avisa que el motor avanzado no cargó');
  await p.locator('.pagina-marco[data-indice="0"] .bloque').nth(1).click();
  await p.keyboard.press('Control+A'); await p.keyboard.type('Reemplazo sin motor');
  await p.click('.herr:has-text("Seleccionar")');
  await p.screenshot({ path: `${OUT}/12-bloqueada.png` });
  const d = await guardar(p, 'bloqueada.pdf');
  const png = d.loadPage(0).toPixmap(mupdf.Matrix.scale(1, 1), mupdf.ColorSpace.DeviceRGB, false, true).asPNG();
  (await import('node:fs')).writeFileSync(`${OUT}/bloqueada-p1.png`, png);
  ok(d.loadPage(0).toStructuredText().asText().includes('Reemplazo sin motor'), 'sin WASM igual guarda el texto nuevo (original tapado)');
  ok(p.errores.length === 0, 'modo bloqueado sin errores ' + p.errores.join('|'));
  console.log('      peticiones externas bloqueadas:', p.bloqueadas || 0);
}
await b.close();
