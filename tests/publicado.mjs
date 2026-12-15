// Comprueba un sitio ya publicado: node tests/publicado.mjs <url>…
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import * as mu from 'mupdf';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch();
for (const url of process.argv.slice(2)) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage(), malos = []; const n = new URL(url).host;
  p.on('console', m => { if (m.type() === 'error' && !m.text().includes('static.cloudflareinsights.com')) malos.push(m.text().slice(0, 200)); }); p.on('pageerror', e => malos.push(String(e).slice(0, 200)));
  // Cloudflare añade su contador de visitas; la política de /pdf lo bloquea a propósito.
  const ajeno = t => t.includes('static.cloudflareinsights.com');
  p.on('request', r => { if (ajeno(r.url())) return; if (/^http/.test(r.url()) && new URL(r.url()).host !== n) malos.push('externo: ' + r.url().slice(0, 120)); });
  await p.addInitScript(() => { delete window.showSaveFilePicker; });
  try {
    await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload();
    const abrir = async () => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles('tests/muestras/informe.pdf'); await p.waitForSelector('.pagina canvas', { timeout: 30000 }); };
    await abrir(); await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.img-original', { timeout: 90000 }); ok(true, `${n}: abre y el motor avanzado funciona`);
    await p.click('.herr:has-text("Añadir texto")'); await p.locator('.pagina').first().click({ position: { x: 120, y: 560 } }); await p.keyboard.type('Texto publicado ñ'); await p.keyboard.press('Escape');
    const [d] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("Guardar PDF")')]);
    ok(mu.Document.openDocument(readFileSync(await d.path()), 'application/pdf').loadPage(0).toStructuredText().asText().includes('Texto publicado ñ'), `${n}: guarda el PDF con el texto`);
    await p.waitForTimeout(1000); await ctx.setOffline(true); await p.reload(); await abrir(); ok(true, `${n}: abre sin conexión`);
  } catch (e) { ok(false, `${n}: ${String(e).slice(0, 250)}`); }
  ok(!malos.length, `${n}: sin errores ni peticiones externas ${[...new Set(malos)].slice(0, 4).join(' | ')}`); await ctx.close();
}
await b.close();
