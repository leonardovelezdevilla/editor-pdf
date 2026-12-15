import { useEffect } from 'react';
import { EditorProvider, useEditor } from './ui/Editor';
import { Cabecera, Riel, Miniaturas, Propiedades, Lienzo, ajustarAncho } from './ui/Paneles';
import { Organizar } from './ui/Organizar';
import { Dialogos } from './ui/Dialogos';
import { Icono } from './ui/Icono';
import type { Herramienta } from './core/tipos';

const TECLAS: Record<string, Herramienta> = { v: 'seleccionar', e: 'editar', t: 'texto', h: 'resaltar', d: 'dibujar', r: 'rect', n: 'nota' };

function Atajos() {
  const ed = useEditor();
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const escribiendo = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      const ctrl = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
      if (document.querySelector('dialog[open]')) return;
      if (ctrl && k === 'o') { e.preventDefault(); ed.elegirArchivos(false); return; }
      if (!ed.doc.paginas.length) return;
      if (ctrl && k === 's') { e.preventDefault(); ed.guardarPdf(); return; }
      if (ctrl && k === 'p') { e.preventDefault(); ed.imprimir(); return; }
      if (ctrl && (k === '+' || k === '=')) { e.preventDefault(); ed.setZoom(z => z * 1.2); return; }
      if (ctrl && k === '-') { e.preventDefault(); ed.setZoom(z => z / 1.2); return; }
      if (ctrl && k === '0') { e.preventDefault(); ajustarAncho(ed); return; }
      if (escribiendo) return;
      if (ctrl && k === 'z') { e.preventDefault(); ed.despachar({ t: e.shiftKey ? 'rehacer' : 'deshacer' }); ed.seleccionar([]); return; }
      if (ctrl && k === 'y') { e.preventDefault(); ed.despachar({ t: 'rehacer' }); ed.seleccionar([]); return; }
      if (ed.vista !== 'documento') return;
      if (ctrl && k === 'd') { e.preventDefault(); ed.duplicarSeleccion(); return; }
      if (ctrl && k === 'a') { e.preventDefault(); const p = ed.paginaDeTrabajo(); if (p) ed.seleccionar(ed.doc.objetos.filter(o => o.pagina === p.id).map(o => o.id)); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (ed.seleccion.length) { e.preventDefault(); ed.borrarSeleccion(); } return; }
      if (e.key === 'Escape' && ed.cuentagotas) { ed.setCuentagotas(null); return; }
      if (e.key === 'Escape' && ed.sello) { ed.setSello(null); ed.setHerramienta('seleccionar'); return; }
      if (e.key === 'Escape') { ed.seleccionar([]); ed.setEditando(null); ed.setHerramienta('seleccionar'); return; }
      if (e.key === 'Enter' && ed.seleccion.length === 1) { const o = ed.doc.objetos.find(x => x.id === ed.seleccion[0]); if (o?.tipo === 'texto') { e.preventDefault(); ed.setEditando(o.id); } return; }
      if (e.key.startsWith('Arrow') && ed.seleccion.length) {
        e.preventDefault(); const paso = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -paso : e.key === 'ArrowRight' ? paso : 0, dy = e.key === 'ArrowUp' ? -paso : e.key === 'ArrowDown' ? paso : 0;
        ed.doc.objetos.filter(o => ed.seleccion.includes(o.id)).forEach(o => ed.despachar({ t: 'cambiar', id: o.id, cambios: { x: o.x + dx, y: o.y + dy }, sinHistorial: true }));
        ed.despachar({ t: 'confirmar' }); return;
      }
      if (e.key === 'PageDown') { ed.irAPagina(Math.min(ed.doc.paginas.length - 1, ed.paginaActual + 1)); return; }
      if (e.key === 'PageUp') { ed.irAPagina(Math.max(0, ed.paginaActual - 1)); return; }
      if (!ctrl && !e.altKey && k === 'i') { ed.elegirImagen(); return; }
      if (!ctrl && !e.altKey && TECLAS[k]) ed.setHerramienta(TECLAS[k]);
    };
    const pegar = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement; if (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName) || !ed.doc.paginas.length || document.querySelector('dialog[open]') || ed.vista !== 'documento') return;
      const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); ed.insertarImagen(f); }
    };
    window.addEventListener('keydown', f); window.addEventListener('paste', pegar);
    return () => { window.removeEventListener('keydown', f); window.removeEventListener('paste', pegar); };
  }, [ed]);
  return null;
}

function Avisos() {
  const { avisos, cerrarAviso } = useEditor();
  return (
    <div className="avisos" role="status" aria-live="polite">
      {avisos.map(a => <div key={a.id} className={`aviso aviso-${a.tipo}`}>
        <Icono n={a.tipo === 'error' ? 'alerta' : a.tipo === 'info' ? 'info' : 'check'} /><span>{a.texto}</span>
        {a.accion && <button onClick={() => { a.accion!.fn(); cerrarAviso(a.id); }}>{a.accion.texto}</button>}
        <button className="cerrar-aviso" aria-label="Cerrar aviso" onClick={() => cerrarAviso(a.id)}><Icono n="cerrar" peque /></button>
      </div>)}
    </div>
  );
}

function Ocupado() {
  const { ocupado } = useEditor();
  if (!ocupado) return null;
  return <div className="ocupado" role="alert" aria-busy="true"><div><span className="girando" aria-hidden="true" />{ocupado}</div></div>;
}

function Interfaz() {
  const ed = useEditor();
  const hay = ed.doc.paginas.length > 0;
  return (
    <div className={`app${hay ? '' : ' vacia'}`}>
      <Cabecera />
      <div className="cuerpo">
        <Riel />
        {hay && ed.vista === 'documento' && <Miniaturas />}
        {ed.vista === 'paginas' && hay ? <Organizar /> : <Lienzo />}
        {hay && ed.vista === 'documento' && <Propiedades />}
      </div>
      <Avisos /><Ocupado /><Dialogos /><Atajos />
    </div>
  );
}

export default function App() {
  return <EditorProvider><Interfaz /></EditorProvider>;
}
