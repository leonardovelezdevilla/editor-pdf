// Copia los recursos de pdf.js (cmaps, fuentes estándar, wasm, icc) a public/ para servirlos desde el mismo origen.
import { cpSync, mkdirSync } from 'node:fs';
const base = 'node_modules/pdfjs-dist/';
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  mkdirSync(`public/pdfjs/${d}`, { recursive: true });
  cpSync(base + d, `public/pdfjs/${d}`, { recursive: true });
}
console.log('Recursos de pdf.js copiados a public/pdfjs');
