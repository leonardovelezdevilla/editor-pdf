// Ronda 5: texto recortado por su celda, letras vecinas al borrar, direcciones, filas de tabla, párrafos que crecen, espacio tras negrita y enlaces largos.
import { createRequire } from 'node:module';
import { PDFDocument, PDFName, PDFString, StandardFonts, clip, endPath, popGraphicsState, pushGraphicsState, rectangle } from 'pdf-lib';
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


const letras = (d, i = 0) => { const r = []; d.loadPage(i).toStructuredText('preserve-whitespace,clip=no').walk({ onChar(c, o, f, t, q) { r.push({ c, x: o[0], y: o[1], t, q }); } }); return r; };
await caso('recortado', async () => {
  // Como Excel: el texto es más largo que su celda y un recorte esconde el resto.
  const f = await pdf((t, w, d, [g]) => { const en = (x, w, s, y = 700) => { g.pushOperators(pushGraphicsState(), rectangle(x, y - 5, w, 18), clip(), endPath()); t(x + 2, y, s); g.pushOperators(popGraphicsState()); }; t(60, 740, 'Encabezado'); en(60, 90, 'Juan Perez Soto con DNI 45678912 y cuenta 99887766'); en(420, 60, '1500'); t(60, 660, 'Pie de tabla'); });
  let p = await nueva(f); await censurar(p, 58, 125, 500, 150); let d = await guardar(p, 'r5-fila.pdf'), s = letras(d).map(c => c.c).join(''); ok(!/45678912|99887766|Perez/.test(s) && /Encabezado/.test(s) && /Pie de tabla/.test(s), `fila entera: no queda lo que la celda escondía (${s})`); await p.context().close();
  p = await nueva(f); await censurar(p, 58, 125, 152, 150); d = await guardar(p, 'r5-celda.pdf'); s = letras(d).map(c => c.c).join(''); ok(!/45678912|99887766/.test(s) && /1500/.test(s), `solo la celda: tampoco lo que sigue escondido, y la celda vecina se conserva (${s})`);
  const g = await pdf((t, w, d, [g]) => { g.pushOperators(pushGraphicsState(), rectangle(60, 695, 90, 18), clip(), endPath()); t(62, 700, 'Juan Perez Soto con DNI 45678912 y cuenta 99887766'); g.pushOperators(popGraphicsState()); t(200, 700, '1500'); });
  p = await nueva(g); await censurar(p, 58, 125, 152, 150); d = await guardar(p, 'r5-detras.pdf'); s = letras(d).map(c => c.c).join(''); ok(/1500/.test(s) && /texto escondido detrás/.test(await avisos(p)), `si otra celda tapa lo escondido, se avisa y no se borra la vecina (${s})`);
});
await caso('texto alternativo', async () => {
  for (const [k, v] of [['ActualText', '(DNI (Rosa (45678912) ok) fin)'], ['Alt', '<FEFF00340035003600370038003900310032>'], ['E', '(45678912)']]) {
    const p = await nueva(await pdf((t, w, d, [g]) => { t(60, 700, 'Otro texto'); const f = [...g.node.Resources().lookup(PDFName.of('Font')).keys()][0]; g.node.set(PDFName.of('Contents'), d.context.register(d.context.stream(`/Span <</${k} ${v}>> BDC BT ${f} 12 Tf 60 782 Td (DNI 45678912) Tj ET EMC BT ${f} 12 Tf 60 700 Td (Otro texto) Tj ET`))); }));
    await censurar(p, 55, 45, 255, 65); const d = await guardar(p, 'r5-alt.pdf'); ok(!rastros(d, '45678912').length && !rastros(d, '0034003500360037').length && /Otro texto/.test(todo(d)), `el dato no queda en el texto alternativo (${k})`); await p.context().close();
  }
});
await caso('girada', async () => {
  // Página a 180° y 90°: lo escondido por la celda se borra igual y no se toca lo ajeno.
  for (const giro of [180, 90]) {
    const f = await pdf((t, w, d, [g]) => { g.pushOperators(pushGraphicsState(), rectangle(60, 95, 90, 18), clip(), endPath()); t(62, 100, 'Juan Perez Soto con DNI 45678912 y cuenta 99887766'); g.pushOperators(popGraphicsState()); t(62, 120, 'Fila de arriba 1500 con mas texto a la derecha'); t(62, 80, 'Fila de abajo 2300 con mas texto a la derecha'); }), d0 = mupdf.Document.openDocument(f.buffer, 'application/pdf').asPDF(); d0.loadPage(0).getObject().put('Rotate', giro); f.buffer = Buffer.from(d0.saveToBuffer('').asUint8Array());
    const p = await nueva(f), z = giro === 180 ? [595 - 152, 96, 595 - 58, 113] : [96, 58, 113, 152], k = (await p.locator('.pagina-marco').first().boundingBox()).width / (giro === 180 ? 595 : 842) / ((await p.locator('.pagina-marco').first().boundingBox()).width / 595);
    await censurar(p, z[0] * k, z[1] * k, z[2] * k, z[3] * k); const s = letras(await guardar(p, 'r5-girada.pdf')).map(c => c.c).join(''); ok(!/45678912|99887766|Perez/.test(s) && /arriba 1500 con/.test(s) && /abajo 2300 con/.test(s), `página a ${giro}°: borra también lo escondido y respeta lo demás (${s})`); await p.context().close();
  }
});
await caso('indices', async () => {
  const p = await nueva(await html('<p style="font:11pt Arial">El arrendador declara que el inmueble de 120 m<sup>2</sup> con emisiones de CO<sub>2</sub> medidas que es materia del presente contrato se encuentra en buen estado de conservación, y el arrendatario pagará la suma de <span style="font-size:14pt">S/ 1,500.00</span> cada mes calendario durante todo el plazo que dure el presente contrato, sin que haga falta requerimiento alguno de la otra parte.</p>')); const s = await abrirBloque(p, 'arrendador'); ok(/inmueble/.test(s) && /otra parte\./.test(s) && !/\n/.test(s.trim()), `un párrafo con m², CO₂ y un importe más grande se abre entero (${JSON.stringify(s)})`);
});
await caso('estrecho', async () => {
  const p = await nueva(await pdf(t => { t(60, 780, 'Informe de Gestion Anual de la'); t(60, 766, 'Gerencia de Operaciones 2026'); })); ok(/de la Gerencia/.test(await abrirBloque(p, 'Informe')), 'un título en dos líneas no se toma por una dirección');
});
await caso('letras vecinas', async () => {
  const f = await html('<div style="font:12pt Georgia;text-align:justify;width:150mm"><p>Me dirijo a usted para comunicarle que debido a la revisión de los contratos que celebran las partes, y a solicitud del área, el documento presente queda en suspenso a partir de hoy.</p></div>'), base = mupdf.Document.openDocument(f.buffer, 'application/pdf').asPDF(), l = letras(base), ws = []; let w = [];
  for (const c of l) { if (!c.c.trim() || (w.length && Math.abs(w[0].y - c.y) > 1)) { if (w.length) ws.push(w); w = []; } if (c.c.trim()) w.push(c); } if (w.length) ws.push(w);
  const total = l.filter(c => c.c.trim()).length; let mal = [];
  for (const w of ws.filter(w => ['a', 'que', 'contratos', 'celebran', 'documento', 'y', 'la'].includes(w.map(c => c.c).join(''))).slice(0, 9)) { const p = await nueva(f), a = w[0], e = w[w.length - 1]; await censurar(p, a.q[0] + 0.3, a.y - a.t * 0.74, Math.max(e.q[2] - 0.3, a.q[0] + 5), a.y + a.t * 0.2); const n = letras(await guardar(p, 'r5-vecinas.pdf')).filter(c => c.c.trim()).length; if (n !== total - w.length) mal.push(`${w.map(c => c.c).join('')}:${total - w.length - n}`); await p.context().close(); }
  ok(!mal.length, `al marcar una palabra solo se borra esa palabra ${mal}`);
});
await caso('direccion', async () => {
  const p = await nueva(await html('<div style="font:11pt Arial;line-height:1.3">Señora<br>María Núñez de la Torre<br>Gerente General<br>Constructora Los Álamos S.A.<br>Presente.-</div><p style="font:11pt Arial">Un párrafo corrido que llega hasta el margen derecho de la hoja y que por eso tiene que seguir en la línea de abajo sin cortes, como siempre.</p>')); const s = await abrirBloque(p, 'Núñez'); ok(s.trim().split(/\n+/).length === 5, `una dirección conserva sus líneas (${JSON.stringify(s)})`); await p.keyboard.press('Escape'); ok(!/\n/.test((await abrirBloque(p, 'corrido')).trim()), 'y un párrafo corrido sigue entero');
});
await caso('filas', async () => {
  const fila = (a, b) => `<tr><td style="width:60%">${a}</td><td style="text-align:center">${b}</td></tr>`;
  const p = await nueva(await html(`<style>table{font:11pt Arial;border-collapse:collapse;width:100%}td{border:1px solid;padding:5px;vertical-align:middle}</style><table>${fila('Servicio de embalaje reforzado para el traslado de los equipos delicados y cinta de seguridad', 25)}${fila('Caja de cartón', 10)}${fila('Mano de obra', 3)}</table>`)); const s = await abrirBloque(p, 'embalaje'); ok(/seguridad/.test(s) && !/Caja|Mano/.test(s), `cada fila de la factura es un texto aparte (${JSON.stringify(s)})`);
});
await caso('crece', async () => {
  const p = await nueva(await pdf(t => { t(60, 780, 'Este parrafo ocupa exactamente dos lineas del documento y llega muy cerca'); t(60, 766, 'del borde derecho, de modo que no le queda ningun sitio para crecer mas'); t(60, 745, 'Otro texto debajo, con su propio contenido aparte.'); })); await abrirBloque(p, 'exactamente'); await fin(p, ' alquilados'); const a = await avisos(p), ls = lineas(await guardar(p, 'r5-crece.pdf')); const ys = [...new Set(ls.map(l => Math.round(l.y)))]; ok(/no se encime|se encima/.test(a), `avisa si el párrafo pisa lo de abajo (${a.slice(0, 120)})`); ok(ls.some(l => /alquilados/.test(l.t)) && ys.length >= 3, 'y no se pierde texto');
});
await caso('negrita', async () => {
  const p = await nueva(await html('<p style="font:12pt Arial;word-spacing:-2pt"><b>PRIMERO:</b> Conste por el presente documento.</p>')); ok(/PRIMERO: Conste/.test(await abrirBloque(p, 'PRIMERO')), 'el espacio después de la negrita se conserva');
});
await caso('enlace', async () => {
  const p = await nueva(await pdf(t => t(60, 780, 'Base'))), u = 'https://example.com/' + 'abcdefghij'.repeat(28); await p.evaluate(u => { const d = new DataTransfer(); d.setData('text/plain', u); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); }, u); await p.waitForSelector('.lienzo .obj-texto'); await p.keyboard.press('Escape'); const d = await guardar(p, 'r5-enlace.pdf'), l = letras(d).filter(c => c.y > 80 || true); ok(l.map(c => c.c).join('').replace(/\s/g, '').includes(u) && l.every(c => c.q[2] < 596), 'un enlace muy largo se corta en líneas y entra entero en la página');
});
ok(!errores.length, 'sin errores de página ' + errores.join(' | ')); await b.close();
