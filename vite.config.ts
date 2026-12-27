import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const b64 = (f: string) => readFileSync(f).toString('base64');

/* Tras compilar: la lista de archivos para el service worker y, para claude.ai (pocos archivos, sin rutas sueltas), los paquetes de recursos. */
function cierre(claude: boolean): Plugin {
  let salida = '';
  return {
    name: 'cierre', apply: 'build', configResolved(c) { salida = join(c.root, c.build.outDir); },
    closeBundle() {
      const assets = join(salida, 'assets');
      if (!claude) {
        const sw = join(salida, 'sw.js'); writeFileSync(sw, readFileSync(sw, 'utf8').replace('/*VIGENTES*/[]', JSON.stringify(readdirSync(assets))));
        return;
      }
      const fuentes = readdirSync(assets).filter(f => f.endsWith('.woff'));
      writeFileSync(join(salida, 'fuentes.json'), JSON.stringify(Object.fromEntries(fuentes.map(f => [f, b64(join(assets, f))]))));
      fuentes.forEach(f => rmSync(join(assets, f)));
      const pdfjs = join(salida, 'pdfjs'), recursos: Record<string, string> = {};
      for (const d of readdirSync(pdfjs)) for (const f of readdirSync(join(pdfjs, d))) recursos[`${d}/${f}`] = b64(join(pdfjs, d, f));
      writeFileSync(join(salida, 'recursos-pdf.json'), JSON.stringify(recursos));
      const gz = join(salida, 'ocr/spa.traineddata.gz'); writeFileSync(join(salida, 'ocr.json'), JSON.stringify({ 'spa.traineddata.gz': b64(gz) })); rmSync(gz);
      rmSync(pdfjs, { recursive: true }); rmSync(join(salida, 'sw.js')); rmSync(join(salida, 'manifest.webmanifest'));
      const html = join(salida, 'index.html'); writeFileSync(html, readFileSync(html, 'utf8').replace(/\s*<link rel="manifest"[^>]*>/, ''));
    }
  };
}

// base relativa: funciona en GitHub Pages, en velezdevilla.com/pdf y en el artifact.
export default defineConfig(({ mode }) => ({
  base: './',
  // La versión «legacy» de pdf.js incluye lo que les falta a los navegadores de hace más de unos meses.
  resolve: { alias: [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.min.mjs' }] },
  plugins: [react(), cierre(mode === 'claude')],
  optimizeDeps: { exclude: ['mupdf'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 }
}));
