// Genera PDFs de prueba: texto con párrafos, foto, formulario y página girada.
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

function png(w, h) { // PNG simple con degradado (sin dependencias)
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = 40 + x % 200; raw[i + 1] = 120 + (y % 100); raw[i + 2] = 200; } }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const doc = await PDFDocument.create();
const h = await doc.embedFont(StandardFonts.Helvetica), hb = await doc.embedFont(StandardFonts.HelveticaBold), t = await doc.embedFont(StandardFonts.TimesRoman);
let p = doc.addPage([595, 842]);
p.drawText('Informe de prueba', { x: 60, y: 770, size: 24, font: hb });
const parrafo = ['El equipo completó la revisión de planos y firmó', 'los contratos con los proveedores en noviembre.', 'La obra empezará en el primer trimestre.'];
parrafo.forEach((l, i) => p.drawText(l, { x: 60, y: 720 - i * 16, size: 12, font: h }));
p.drawText('Texto en Times que no se toca.', { x: 60, y: 640, size: 12, font: t });
const img = await doc.embedPng(png(200, 120));
p.drawImage(img, { x: 60, y: 440, width: 200, height: 120 });
p.drawText('Pie de foto: fachada aprobada.', { x: 60, y: 420, size: 10, font: h, color: rgb(.3, .3, .3) });
p = doc.addPage([595, 842]);
p.drawText('Segunda página: cronograma de obra.', { x: 60, y: 770, size: 14, font: h });
p = doc.addPage([595, 842]); p.setRotation(degrees(90));
p.drawText('Página girada 90 grados', { x: 60, y: 770, size: 14, font: h });
writeFileSync('tests/muestras/informe.pdf', await doc.save());

const f = await PDFDocument.create(); const fp = f.addPage([595, 842]);
fp.drawText('Formulario de inscripción', { x: 60, y: 770, size: 18, font: await f.embedFont(StandardFonts.HelveticaBold) });
const form = f.getForm();
const nombre = form.createTextField('nombre'); nombre.addToPage(fp, { x: 60, y: 700, width: 250, height: 22 });
const acepta = form.createCheckBox('acepta'); acepta.addToPage(fp, { x: 60, y: 660, width: 16, height: 16 });
writeFileSync('tests/muestras/formulario.pdf', await f.save());
console.log('Muestras creadas');

// PDF con fuentes «comerciales» (gemelas incrustadas con su nombre) y texto en color, para probar la imitación.
{
  const { default: fontkit } = await import('@pdf-lib/fontkit');
  const { readFileSync } = await import('node:fs');
  const d = await PDFDocument.create(); d.registerFontkit(fontkit);
  const w = n => readFileSync(`node_modules/@fontsource/${n}/files/${n}-latin-400-normal.woff`);
  const carlito = await d.embedFont(w('carlito'), { subset: true }), caladea = await d.embedFont(w('caladea'), { subset: true });
  const p = d.addPage([595, 842]);
  p.drawText('Carta en Calibri: estimado cliente, le escribimos', { x: 60, y: 760, size: 11, font: carlito });
  p.drawText('para confirmar la reunión del jueves.', { x: 60, y: 746.5, size: 11, font: carlito });
  p.drawText('Nota en azul con Cambria', { x: 60, y: 680, size: 13, font: caladea, color: rgb(0.1, 0.3, 0.75) });
  writeFileSync('tests/muestras/fuentes.pdf', await d.save());
}
