/* Organizar páginas: reordenar arrastrando, girar, duplicar, eliminar, insertar, unir, extraer y dividir. */
import { useLayoutEffect, useState, useEffect, useRef } from 'react';
import { useEditor } from './Editor';
import { usePorPagina } from './porPagina';
import { Icono } from './Icono';
import { Miniatura } from './Paneles';
import { nuevoId, type Pagina } from '../core/tipos';

export function Organizar() {
  const ed = useEditor();
  const objsDe = usePorPagina(ed.doc.objetos), zonasDe = usePorPagina(ed.doc.quitar);
  const { doc } = ed;
  const [selTodas, setSel] = useState<string[]>([]);
  const sel = selTodas.filter(id => doc.paginas.some(p => p.id === id)); // deshacer puede quitar una página elegida
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [destino, setDestino] = useState<number | null>(null);

  const poner = (paginas: Pagina[], extra: { objetos?: typeof doc.objetos; quitar?: typeof doc.quitar } = {}) => ed.despachar({ t: 'paginas', paginas, ...extra });

  const girar = (ids: string[], g: number) => poner(doc.paginas.map(p => (ids.includes(p.id) ? { ...p, giro: (p.giro + g + 360) % 360 } : p)));
  const eliminar = (ids: string[]) => {
    if (ids.length >= doc.paginas.length) { ed.avisar('El documento necesita al menos una página.', 'error'); return; }
    poner(doc.paginas.filter(p => !ids.includes(p.id))); setSel([]);
    ed.avisarDeshacer(ids.length > 1 ? `${ids.length} páginas eliminadas` : 'Página eliminada');
  };
  const duplicar = (ids: string[]) => {
    const paginas: Pagina[] = [], objetos = [...doc.objetos], quitar = [...doc.quitar];
    for (const p of doc.paginas) {
      paginas.push(p);
      if (!ids.includes(p.id)) continue;
      const np = { ...p, id: nuevoId('p') }; paginas.push(np);
      doc.objetos.filter(o => o.pagina === p.id).forEach(o => objetos.push({ ...o, id: nuevoId(), pagina: np.id }));
      doc.quitar.filter(q => q.pagina === p.id).forEach(q => quitar.push({ ...q, id: nuevoId('q'), pagina: np.id }));
    }
    poner(paginas, { objetos, quitar });
  };
  const enBlanco = () => {
    const ref = doc.paginas.find(p => p.id === sel[sel.length - 1]) ?? doc.paginas[doc.paginas.length - 1];
    const np: Pagina = { id: nuevoId('p'), origen: { tipo: 'blanca' }, ancho: ref.giro % 180 ? ref.alto : ref.ancho, alto: ref.giro % 180 ? ref.ancho : ref.alto, rotPropia: 0, giro: 0 };
    const i = doc.paginas.indexOf(ref);
    poner([...doc.paginas.slice(0, i + 1), np, ...doc.paginas.slice(i + 1)]);
  };
  const mover = (id: string, a: number) => {
    if (sel.length > 1 && sel.includes(id)) { // las elegidas van juntas, también con los botones
      const is = doc.paginas.flatMap((p, i) => (sel.includes(p.id) ? [i] : [])), atras = a < doc.paginas.findIndex(p => p.id === id);
      soltar(id, atras ? Math.max(0, is[0] - 1) : Math.min(doc.paginas.length, is[is.length - 1] + 2)); return;
    }
    const sinEsta = doc.paginas.filter(p => p.id !== id); const p = doc.paginas.find(p => p.id === id)!;
    const i = Math.max(0, Math.min(sinEsta.length, a));
    poner([...sinEsta.slice(0, i), p, ...sinEsta.slice(i)]);
  };
  /* Suelta las páginas delante de la que ocupa el lugar «a» (o al final). */
  const soltar = (id: string, a: number) => {
    const ids = sel.includes(id) ? sel : [id], van = doc.paginas.filter(p => ids.includes(p.id)), quedan = doc.paginas.filter(p => !ids.includes(p.id)), i = doc.paginas.slice(0, a).filter(p => !ids.includes(p.id)).length;
    const nuevas = [...quedan.slice(0, i), ...van, ...quedan.slice(i)]; if (nuevas.some((p, k) => p !== doc.paginas[k])) poner(nuevas);
  };
  const seMueve = (id: string) => arrastrando !== null && (arrastrando === id || (sel.includes(arrastrando) && sel.includes(id)));
  const alternar = (id: string, e: React.MouseEvent | React.ChangeEvent) => {
    const shift = 'shiftKey' in e && (e as React.MouseEvent).shiftKey;
    if (shift && sel.length) {
      const a = doc.paginas.findIndex(p => p.id === sel[sel.length - 1]), b = doc.paginas.findIndex(p => p.id === id);
      const rango = doc.paginas.slice(Math.min(a, b), Math.max(a, b) + 1).map(p => p.id);
      setSel([...new Set([...sel, ...rango])]);
    } else setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  };
  const extraer = () => {
    const ids = doc.paginas.filter(p => sel.includes(p.id)).map(p => p.id);
    ed.guardarPdf({ paginas: ids, nombre: (doc.nombre || 'documento.pdf').replace(/(\.pdf)?$/i, `-paginas.pdf`) });
  };
  const teclas = useRef<(e: KeyboardEvent) => void>(() => {});
  teclas.current = e => {
    const t = e.target as HTMLElement; if (e.defaultPrevented || document.querySelector('dialog[open], .ocupado') || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(doc.paginas.map(p => p.id)); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) { e.preventDefault(); eliminar(sel); }
    else if (e.key === 'Escape' && sel.length) { e.preventDefault(); setSel([]); }
  };
  useEffect(() => { const f = (e: KeyboardEvent) => teclas.current(e); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, []);
  useLayoutEffect(() => { if (ed.paginaActual > 0) document.querySelectorAll('.organizar .tarjeta')[ed.paginaActual]?.scrollIntoView({ block: 'center' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="organizar" aria-label="Organizar páginas"
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); ed.abrirArchivos([...e.dataTransfer.files], true); }}>
      <div className="org-barra" role="toolbar" aria-label="Acciones de páginas">
        <button className="btn" onClick={() => ed.elegirArchivos(true)}><Icono n="unir" />Añadir PDF o imágenes</button>
        <button className="btn" onClick={enBlanco}><Icono n="mas" />Página en blanco</button>
        <span className="sep" />
        <span className="org-sel" aria-live="polite">{sel.length ? `${sel.length} seleccionada${sel.length > 1 ? 's' : ''}` : 'Ninguna seleccionada'}</span>
        <button className="btn" disabled={!sel.length} onClick={() => girar(sel, 90)}><Icono n="girar" />Girar</button>
        <button className="btn" disabled={!sel.length} onClick={() => duplicar(sel)}><Icono n="copiar" />Duplicar</button>
        <button className="btn" disabled={!sel.length} onClick={extraer}><Icono n="descargar" />Extraer</button>
        <button className="btn peligro" disabled={!sel.length} onClick={() => eliminar(sel)}><Icono n="borrar" />Eliminar</button>
        <span className="sep" />
        <button className="btn" disabled={doc.paginas.length < 2} onClick={() => ed.setDialogo({ tipo: 'dividir' })}><Icono n="tijera" />Dividir…</button>
        <span className="espacio" />
        <button className="btn" onClick={() => setSel(sel.length === doc.paginas.length ? [] : doc.paginas.map(p => p.id))}>{sel.length === doc.paginas.length ? 'Quitar selección' : 'Seleccionar todas'}</button>
        <button className="btn btn-primario" onClick={() => ed.setVista('documento')}><Icono n="check" />Listo</button>
      </div>
      <p className="org-ayuda">Arrastra las páginas para cambiar el orden. Haz clic para seleccionar (Mayús para varias seguidas); las seleccionadas se mueven juntas.</p>
      <ol className="rejilla">
        {doc.paginas.map((p, i) => (
          <li key={p.id} className={`tarjeta${sel.includes(p.id) ? ' sel' : ''}${destino === i && !seMueve(p.id) ? ' destino' : ''}${destino === i + 1 && i === doc.paginas.length - 1 && !seMueve(p.id) ? ' destino-fin' : ''}${seMueve(p.id) ? ' moviendo' : ''}`}
            draggable onDragStart={e => { setArrastrando(p.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); }}
            onDragOver={e => { if (!arrastrando) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(), de = doc.paginas.findIndex(x => x.id === arrastrando); setDestino((e.clientX - r.left) / r.width > (de < i ? 0.35 : 0.65) ? i + 1 : i); }}
            onDragEnd={() => { setArrastrando(null); setDestino(null); }}
            onDrop={e => { e.preventDefault(); e.stopPropagation(); if (arrastrando) soltar(arrastrando, destino ?? i); setArrastrando(null); setDestino(null); }}>
            <button className="tarjeta-hoja" aria-pressed={sel.includes(p.id)} aria-label={`Página ${i + 1}${sel.includes(p.id) ? ', seleccionada' : ''}`} onClick={e => alternar(p.id, e)} onDoubleClick={() => ed.irAPagina(i)}>
              <Miniatura p={p} ancho={p.giro % 180 ? 150 * p.ancho / p.alto : 150} objetos={objsDe(p.id)} zonas={zonasDe(p.id)} />
              {sel.includes(p.id) && <span className="check"><Icono n="check" peque /></span>}
            </button>
            <span className="num">{i + 1}</span>
            <div className="ops">
              <button className="btn btn-icono" aria-label={`Mover página ${i + 1} a la izquierda`} title="Mover antes" disabled={sel.length > 1 && sel.includes(p.id) ? sel.length === doc.paginas.length : i === 0} onClick={() => mover(p.id, i - 1)}><Icono n="izquierdaF" /></button>
              <button className="btn btn-icono" aria-label={`Girar página ${i + 1}`} title="Girar" onClick={() => girar([p.id], 90)}><Icono n="girar" /></button>
              <button className="btn btn-icono peligro" aria-label={`Eliminar página ${i + 1}`} title="Eliminar" onClick={() => eliminar([p.id])}><Icono n="borrar" /></button>
              <button className="btn btn-icono" aria-label={`Mover página ${i + 1} a la derecha`} title="Mover después" disabled={sel.length > 1 && sel.includes(p.id) ? sel.length === doc.paginas.length : i === doc.paginas.length - 1} onClick={() => mover(p.id, i + 1)}><Icono n="derechaF" /></button>
            </div>
          </li>))}
        <li className="tarjeta"><button className="nueva" onClick={() => ed.elegirArchivos(true)}><Icono n="mas" />Añadir PDF o imágenes</button></li>
      </ol>
    </section>
  );
}
