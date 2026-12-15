// PDFs «difíciles»: página con /Rotate propio, CropBox desplazado, documento largo y escaneado (solo imagen).
import { PDFDocument, StandardFonts, degrees, PDFName, PDFHexString } from 'pdf-lib';
import { writeFileSync, readFileSync } from 'node:fs';
const d = await PDFDocument.create(); const h = await d.embedFont(StandardFonts.Helvetica);
// 1) /Rotate 90 propio (como un escaneo apaisado)
let p = d.addPage([595, 842]); p.setRotation(degrees(90));
p.drawText('Texto en pagina con Rotate 90', { x: 100, y: 700, size: 16, font: h });
// 2) CropBox desplazado
p = d.addPage([700, 900]); p.setCropBox(50, 60, 595, 800);
p.drawText('Texto con CropBox desplazado', { x: 120, y: 760, size: 16, font: h });
// 3) Rotate 270
p = d.addPage([595, 842]); p.setRotation(degrees(270));
p.drawText('Texto con Rotate 270', { x: 100, y: 500, size: 16, font: h });
writeFileSync('tests/muestras/rotadas.pdf', await d.save());

const largo = await PDFDocument.create(); const f2 = await largo.embedFont(StandardFonts.TimesRoman);
for (let i = 1; i <= 120; i++) { const q = largo.addPage([595, 842]); for (let l = 0; l < 40; l++) q.drawText(`Página ${i}, línea ${l + 1}: texto de relleno para probar el rendimiento.`, { x: 50, y: 800 - l * 19, size: 11, font: f2 }); }
writeFileSync('tests/muestras/largo.pdf', await largo.save());

const esc = await PDFDocument.create(); const img = await esc.embedPng(readFileSync('tests/salida/resultado-p1.png'));
const e = esc.addPage([595, 842]); e.drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
writeFileSync('tests/muestras/escaneado.pdf', await esc.save());
// 4) PDF con restricciones (contraseña de propietario, se abre sin pedir nada)
{
  const m = await import('mupdf');
  const src = m.Document.openDocument(readFileSync('tests/muestras/informe.pdf'), 'application/pdf');
  writeFileSync('tests/muestras/restringido.pdf', src.saveToBuffer('encrypt=aes-256,owner-password=dueno,user-password=,permissions=-4').asUint8Array());
}
// 5) Imágenes: logo transparente sobre un fondo a página completa (con texto encima), imagen girada y página con /Rotate
{
  const { deflateSync, crc32 } = await import('node:zlib');
  const png = (w, h, px, alfa) => { // PNG mínimo: px(x, y) → [r, g, b, a]
    const n = alfa ? 4 : 3, f = Buffer.alloc((w * n + 1) * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px(x, y).slice(0, n).forEach((v, i) => { f[y * (w * n + 1) + 1 + x * n + i] = v; });
    const trozo = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = alfa ? 6 : 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ih), trozo('IDAT', deflateSync(f)), trozo('IEND', Buffer.alloc(0))]);
  };
  const d5 = await PDFDocument.create(), f5 = await d5.embedFont(StandardFonts.Helvetica);
  const fondo = await d5.embedPng(png(60, 84, () => [200, 225, 255], false));
  const logo = await d5.embedPng(png(80, 40, (x, y) => (Math.hypot((x - 40) / 40, (y - 20) / 20) < 1 ? [200, 30, 30, 255] : [0, 0, 0, 0]), true));
  // mitad izquierda verde, mitad derecha azul: deja ver si la imagen quedó girada
  const dos = await d5.embedPng(png(80, 40, x => (x < 40 ? [20, 160, 60] : [30, 60, 200]), false));
  let q = d5.addPage([595, 842]); q.drawImage(fondo, { x: 0, y: 0, width: 595, height: 842 }); q.drawImage(logo, { x: 100, y: 600, width: 160, height: 80 });
  q.drawText('Texto sobre el fondo', { x: 100, y: 400, size: 16, font: f5 });
  q = d5.addPage([595, 842]); q.drawImage(dos, { x: 300, y: 400, width: 160, height: 80, rotate: degrees(90) });
  q = d5.addPage([595, 842]); q.setRotation(degrees(90)); q.drawImage(dos, { x: 200, y: 300, width: 160, height: 80 });
  writeFileSync('tests/muestras/imagenes.pdf', await d5.save({ useObjectStreams: false }));
}
// 6) Lista desplegable con valor interno distinto del texto visible
{
  const d6 = await PDFDocument.create(), q = d6.addPage([595, 842]), form = d6.getForm();
  const l = form.createDropdown('pais'); l.addOptions(['Perú', 'México']); l.addToPage(q, { x: 60, y: 700, width: 200, height: 24 });
  l.acroField.dict.set(PDFName.of('Opt'), d6.context.obj([['PE', 'Perú'], ['MX', 'México']].map(p => p.map(t => PDFHexString.fromText(t)))));
  writeFileSync('tests/muestras/lista.pdf', await d6.save());
}
console.log('listos');
