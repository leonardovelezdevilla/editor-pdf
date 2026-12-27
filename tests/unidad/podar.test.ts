/* Quitar lo que las páginas no usan no cambia cómo se ve ningún PDF de muestra. */
import { expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import * as mupdf from 'mupdf';
import { cerrarLimpio, podarRecursos } from '../../src/core/ensamblar';
import { abrir } from './ayuda';

const M = `${import.meta.dirname}/../muestras/`, ver = (b: Uint8Array) => { const d = abrir(b); return Array.from({ length: d.countPages() }, (_, i) => Buffer.from(d.loadPage(i).toPixmap(mupdf.Matrix.scale(0.7, 0.7), mupdf.ColorSpace.DeviceRGB, false, true).getPixels())); };
test.each(readdirSync(M).filter(f => f.endsWith('.pdf')))('%s', async f => {
  const pdf = await PDFDocument.load(readFileSync(M + f), { ignoreEncryption: true, updateMetadata: false }).catch(() => null); if (!pdf || pdf.isEncrypted) return;
  const antes = ver(await pdf.save({ updateFieldAppearances: false })); expect(podarRecursos(pdf)).toBe(true); cerrarLimpio(pdf);
  const despues = ver(await pdf.save({ updateFieldAppearances: false })); expect(despues.length).toBe(antes.length); despues.forEach((p, i) => expect(p.equals(antes[i]), `página ${i + 1}`).toBe(true));
});
