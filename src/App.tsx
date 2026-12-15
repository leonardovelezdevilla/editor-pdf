import { useEffect, useRef } from 'react';
import { EditorProvider, useEditor, type Aviso } from './ui/Editor';
import { BarraTexto, marcarElegido } from './ui/TextoOriginal';
import { Cabecera, Riel, Miniaturas, Propiedades, Lienzo, ajustarAncho } from './ui/Paneles';
import { Organizar } from './ui/Organizar';
import { Dialogos } from './ui/Dialogos';
import { MenuContextual } from './ui/Menu';
import { Icono } from './ui/Icono';
import { rotar } from './core/geometria';
import type { Herramienta } from './core/tipos';

const TECLAS: Record<string, Herramienta> = { v: 'seleccionar', e: 'editar', t: 'texto', h: 'resaltar', d: 'dibujar', r: 'rect', n: 'nota', m: 'marcar' };

const TIPO_COPIA = 'application/x-editor-pdf';

function Atajos() {
  const ed = useEditor();
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.defaultPrevented) return;
      const deslizador = t instanceof HTMLInputElement && /^(range|checkbox|radio|color)$/.test(t.type); // no se escribe en ellos: deshacer y Supr siguen valiendo
      const escribiendo = t.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !deslizador);
      const enBoton = !!t.closest('button, a, [role="option"]');
      const ctrl = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
      if (document.querySelector('dialog[open]')) { if (ctrl && (k === 's' || k === 'p' || k === 'o')) e.preventDefault(); return; }
      if (document.body.classList.contains('arrastrando')) { // en pleno arrastre solo vale cancelarlo
        e.preventDefault(); if (e.key === 'Escape' || (ctrl && k === 'z')) window.dispatchEvent(new Event('editor-cancelar')); return;
      }
      if (ctrl && k === 'o') { e.preventDefault(); ed.elegirArchivos(false); return; }
      if (!ed.doc.paginas.length) return;
      if (ctrl && k === 's') { e.preventDefault(); const campo = t.closest<HTMLElement>('input, textarea, select'); ed.guardarPdf(); if (campo?.isConnected) campo.focus({ preventScroll: true }); return; } // se sigue escribiendo donde se estaba
      if (ctrl && k === 'p') { e.preventDefault(); ed.imprimir(); return; }
      if (ctrl && (k === '+' || k === '=')) { e.preventDefault(); ed.setZoom(z => z * 1.2); return; }
      if (ctrl && k === '-') { e.preventDefault(); ed.setZoom(z => z / 1.2); return; }
      if (ctrl && k === '0') { e.preventDefault(); ajustarAncho(ed); return; }
      if (document.querySelector('.ocupado')) return;
      const enCampo = t.classList.contains('campo-form') && ctrl && (k === 'z' || k === 'y'); // lo escrito en un campo se deshace como un cambio más
      if (t instanceof HTMLInputElement && t.type === 'number' && ctrl && (k === 'z' || k === 'y')) { // el número ya se aplicó: se deshace como cualquier cambio
        e.preventDefault(); t.blur(); ed.despachar({ t: k === 'y' || e.shiftKey ? 'rehacer' : 'deshacer' }); requestAnimationFrame(() => { if (t.isConnected) t.focus({ preventScroll: true }); }); return;
      }
      if (escribiendo && !enCampo) return;
      if (ed.recorte) { // recortando: Intro termina; Esc o deshacer lo dejan como estaba
        if (e.key === 'Enter' && !enBoton) { e.preventDefault(); ed.aplicarRecorte(); return; }
        if (e.key === 'Escape' || (ctrl && k === 'z')) { e.preventDefault(); ed.setRecorte(null); return; }
      }
      if (ctrl && k === 'z') { e.preventDefault(); ed.despachar({ t: e.shiftKey ? 'rehacer' : 'deshacer' }); return; }
      if (ctrl && k === 'y') { e.preventDefault(); ed.despachar({ t: 'rehacer' }); return; }
      if (ed.vista !== 'documento') return;
      if (ctrl && k === 'd') { e.preventDefault(); ed.duplicarSeleccion(); return; }
      if (ctrl && k === 'a') { e.preventDefault(); const p = ed.paginaDeTrabajo(); if (p) ed.seleccionar(ed.doc.objetos.filter(o => o.pagina === p.id).map(o => o.id)); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (ed.seleccion.length) { e.preventDefault(); ed.borrarSeleccion(); } return; }
      if (e.key === 'Escape' && ed.cuentagotas) { ed.setCuentagotas(null); return; }
      if (e.key === 'Escape' && ed.sello) { ed.setSello(null); ed.setHerramienta('seleccionar'); return; }
      if (e.key === 'Escape') { getSelection()?.removeAllRanges(); ed.seleccionar([]); ed.setEditando(null); ed.setHerramienta('seleccionar'); return; }
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        const el = ed.seleccion.length && document.querySelector(`.lienzo [data-obj="${ed.seleccion[0]}"]`); if (!el) return;
        e.preventDefault(); const r = el.getBoundingClientRect(), o = ed.doc.objetos.find(x => x.id === ed.seleccion[0])!;
        ed.setMenu({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, donde: { pagina: o.pagina, x: o.x + 12, y: o.y + 12 } }); return;
      }
      if (e.key === 'Enter' && (enBoton || deslizador)) return; // Intro pulsa el botón que tiene el foco
      if (e.key === 'Enter' && ['texto', 'nota', 'marcar', 'firma'].includes(ed.herramienta)) { e.preventDefault(); window.dispatchEvent(new Event('editor-colocar')); return; }
      if (e.key === 'Enter' && ed.seleccion.length === 1) { const o = ed.doc.objetos.find(x => x.id === ed.seleccion[0]); if (o?.tipo === 'texto') { e.preventDefault(); ed.setEditando(o.id); } return; }
      if (e.key.startsWith('Arrow') && deslizador) return;
      if (e.key.startsWith('Arrow') && ed.seleccion.length) {
        e.preventDefault(); const paso = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -paso : e.key === 'ArrowRight' ? paso : 0, dy = e.key === 'ArrowUp' ? -paso : e.key === 'ArrowDown' ? paso : 0;
        if (ed.recorte) return;
        const giros = new Map(ed.doc.paginas.map(p => [p.id, p.giro])); // en una página girada, «arriba» es arriba en la pantalla
        ed.despachar({ t: 'mover', a: ed.doc.objetos.filter(o => ed.seleccion.includes(o.id)).map(o => { const [a, b] = rotar(dx, dy, -(giros.get(o.pagina) ?? 0)); return { id: o.id, x: o.x + a, y: o.y + b }; }) }); return;
      }
      if (e.key === 'PageDown') { ed.irAPagina(Math.min(ed.doc.paginas.length - 1, ed.paginaActual + 1)); return; }
      if (e.key === 'PageUp') { ed.irAPagina(Math.max(0, ed.paginaActual - 1)); return; }
      if (e.key === 'Home') { e.preventDefault(); ed.irAPagina(0); return; }
      if (e.key === 'End') { e.preventDefault(); ed.irAPagina(ed.doc.paginas.length - 1); return; }
      if (!ctrl && !e.altKey && k === 'i') { ed.elegirImagen(); return; }
      if (!ctrl && !e.altKey && k === 'h' && marcarElegido('resaltar')) return;
      if (!ctrl && !e.altKey && TECLAS[k]) ed.setHerramienta(TECLAS[k]);
    };
    const pegar = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement; if (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName) || !ed.doc.paginas.length || document.querySelector('dialog[open]') || ed.vista !== 'documento') return;
      // Lo último copiado manda: una imagen o un texto copiados después se pegan como tales.
      if (ed.hayCopiados && e.clipboardData?.getData(TIPO_COPIA) === 'si') { e.preventDefault(); ed.pegar(); return; }
      const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); ed.insertarImagen(f); return; }
      const texto = e.clipboardData?.getData('text/plain').replace(/\r/g, '').trim();
      if (texto) { e.preventDefault(); window.dispatchEvent(new CustomEvent('editor-colocar', { detail: texto })); }
      else if (ed.hayCopiados) { e.preventDefault(); ed.pegar(); }
    };
    const copiar = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement; if (getSelection()?.toString()) ed.olvidarCopiados();
      if (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName) || document.querySelector('dialog[open]') || ed.vista !== 'documento' || getSelection()?.toString()) return;
      if (!ed.copiar()) return;
      e.preventDefault(); e.clipboardData?.setData(TIPO_COPIA, 'si');
      const texto = ed.doc.objetos.flatMap(o => (o.tipo === 'texto' && ed.seleccion.includes(o.id) ? [o.texto] : [])).join('\n');
      if (texto) e.clipboardData?.setData('text/plain', texto);
      if (e.type === 'cut') ed.borrarSeleccion();
    };
    // Soltar un archivo en cualquier parte lo abre aquí; sin esto, el navegador cambiaría de página.
    const sobre = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const soltar = (e: DragEvent) => { if (e.defaultPrevented || !e.dataTransfer?.files.length) return; e.preventDefault(); if (!document.querySelector('dialog[open]')) ed.abrirArchivos([...e.dataTransfer.files], ed.doc.paginas.length > 0); };
    window.addEventListener('dragover', sobre); window.addEventListener('drop', soltar);
    // Chrome solo permite copiar sin texto seleccionado si se avisa aquí.
    const antes = (e: Event) => { if (ed.seleccion.length) e.preventDefault(); };
    window.addEventListener('beforecopy', antes); window.addEventListener('beforecut', antes);
    window.addEventListener('copy', copiar); window.addEventListener('cut', copiar);
    window.addEventListener('keydown', f); window.addEventListener('paste', pegar);
    return () => { window.removeEventListener('dragover', sobre); window.removeEventListener('drop', soltar); window.removeEventListener('beforecopy', antes); window.removeEventListener('beforecut', antes); window.removeEventListener('copy', copiar); window.removeEventListener('cut', copiar); window.removeEventListener('keydown', f); window.removeEventListener('paste', pegar); };
  }, [ed]);
  return null;
}

function Avisos() {
  const { avisos, cerrarAviso } = useEditor();
  return <div className="avisos" role="status" aria-live="polite">{avisos.map(a => <UnAviso key={a.id} a={a} cerrar={cerrarAviso} />)}</div>;
}
/* El tiempo no corre mientras se tiene el cursor o el foco encima. */
function UnAviso({ a, cerrar }: { a: Aviso; cerrar: (id: number) => void }) {
  const t = useRef<ReturnType<typeof setTimeout>>(undefined), queda = useRef(a.dura), desde = useRef(0);
  const correr = () => { clearTimeout(t.current); if (!a.dura) return; desde.current = Date.now(); t.current = setTimeout(() => cerrar(a.id), queda.current); };
  const parar = () => { clearTimeout(t.current); queda.current = Math.max(2000, queda.current - (Date.now() - desde.current)); };
  useEffect(() => { correr(); return () => clearTimeout(t.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`aviso aviso-${a.tipo}`} onPointerEnter={parar} onPointerLeave={correr} onFocus={parar} onBlur={correr}>
      <Icono n={a.tipo === 'error' ? 'alerta' : a.tipo === 'info' ? 'info' : 'check'} /><span>{a.texto}</span>
      {a.accion && <button onClick={() => { a.accion!.fn(); cerrar(a.id); }}>{a.accion.texto}</button>}
      <button className="cerrar-aviso" aria-label="Cerrar aviso" onClick={() => cerrar(a.id)}><Icono n="cerrar" peque /></button>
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
      <Avisos /><Ocupado /><Dialogos /><MenuContextual /><BarraTexto /><Atajos />
    </div>
  );
}

export default function App() {
  return <EditorProvider><Interfaz /></EditorProvider>;
}
