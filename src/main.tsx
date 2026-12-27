import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { Falla } from './ui/Falla';
import { cargarExportar } from './core/comun';
import './estilos.css';
import { EN_CLAUDE, leerAjuste } from './core/entorno';

const t = leerAjuste('tema') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro');
document.documentElement.dataset.tema = t;

createRoot(document.getElementById('app')!).render(<StrictMode><Falla><App /></Falla></StrictMode>);

// Guardar no debe esperar: su parte pesada se baja en cuanto la pantalla está lista.
const cuandoLibre = new Promise<void>(ok => ('requestIdleCallback' in window ? requestIdleCallback(() => ok(), { timeout: 3000 }) : setTimeout(ok, 1500))).then(cargarExportar);
cuandoLibre.catch(() => { /* se vuelve a pedir al guardar */ });

// Funciona sin conexión después de la primera visita.
if (!EN_CLAUDE && 'serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(r => {
    // Lo que se bajó antes de que el service worker estuviera listo también se guarda: así ya sirve sin conexión desde la primera visita.
    const urls = () => r.active?.postMessage({ guardar: performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(location.origin)) });
    urls(); cuandoLibre.then(urls, () => {});
  }).catch(() => { /* sin service worker: la app funciona igual en línea */ });
}
