// Copia los recursos de pdf.js (cmaps, fuentes estándar, wasm, icc) a public/ para servirlos desde el mismo origen.
import { cpSync, mkdirSync } from 'node:fs';
const base = 'node_modules/pdfjs-dist/';
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  mkdirSync(`public/pdfjs/${d}`, { recursive: true });
  cpSync(base + d, `public/pdfjs/${d}`, { recursive: true });
}
// Motor e idioma del reconocimiento de texto (OCR): también desde el mismo origen, y solo se bajan al usarlo.
mkdirSync('public/ocr', { recursive: true });
cpSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js');
for (const v of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) cpSync(`node_modules/tesseract.js-core/tesseract-core-${v}.wasm.js`, `public/ocr/tesseract-core-${v}.wasm.js`);
cpSync('node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz', 'public/ocr/spa.traineddata.gz');
console.log('Recursos de pdf.js copiados a public/pdfjs');
