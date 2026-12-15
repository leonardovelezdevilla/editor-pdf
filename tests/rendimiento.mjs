// Mide el trabajo del hilo principal al arrastrar un objeto en un documento de 120 páginas.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
await p.goto(process.env.URL || 'http://localhost:4173/');
const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles('tests/muestras/largo.pdf');
await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(1500);
await p.keyboard.press('r'); const c = await p.locator('.pagina-marco[data-indice="0"] .capa').boundingBox();
await p.mouse.move(c.x + 100, c.y + 100); await p.mouse.down(); await p.mouse.move(c.x + 200, c.y + 180, { steps: 5 }); await p.mouse.up();
await p.keyboard.press('v'); await p.waitForTimeout(2500);
const cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable');
const tarea = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'TaskDuration').value * 1000;
await p.mouse.move(c.x + 101, c.y + 140); await p.mouse.down();
const t0 = await tarea(); const N = 100;
for (let i = 1; i <= N; i++) await p.mouse.move(c.x + 101 + i, c.y + 140 + i);
const t1 = await tarea(); await p.mouse.up();
console.log(`arrastre en 120 páginas: ${((t1 - t0) / N).toFixed(1)} ms de trabajo por movimiento`);
await b.close();
