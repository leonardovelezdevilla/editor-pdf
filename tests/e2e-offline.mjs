// Sin conexión: tras una primera visita, la app abre y edita aunque no haya red.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage();
await p.goto(URL);
await p.evaluate(() => navigator.serviceWorker.ready);
await p.reload(); // el service worker ya controla la página y guarda lo que se pide
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles('tests/muestras/informe.pdf');
await p.waitForSelector('.pagina canvas'); await p.click('.herr:has-text("Editar texto")');
await p.waitForSelector('.img-original', { timeout: 60000 });
await ctx.setOffline(true);
await p.reload();
ok(await p.locator('text=Abre un PDF para empezar').count() === 1 || await p.locator('text=Tienes un trabajo sin guardar').count() === 1, 'la app abre sin conexión');
const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc2.setFiles('tests/muestras/informe.pdf');
await p.waitForSelector('.pagina canvas', { timeout: 20000 }).then(() => ok(true, 'abre y muestra un PDF sin conexión'), () => ok(false, 'abre y muestra un PDF sin conexión'));
await p.click('.herr:has-text("Editar texto")');
await p.waitForSelector('.img-original', { timeout: 60000 }).then(() => ok(true, 'motor avanzado disponible sin conexión'), () => ok(false, 'motor avanzado disponible sin conexión'));
await b.close();
