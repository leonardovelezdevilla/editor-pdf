/* Marco común de los diálogos. */
import { useEffect, useRef, type ReactNode } from 'react';
import { useEditor } from './Editor';
import { Icono } from './Icono';

/** fijo: un clic fuera no lo cierra (para los que tienen algo escrito o dibujado). */
export function Dialogo({ titulo, children, pie, ancho = 460, alCerrar, fijo }: { titulo: string; children: ReactNode; pie?: ReactNode; ancho?: number; alCerrar?: () => void; fijo?: boolean }) {
  const ed = useEditor();
  const ref = useRef<HTMLDialogElement>(null);
  const cerrar = alCerrar ?? (() => ed.setDialogo(null));
  // Al cerrarse, el foco vuelve al botón que abrió el diálogo.
  useEffect(() => { const d = ref.current!; const antes = document.activeElement as HTMLElement | null; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('[data-foco]')?.focus(); return () => { d.close(); antes?.focus?.(); }; }, []);
  return (
    <dialog ref={ref} className="dialogo" style={{ width: ancho }} onCancel={e => { e.preventDefault(); cerrar(); }} onClick={e => { if (!fijo && e.target === ref.current) cerrar(); }} aria-labelledby="dlg-titulo">
      <header><h2 id="dlg-titulo">{titulo}</h2><button className="btn btn-icono" onClick={cerrar} aria-label="Cerrar"><Icono n="cerrar" /></button></header>
      <div className="dlg-cuerpo">{children}</div>
      {pie && <footer>{pie}</footer>}
    </dialog>
  );
}
export const ErrorTexto = ({ t }: { t: string }) => (t ? <p className="error-texto" role="alert"><Icono n="alerta" peque />{t}</p> : null);
