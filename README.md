# Editor PDF

Editor de PDF completo que funciona en el navegador, en español. Los archivos no se suben a ningún servidor: todo ocurre en el equipo.

**Usarlo:** https://leonardovelezdevilla.github.io/editor-pdf/

Editar y borrar texto e imágenes originales, añadir texto con 16 fuentes, anotar, firmar, rellenar formularios, organizar páginas, comprimir, proteger con contraseña y más. Después de la primera visita también abre sin conexión.

## Desarrollo

```
npm install
npm run dev            # desarrollo
npm run build          # versión web (dist)
npm run build:claude   # versión para un artifact de claude.ai (dist-claude)
npm test               # pruebas del guardado, sin navegador
npm run e2e            # pruebas en el navegador (necesita Playwright y `npx vite preview --port 4173`)
```

Construido con React, pdf.js, pdf-lib y MuPDF.js. Licencia AGPL-3.0 (la de MuPDF).
