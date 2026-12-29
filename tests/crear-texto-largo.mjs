// PDF de prueba con muchos párrafos por página (para editar texto muchas veces seguidas).
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica), fb = await d.embedFont(StandardFonts.HelveticaBold);
const frase = 'El presente informe describe las actividades realizadas durante el periodo y los resultados obtenidos por el equipo de trabajo';
for (let pg = 0; pg < 3; pg++) {
  const p = d.addPage([595, 842]); let y = 790;
  p.drawText(`Sección ${pg + 1}. Resultados del trimestre`, { x: 60, y, size: 16, font: fb }); y -= 34;
  for (let k = 0; k < 9; k++) {
    p.drawText(`${k + 1}. Punto ${k + 1} de la sección`, { x: 60, y, size: 12, font: fb }); y -= 18;
    for (let l = 0; l < 3; l++) { p.drawText(`${frase} ${pg}-${k}-${l}.`.slice(0, 92), { x: 60, y, size: 10, font: f }); y -= 13; }
    y -= 14;
  }
}
writeFileSync('tests/muestras/texto-largo.pdf', await d.save());
