/* Una página del documento: fondo (render del PDF), contenido original editable, objetos y formularios. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useEditorVivo, type Resultados } from './Editor';
import { aMarco, aVista, paginaPdf, renderizar, archivo } from '../core/pdf';
import { bloquesDeTexto, bloquesVivos, lineasProtegidas, type BloqueTexto } from '../core/bloques';
import { recurso, guardarRecurso } from '../core/recursos';
import { estadoMotor, alCambiarMotor, imagenesOriginales, vistaPrevia, type ImagenOriginal } from '../core/motor';
import { nuevoId, type EstiloTexto, type Corte, type Herramienta, type Obj, type ObjTexto, type Pagina, type Quitar, type Rect } from '../core/tipos';
import { cargarFuente } from '../core/fuentes';
import { zonaParaTapar } from '../core/exportar';
import { SELLO, anchoSello, basesSello, objetoRelleno } from '../core/relleno';
import { AVISO_ZONA, angulo360, bajoZona, cajaDe, conTam, dentroDe, enderezar, esLinea as esUnaLinea, rotar, seGira } from '../core/geometria';
import { Recorte } from './Recorte';
import { cssTexto, altoTexto, palabraLarga } from './texto';
import { CamposFormulario } from './Formulario';
import { CapaTexto, seleccionToca } from './TextoOriginal';
import { objetoDeBloque } from './bloque';

const bloquesCache = new Map<string, Promise<BloqueTexto[]>>();
export function bloquesDe(p: Pagina): Promise<BloqueTexto[]> {
  if (p.origen.tipo !== 'pdf') return Promise.resolve([]);
  const k = `${p.origen.archivo}:${p.origen.indice}`;
  if (!bloquesCache.has(k)) { const o = p.origen; bloquesCache.set(k, paginaPdf(o.archivo, o.indice).then(bloquesDeTexto).catch(() => [])); }
  return bloquesCache.get(k)!;
}
const avisadasSinTexto = new Set<string>();
const imagenesCache = new Map<string, Promise<ImagenOriginal[]>>();
function imagenesDe(p: Pagina): Promise<ImagenOriginal[]> {
  if (p.origen.tipo !== 'pdf') return Promise.resolve([]);
  const o = p.origen, k = `${o.archivo}:${o.indice}`;
  if (!imagenesCache.has(k)) imagenesCache.set(k, imagenesOriginales(o.archivo, archivo(o.archivo).bytes, o.indice).catch(() => { imagenesCache.delete(k); return []; }));
  return imagenesCache.get(k)!;
}

const solapa = (a: Rect, b: Rect) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / Math.max(1, Math.min(a.w * a.h, b.w * b.h)) : 0;
};
/* ¿La zona quita esta imagen? La de «imagen» solo la suya (un logo no oculta el fondo); la de «todo», si la cubre casi entera. */
const quitaImagen = (im: Rect, z: Quitar) => z.que === 'imagen'
  ? Math.abs(im.x - z.x) < 1.5 && Math.abs(im.y - z.y) < 1.5 && Math.abs(im.w - z.w) < 2.5 && Math.abs(im.h - z.h) < 2.5
  : z.que === 'todo' && solapa(im, z) > 0.5 && z.w * z.h >= im.w * im.h * 0.5;
/* Color del texto original: se mira la tinta en el render de la página (funciona aunque el motor avanzado no cargue). */
/* El color del texto se mide en una copia nítida de la página: en la que se ve, con zoom bajo, las letras salen desteñidas. */
const medidas = new Map<string, Promise<HTMLCanvasElement | null>>();
export function lienzoDe(p: Pagina): Promise<HTMLCanvasElement | null> {
  if (p.origen.tipo !== 'pdf') return Promise.resolve(null);
  const o = p.origen, k = `${o.archivo}:${o.indice}`; let m = medidas.get(k); if (m) return m;
  const c = document.createElement('canvas');
  m = paginaPdf(o.archivo, o.indice).then(pg => renderizar(pg, c, Math.min(2, 4000 / Math.max(p.ancho, p.alto))).promise).then(() => c, () => null);
  medidas.set(k, m); if (medidas.size > 3) medidas.delete(medidas.keys().next().value!);
  return m;
}
export const colorDe = (lienzo: HTMLCanvasElement | null, ancho: number, r: Rect) => tintaYFondo(lienzo, ancho, r)[0];
export const fondoDe = (lienzo: HTMLCanvasElement | null, ancho: number, r: Rect) => tintaYFondo(lienzo, ancho, r)[1];
function tintaYFondo(lienzo: HTMLCanvasElement | null, ancho: number, r: Rect): [string, string] {
  const nada: [string, string] = ['#000000', '#ffffff'];
  if (!lienzo || !lienzo.width) return nada;
  const k = lienzo.width / ancho;
  const x = Math.max(0, Math.floor(r.x * k)), y = Math.max(0, Math.floor(r.y * k));
  const w = Math.min(lienzo.width - x, Math.ceil(r.w * k)), h = Math.min(lienzo.height - y, Math.ceil(r.h * k));
  if (w < 1 || h < 1) return nada;
  let datos: Uint8ClampedArray;
  try { datos = lienzo.getContext('2d', { willReadFrequently: true })!.getImageData(x, y, w, h).data; } catch { return nada; }
  // Fondo = color más frecuente; tinta = los píxeles más alejados del fondo.
  const cuenta = new Map<number, number>();
  for (let i = 0; i < datos.length; i += 16) { const c = ((datos[i] >> 4) << 8) | ((datos[i + 1] >> 4) << 4) | (datos[i + 2] >> 4); cuenta.set(c, (cuenta.get(c) ?? 0) + 1); }
  const fondo = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const fr = ((fondo >> 8) & 15) * 17, fg = ((fondo >> 4) & 15) * 17, fb = (fondo & 15) * 17;
  const suma = [0, 0, 0, 0], hex = (m: number[]) => '#' + m.map(v => v.toString(16).padStart(2, '0')).join(''); // tono exacto del papel: promedio de los píxeles de fondo
  for (let i = 0; i < datos.length; i += 4) if (Math.abs(datos[i] - fr) + Math.abs(datos[i + 1] - fg) + Math.abs(datos[i + 2] - fb) < 45) { suma[0]++; for (let j = 0; j < 3; j++) suma[j + 1] += datos[i + j]; }
  const papel = suma[0] ? hex([1, 2, 3].map(j => Math.round(suma[j] / suma[0]))) : '#ffffff';
  const px: [number, number, number, number][] = [];
  for (let i = 0; i < datos.length; i += 4) { const d = Math.abs(datos[i] - fr) + Math.abs(datos[i + 1] - fg) + Math.abs(datos[i + 2] - fb); if (d > 60) px.push([d, datos[i], datos[i + 1], datos[i + 2]]); }
  if (!px.length) return ['#000000', papel];
  px.sort((a, b) => b[0] - a[0]); const top = px.slice(0, Math.max(1, Math.ceil(px.length * 0.1)));
  const m = [1, 2, 3].map(j => Math.round(top.reduce((s, p) => s + p[j], 0) / top.length));
  const croma = Math.max(...m) - Math.min(...m), luz = (m[0] * 3 + m[1] * 6 + m[2]) / 10;
  if (luz < 100 && croma < 60) return ['#000000', papel]; // negro con suavizado
  return [hex(m), papel];
}

const normal = (r: Rect): Rect => ({ x: Math.min(r.x, r.x + r.w), y: Math.min(r.y, r.y + r.h), w: Math.abs(r.w), h: Math.abs(r.h) });

/* ---------------- Fondo ---------------- */
function Fondo({ p, zoom, zonas, visible, conFormulario }: { p: Pagina; zoom: number; zonas: Quitar[]; visible: boolean; conFormulario: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [motor, setMotor] = useState(estadoMotor());
  useEffect(() => alCambiarMotor(setMotor), []);
  const escala = Math.min(zoom * (window.devicePixelRatio || 1), 4000 / Math.max(p.ancho, p.alto));

  useEffect(() => {
    if (!visible || p.origen.tipo !== 'pdf' || !canvas.current) return;
    let tarea: any; let vivo = true;
    paginaPdf(p.origen.archivo, p.origen.indice).then(pg => { if (vivo && canvas.current) { tarea = renderizar(pg, canvas.current, escala, conFormulario); tarea.promise.catch(() => {}); } });
    return () => { vivo = false; tarea?.cancel(); };
  }, [visible, p.origen, escala, conFormulario]);

  const clave = JSON.stringify(zonas.map(z => [z.x, z.y, z.w, z.h, z.que]));
  useEffect(() => {
    if (!visible || p.origen.tipo !== 'pdf' || !zonas.length || motor !== 'listo') { setPrevia(null); return; }
    let vivo = true; let url = '';
    const o = p.origen;
    const t = setTimeout(() => {
      vistaPrevia(o.archivo, archivo(o.archivo).bytes, o.indice, zonas.map(z => ({ x: z.x, y: z.y, w: z.w, h: z.h, que: z.que })), Math.min(escala, 3))
        .then(png => { if (!vivo) return; url = URL.createObjectURL(new Blob([png as BlobPart], { type: 'image/png' })); setPrevia(url); })
        .catch(() => setPrevia(null));
    }, 120);
    return () => { vivo = false; clearTimeout(t); if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); };
  }, [visible, clave, motor, escala, p.origen]);

  if (p.origen.tipo === 'blanca') return <div className="fondo-blanco" />;
  if (p.origen.tipo === 'imagen') return <img className="fondo-img" src={recurso(p.origen.recurso)?.url} alt="" draggable={false} />;
  return (
    <>
      <canvas ref={canvas} className="fondo-canvas" />
      {previa && <img className="fondo-img" src={previa} alt="" draggable={false} />}
      {zonas.map(z => { const r = z.linea ?? z; return z.fondo && <div key={`f${z.id}`} className="zona-quitada" style={{ left: r.x * zoom, top: r.y * zoom, width: r.w * zoom, height: r.h * zoom, background: z.fondo }} />; })}
      {!previa && zonas.filter(z => !z.fondo).map(z => { const r = zonaParaTapar(z); return <div key={z.id} className="zona-quitada" style={{ left: r.x * zoom, top: r.y * zoom, width: r.w * zoom, height: r.h * zoom, background: z.que === 'todo' ? '#000' : '#fff' }} />; })}
    </>
  );
}

/* ---------------- Objetos ---------------- */
/* Solo texto plano: Intro es un salto de línea y Ctrl+B no deja un formato que luego se perdería. */
const EDITABLE = (() => { try { const d = document.createElement('div'); d.contentEditable = 'plaintext-only'; return d.contentEditable as 'plaintext-only'; } catch { return true as const; } })();
const ASAS = ['nw', 'ne', 'sw', 'se'] as const;

const NOMBRE_OBJ: Record<Obj['tipo'], string> = { texto: 'Texto', imagen: 'Imagen', tinta: 'Dibujo', marca: 'Marca', forma: 'Forma', nota: 'Nota', tapar: 'Recuadro que tapa', sello: 'Sello' };
const nombreObj = (o: Obj) => ('texto' in o && o.texto ? `${NOMBRE_OBJ[o.tipo]}: ${o.texto.slice(0, 60)}` : NOMBRE_OBJ[o.tipo]);

/* Dónde poner el cursor al abrir el siguiente texto. */
let alAbrir: { cx: number; cy: number } | { texto: string } | null = null;
/* Marcas, marcas de agua y formas huecas: dejan elegir el texto que tienen debajo; un clic simple las elige. */
/* Al terminar de escribir con Esc, el foco sigue en ese texto: con el teclado no hay que empezar de nuevo. */
let ultimoBloque = '';
const volverA = (id: string, original?: boolean) => setTimeout(() => {
  if (document.activeElement && document.activeElement !== document.body) return;
  (document.querySelector<HTMLElement>(`.lienzo [data-obj="${id}"]`) ?? (original ? document.querySelector<HTMLElement>(`.lienzo [data-bloque="${ultimoBloque}"]`) : null))?.focus({ preventScroll: true });
}, 60);
const dejaPasar = (o: Obj) => o.tipo === 'marca' || (o.tipo === 'texto' && o.serie === 'marca') || (o.tipo === 'forma' && !o.relleno);
export const ObjetoVista = memo(function ObjetoVista({ o, zoom, sel, asas = true, editando, alTerminar, alEnfocar }: { o: Obj; zoom: number; sel: boolean; asas?: boolean; alEnfocar?: (id: string) => void; editando: boolean; alTerminar: (o: ObjTexto, texto: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const esLinea = esUnaLinea(o);
  const r = esLinea ? normal(o) : o;
  const estilo: React.CSSProperties = { left: r.x * zoom, top: r.y * zoom, width: (r.w + (o.tipo === 'texto' ? 0.5 : 0)) * zoom, height: o.tipo === 'texto' ? undefined : r.h * zoom,
    transform: o.angulo && !esLinea ? `rotate(${o.angulo}deg)` : undefined };

  const hecho = useRef(false);
  const terminar = (texto: string) => { if (hecho.current || o.tipo !== 'texto') return; hecho.current = true; alTerminar(o, texto.replace(/\n$/, '')); };
  useLayoutEffect(() => {
    if (!editando || o.tipo !== 'texto' || !ref.current) return;
    hecho.current = false;
    const el = ref.current; el.textContent = o.texto; el.focus();
    const s = getSelection()!; s.removeAllRanges(); const rg = document.createRange(); rg.selectNodeContents(el);
    rg.collapse(false);
    // El cursor empieza donde se hizo clic, o con la palabra que ya estaba elegida.
    const a = alAbrir, nodo = el.firstChild; alAbrir = null;
    if (a && nodo && 'texto' in a) { const i = o.texto.replace(/\s/g, ' ').indexOf(a.texto); if (i >= 0) { rg.setStart(nodo, i); rg.setEnd(nodo, i + a.texto.length); } }
    else if (a && 'cx' in a) { const c = document.caretRangeFromPoint?.(a.cx, a.cy); if (c && el.contains(c.startContainer)) { rg.setStart(c.startContainer, c.startOffset); rg.collapse(true); } }
    s.addRange(rg);
    // Si la edición termina sin perder el foco (clic en otra parte, cambio de herramienta), igual se guarda lo escrito.
    return () => terminar(el.innerText);
  }, [editando]); // eslint-disable-line react-hooks/exhaustive-deps

  let cuerpo: React.ReactNode = null;
  switch (o.tipo) {
    case 'texto': {
      const css = { ...cssTexto(o.estilo, zoom), opacity: o.opacidad ?? 1, ...(palabraLarga(o) ? { overflowWrap: 'anywhere' as const } : {}) };
      cuerpo = editando
        ? <div ref={ref} className="texto-editable" contentEditable={EDITABLE} suppressContentEditableWarning spellCheck lang="es" style={css} role="textbox" aria-multiline="true" aria-label="Texto" data-vacio="Escribe aquí"
            onBlur={e => terminar((e.currentTarget as HTMLDivElement).innerText)}
            onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
            onDrop={e => e.preventDefault()}
            onKeyDown={e => { if (e.key === 'Escape') { (e.currentTarget as HTMLDivElement).blur(); volverA(o.id, o.deOriginal); } if (EDITABLE === true && e.key === 'Enter') { e.preventDefault(); document.execCommand('insertLineBreak'); } if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); }} />
        : <div className="texto-fijo" style={css}>{o.texto || ' '}</div>;
      break;
    }
    case 'imagen': {
      const k = o.corte, img = <img src={recurso(o.recurso)?.url} alt="" draggable={false} style={k && { position: 'absolute', left: `${-k.x / k.w * 100}%`, top: `${-k.y / k.h * 100}%`, width: `${100 / k.w}%`, height: `${100 / k.h}%` }} />;
      cuerpo = k ? <div className="recortada">{img}</div> : img; break;
    }
    case 'tapar': cuerpo = <div className="relleno" style={{ background: o.color }} />; break;
    case 'marca': cuerpo = <div className={`marca marca-${o.modo}${o.lado ? ` lado-${o.lado}` : ''}`} style={{ ['--c' as any]: o.color }} />; break;
    case 'nota': cuerpo = <div className="nota-icono" style={{ background: o.color }} title={o.texto}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v10H10l-5 4z" fill="none" stroke="#5c4500" strokeWidth="1.6" strokeLinejoin="round" /></svg></div>; break;
    case 'sello': cuerpo = (
      <svg className="svg-obj" viewBox={`0 0 ${o.w0} ${o.h0}`} preserveAspectRatio="none" role="img" aria-label={`Sello ${o.texto} ${o.sub}`}>
        <rect x={SELLO.borde / 2} y={SELLO.borde / 2} width={o.w0 - SELLO.borde} height={o.h0 - SELLO.borde} rx={SELLO.radio} fill="none" stroke={o.color} strokeWidth={SELLO.borde} />
        {([[o.texto, SELLO.tam, basesSello.texto], [o.sub, SELLO.sub, basesSello.sub]] as const).map(([t, tam, y], i) => t &&
          <text key={i} x={o.w0 / 2} y={y} textAnchor="middle" textLength={anchoSello(t, tam)} fontFamily="Arial, Helvetica, sans-serif" fontWeight={700} fontSize={tam} fill={o.color}>{t}</text>)}
      </svg>); break;
    case 'tinta': cuerpo = (
      <svg className="svg-obj" viewBox={`0 0 ${o.w0} ${o.h0}`} preserveAspectRatio="none">
        {o.trazos.map((t, i) => <polyline key={i} points={t.join(' ')} fill="none" stroke={o.color} strokeWidth={o.grosor} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: o.grosor * zoom }} />)}
      </svg>); break;
    case 'forma': {
      const g = o.grosor * zoom, W = r.w * zoom, H = r.h * zoom;
      if (esLinea) {
        const x1 = (o.x - r.x) * zoom, y1 = (o.y - r.y) * zoom, x2 = (o.x + o.w - r.x) * zoom, y2 = (o.y + o.h - r.y) * zoom;
        const a = Math.atan2(y2 - y1, x2 - x1), L = Math.max(8, o.grosor * 4) * zoom;
        cuerpo = <svg className="svg-obj" overflow="visible"><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={o.color} strokeWidth={g} strokeLinecap="round" />
          {o.forma === 'flecha' && [-1, 1].map(s => <line key={s} x1={x2} y1={y2} x2={x2 + L * Math.cos(a + Math.PI + s * 0.45)} y2={y2 + L * Math.sin(a + Math.PI + s * 0.45)} stroke={o.color} strokeWidth={g} strokeLinecap="round" />)}</svg>;
      } else cuerpo = <svg className="svg-obj" overflow="visible">{o.forma === 'rect'
        ? <rect x={g / 2} y={g / 2} width={Math.max(0, W - g)} height={Math.max(0, H - g)} fill={o.relleno ?? 'none'} stroke={o.color} strokeWidth={g} />
        : <ellipse cx={W / 2} cy={H / 2} rx={Math.max(0, W / 2 - g / 2)} ry={Math.max(0, H / 2 - g / 2)} fill={o.relleno ?? 'none'} stroke={o.color} strokeWidth={g} />}</svg>;
    }
  }
  return (
    <div className={`obj obj-${o.tipo}${dejaPasar(o) ? ' pasa' : ''}${sel ? ' sel' : ''}${editando ? ' editando' : ''}`} data-obj={o.id} style={estilo}
      {...(alEnfocar && !editando ? { tabIndex: 0, role: 'button', 'aria-label': nombreObj(o), 'aria-pressed': sel, onFocus: (e: React.FocusEvent) => { if (e.target === e.currentTarget && e.target.matches(':focus-visible')) alEnfocar(o.id); } } : {})}>
      {cuerpo}
      {sel && asas && !editando && (esLinea
        ? <><span className="asa" data-asa="ini" style={{ left: (o.x - r.x) * zoom - 7, top: (o.y - r.y) * zoom - 7 }} /><span className="asa" data-asa="fin" style={{ left: (o.x + o.w - r.x) * zoom - 7, top: (o.y + o.h - r.y) * zoom - 7 }} /></>
        : o.tipo !== 'nota' && ASAS.map(a => <span key={a} className={`asa asa-${a}`} data-asa={a} />))}
      {sel && asas && !editando && seGira(o) && <span className="asa-giro" data-asa="giro" title="Arrastra para girar (con Mayús, de 15 en 15 grados)" />}
    </div>
  );
});

/* ---------------- Página ---------------- */
type Arrastre =
  | { k: 'mover'; x0: number; y0: number; orig: Map<string, Obj>; movido: boolean; asa?: string; escribir?: string }
  | { k: 'caja'; x0: number; y0: number; x: number; y: number }
  | { k: 'marco'; x0: number; y0: number; x: number; y: number; previos: string[] }
  | { k: 'tinta'; puntos: number[] };

/* Solo recibe lo que muestra: cambiar otra página no la vuelve a pintar. Para actuar usa `ed`, que siempre lee lo más reciente. */
export interface PaginaProps {
  p: Pagina; indice: number; zoom: number; herramienta: Herramienta; objetos: Obj[]; zonas: Quitar[];
  /** Ids seleccionados de esta página, separados por espacios (texto: se compara por valor). */
  elegidos: string; editando: string | null; cuentagotas: string | null; actual: boolean;
  busqueda: Resultados | null; formulario: Record<string, string | boolean> | null; conSello: boolean;
  /** Hay un solo elemento elegido en todo el documento: lleva asas de tamaño y giro. */
  unico: boolean; recorte: { id: string; c: Corte } | null;
}
export const PaginaVista = memo(function PaginaVista({ p, indice, zoom, herramienta, objetos, zonas, elegidos, editando, cuentagotas, actual, busqueda, formulario, conSello, unico, recorte }: PaginaProps) {
  const ed = useEditorVivo();
  const { despachar } = ed;
  const seleccion = elegidos ? elegidos.split(' ') : [];
  const marco = useRef<HTMLDivElement>(null);
  const capa = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(indice < 2), [retener, setRetener] = useState(false);
  const [arr, setArrS] = useState<Arrastre | null>(null);
  const arrRef = useRef<Arrastre | null>(null);
  const setArr = (a: Arrastre | null) => { arrRef.current = a; setArrS(a); document.body.classList.toggle('arrastrando', !!a); };
  const [fantasma, setFantasma] = useState<{ x: number; y: number } | null>(null);
  const [bloques, setBloques] = useState<BloqueTexto[]>([]);
  const [bloquesListos, setBloquesListos] = useState(false);
  const [imgs, setImgs] = useState<ImagenOriginal[]>([]);
  const [motor, setMotor] = useState(estadoMotor());
  useEffect(() => alCambiarMotor(setMotor), []);

  useEffect(() => {
    const el = marco.current!; const io = new IntersectionObserver(([e]) => { setVisible(e.isIntersecting); if (!e.isIntersecting && (document.body.classList.contains('eligiendo-texto') || seleccionToca(el))) setRetener(true); }, { root: el.closest('.lienzo'), rootMargin: '900px 0px' });
    io.observe(el); return () => io.disconnect();
  }, []);

  useEffect(() => { // la capa de texto de una página lejana se conserva mientras forme parte de lo elegido
    if (!retener) return; const f = () => { if (!document.body.classList.contains('eligiendo-texto') && !seleccionToca(marco.current!)) setRetener(false); };
    document.addEventListener('selectionchange', f); return () => document.removeEventListener('selectionchange', f);
  }, [retener]);
  useEffect(() => {
    const f = () => { if (!arrRef.current) return; setArr(null); despachar({ t: 'cancelar' }); };
    window.addEventListener('editor-cancelar', f);
    return () => { window.removeEventListener('editor-cancelar', f); if (arrRef.current) document.body.classList.remove('arrastrando'); };
  }, [despachar]);

  const modoEditar = herramienta === 'editar';
  const necesitaBloques = modoEditar || !!cuentagotas || ['resaltar', 'subrayar', 'tachar', 'texto'].includes(herramienta);
  useEffect(() => { if (visible && necesitaBloques) bloquesDe(p).then(b => { setBloques(b); setBloquesListos(true); }); }, [visible, necesitaBloques, p]);
  // Página sin texto (escaneada): se explica una vez en vez de dejar al usuario haciendo clic sin resultado.
  useEffect(() => {
    if (!modoEditar || !bloquesListos || bloques.length || !actual || p.origen.tipo === 'blanca' || avisadasSinTexto.has(p.id)) return;
    avisadasSinTexto.add(p.id);
    ed.avisar('Esta página no tiene texto editable (parece una imagen o un escaneo). Se puede reconocer para buscarlo, copiarlo y corregirlo.', 'info', { texto: 'Reconocer texto', fn: () => ed.setDialogo({ tipo: 'ocr' }) });
  }, [modoEditar, bloquesListos, bloques.length, actual]);
  useEffect(() => { setBloques([]); setBloquesListos(false); }, [p.origen]); // tras reconocer el texto la página es otra // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (visible && modoEditar && motor === 'listo') imagenesDe(p).then(setImgs); }, [visible, modoEditar, motor, p]);

  const ancho = p.ancho * zoom, alto = p.alto * zoom;
  const girada = p.giro % 180 !== 0;
  const conFormulario = p.origen.tipo === 'pdf' && archivo(p.origen.archivo)?.tieneFormulario;

  /* coordenadas del puntero en el espacio de la página (deshace giro y zoom) */
  function punto(e: { clientX: number; clientY: number }) {
    const r = capa.current!.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const t = (-p.giro * Math.PI) / 180;
    const lx = dx * Math.cos(t) - dy * Math.sin(t), ly = dx * Math.sin(t) + dy * Math.cos(t);
    return { x: (lx + ancho / 2) / zoom, y: (ly + alto / 2) / zoom };
  }

  const medida = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => { medida.current = null; if (!visible || !necesitaBloques) return; let vivo = true; lienzoDe(p).then(c => { if (vivo) medida.current = c; }); return () => { vivo = false; }; }, [visible, necesitaBloques, p.origen]); // eslint-disable-line react-hooks/exhaustive-deps
  const lienzo = () => medida.current ?? marco.current?.querySelector('canvas.fondo-canvas') as HTMLCanvasElement | null;
  const estiloDeBloque = (b: BloqueTexto): EstiloTexto => ({ ...b.estilo, color: colorDe(lienzo(), p.ancho, b.lineas[0] ?? b) });
  /* Texto original más cercano a un punto (para imitar su estilo). */
  function bloqueCercano(pt: { x: number; y: number }): BloqueTexto | null {
    let mejor: BloqueTexto | null = null, dmin = 90;
    for (const b of bloques) {
      const dx = Math.max(b.x - pt.x, 0, pt.x - (b.x + b.w)), dy = Math.max(b.y - pt.y, 0, pt.y - (b.y + b.h));
      const d = Math.hypot(dx * 0.6, dy); // se prioriza el texto de la misma altura (al costado)
      if (d < dmin) { dmin = d; mejor = b; }
    }
    return mejor;
  }
  function aplicarEstilo(id: string, estilo: EstiloTexto) {
    const o = ed.doc.objetos.find(x => x.id === id); if (o?.tipo !== 'texto') return;
    const nuevo = { ...o.estilo, fuente: estilo.fuente, tam: estilo.tam, color: estilo.color, negrita: estilo.negrita, cursiva: estilo.cursiva, original: estilo.original };
    despachar({ t: 'cambiar', id, cambios: { estilo: nuevo, ...conTam(o, o.w, altoTexto({ ...o, estilo: nuevo })) } });
    cargarFuente(nuevo.fuente).then(() => despachar({ t: 'cambiar', id, cambios: conTam(o, o.w, altoTexto({ ...o, estilo: nuevo })), ajuste: true }));
    ed.avisar(`Estilo copiado${estilo.original ? `: ${estilo.original}` : ''}, ${estilo.tam} pt.`);
  }

  function convertirBloque(b: BloqueTexto) {
    ultimoBloque = b.id;
    const { o, zonas: zonasB, colocar } = objetoDeBloque(b, p.id, estiloDeBloque(b), b.texto, b.oculto ? fondoDe(lienzo(), p.ancho, b) : undefined);
    const listo = !!medida.current;
    Promise.all([cargarFuente(o.estilo.fuente), lienzoDe(p)]).then(([, c]) => despachar({ t: 'cambiar', id: o.id, cambios: { ...colocar({ ...o }), ...(listo || !c ? {} : { estilo: { ...o.estilo, color: colorDe(c, p.ancho, b.lineas[0] ?? b) } }) }, ajuste: true }));
    despachar({ t: 'agregar', objs: [o], quitar: zonasB, provisional: true });
    ed.seleccionar([o.id]); ed.setEditando(o.id);
    if (b.mixto) ed.avisar('Este párrafo mezcla letras (negrita, cursiva…). Si lo cambias, quedará con una sola. Para cambiar una palabra sin perderlas, usa «Buscar y reemplazar» en Más.', 'info');
  }
  function convertirImagen(im: ImagenOriginal) {
    const id = guardarRecurso(im.png, 'image/png');
    const o: Obj = { id: nuevoId(), tipo: 'imagen', pagina: p.id, x: im.x, y: im.y, w: im.w, h: im.h, recurso: id, deOriginal: true };
    despachar({ t: 'agregar', objs: [o], quitar: [{ id: nuevoId('q'), pagina: p.id, x: im.x + 0.5, y: im.y + 0.5, w: im.w - 1, h: im.h - 1, que: 'imagen' }] });
    ed.seleccionar([o.id]);
    return o;
  }

  const alrededor = useRef<{ vivos: BloqueTexto[]; objetos: Obj[] }>({ vivos: [], objetos: [] });
  const terminarTexto = useCallback((o: ObjTexto, texto: string) => {
    const { despachar } = ed;
    ed.setEditando(null);
    // Un párrafo del PDF que se deja vacío queda borrado, sin una caja invisible encima.
    if (!texto.trim()) { despachar(o.deOriginal ? { t: 'borrar', ids: [o.id] } : { t: 'descartarVacio', id: o.id }); ed.seleccionar([]); return; }
    if (texto === o.texto) { despachar({ t: 'terminarSinCambios', id: o.id }); return; }
    // Un párrafo del PDF que ahora ocupa más y pisaría lo de abajo: se prueba con una letra apenas menor; si no basta, se avisa.
    let estilo = o.estilo; const alto = (e: EstiloTexto) => altoTexto({ ...o, texto, estilo: e }), h0 = o.h;
    if (o.deOriginal && !o.angulo && alto(estilo) > h0 + 1) {
      const otros = [...alrededor.current.vivos.filter(b => !b.angulo), ...alrededor.current.objetos.filter(x => x.id !== o.id && x.tipo === 'texto')].filter(b => b.y + b.h * 0.5 > o.y + h0 && b.x < o.x + o.w - 2 && b.x + b.w > o.x + 2), tope = Math.min(...otros.map(b => b.y)) + o.estilo.tam * 0.3;
      if (o.y + alto(estilo) > tope) {
        const e = [0.98, 0.96, 0.94, 0.92, 0.9].map(k => ({ ...o.estilo, tam: Math.floor(o.estilo.tam * k * 10) / 10 })).find(e => o.y + alto(e) <= tope);
        if (e) { estilo = e; ed.avisar(`Para que no se encime con lo de abajo, la letra de este párrafo pasó de ${o.estilo.tam} a ${e.tam} pt.`, 'info'); }
        else ed.avisar('El texto creció y se encima con lo de abajo. Ensancha el cuadro, achica la letra o mueve uno de los dos.', 'info');
      }
    }
    despachar({ t: 'cambiar', id: o.id, cambios: { texto, estilo, ...conTam(o, o.w, alto(estilo)) } });
    despachar({ t: 'confirmar' }); // crear el texto y escribirlo es un solo paso para deshacer
    const n = { ...o, texto, estilo, ...conTam(o, o.w, alto(estilo)) } as ObjTexto, c = cajaDe(n), antes = cajaDe(o), pg = ed.doc.paginas.find(x => x.id === o.pagina);
    const fuera = (r: Rect) => pg && Math.max(r.x + r.w - pg.ancho, r.y + r.h - pg.alto, -r.x, -r.y); if (pg && fuera(c)! > 6 && fuera(c)! > fuera(antes)! + 1) ed.avisar('El texto se sale de la página y esa parte no se verá al guardar. Súbelo, ensancha el cuadro o achica la letra.', 'info');
  }, [ed]);

  /* Elemento de los que dejan pasar el clic que está en ese punto. */
  const debajo = (pt: { x: number; y: number }) => objetos.findLast(o => { if (!dejaPasar(o)) return false; const c = cajaDe(o); return pt.x >= c.x - 3 && pt.x <= c.x + c.w + 3 && pt.y >= c.y - 3 && pt.y <= c.y + c.h + 3; })?.id;
  const bajo = useRef<{ x: number; y: number } | null>(null);
  function alClic(e: React.MouseEvent) {
    const b = bajo.current; bajo.current = null;
    if (!b || herramienta !== 'seleccionar' || cuentagotas || Math.hypot(e.clientX - b.x, e.clientY - b.y) > 4 || getSelection()?.toString() || e.detail > 1) return;
    const id = debajo(punto(e)); if (id) ed.seleccionar(e.shiftKey ? [...new Set([...ed.seleccion, id])] : [id]);
  }

  function abrirMenu(e: React.MouseEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('.texto-editable') || t.closest('.campo-form') || (t.closest('.textLayer span') && getSelection()?.toString())) return; // ahí sirve el menú del navegador
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur?.();
    const id = (t.closest('[data-obj]') as HTMLElement | null)?.dataset.obj ?? debajo(punto(e));
    if (!id) ed.seleccionar([]); else if (!ed.seleccion.includes(id)) ed.seleccionar([id]);
    ed.setPaginaActual(indice); ed.setEditando(null);
    ed.setMenu({ cx: e.clientX, cy: e.clientY, donde: { pagina: p.id, ...punto(e) } });
  }

  const deRelleno = (pt: { x: number; y: number }) => enderezar(objetoRelleno(ed.relleno, p.id, pt, ed.estiloNuevo), p.giro, ed.relleno.que === 'fecha' ? 0 : 0.5);

  /** Pone en la página lo que toca según la herramienta (clic, o Intro con el teclado). */
  function colocar(pt: { x: number; y: number }): boolean {
    const h = herramienta;
    if (h === 'texto') {
      const cerca = ed.imitarCercano ? bloqueCercano(pt) : null;
      const est = cerca ? { ...ed.estiloNuevo, ...estiloDeBloque(cerca), alinear: ed.estiloNuevo.alinear, interlinea: ed.estiloNuevo.interlinea } : ed.estiloNuevo;
      if (cerca) cargarFuente(est.fuente);
      const libre = [p.ancho - pt.x, pt.y, pt.x, p.alto - pt.y][(p.giro / 90) % 4]; // espacio hacia la derecha, tal como se ve
      const w = Math.max(80, Math.min(260, libre - 8)), x = p.giro ? pt.x : Math.max(4, Math.min(pt.x, p.ancho - w - 4));
      const nuevo: ObjTexto = { id: nuevoId(), tipo: 'texto', pagina: p.id, x, y: pt.y - est.tam * 0.6, w, h: est.tam * 1.2, texto: '', estilo: est };
      const o = p.giro ? dentroDe(enderezar(nuevo, p.giro, 0, 0.5), p) : nuevo;
      despachar({ t: 'agregar', objs: [o], provisional: true }); ed.seleccionar([o.id]); ed.setHerramienta('seleccionar'); ed.setEditando(o.id); return true;
    }
    if (h === 'marcar') {
      const r = ed.relleno, o = dentroDe(deRelleno(pt), p); // que no quede fuera de la página al pulsar cerca del borde
      if (r.que === 'fecha' || r.que === 'sello') { ed.agregarObjetos([o]); ed.setHerramienta('seleccionar'); setFantasma(null); }
      else { despachar({ t: 'agregar', objs: [o] }); ed.seleccionar([]); } // las marcas se ponen seguidas
      return true;
    }
    if (h === 'nota') {
      const o: Obj = { id: nuevoId(), tipo: 'nota', pagina: p.id, x: pt.x - 11, y: pt.y - 11, w: 22, h: 22, texto: '', color: '#ffd84d' };
      ed.agregarObjetos([o]); ed.setHerramienta('seleccionar');
      setTimeout(() => { // en pantallas angostas el panel se abre abajo y podría taparla
        const el = document.querySelector(`.lienzo [data-obj="${o.id}"]`), l = el?.closest('.lienzo'); if (!el || !l) return;
        const r = el.getBoundingClientRect(), v = l.getBoundingClientRect(); if (r.bottom > v.bottom - 12) l.scrollTop += r.bottom - v.bottom + 60;
      }, 60);
      return true;
    }
    if (h === 'imagen') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => { const f = inp.files?.[0]; if (f) ed.insertarImagen(f, { pagina: p.id, ...pt }); }; inp.click(); return true;
    }
    if (h === 'firma') {
      if (!ed.sello) { ed.setDialogo({ tipo: 'firma' }); return true; }
      const { recurso: rid, w, h: alto } = ed.sello;
      const o = dentroDe(enderezar({ id: nuevoId(), tipo: 'imagen', pagina: p.id, x: pt.x - w / 2, y: pt.y - alto / 2, w, h: alto, recurso: rid } as Obj, p.giro), p);
      ed.agregarObjetos([o]); ed.setSello(null); ed.setHerramienta('seleccionar'); setFantasma(null);
      ed.avisar('Firma colocada. Puedes moverla o cambiar su tamaño con las esquinas.'); return true;
    }
    return false;
  }
  const colocarRef = useRef(colocar); colocarRef.current = colocar;
  useEffect(() => {
    if (!actual) return;
    const f = (ev: Event) => { // centro de lo que se ve de esta página
      const a = capa.current!.getBoundingClientRect(), l = capa.current!.closest('.lienzo')!.getBoundingClientRect();
      const pt = punto({ clientX: (Math.max(a.left, l.left) + Math.min(a.right, l.right)) / 2, clientY: (Math.max(a.top, l.top) + Math.min(a.bottom, l.bottom)) / 2 }), texto = (ev as CustomEvent).detail as string | null;
      if (!texto) { colocarRef.current(pt); return; }
      const [anchoV, altoV] = p.giro % 180 ? [p.alto, p.ancho] : [p.ancho, p.alto], margen = Math.min(56, anchoV * 0.1), util = anchoV - margen * 2, alto = altoV - margen * 2;
      const mide = (w: number) => altoTexto({ texto, estilo: ed.estiloNuevo, w });
      if (mide(util) > alto) { ed.pegarLargo(texto, p.id, margen); return; } // no cabe en una página: sigue en páginas nuevas
      const w = [Math.min(320, anchoV - 24), util].find(w => mide(w) <= alto * 0.6) ?? util, o: ObjTexto = { id: nuevoId(), tipo: 'texto', pagina: p.id, x: pt.x - w / 2, y: 0, w, h: 0, texto, estilo: ed.estiloNuevo }; // texto pegado desde otro programa
      o.h = altoTexto(o); o.y = Math.max(4, pt.y - o.h / 2); ed.setHerramienta('seleccionar'); ed.agregarObjetos([dentroDe(p.giro ? enderezar(o, p.giro) : o, p)]);
    };
    window.addEventListener('editor-colocar', f); return () => window.removeEventListener('editor-colocar', f);
  }, [actual, zoom, p]); // eslint-disable-line react-hooks/exhaustive-deps

  const convertirRef = useRef(convertirBloque); convertirRef.current = convertirBloque;
  useEffect(() => {
    const f = async (ev: Event) => {
      const d = (ev as CustomEvent).detail as { pagina: string; x: number; y: number; texto: string }; if (d.pagina !== p.id) return;
      const b = bloquesVivos(await bloquesDe(p), ed.doc.quitar.filter(z => z.pagina === p.id)).find(b => d.x >= b.x - 2 && d.x <= b.x + b.w + 2 && d.y >= b.y - 2 && d.y <= b.y + b.h + 2);
      if (b) { alAbrir = { texto: d.texto }; convertirRef.current(b); } else if (lineasProtegidas(await bloquesDe(p), ed.doc.quitar.filter(z => z.pagina === p.id), d).length) ed.avisar(AVISO_ZONA, 'info'); else ed.avisar('Haz clic en el texto que quieres cambiar.', 'info');
    };
    window.addEventListener('editor-editar-en', f); return () => window.removeEventListener('editor-editar-en', f);
  }, [p, ed]);

  function alPulsar(e: React.PointerEvent) {
    if (e.button !== 0) return;
    if (ed.recorte) { ed.aplicarRecorte(); return; } // un clic fuera termina el recorte
    const { doc, seleccion } = ed;
    const t = e.target as HTMLElement;
    if (t.closest('.texto-editable') || t.closest('.campo-form') || t.closest('.zona-censura button')) return;
    const foco = document.activeElement as HTMLElement | null; if (foco && foco !== document.body && !foco.contains(t)) foco.blur(); // guarda lo que se estaba escribiendo (texto, nota, campo)
    const pt = punto(e);
    ed.setPaginaActual(indice);
    const h = herramienta;
    let idObj = (t.closest('[data-obj]') as HTMLElement | null)?.dataset.obj;
    bajo.current = idObj ? null : { x: e.clientX, y: e.clientY };
    // Rellenando, un clic sobre una marca ya puesta la elige en vez de poner otra encima.
    if (h === 'marcar' && !idObj) idObj = objetos.findLast(o => (o.tipo === 'tinta' || o.tipo === 'forma') && o.w < 40 && o.h < 40 && pt.x > o.x - 2 && pt.x < o.x + o.w + 2 && pt.y > o.y - 2 && pt.y < o.y + o.h + 2)?.id;

    if (cuentagotas) { // «Copiar estilo»: el clic elige de qué texto se copia
      e.preventDefault();
      const otro = doc.objetos.find(x => x.id === idObj);
      const bl = t.closest('[data-bloque]') as HTMLElement | null;
      const b = bl ? vivos.find(x => x.id === bl.dataset.bloque) : bloqueCercano(pt);
      const estilo = otro?.tipo === 'texto' && otro.id !== cuentagotas ? otro.estilo : b ? estiloDeBloque(b) : null;
      ed.setCuentagotas(null);
      if (estilo) aplicarEstilo(cuentagotas, estilo); else ed.avisar('Ahí no hay texto para copiar el estilo.', 'info');
      return;
    }

    if ((h === 'seleccionar' || h === 'editar' || h === 'marcar') && idObj) {
      const id = idObj; getSelection()?.removeAllRanges(); // o se elige texto o se eligen elementos
      const ids = e.shiftKey ? (seleccion.includes(id) ? seleccion.filter(x => x !== id) : [...seleccion, id]) : seleccion.includes(id) ? seleccion : [id];
      ed.seleccionar(ids);
      const o = doc.objetos.find(x => x.id === id)!;
      // Con «Editar», un clic (sin arrastrar) en un texto ya elegido abre la escritura.
      const escribir = h === 'editar' && o.tipo === 'texto' && !t.dataset.asa && seleccion.length === 1 && seleccion[0] === id;
      e.preventDefault();
      const van = doc.objetos.filter(x => (t.dataset.asa ? x.id === id : ids.includes(x.id)));
      if (van.some(x => bajoZona(x, zonas))) { if (escribir) ed.setEditando(id); return; }
      setArr({ k: 'mover', x0: pt.x, y0: pt.y, orig: new Map(doc.objetos.filter(x => (t.dataset.asa ? x.id === id : ids.includes(x.id))).map(x => [x.id, x])), movido: false, asa: t.dataset.asa, escribir: escribir ? id : undefined });
      capa.current!.setPointerCapture(e.pointerId);
      return;
    }
    if (h === 'editar') {
      const im = t.closest('[data-img]') as HTMLElement | null;
      if (im) {
        const o = convertirImagen(imgs[+im.dataset.img!]);
        e.preventDefault();
        setArr({ k: 'mover', x0: pt.x, y0: pt.y, orig: new Map([[o.id, o]]), movido: false });
        capa.current!.setPointerCapture(e.pointerId); return;
      }
      const bl = t.closest('[data-bloque]') as HTMLElement | null;
      if (bl) { e.preventDefault(); alAbrir = { cx: e.clientX, cy: e.clientY }; convertirBloque(vivos.find(b => b.id === bl.dataset.bloque)!); return; }
      if (!idObj && lineasProtegidas(bloques, zonas, pt).length) ed.avisar(AVISO_ZONA, 'info');
    }
    if (h === 'seleccionar' && t.tagName === 'SPAN' && t.closest('.textLayer')) { ed.seleccionar([]); return; } // elegir texto del PDF: lo hace el navegador
    if ((h === 'seleccionar' || h === 'editar') && e.pointerType === 'touch') { ed.seleccionar([]); return; } // con el dedo, arrastrar desplaza la página
    if (h === 'seleccionar' || h === 'editar') {
      getSelection()?.removeAllRanges();
      const previos = e.shiftKey ? seleccion : [];
      ed.seleccionar(previos); ed.setEditando(null);
      setArr({ k: 'marco', x0: pt.x, y0: pt.y, x: pt.x, y: pt.y, previos });
      capa.current!.setPointerCapture(e.pointerId); return;
    }

    e.preventDefault();
    if (colocar(pt)) return;
    capa.current!.setPointerCapture(e.pointerId);
    if (h === 'dibujar') setArr({ k: 'tinta', puntos: [pt.x, pt.y] });
    else setArr({ k: 'caja', x0: pt.x, y0: pt.y, x: pt.x, y: pt.y });
  }

  function alMover(e: React.PointerEvent) {
    const arr = arrRef.current;
    if (!arr) {
      if (herramienta === 'firma' && ed.sello) setFantasma(punto(e));
      else if (herramienta === 'marcar') setFantasma((e.target as HTMLElement).closest('[data-obj], .campo-form') ? null : punto(e));
      return;
    }
    const pt = punto(e);
    if (arr.k === 'tinta') { setArr({ k: 'tinta', puntos: [...arr.puntos, Math.round(pt.x * 10) / 10, Math.round(pt.y * 10) / 10] }); return; }
    if (arr.k === 'caja') { setArr({ ...arr, x: pt.x, y: pt.y }); return; }
    if (arr.k === 'marco') {
      setArr({ ...arr, x: pt.x, y: pt.y });
      const r = normal({ x: arr.x0, y: arr.y0, w: pt.x - arr.x0, h: pt.y - arr.y0 }); if (r.w + r.h < 3 / zoom) return;
      const toca = (o: Obj) => { const c = cajaDe(o); return c.x < r.x + r.w && c.x + c.w > r.x && c.y < r.y + r.h && c.y + c.h > r.y; };
      const ids = [...new Set([...arr.previos, ...objetos.filter(toca).map(o => o.id)])];
      if (ids.join() !== ed.seleccion.join()) ed.seleccionar(ids);
      return;
    }
    let dx = pt.x - arr.x0, dy = pt.y - arr.y0;
    if (!arr.movido && Math.abs(dx) + Math.abs(dy) < 1.5 / zoom) return;
    if (!arr.movido) setArr({ ...arr, movido: true });
    if (!arr.asa) { // el grupo se frena entero en el borde: no se deforma su disposición
      const cs = [...arr.orig.values()].map(cajaDe), entre = (v: number, a: number, b: number) => (a > b ? v : Math.min(Math.max(v, a), b));
      dx = entre(dx, Math.max(...cs.map(c => 10 - c.x - c.w)), Math.min(...cs.map(c => p.ancho - 10 - c.x)));
      dy = entre(dy, Math.max(...cs.map(c => 10 - c.y - c.h)), Math.min(...cs.map(c => p.alto - 10 - c.y)));
    }
    for (const [id, o] of arr.orig) {
      let c: Partial<Obj>;
      if (!arr.asa) c = { x: o.x + dx, y: o.y + dy };
      else if (arr.asa === 'giro') {
        let a = Math.atan2(pt.y - o.y - o.h / 2, pt.x - o.x - o.w / 2) * 180 / Math.PI + 90;
        const recto = Math.round(a / 90) * 90; // se ajusta solo al pasar cerca de horizontal o vertical
        a = e.shiftKey ? Math.round(a / 15) * 15 : Math.abs(a - recto) < 4 ? recto : Math.round(a);
        c = { angulo: angulo360(a) };
      }
      else if (arr.asa === 'ini') c = { x: o.x + dx, y: o.y + dy, w: o.w - dx, h: o.h - dy };
      else if (arr.asa === 'fin') c = { w: o.w + dx, h: o.h + dy };
      else {
        const izq = arr.asa.includes('w'), arriba = arr.asa.includes('n');
        const [lx, ly] = rotar(dx, dy, -(o.angulo ?? 0)); // movimiento medido sobre los lados del elemento
        let w = Math.max(8, o.w + (izq ? -lx : lx)), hh = Math.max(8, o.h + (arriba ? -ly : ly));
        const proporcion = o.tipo === 'sello' || (o.tipo === 'imagen' || o.tipo === 'tinta') !== e.shiftKey;
        if (o.tipo === 'texto') hh = altoTexto({ ...o, w });
        else if (proporcion) { const k = Math.max(w / o.w, hh / o.h); w = o.w * k; hh = o.h * k; }
        c = conTam(o, w, hh, izq ? 1 : 0, arriba && o.tipo !== 'texto' ? 1 : 0);
      }
      despachar({ t: 'cambiar', id, cambios: c, sinHistorial: true });
    }
  }

  async function alSoltar(e: React.PointerEvent) {
    const arr = arrRef.current;
    if (!arr) return;
    setArr(null);
    if (arr.k === 'marco') return;
    if (arr.k === 'mover') { if (arr.movido) despachar({ t: 'confirmar' }); else if (arr.escribir) { alAbrir = { cx: e.clientX, cy: e.clientY }; ed.setEditando(arr.escribir); } return; }
    if (arr.k === 'tinta') {
      const xs = arr.puntos.filter((_, i) => i % 2 === 0), ys = arr.puntos.filter((_, i) => i % 2 === 1);
      if (xs.length < 2) return;
      const g = ed.tinta.grosor, x = Math.min(...xs) - g, y = Math.min(...ys) - g, w = Math.max(...xs) - x + g, h = Math.max(...ys) - y + g;
      const rel = arr.puntos.map((v, i) => Math.round((i % 2 === 0 ? v - x : v - y) * 10) / 10);
      despachar({ t: 'agregar', objs: [{ id: nuevoId(), tipo: 'tinta', pagina: p.id, x, y, w, h, w0: w, h0: h, trazos: [rel], color: ed.tinta.color, grosor: g }] });
      return;
    }
    const r = normal({ x: arr.x0, y: arr.y0, w: arr.x - arr.x0, h: arr.y - arr.y0 });
    const h = herramienta;
    if (h === 'resaltar' || h === 'subrayar' || h === 'tachar') {
      const color = h === 'resaltar' ? ed.colorMarca : h === 'subrayar' ? '#1f4fd1' : '#c62828';
      const marcas = marcasSobreTexto(vivos, arr).map(m => ({ id: nuevoId(), tipo: 'marca' as const, pagina: p.id, ...m, modo: h, color }));
      if (!marcas.length && r.w > 3 && r.h > 3) marcas.push({ id: nuevoId(), tipo: 'marca', pagina: p.id, ...r, modo: h, color });
      if (marcas.length) despachar({ t: 'agregar', objs: marcas });
      return;
    }
    if (r.w < 3 && r.h < 3) return;
    if (h === 'censurar') { despachar({ t: 'quitar', zonas: [{ id: nuevoId('q'), pagina: p.id, ...r, que: 'todo' }] }); ed.avisar('Zona marcada. Se borrará para siempre al guardar; hasta entonces puedes quitarla con su ✕.', 'info'); return; }
    if (h === 'tapar') { ed.agregarObjetos([{ id: nuevoId(), tipo: 'tapar', pagina: p.id, ...r, color: '#ffffff' }]); ed.setHerramienta('seleccionar'); return; } // ya elegido, para moverlo o ajustarlo
    if (h === 'rect' || h === 'elipse') { ed.agregarObjetos([{ id: nuevoId(), tipo: 'forma', forma: h, pagina: p.id, ...r, color: ed.tinta.color, grosor: ed.tinta.grosor, relleno: null }]); ed.setHerramienta('seleccionar'); return; }
    if (h === 'linea' || h === 'flecha') { ed.agregarObjetos([{ id: nuevoId(), tipo: 'forma', forma: h, pagina: p.id, x: arr.x0, y: arr.y0, w: arr.x - arr.x0, h: arr.y - arr.y0, color: ed.tinta.color, grosor: ed.tinta.grosor, relleno: null }]); ed.setHerramienta('seleccionar'); }
  }

  const vivos = useMemo(() => bloquesVivos(bloques, zonas), [bloques, zonas]); alrededor.current = { vivos, objetos };
  const enfocar = useCallback((id: string) => { if (!ed.seleccion.includes(id)) ed.seleccionar([id]); }, [ed]);
  const bloquesVisibles = modoEditar || cuentagotas ? vivos : [];
  // Una imagen que ocupa casi toda la página, o que tiene texto encima, es el fondo (membrete, escaneo): con un clic
  // se convertiría en una foto del tamaño de la hoja que tapa todo el texto, así que no se ofrece para mover.
  const esFondo = (im: ImagenOriginal) => { const a = im.w * im.h, pag = p.ancho * p.alto; if (a >= pag * 0.6) return true;
    return a >= pag * 0.2 && bloques.filter(b => { const cx = b.x + b.w / 2, cy = b.y + b.h / 2; return cx > im.x && cx < im.x + im.w && cy > im.y && cy < im.y + im.h; }).length >= 2; };
  const imgsVisibles = modoEditar ? imgs.filter(im => !esFondo(im) && !zonas.some(z => quitaImagen(im, z))).sort((a, b) => b.w * b.h - a.w * a.h) : [];
  const resultados = busqueda?.lista.map((r, i) => ({ ...r, i })).filter(r => r.pagina === p.id) ?? [];

  return (
    <div className="pagina-marco" ref={marco} data-indice={indice} style={{ width: girada ? alto : ancho, height: girada ? ancho : alto }}>
      <div className={`pagina h-${cuentagotas ? 'cuentagotas' : herramienta}`} aria-label={`Página ${indice + 1}`} role="group"
        style={{ width: ancho, height: alto, transform: p.giro ? `rotate(${p.giro}deg)` : undefined }}>
        {visible && <Fondo p={p} zoom={zoom} zonas={zonas} visible={visible} conFormulario={!!conFormulario} />}
        <div className="capa" ref={capa} onPointerLeave={() => setFantasma(null)} onPointerDown={alPulsar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={alSoltar} onClick={alClic} onContextMenu={abrirMenu}
          onDoubleClick={e => { /* el arrastre captura el puntero: se mira qué hay debajo, no e.target */ const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-obj]') as HTMLElement | null; const o = el && ed.doc.objetos.find(x => x.id === el.dataset.obj); if (o?.tipo === 'texto') { if (ed.editando !== o.id) { alAbrir = { cx: e.clientX, cy: e.clientY }; ed.setEditando(o.id); } } else if (o?.tipo === 'imagen') ed.empezarRecorte(o.id); }}>
          {(visible || retener) && herramienta === 'seleccionar' && !cuentagotas && p.origen.tipo === 'pdf' && <CapaTexto p={p} zoom={zoom} zonas={zonas} />}
          {imgsVisibles.map((im, i) => <div key={i} className="img-original" data-img={imgs.indexOf(im)} title="Clic para mover, achicar o eliminar esta imagen" {...conTecla('Imagen del PDF', () => convertirImagen(im))} style={{ left: im.x * zoom, top: im.y * zoom, width: im.w * zoom, height: im.h * zoom }} />)}
          {bloquesVisibles.map(b => <div key={b.id} className="bloque" data-bloque={b.id} {...(cuentagotas ? {} : conTecla(`Editar texto: ${b.texto.slice(0, 60)}`, () => convertirBloque(b)))} title={cuentagotas ? "Clic para copiar el estilo de este texto" : "Clic para editar este texto"} style={{ left: b.x * zoom - 2, top: b.y * zoom - 2, width: b.w * zoom + 4, height: b.h * zoom + 4 }} />)}
          {objetos.map(o => <ObjetoVista key={o.id} o={o} zoom={zoom} sel={seleccion.includes(o.id) && recorte?.id !== o.id} asas={unico && !bajoZona(o, zonas)} editando={editando === o.id} alTerminar={terminarTexto} alEnfocar={herramienta === 'seleccionar' || modoEditar ? enfocar : undefined} />)}
          {zonas.filter(z => z.que === 'todo').map(z => <div key={z.id} className="zona-censura" style={{ left: z.x * zoom, top: z.y * zoom, width: z.w * zoom, height: z.h * zoom }}>
            <button title="Quitar esta zona: no se borrará" aria-label="Quitar esta zona marcada para borrar" onClick={() => despachar({ t: 'noQuitar', id: z.id })}>✕</button></div>)}
          {recorte && objetos.map(o => o.id === recorte.id && o.tipo === 'imagen' && <Recorte key={o.id} o={o} c={recorte.c} zoom={zoom} giro={p.giro} />)}
          {arr?.k === 'marco' && (arr.x !== arr.x0 || arr.y !== arr.y0) && <Previa arr={arr} zoom={zoom} herramienta="marco" ed={ed} />}
          {resultados.map(r => r.rects.map((q, k) => <div key={`${r.i}-${k}`} className={`resultado${busqueda!.i === r.i ? ' actual' : ''}`} style={{ left: q.x * zoom, top: q.y * zoom, width: q.w * zoom, height: q.h * zoom }} />))}
          {visible && conFormulario && <CamposFormulario p={p} zoom={zoom} formulario={formulario!} />}
          {arr?.k === 'caja' && <Previa arr={arr} zoom={zoom} herramienta={herramienta} ed={ed} />}
          {fantasma && herramienta === 'marcar' && <div className="fantasma-obj" aria-hidden="true"><ObjetoVista o={deRelleno(fantasma)} zoom={zoom} sel={false} editando={false} alTerminar={terminarTexto} /></div>}
          {fantasma && herramienta === 'firma' && conSello && ed.sello && <img className="fantasma" src={recurso(ed.sello.recurso)?.url} alt="" style={{ left: (fantasma.x - ed.sello.w / 2) * zoom, top: (fantasma.y - ed.sello.h / 2) * zoom, width: ed.sello.w * zoom, height: ed.sello.h * zoom, transform: p.giro ? `rotate(${-p.giro}deg)` : undefined }} />}
          {arr?.k === 'tinta' && <svg className="svg-capa"><polyline points={arr.puntos.map(v => v * zoom).join(' ')} fill="none" stroke={ed.tinta.color} strokeWidth={ed.tinta.grosor * zoom} strokeLinecap="round" strokeLinejoin="round" /></svg>}
        </div>
      </div>
    </div>
  );
});

/* Lo que se elige con un clic también se elige con Tab e Intro. */
const conTecla = (nombre: string, fn: () => void) => ({ tabIndex: 0, role: 'button', 'aria-label': nombre, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fn(); } } });

function Previa({ arr, zoom, herramienta, ed }: { arr: { x0: number; y0: number; x: number; y: number }; zoom: number; herramienta: string; ed: ReturnType<typeof useEditorVivo> }) {
  if (herramienta === 'linea' || herramienta === 'flecha')
    return <svg className="svg-capa"><line x1={arr.x0 * zoom} y1={arr.y0 * zoom} x2={arr.x * zoom} y2={arr.y * zoom} stroke={ed.tinta.color} strokeWidth={ed.tinta.grosor * zoom} strokeLinecap="round" /></svg>;
  const r = normal({ x: arr.x0, y: arr.y0, w: arr.x - arr.x0, h: arr.y - arr.y0 });
  const css: React.CSSProperties = { left: r.x * zoom, top: r.y * zoom, width: r.w * zoom, height: r.h * zoom };
  const cls = herramienta === 'censurar' ? 'previa-censura' : herramienta === 'tapar' ? 'previa-tapar' : herramienta === 'resaltar' ? 'previa-resaltar' : 'previa-caja';
  return <div className={`previa ${cls}`} style={{ ...css, borderRadius: herramienta === 'elipse' ? '50%' : undefined }} />;
}

/* Convierte un arrastre en marcas que siguen las líneas de texto (como seleccionar texto). */
function marcasSobreTexto(bloques: BloqueTexto[], a: { x0: number; y0: number; x: number; y: number }): (Rect & { lado?: number })[] {
  const toca = (p: Rect, q: Rect) => p.x < q.x + q.w && p.x + p.w > q.x && p.y < q.y + q.h && p.y + p.h > q.y;
  return [...new Set(bloques.map(b => b.angulo))].flatMap(ang => { // cada dirección de lectura, en su propio marco
    const [x0, y0] = aMarco(a.x0, a.y0, ang), [x1, y1] = aMarco(a.x, a.y, ang), r = normal({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    const [ini, fin] = y0 <= y1 ? [x0, x1] : [x1, x0];
    // Solo las columnas por las que pasó el arrastre.
    const lineas = bloques.filter(b => b.angulo === ang && toca({ x: b.marco.u, y: b.marco.v, w: b.marco.w, h: b.marco.h }, { ...r, w: Math.max(r.w, 1), h: Math.max(r.h, 1) })).flatMap(b => b.filas.map(f => f.marco)).filter(l => l.y + l.h > r.y && l.y < r.y + r.h).sort((p, q) => p.y - q.y || p.x - q.x);
    if (!lineas.length) return [];
    const arriba = lineas[0].y + lineas[0].h / 2, abajo = lineas[lineas.length - 1].y + lineas[lineas.length - 1].h / 2, una = abajo - arriba < lineas[0].h / 2;
    return lineas.map(l => {
      let u1 = l.x, u2 = l.x + l.w; const m = l.y + l.h / 2;
      if (una) { u1 = Math.max(u1, r.x); u2 = Math.min(u2, r.x + r.w); }
      else { if (m - arriba < l.h / 2) u1 = Math.max(u1, Math.min(ini, u2)); if (abajo - m < l.h / 2) u2 = Math.min(u2, Math.max(fin, u1)); }
      return { u1, u2, l };
    }).filter(x => x.u2 - x.u1 > 2).map(({ u1, u2, l }) => ({ ...aVista({ x: u1, y: l.y + l.h * 0.05, w: u2 - u1, h: l.h * 0.95 }, ang), ...(ang ? { lado: ang } : {}) }));
  });
}
