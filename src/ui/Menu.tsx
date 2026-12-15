/* Menú del clic derecho: acciones sobre lo seleccionado o sobre el punto de la página. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEditor } from './Editor';
import { Icono } from './Icono';

type Fila = { n: string; t: string; atajo?: string; fn: () => void; peligro?: boolean; no?: boolean } | null;

export function MenuContextual() {
  const ed = useEditor();
  const { menu } = ed;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(menu.cx, innerWidth - r.width - 8)), top: Math.max(8, Math.min(menu.cy, innerHeight - r.height - 8)) });
    ref.current.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const cerrar = () => ed.setMenu(null);
    const fuera = (e: Event) => { if (!ref.current?.contains(e.target as Node)) cerrar(); };
    document.addEventListener('pointerdown', fuera, true); document.addEventListener('scroll', fuera, true);
    window.addEventListener('blur', cerrar); window.addEventListener('resize', cerrar);
    return () => { document.removeEventListener('pointerdown', fuera, true); document.removeEventListener('scroll', fuera, true); window.removeEventListener('blur', cerrar); window.removeEventListener('resize', cerrar); };
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!menu) return null;

  const ids = ed.seleccion, uno = ids.length === 1 ? ed.doc.objetos.find(o => o.id === ids[0]) : null;
  const filas: Fila[] = ids.length ? [
    uno?.tipo === 'texto' ? { n: 'editar', t: 'Editar texto', atajo: 'Intro', fn: () => ed.setEditando(uno.id) } : null,
    uno?.tipo === 'texto' ? { n: 'cuentagotas', t: 'Copiar estilo de otro texto', fn: () => ed.setCuentagotas(uno.id) } : null,
    uno?.tipo === 'imagen' ? { n: 'recortar', t: 'Recortar imagen', fn: () => ed.empezarRecorte(uno.id) } : null,
    { n: 'tijera', t: 'Cortar', atajo: 'Ctrl+X', fn: () => { if (!document.execCommand('cut')) { ed.copiar(); ed.borrarSeleccion(); } } },
    { n: 'copiar', t: 'Copiar', atajo: 'Ctrl+C', fn: () => { if (!document.execCommand('copy')) ed.copiar(); } },
    { n: 'sello', t: 'Pegar aquí', no: !ed.hayCopiados, fn: () => ed.pegar(menu.donde) },
    { n: 'unir', t: 'Duplicar', atajo: 'Ctrl+D', fn: ed.duplicarSeleccion },
    { n: 'frente', t: 'Traer al frente', fn: () => ed.despachar({ t: 'orden', ids, a: 'frente' }) },
    { n: 'fondo', t: 'Enviar al fondo', fn: () => ed.despachar({ t: 'orden', ids, a: 'fondo' }) },
    { n: 'borrar', t: 'Eliminar', atajo: 'Supr', peligro: true, fn: ed.borrarSeleccion }
  ] : [
    { n: 'sello', t: 'Pegar aquí', no: !ed.hayCopiados, fn: () => ed.pegar(menu.donde) },
    { n: 'cursor', t: 'Seleccionar todo en la página', atajo: 'Ctrl+A', no: !ed.doc.objetos.some(o => o.pagina === menu.donde.pagina),
      fn: () => { ed.setHerramienta('seleccionar'); ed.seleccionar(ed.doc.objetos.filter(o => o.pagina === menu.donde.pagina).map(o => o.id)); } }
  ];
  const teclas = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const items = [...ref.current!.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')], i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); ed.setMenu(null); }
  };
  return (
    <div className="menu" role="menu" aria-label="Acciones" ref={ref} style={pos} onKeyDown={teclas} onContextMenu={e => e.preventDefault()}>
      {filas.map(f => f && <button key={f.t} role="menuitem" tabIndex={-1} disabled={f.no} className={f.peligro ? 'peligro' : undefined}
        onClick={() => { f.fn(); ed.setMenu(null); }}><Icono n={f.n} peque /><span>{f.t}</span>{f.atajo && <small>{f.atajo}</small>}</button>)}
    </div>
  );
}
