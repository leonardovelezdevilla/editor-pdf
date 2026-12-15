# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Vite + TypeScript + React; pdf.js (render), Fabric.js (capa de objetos), MuPDF.js WASM (redacción real, compresión, cifrado), pdf-lib (escritura, formularios), tesseract.js (OCR, diferido). Delegado al asistente y aprobado en el plan. Despliegue estático en GitHub Pages, velezdevilla.com/pdf y artifact privado de claude.ai.

## Users
Una sola persona (el dueño), hispanohablante, que edita PDFs del día a día: documentos de trabajo, formularios, contratos, archivos con fotos. Lo usa desde la PC personal y desde una PC de trabajo bloqueada que solo navega por web (sin instalar nada).

## Product Purpose
Reemplazar a los editores PDF de pago (Acrobat, Foxit, PDF Expert) con una herramienta web propia, gratuita y privada: editar y quitar texto existente, mover/achicar/añadir fotos, anotar, firmar, rellenar formularios, organizar páginas y extras (comprimir, contraseña, marca de agua, OCR). Éxito = hacer cualquier tarea habitual sin dudar dónde está el botón y sin errores en el PDF resultante.

## Positioning
Todo ocurre en el navegador: el PDF nunca se sube a un servidor, funciona en una PC corporativa sin instalar nada y abre sin conexión tras la primera visita.

## Operating Context
Pantallas de oficina (1366×768 frecuente) y escritorio personal; ratón y teclado principalmente. Edge/Chrome actuales. Filtros corporativos: ningún recurso de terceros (CDN, Google Fonts); todo servido desde el mismo origen.

## Capabilities and Constraints
- Interfaz en español.
- Distribución de botones inspirada en editores de pago probados (patrones, no marca).
- Si el WASM no carga, modo degradado con aviso.
- Sin cuentas, sin backend.

## Brand Commitments
Ninguna marca obligatoria; herramienta personal. Puede vivir en velezdevilla.com/pdf.

## Evidence on Hand
No hay PDFs de muestra del usuario aún; las pruebas usan PDFs generados.

## Product Principles
1. Cada acción frecuente a un clic y con nombre visible, no solo icono.
2. Nada se pierde: deshacer siempre visible y autoguardado local.
3. El resultado es un PDF correcto: lo borrado está realmente borrado.
4. Funciona en la máquina más restringida.

## Accessibility & Inclusion
WCAG 2.2 AA: teclado completo, foco visible, contraste 4.5:1, objetivos ≥ 44 px (≥ 32 px en barras densas con espaciado), respeta reduced-motion.
