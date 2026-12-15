// Ronda 4, PDF guardados: borrado por letra, adjuntos, Excel, índice por palabras, dividir, textos protegidos, notas al pie, columnas y celdas.
import { createRequire } from 'node:module';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as mupdf from 'mupdf';
const { chromium } = createRequire(import.meta.url)(process.env.PW || 'playwright');
const URL = process.env.URL || 'http://localhost:4173/', OUT = 'tests/salida/'; mkdirSync(OUT, { recursive: true });
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALLA') + ' ' + m); if (!c) process.exitCode = 1; };
const b = await chromium.launch(), errores = [];
const pdf = async (fn, n = 1) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); const gs = Array.from({ length: n }, () => d.addPage([595, 842])); await fn((x, y, s, size = 12, i = 0) => gs[i].drawText(s, { x, y, size, font: f }), (s, t = 12) => f.widthOfTextAtSize(s, t), d, gs); return { name: 'prueba.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save({ useObjectStreams: false })) }; };
const html = async h => { const p = await b.newPage(); await p.setContent(h); const x = await p.pdf({ format: 'A4' }); await p.close(); return { name: 'doc.pdf', mimeType: 'application/pdf', buffer: x }; };
async function nueva(f) { const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await ctx.newPage(); p.on('pageerror', e => errores.push(e.message)); await p.addInitScript(() => { delete window.showSaveFilePicker; }); await p.goto(URL); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('text=Elegir PDF')]); await fc.setFiles(f); await p.waitForSelector('.pagina canvas'); await p.waitForTimeout(500); return p; }
const leer = n => mupdf.Document.openDocument(readFileSync(OUT + n), 'application/pdf').asPDF();
async function bajar(p, n, sel) { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(sel)]); await d.saveAs(OUT + n); }
const guardar = async (p, n) => { await bajar(p, n, '.guardar'); return leer(n); };
const lineas = (d, i = 0) => JSON.parse(d.loadPage(i).toStructuredText('preserve-whitespace').asJSON()).blocks.flatMap(b => (b.lines || []).map(l => ({ t: l.text.trim(), x: l.bbox.x, y: l.y, w: l.bbox.w }))).sort((a, b) => a.y - b.y || a.x - b.x);
const todo = (d, i) => lineas(d, i).map(l => l.t).join(' ').replace(/\s+/g, ' ');
function rastros(d, s) { const r = []; for (let i = 1; i < d.countObjects(); i++) { const o = d.newIndirect(i); let t = ''; try { t = o.resolve().toString(true, false); if (o.isStream()) t += Buffer.from(o.readStream().asUint8Array()).toString('latin1'); } catch { continue; } if (t.includes(s) || t.toLowerCase().includes(Buffer.from(s).toString('hex'))) r.push(i); } return r; }
const mas = async (p, t) => { await p.click('.herr:has-text("Más")'); await p.click(`dialog button:has-text("${t}")`); };
const pt = async (p, x, y, i = 0) => { const c = await p.locator(`.pagina-marco[data-indice="${i}"]`).boundingBox(), k = c.width / 595; return [c.x + x * k, c.y + y * k]; };
async function arrastrar(p, x0, y0, x1, y1, i = 0) { await p.mouse.move(...await pt(p, x0, y0, i)); await p.mouse.down(); await p.mouse.move(...await pt(p, x1, y1, i), { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(250); }
const censurar = async (p, ...z) => { await mas(p, 'Borrar datos sensibles'); await arrastrar(p, ...z); await p.keyboard.press('Escape'); };
const avisos = p => p.locator('.avisos').innerText();
async function reemplazar(p, q, por) { await mas(p, 'Buscar y reemplazar'); const i = p.locator('#f-reemplazar input[type=text]'); await i.nth(0).fill(q); await i.nth(1).fill(por); await p.waitForFunction(() => /Aparece \d/.test(document.querySelector('dialog[open]')?.innerText ?? '')); await p.click('dialog[open] .btn-primario'); await p.waitForSelector('dialog[open]', { state: 'detached' }); await p.waitForTimeout(300); }
const abrirBloque = async (p, t) => { await p.click('.herr:has-text("Editar texto")'); await p.waitForSelector('.bloque'); await p.locator(`.bloque[aria-label*="${t}"]`).first().click(); await p.waitForSelector('.texto-editable'); return p.locator('.texto-editable').innerText(); };
const fin = async (p, t) => { await p.keyboard.press('Control+End'); await p.keyboard.type(t); await p.keyboard.press('Escape'); await p.waitForTimeout(250); };
const indice = (d, g, ts) => { const c = d.context, raiz = c.nextRef(), rs = ts.map(() => c.nextRef()); ts.forEach((t, i) => c.assign(rs[i], c.obj({ Title: PDFString.of(t), Parent: raiz, Dest: [g.ref, 'Fit'], ...(i ? { Prev: rs[i - 1] } : {}), ...(i < ts.length - 1 ? { Next: rs[i + 1] } : {}) }))); c.assign(raiz, c.obj({ Type: 'Outlines', First: rs[0], Last: rs[ts.length - 1], Count: ts.length })); d.catalog.set(PDFName.of('Outlines'), raiz); };
async function caso(n, f) { if (process.argv[2] && !n.includes(process.argv[2])) return; try { await f(); } catch (e) { ok(false, `${n}: ${String(e.message).slice(0, 300)}`); } }

await caso('vecina', async () => {
  const A = 'El titular con DNI 45678912 firma hoy', B = 'y paga la suma de 2300 soles al contado', C = 'segun el recibo adjunto numero 778899 gjpq';
  const f = await pdf((t, w) => { t(60, 713.8, C); t(60, 700, A); t(60, 686.2, B); }), m = await pdf(() => {}); void m; const ancho = async s => { const d = await PDFDocument.create(); return (await d.embedFont(StandardFonts.Helvetica)).widthOfTextAtSize(s, 12); };
  const x = 60 + await ancho('El titular con DNI '), x1 = x + await ancho('45678912');
  for (const [a, z] of [[846 - 700 - 14, 846 - 700], [132, 145], [134, 143]]) { const p = await nueva(f); await censurar(p, x - 1, a, x1 + 1, z); const d = await guardar(p, 'r4b-vecina.pdf'), s = todo(d); ok(!rastros(d, '45678912').length && s.includes(B) && s.includes(C) && /El titular con DNI/.test(s) && /firma hoy/.test(s), `zona de ${z - a} pt: borra el dato y respeta las líneas vecinas (${s.slice(0, 160)})`); await p.context().close(); }
});
await caso('adjuntos', async () => {
  const f = await pdf(async (t, w, d) => { t(60, 780, 'DNI 45678912'); await d.attach(Buffer.from('<factura><dni>45678912</dni></factura>'), 'factura.xml', { mimeType: 'text/xml' }); d.catalog.set(PDFName.of('AcroForm'), d.context.obj({ Fields: [], XFA: d.context.register(d.context.stream('<xfa>45678912</xfa>')) })); });
  const p = await nueva(f); await censurar(p, 55, 48, 180, 70); const d = await guardar(p, 'r4b-adjunto.pdf'); ok(!rastros(d, '45678912').length, `el dato no queda en adjuntos ni en XFA (${rastros(d, '45678912')})`); ok(/1 archivo adjunto/.test(await avisos(p)), 'y avisa de que quitó el adjunto');
  const q = await nueva(f), e = await guardar(q, 'r4b-adjunto2.pdf'); ok(rastros(e, '<factura>').length > 0, 'sin zonas, el adjunto se conserva');
});
await caso('excel', async () => {
  const p = await nueva(await pdf(t => { t(60, 780, 'El titular Juan Perez con DNI 45678912 firma'); t(60, 740, 'Arroz'); t(300, 740, '600.00'); })); await censurar(p, 220, 50, 290, 68); await mas(p, 'Pasar tablas a Excel'); await bajar(p, 'r4b.xlsx', 'dialog[open] .btn-primario'); const x = execFileSync('python', ['-I', '-c', "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(''.join(z.read(n).decode('utf8') for n in z.namelist()))", OUT + 'r4b.xlsx'], { encoding: 'utf8' }); ok(!x.includes('45678912') && /Juan Perez/.test(x) && /Arroz/.test(x), 'Excel no lleva el dato marcado y sí lo demás');
});
await caso('palabras', async () => {
  const p = await nueva(await pdf((t, w, d, [g]) => { t(60, 780, 'Nombre: Juan Perez Soto'); t(60, 740, 'Lima'); indice(d, g, ['Contrato de Juan Perez Soto', 'Climatizacion del local', 'Juan Perez', 'Anexo']); d.setTitle('Contrato de Juan Perez Soto'); d.setAuthor('Climatizacion SA'); })); await censurar(p, 55, 48, 250, 70); await censurar(p, 55, 90, 100, 110);
  const d = await guardar(p, 'r4b-palabras.pdf'), o = d.loadOutline().map(x => x.title).join('|'); ok(!rastros(d, 'Perez').length && /Climatizacion del local/.test(o) && /Anexo/.test(o) && d.getMetaData('info:Author') === 'Climatizacion SA', `quita el nombre del índice y el título, sin borrar palabras parecidas (${o})`);
});
await caso('partes', async () => {
  const f = () => pdf((t, w, d, [g]) => { t(60, 780, 'Nombre: Juan Perez Soto'); t(60, 780, 'Pagina dos', 12, 1); t(60, 780, 'Pagina tres', 12, 2); indice(d, g, ['Datos de Juan Perez Soto', 'Anexo']); d.setTitle('Contrato de Juan Perez Soto'); }, 3);
  const p = await nueva(await f()); await censurar(p, 55, 48, 250, 70); await p.click('.herr:has-text("Páginas")'); await p.locator('.tarjeta-hoja').nth(1).click(); await bajar(p, 'r4b-extraer.pdf', 'button:has-text("Extraer")'); let d = leer('r4b-extraer.pdf'); ok(!rastros(d, 'Perez').length && /Pagina dos/.test(todo(d)), `extraer otra página no lleva el dato (${rastros(d, 'Perez')})`);
  await p.click('[aria-label="Eliminar página 1"]'); await p.waitForTimeout(250); d = await guardar(p, 'r4b-eliminar.pdf'); ok(!rastros(d, 'Perez').length && d.countPages() === 2, 'eliminar la página marcada tampoco lo deja en el título');
});
await caso('protegido', async () => {
  const p = await nueva(await pdf(t => t(60, 780, 'Base'))); await p.keyboard.press('t'); await p.mouse.click(...await pt(p, 100, 200)); await p.waitForSelector('.texto-editable'); await p.keyboard.type('DNI 45678912 de prueba'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); const c = await p.locator('.lienzo .obj-texto').boundingBox(), o = await pt(p, 0, 0), k = (await p.locator('.pagina-marco').first().boundingBox()).width / 595;
  await censurar(p, (c.x - o[0]) / k - 4, (c.y - o[1]) / k - 4, (c.x + c.width - o[0]) / k + 4, (c.y + c.height - o[1]) / k + 4); await p.keyboard.press('v'); const cx = c.x + 20, cy = c.y + c.height / 2; await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 100, cy + 200, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Control+d'); await p.keyboard.press('Control+c'); await p.keyboard.press('Control+v'); await p.waitForTimeout(300);
  const e = await p.locator('.lienzo .obj-texto').boundingBox(); ok(await p.locator('.lienzo .obj-texto').count() === 1 && Math.abs(e.y - c.y) < 1, 'un texto bajo una zona no se mueve, duplica ni copia'); const d = await guardar(p, 'r4b-protegido.pdf'); ok(!rastros(d, '45678912').length && !/45678912/.test(todo(d)), 'y no queda en el archivo');
});
await caso('nota al pie', async () => {
  const p = await nueva(await html('<p style="font:12pt Arial">El pago se hace cada mes<sup>1</sup>, conforme a lo pactado por las partes.</p>')); await reemplazar(p, 'pactado', 'acordado'); const s = todo(await guardar(p, 'r4b-pie.pdf')); ok(/mes\s?[¹1], conforme a lo acordado/.test(s), `la llamada de nota al pie se conserva (${s})`);
});
await caso('columnas justificadas', async () => {
  const t = 'El presente contrato se firma en la ciudad de Lima entre las partes que suscriben, quienes declaran conocer todas las obligaciones correspondientes al arrendamiento del inmueble y se comprometen a cumplirlas puntualmente. ';
  const p = await nueva(await html(`<div style="font:11pt Arial;columns:2;column-gap:24px;text-align:justify"><p>${t}${t}</p><p>Segundo: ${t}${t}</p></div>`)); const antes = await p.evaluate(() => 0); void antes; await reemplazar(p, 'Lima', 'Arequipa'); const d = await guardar(p, 'r4b-columnas.pdf'), cs = []; d.loadPage(0).toStructuredText('preserve-whitespace').walk({ onChar(c, o) { if (c.trim()) cs.push(o); } });
  let choques = 0; cs.forEach((a, i) => { for (let k = i + 1; k < cs.length; k++) if (Math.abs(a[0] - cs[k][0]) < 1.2 && Math.abs(a[1] - cs[k][1]) < 5) choques++; }); const s = todo(d).replace(/\s/g, ''); ok(!choques && (s.match(/Arequipa/g) ?? []).length === 4, `dos columnas justificadas: reemplazar no encima letras (${choques} choques)`);
});
await caso('celda', async () => {
  const p = await nueva(await html('<table border="1" style="font:11pt Arial;border-collapse:collapse;width:100%"><tr><th>Descripción</th><th>Cantidad</th></tr><tr><td style="width:60%">Servicio de embalaje reforzado para el traslado de equipos delicados y cinta de seguridad</td><td style="text-align:center;vertical-align:middle">25</td></tr></table>')); const s = await abrirBloque(p, 'embalaje'); ok(!/25/.test(s) && /seguridad/.test(s), `una celda no se mete en otra (${JSON.stringify(s)})`); await fin(p, ' extra'); ok(lineas(await guardar(p, 'r4b-celda.pdf')).some(l => l.t === '25'), 'y la vecina sigue en su sitio');
});
await caso('sueltas', async () => {
  const p = await nueva(await pdf(t => { t(60, 780, 'Municipalidad de Miraflores'); t(60, 765, 'Av. Larco 400'); t(60, 700, 'Cliente: Comercial Andina del Norte'); t(60, 685, 'RUC: 20123456789'); t(90, 600, 'Con sangria al inicio, este parrafo sigue en la linea de abajo hasta'); t(60, 586, 'terminar, y por eso las dos lineas son un mismo texto corrido y entero'); t(60, 572, 'del documento.'); }));
  ok(/Miraflores\n+Av/.test(await abrirBloque(p, 'Miraflores')), 'dos líneas independientes no se juntan'); await p.keyboard.press('Escape'); ok(/Norte\n+RUC/.test(await abrirBloque(p, 'Andina')), 'ni el cliente con su RUC'); await p.keyboard.press('Escape'); const s = await abrirBloque(p, 'sangria'); ok(/hasta terminar/.test(s) && /documento/.test(s), `un párrafo con sangría se abre entero (${JSON.stringify(s.slice(0, 90))})`);
});
ok(!errores.length, 'sin errores de página ' + errores.join(' | ')); await b.close();
