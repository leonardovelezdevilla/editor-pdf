// Los sitios reales tienen reglas propias. Aquí se imitan: /pdf/ con la política de velezdevilla.com y un marco aislado como el de claude.ai.
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'; import { join, extname } from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
// La misma que se publica en public/_headers de velezdevilla.com para /pdf/*
const CSP_WEB = "default-src 'self'; img-src 'self' data: blob:; font-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' blob: data:; frame-src 'self' blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'";
const CSP_CLAUDE = "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:";
const srv = createServer((q, r) => {
  const ruta = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (ruta === '/marco') { r.setHeader('content-type', 'text/html'); r.end('<style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts allow-same-origin allow-forms" src="http://127.0.0.1:4199/claude/"></iframe>'); return; }
  const [base, csp] = ruta.startsWith('/claude/') ? ['dist-claude', CSP_CLAUDE] : ['dist', CSP_WEB];
  let f = join(base, ruta.replace(/^\/(claude|pdf)\//, '')); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { r.statusCode = 404; r.end(); return; }
  r.setHeader('content-type', TIPOS[extname(f)] ?? 'application/octet-stream'); r.setHeader('content-security-policy', csp); r.setHeader('x-content-type-options', 'nosniff'); r.end(readFileSync(f));
}).listen(4199);

const b = await chromium.launch();
async function recorrido(nombre, url, claude) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }); const p = await ctx.newPage(); const errores = [];
  p.on('console', m => { if (m.type() === 'error') errores.push(m.text().slice(0, 220)); }); p.on('pageerror', e => errores.push(String(e).slice(0, 220)));
  await p.addInitScript(() => { delete window.showSaveFilePicker; window.claude = { use: async n => n === 'downloads' ? { save: async ({ filename, data }) => { if (window.__negar) throw { code: 'declined' }; window.__guardado = { filename, bytes: [...new Uint8Array(await data.arrayBuffer())] }; return { status: 'saved' }; } } : null }; });
  await p.goto(url); const m = claude ? p.frameLocator('iframe') : p; const marco = () => claude ? p.frames()[1] : p.mainFrame();
  const abrir = async f => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), (f.primero ? m.locator('text=Elegir PDF') : m.locator('button:has-text("Abrir")')).click()]); await fc.setFiles(`tests/muestras/${f.a}.pdf`); };
  await abrir({ a: 'informe', primero: true }); await m.locator('.pagina canvas').first().waitFor(); ok(true, `${nombre}: abre un PDF`);
  await m.locator('.herr:has-text("Editar texto")').click();
  ok(await m.locator('.img-original').first().waitFor({ timeout: 60000 }).then(() => true, () => false), `${nombre}: el motor avanzado funciona`);
  await m.locator('.herr:has-text("Añadir texto")').click(); await m.locator('.pagina').first().click({ position: { x: 120, y: 560 } }); await p.keyboard.type('Prueba de sitio áéñ'); await p.keyboard.press('Escape');
  const guardar = async () => {
    if (claude) { await marco().evaluate(() => { window.__guardado = null; }); await m.locator('button:has-text("Guardar PDF")').first().click(); await marco().waitForFunction(() => window.__guardado, null, { timeout: 60000 }); return Buffer.from(await marco().evaluate(() => window.__guardado.bytes)); }
    const [d] = await Promise.all([p.waitForEvent('download'), m.locator('button:has-text("Guardar PDF")').first().click()]); return readFileSync(await d.path());
  };
  const bytes = await guardar(); writeFileSync(`tests/salida/sitio-${nombre}.pdf`, bytes);
  const mu = await import('mupdf'); const d = mu.Document.openDocument(bytes, 'application/pdf');
  ok(d.loadPage(0).toStructuredText().asText().includes('Prueba de sitio áéñ'), `${nombre}: el PDF guardado lleva el texto nuevo`);
  // Imágenes en ZIP
  await m.locator('button:has-text("Más")').last().click(); let zip;
  if (claude) { await marco().evaluate(() => { window.__guardado = null; }); await m.locator('text=Guardar páginas como imágenes').click(); await marco().waitForFunction(() => window.__guardado, null, { timeout: 60000 }); zip = Buffer.from(await marco().evaluate(() => window.__guardado.bytes)); }
  else { const [x] = await Promise.all([p.waitForEvent('download'), m.locator('text=Guardar páginas como imágenes').click()]); zip = readFileSync(await x.path()); }
  writeFileSync(`tests/salida/sitio-${nombre}.zip`, zip); ok(zip.readUInt32LE(0) === 0x04034b50 && zip.readUInt16LE(zip.length - 12) === d.countPages(), `${nombre}: ${d.countPages()} imágenes en un ZIP`);
  if (claude) {
    await marco().evaluate(() => { window.__negar = true; }); await m.locator('.herr:has-text("Añadir texto")').click(); await m.locator('.pagina').first().click({ position: { x: 120, y: 620 } }); await p.keyboard.type('Otro'); await p.keyboard.press('Escape');
    await m.locator('button:has-text("Guardar PDF")').first().click(); await p.waitForTimeout(1500); ok(await m.locator('text=Cambios sin guardar').count() === 1, `${nombre}: si se rechaza la descarga, los cambios siguen pendientes`);
  }
  // Reconocer texto de una foto, con las reglas de seguridad del sitio
  const [fj] = await Promise.all([p.waitForEvent('filechooser'), m.locator('.mini-agregar').click()]); const t = await b.newPage({ viewport: { width: 600, height: 300 } }); await t.setContent('<body style="background:#fff;font:28px Arial;padding:40px">Año nuevo en la montaña'); await fj.setFiles({ name: 'foto.png', mimeType: 'image/png', buffer: await t.screenshot() }); await t.close(); await p.waitForTimeout(900);
  await m.locator('.herr:has-text("Más")').click(); await m.locator('dialog button:has-text("Reconocer texto")').click(); await m.locator('dialog button.btn-primario:not(:disabled)').click(); ok(await m.locator('.aviso:has-text("Texto reconocido")').waitFor({ timeout: 60000 }).then(() => true, () => false), `${nombre}: reconoce texto`);
  // PDF con fuentes estándar y letras de otra fuente: usa los recursos de pdf.js
  await abrir({ a: 'fuentes' }); await m.locator('dialog button:has-text("Abrir sin guardar")').click(); await m.locator('.pagina canvas').first().waitFor(); await p.waitForTimeout(1500); await p.screenshot({ path: `tests/salida/sitio-${nombre}.png` });
  ok(errores.length === 0, `${nombre}: sin errores en la consola${errores.length ? ': ' + [...new Set(errores)].slice(0, 5).join(' | ') : ''}`); await ctx.close();
}
for (const s of [['velezdevilla', 'http://localhost:4199/pdf/', false], ['claude', 'http://localhost:4199/marco', true]]) await recorrido(...s).catch(e => ok(false, `${s[0]}: ${String(e).slice(0, 300)}`));
await b.close(); srv.close();
