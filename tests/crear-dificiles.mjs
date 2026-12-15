// PDFs «difíciles»: página con /Rotate propio, CropBox desplazado, documento largo y escaneado (solo imagen).
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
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
console.log('listos');
