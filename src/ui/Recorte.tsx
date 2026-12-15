/* Recortar una imagen sobre la página: se ve entera, con lo que se quitará oscurecido, y ocho asas para ajustar. */
import { useRef } from 'react';
import { useEditorVivo } from './Editor';
import { recurso } from '../core/recursos';
import { ENTERA, rotar } from '../core/geometria';
import type { Corte, ObjImagen } from '../core/tipos';

const ASAS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const entre = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

export function Recorte({ o, c, zoom, giro }: { o: ObjImagen; c: Corte; zoom: number; giro: number }) {
  const ed = useEditorVivo();
  const ini = useRef<{ x: number; y: number; asa: string; c: Corte } | null>(null);
  const k = o.corte ?? ENTERA, W = o.w / k.w * zoom, H = o.h / k.h * zoom; // tamaño de la imagen completa en pantalla
  const mover = (e: React.PointerEvent) => {
    const i = ini.current; if (!i) return;
    e.stopPropagation();
    const [a, b] = rotar(e.clientX - i.x, e.clientY - i.y, -(giro + (o.angulo ?? 0))), dx = a / W, dy = b / H;
    const mw = Math.min(1, 12 / W), mh = Math.min(1, 12 / H);
    let { x, y, w, h } = i.c;
    if (i.asa === 'todo') { x = entre(x + dx, 0, 1 - w); y = entre(y + dy, 0, 1 - h); }
    else {
      let x2 = x + w, y2 = y + h;
      if (i.asa.includes('w')) x = entre(x + dx, 0, x2 - mw);
      if (i.asa.includes('e')) x2 = entre(x2 + dx, x + mw, 1);
      if (i.asa.includes('n')) y = entre(y + dy, 0, y2 - mh);
      if (i.asa.includes('s')) y2 = entre(y2 + dy, y + mh, 1);
      w = x2 - x; h = y2 - y;
    }
    ed.setRecorte({ id: o.id, c: { x, y, w, h } });
  };
  const pct = { left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${c.h * 100}%` };
  return (
    <div className="recorte" style={{ left: o.x * zoom, top: o.y * zoom, width: o.w * zoom, height: o.h * zoom, transform: o.angulo ? `rotate(${o.angulo}deg)` : undefined }}
      onDoubleClick={e => { e.stopPropagation(); ed.aplicarRecorte(); }}
      onPointerDown={e => {
        e.stopPropagation();
        if (e.button !== 0) return;
        e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.();
        ini.current = { x: e.clientX, y: e.clientY, asa: (e.target as HTMLElement).dataset.corte ?? 'todo', c };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={mover} onPointerUp={e => { e.stopPropagation(); ini.current = null; }} onPointerCancel={() => { ini.current = null; }}>
      <div className="recorte-entera" style={{ left: -k.x * W, top: -k.y * H, width: W, height: H }}>
        <div className="recorte-foto"><img src={recurso(o.recurso)?.url} alt="" draggable={false} /><div className="recorte-sombra" style={pct} /></div>
        <div className="recorte-caja" style={pct}>{ASAS.map(a => <span key={a} className={`asa-corte corte-${a}`} data-corte={a} />)}</div>
      </div>
    </div>
  );
}
