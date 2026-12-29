// PDF con una imagen de fondo que ocupa toda la página (membrete, escaneo con texto encima) y texto real encima.
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';
function png(w, h) { // fondo casi blanco con una franja de color arriba
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3, f = y < h * 0.08; raw[i] = f ? 30 : 252; raw[i + 1] = f ? 70 : 250; raw[i + 2] = f ? 140 : 245; }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), fb = await d.embedFont(StandardFonts.HelveticaBold);
const fondo = await d.embedPng(png(298, 421));
for (let pg = 0; pg < 2; pg++) {
  const p = d.addPage([595, 842]); p.drawImage(fondo, { x: 0, y: 0, width: 595, height: 842 });
  let y = 740; p.drawText(`Carta ${pg + 1}`, { x: 60, y, size: 18, font: fb }); y -= 40;
  for (let k = 0; k < 8; k++) { for (let l = 0; l < 3; l++) { p.drawText(`Párrafo ${k + 1}, línea ${l + 1}: texto de la carta escrito sobre el membrete de la empresa.`, { x: 60, y, size: 10, font: f }); y -= 13; } y -= 20; }
}
writeFileSync('tests/muestras/fondo.pdf', await d.save());
