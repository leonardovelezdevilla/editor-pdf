import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './estilos.css';
import { EN_CLAUDE, leerAjuste } from './core/entorno';

const t = leerAjuste('tema') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro');
document.documentElement.dataset.tema = t;

createRoot(document.getElementById('app')!).render(<StrictMode><App /></StrictMode>);

// Funciona sin conexión después de la primera visita.
if (!EN_CLAUDE && 'serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* sin service worker: la app funciona igual en línea */ });
}
