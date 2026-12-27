/* Cabecera, riel de herramientas, miniaturas, propiedades y lienzo (distribución elegida: opción A). */
import { guardarAjuste } from '../core/entorno';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ancla, destino, useEditor } from './Editor';
import { ColorLibre, Numero, Rango, flechas } from './controles';
import { Icono } from './Icono';
import { PaginaVista, ObjetoVista } from './Pagina';
import { paginaPdf, renderizar } from '../core/pdf';
import { zonaParaTapar } from '../core/exportar';
import { ErrorImagen, recurso, importarImagen } from '../core/recursos';
import { estadoMotor, alCambiarMotor } from '../core/motor';
import { SELLOS, cambiosSello, textoFecha, type FormatoFecha, type QueRelleno } from '../core/relleno';
import { AVISO_ZONA, ENTERA, alinear, bajoZona, angulo360, conTam, recortada, seGira, type Alineacion } from '../core/geometria';
import { marcarElegido } from './TextoOriginal';
import { ListaIndice, useIndice } from './Indice';
import { usePorPagina } from './porPagina';
import type { Corte, Herramienta, Obj, ObjTexto, Pagina, EstiloTexto, Quitar } from '../core/tipos';
import { nombreFuente, altoTexto } from './texto';
import { FUENTES, GRUPOS as GRUPOS_FUENTE, defFuente, familiaCss, cargarFuente } from '../core/fuentes';

const NOMBRES_COLOR: Record<string, string> = { '#1a1a1a': 'Negro', '#2f4bd1': 'Azul', '#c62828': 'Rojo', '#1d7444': 'Verde', '#e65100': 'Naranja', '#6a1b9a': 'Morado', '#ffffff': 'Blanco', '#ffd400': 'Amarillo', '#7ee787': 'Verde claro', '#7cc7ff': 'Celeste', '#ff9ecb': 'Rosado', '#ffb86b': 'Naranja claro' };
export const COLORES = ['#1a1a1a', '#2f4bd1', '#c62828', '#1d7444', '#e65100', '#6a1b9a', '#ffffff'];
export const COLORES_MARCA = ['#ffd400', '#7ee787', '#7cc7ff', '#ff9ecb', '#ffb86b', '#c62828'];

/* ---------------- Cabecera ---------------- */
export function Cabecera() {
  const ed = useEditor();
  const hay = ed.doc.paginas.length > 0;
  const [q, setQ] = useState('');
  const buscarRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && hay) { e.preventDefault(); buscarRef.current?.focus(); buscarRef.current?.select(); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [hay]);
  const [tema, setTema] = useState(() => document.documentElement.dataset.tema || '');
  const cambiarTema = () => { const t = tema === 'oscuro' ? 'claro' : 'oscuro'; document.documentElement.dataset.tema = t; guardarAjuste('tema', t); setTema(t); };
  const b = ed.busqueda;
  return (
    <header className="cabecera">
      <div className="logo" aria-hidden="true"><b>PDF</b><span>Editor</span></div>
      <button className="btn btn-borde" onClick={() => ed.elegirArchivos(false)} title="Abrir (Ctrl+O)"><Icono n="abrir" /><span className="etq">Abrir</span></button>
      {hay && <div className={`archivo${ed.guardado ? "" : " pendiente"}`}><strong title={ed.doc.nombre}>{ed.doc.nombre || 'Documento'}</strong><small>{!ed.guardado ? "Cambios sin guardar" : ed.descargado ? "Descarga iniciada" : ed.estado.pasado.length ? "Todo guardado" : "Sin cambios"}</small></div>}
      <span className="sep" />
      <div className="grupo">
        <button className="btn btn-icono" onClick={() => ed.despachar({ t: 'deshacer' })} disabled={!ed.estado.pasado.length && !ed.estado.base} title="Deshacer (Ctrl+Z)" aria-label="Deshacer"><Icono n="deshacer" /></button>
        <button className="btn btn-icono" onClick={() => ed.despachar({ t: 'rehacer' })} disabled={!ed.estado.futuro.length} title="Rehacer (Ctrl+Y)" aria-label="Rehacer"><Icono n="rehacer" /></button>
      </div>
      <span className="espacio" />
      {hay && <form className="buscar" role="search" onSubmit={e => { e.preventDefault(); b && b.q === q ? ed.siguienteResultado(1) : ed.buscar(q); }}>
        <Icono n="buscar" peque />
        <label className="sr" htmlFor="buscar">Buscar en el documento</label>
        <input id="buscar" ref={buscarRef} value={q} placeholder="Buscar en el documento" onChange={e => { setQ(e.target.value); if (!e.target.value) ed.cerrarBusqueda(); }}
          onKeyDown={e => { if (e.key === 'Escape') { setQ(''); ed.cerrarBusqueda(); } }} />
        {b && <span className="cuenta" aria-live="polite">{b.lista.length ? `${b.i + 1}/${b.lista.length}` : '0'}</span>}
        {b && b.lista.length > 1 && <>
          <button type="button" className="btn btn-icono mini-btn" aria-label="Resultado anterior" onClick={() => ed.siguienteResultado(-1)}><Icono n="arriba" peque /></button>
          <button type="button" className="btn btn-icono mini-btn" aria-label="Resultado siguiente" onClick={() => ed.siguienteResultado(1)}><Icono n="abajo" peque /></button></>}
      </form>}
      {hay && <div className="grupo">
        <button className="btn btn-icono" onClick={() => ed.setZoom(z => z / 1.2)} aria-label="Alejar" title="Alejar (Ctrl -)"><Icono n="alejar" /></button>
        <button className="btn zoom-val" onClick={() => ajustarAncho(ed)} title="Ajustar al ancho">{Math.round(ed.zoom * 100)} %</button>
        <button className="btn btn-icono" onClick={() => ed.setZoom(z => z * 1.2)} aria-label="Acercar" title="Acercar (Ctrl +)"><Icono n="acercar" /></button>
        <button className="btn btn-icono secundario" onClick={() => ajustarPagina(ed)} aria-label="Ver la página completa" title="Ver la página completa"><Icono n="pagina-entera" /></button>
      </div>}
      <button className="btn btn-icono secundario" onClick={cambiarTema} aria-label={tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} title="Modo claro u oscuro"><Icono n={tema === 'oscuro' ? 'sol' : 'luna'} /></button>
      <button className="btn btn-icono secundario" onClick={() => ed.setDialogo({ tipo: 'ayuda' })} aria-label="Ayuda y atajos" title="Ayuda"><Icono n="info" /></button>
      <span className="sep" />
      <button className={`btn btn-primario guardar${ed.guardado ? '' : ' pendiente'}`} disabled={!hay} onClick={() => ed.guardarPdf()} title={ed.guardado ? 'Guardar PDF (Ctrl+S)' : 'Guardar PDF (Ctrl+S). Hay cambios sin guardar'}><Icono n="descargar" /><span>Guardar<span className="etq"> PDF</span></span>{hay && !ed.guardado && <small className="falta">Sin guardar</small>}</button>
    </header>
  );
}

export function ajustarAncho(ed: ReturnType<typeof useEditor>) {
  const l = document.querySelector('.lienzo'); if (!l || !ed.doc.paginas.length) return;
  const max = Math.max(...ed.doc.paginas.map(p => (p.giro % 180 ? p.alto : p.ancho)));
  ed.setZoom(Math.min(2, (l.clientWidth - 64) / max));
}

function ajustarPagina(ed: ReturnType<typeof useEditor>) {
  const l = document.querySelector('.lienzo'), p = ed.doc.paginas[ed.paginaActual]; if (!l || !p) return;
  const [w, h] = p.giro % 180 ? [p.alto, p.ancho] : [p.ancho, p.alto];
  ed.setZoom(Math.min(2, (l.clientWidth - 64) / w, (l.clientHeight - 32) / h)); const n = ed.paginaActual; setTimeout(() => ed.irAPagina(n), 60);
}

/* ---------------- Riel de herramientas ---------------- */
const GRUPOS: { h: Herramienta; n: string; t: string; atajo?: string; sub?: Herramienta[] }[][] = [
  [{ h: 'seleccionar', n: 'cursor', t: 'Seleccionar', atajo: 'V' }, { h: 'editar', n: 'editar', t: 'Editar texto e imágenes', atajo: 'E' }, { h: 'texto', n: 'texto', t: 'Añadir texto', atajo: 'T' }, { h: 'imagen', n: 'imagen', t: 'Añadir imagen', atajo: 'I' }],
  [{ h: 'resaltar', n: 'resaltar', t: 'Resaltar', atajo: 'H', sub: ['resaltar', 'subrayar', 'tachar'] }, { h: 'dibujar', n: 'lapiz', t: 'Dibujar', atajo: 'D' }, { h: 'rect', n: 'forma', t: 'Formas', atajo: 'R', sub: ['rect', 'elipse', 'linea', 'flecha'] }, { h: 'nota', n: 'nota', t: 'Nota', atajo: 'N' }, { h: 'marcar', n: 'formulario', t: 'Rellenar', atajo: 'M' }, { h: 'firma', n: 'firma', t: 'Firmar' }]
];
export const NOMBRE_H: Record<Herramienta, string> = {
  seleccionar: 'Seleccionar', editar: 'Editar texto e imágenes', texto: 'Añadir texto', imagen: 'Añadir imagen', resaltar: 'Resaltar', subrayar: 'Subrayar', tachar: 'Tachar texto',
  dibujar: 'Dibujar', rect: 'Rectángulo', elipse: 'Círculo', linea: 'Línea', flecha: 'Flecha', nota: 'Nota', tapar: 'Tapar con blanco', censurar: 'Borrar datos sensibles', firma: 'Firmar', marcar: 'Rellenar'
};

export function Riel() {
  const ed = useEditor();
  const hay = ed.doc.paginas.length > 0;
  const [ultimo, setUltimo] = useState<Record<string, Herramienta>>({});
  const activo = (g: typeof GRUPOS[0][0]) => g.sub ? g.sub.includes(ed.herramienta) : ed.herramienta === g.h;
  const pulsar = (g: typeof GRUPOS[0][0]) => {
    if (ed.vista === 'paginas') ed.setVista('documento');
    if (g.h === 'imagen') { ed.elegirImagen(); return; }
    if (g.h === 'firma') { ed.setDialogo({ tipo: 'firma' }); return; }
    const h = g.sub ? (ultimo[g.h] ?? g.h) : g.h;
    if (g.h === 'resaltar' && marcarElegido(h as 'resaltar')) return; // con texto elegido, se marca directamente
    ed.setHerramienta(h);
  };
  useEffect(() => { const g = GRUPOS.flat().find(g => g.sub?.includes(ed.herramienta)); if (g) setUltimo(u => ({ ...u, [g.h]: ed.herramienta })); }, [ed.herramienta]);
  return (
    <nav className="riel" aria-label="Herramientas">
      {GRUPOS.map((grupo, i) => <div key={i} className="riel-grupo">
        {grupo.map(g => <button key={g.h} className="herr" disabled={!hay} aria-pressed={ed.vista === 'documento' && activo(g)} onClick={() => pulsar(g)} title={g.atajo ? `${g.t} (${g.atajo})` : g.t}>
          <Icono n={g.sub ? ({ resaltar: 'resaltar', subrayar: 'subrayar', tachar: 'tachar', rect: 'forma', elipse: 'elipse', linea: 'linea', flecha: 'flecha' } as any)[ultimo[g.h] ?? g.h] : g.n} />{g.t.replace(' e imágenes', '')}</button>)}
      </div>)}
      <div className="riel-grupo">
        <button className="herr" disabled={!hay} aria-pressed={ed.vista === 'paginas'} onClick={() => ed.setVista(ed.vista === 'paginas' ? 'documento' : 'paginas')} title="Organizar páginas"><Icono n="paginas" />Páginas</button>
        <button className="herr" disabled={!hay} aria-pressed={ed.dialogo?.tipo === 'herramientas'} onClick={() => ed.setDialogo({ tipo: 'herramientas' })} title="Más herramientas"><Icono n="puntos" />Más</button>
      </div>
    </nav>
  );
}

/* ---------------- Miniaturas ---------------- */
const nada = () => {};
export const Miniatura = memo(function Miniatura({ p, ancho = 96, objetos, zonas }: { p: Pagina; ancho?: number; objetos: Obj[]; zonas: Quitar[] }) {
  const c = useRef<HTMLCanvasElement>(null), hoja = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => { if (!hoja.current) return; const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { root: hoja.current.closest('.miniaturas, .organizar'), rootMargin: '300px' }); io.observe(hoja.current); return () => io.disconnect(); }, []);
  const esc = ancho / Math.max(p.ancho, 1);
  useEffect(() => {
    if (!visible || p.origen.tipo !== 'pdf') return;
    let t: any; const o = p.origen;
    paginaPdf(o.archivo, o.indice).then(pg => { if (c.current) { t = renderizar(pg, c.current, esc * (window.devicePixelRatio || 1)); t.promise.catch(() => {}); } });
    return () => t?.cancel();
  }, [visible, p.origen, esc]);
  const conCambios = visible && (objetos.length > 0 || zonas.length > 0);
  const girada = p.giro % 180 !== 0;
  return (
    <div ref={hoja} className="mini-hoja" style={{ width: girada ? p.alto * esc : ancho, height: girada ? ancho : p.alto * esc }}>
      <div style={{ width: ancho, height: p.alto * esc, transform: p.giro ? `rotate(${p.giro}deg)` : undefined }}>
        {p.origen.tipo === 'imagen' ? <img src={recurso(p.origen.recurso)?.url} alt="" /> : <canvas ref={c} />}
        {conCambios && <div className="mini-capa">
          {zonas.map(q => ({ q, r: zonaParaTapar(q) })).map(({ q, r }) => <div key={q.id} style={{ position: 'absolute', left: r.x * esc, top: r.y * esc, width: r.w * esc, height: r.h * esc, background: q.fondo ?? (q.que === 'todo' ? '#000' : '#fff') }} />)}
          {objetos.map(o => <ObjetoVista key={o.id} o={o} zoom={esc} sel={false} editando={false} alTerminar={nada} />)}
        </div>}
      </div>
    </div>
  );
});

export function Miniaturas() {
  const ed = useEditor();
  const objsDe = usePorPagina(ed.doc.objetos), zonasDe = usePorPagina(ed.doc.quitar), ref = useRef<HTMLElement>(null);
  const indice = useIndice(ed.doc.paginas), [verIndice, setVerIndice] = useState(false), enIndice = verIndice && indice.length > 0;
  const [abiertas, setAbiertas] = useState(false), boton = useRef<HTMLButtonElement>(null); // en pantallas angostas el panel se abre por encima
  useEffect(() => {
    if (!abiertas) return; const l = ref.current!; (l.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], .mini[aria-current="true"]') ?? l).focus();
    l.querySelector('.mini[aria-current="true"]')?.scrollIntoView({ block: 'center' });
    const f = (e: PointerEvent) => { const t = e.target as Node; if (!l.contains(t) && !boton.current?.contains(t)) setAbiertas(false); };
    document.addEventListener('pointerdown', f, true); return () => document.removeEventListener('pointerdown', f, true);
  }, [abiertas]);
  useEffect(() => { // la miniatura de la página actual siempre a la vista
    const l = ref.current, m = l?.querySelector<HTMLElement>('.mini[aria-current="true"]'); if (!l || !m || l.contains(document.activeElement)) return;
    const a = m.getBoundingClientRect(), b = l.getBoundingClientRect();
    if (a.top < b.top + 8) l.scrollTop += a.top - b.top - 40; else if (a.bottom > b.bottom - 8) l.scrollTop += a.bottom - b.bottom + 40;
  }, [ed.paginaActual, enIndice]);
  const teclaMini = (e: React.KeyboardEvent, i: number) => {
    const a = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : -1; if (a < 0 || a >= ed.doc.paginas.length) return;
    e.preventDefault(); ed.irAPagina(a); ref.current!.querySelectorAll<HTMLElement>('.mini')[a].focus();
  };
  return (
    <>
    <button ref={boton} className="btn btn-borde abrir-mini" aria-expanded={abiertas} onClick={() => setAbiertas(a => !a)}><Icono n="paginas" peque />{indice.length ? 'Páginas e índice' : 'Páginas'}</button>
    <aside ref={ref} className={`miniaturas${abiertas ? ' abiertas' : ''}`} aria-label="Páginas del documento" onClick={e => { if (abiertas && (e.target as HTMLElement).closest('.mini, .indice button')) setAbiertas(false); }}
      onKeyDown={e => { if (abiertas && e.key === 'Escape') { e.stopPropagation(); setAbiertas(false); boton.current?.focus(); } }}>
      {indice.length ? <div className="segmentado mini-pestanas" role="tablist" aria-label="Qué mostrar" onKeyDown={flechas}>
        <button role="tab" aria-selected={!enIndice} onClick={() => setVerIndice(false)}>Páginas</button><button role="tab" aria-selected={enIndice} onClick={() => setVerIndice(true)}>Índice</button></div>
        : <h2>Páginas <span>{ed.doc.paginas.length}</span></h2>}
      {enIndice ? <ListaIndice entradas={indice} /> : ed.doc.paginas.map((p, i) => (
        <button key={p.id} className="mini" tabIndex={i === Math.min(ed.paginaActual, ed.doc.paginas.length - 1) ? 0 : -1} onKeyDown={e => teclaMini(e, i)} aria-current={i === ed.paginaActual} aria-label={`Ir a la página ${i + 1}`} onClick={() => ed.irAPagina(i)}>
          <Miniatura p={p} objetos={objsDe(p.id)} zonas={zonasDe(p.id)} /><span>{i + 1}</span>
        </button>))}
      {!enIndice && <button className="btn btn-borde mini-agregar" onClick={() => ed.elegirArchivos(true)}><Icono n="mas" peque />Añadir PDF o imágenes</button>}
    </aside></>
  );
}

/* ---------------- Controles reutilizables ---------------- */
/** vivo/fin: para el selector libre, que cambia muchas veces antes de decidirse (un solo paso del historial). */
export function Colores({ valor, poner, vivo, fin, etiqueta, sinBlanco, paleta = COLORES }: { valor: string; poner: (c: string) => void; vivo?: (c: string) => void; fin?: () => void; etiqueta: string; sinBlanco?: boolean; paleta?: string[] }) {
  return <div className="campo"><span>{etiqueta}</span><div className="colores" role="radiogroup" aria-label={etiqueta} onKeyDown={flechas}>
    {paleta.filter(c => !sinBlanco || c !== '#ffffff').map(c => <button key={c} className="color" role="radio" aria-checked={valor.toLowerCase() === c} style={{ background: c }} aria-label={NOMBRES_COLOR[c] ?? `Color ${c}`} title={NOMBRES_COLOR[c]} onClick={() => poner(c)} />)}
    <ColorLibre valor={valor} poner={vivo ?? poner} fin={fin} />
  </div></div>;
}

function EstiloTextoControles({ e, poner, vivo, fin, extra }: { e: EstiloTexto; poner: (c: Partial<EstiloTexto>) => void; vivo?: (c: Partial<EstiloTexto>) => void; fin?: () => void; extra?: React.ReactNode }) {
  return <>
    <SelectorFuente valor={e.fuente} poner={f => poner({ fuente: f, original: undefined })} />
    {e.original && <p className="ayuda imita">Imita la fuente original <strong>{e.original}</strong>{defFuente(e.fuente).como || defFuente(e.fuente).estandar ? '' : ' (la más parecida disponible)'}.</p>}
    {extra}
    <div className="fila">
      <label className="campo crece"><span>Tamaño</span><Numero min={4} max={400} step={0.5} valor={e.tam} poner={n => (vivo ?? poner)({ tam: n })} fin={fin} /></label>
      <div className="campo"><span>Estilo</span><div className="fila apretada">
        <button className="btn btn-borde btn-icono" aria-pressed={e.negrita} aria-label="Negrita" onMouseDown={x => x.preventDefault()} onClick={() => poner({ negrita: !e.negrita })}><Icono n="negrita" /></button>
        <button className="btn btn-borde btn-icono" aria-pressed={e.cursiva} aria-label="Cursiva" onMouseDown={x => x.preventDefault()} onClick={() => poner({ cursiva: !e.cursiva })}><Icono n="cursiva" /></button>
      </div></div>
    </div>
    <div className="campo"><span>Alineación</span><div className="segmentado" role="radiogroup" aria-label="Alineación" onKeyDown={flechas}>
      {([['left', 'izquierda', 'Izquierda'], ['center', 'centro', 'Centro'], ['right', 'derecha', 'Derecha'], ['justify', 'justificar', 'Justificar']] as const).map(([v, n, t]) =>
        <button key={v} role="radio" aria-checked={e.alinear === v} aria-label={t} onMouseDown={x => x.preventDefault()} onClick={() => poner({ alinear: v })}><Icono n={n} /></button>)}
    </div></div>
    <label className="campo"><span>Distancia entre líneas</span><Numero min={0.8} max={4} step={0.1} valor={Math.round((e.interlinea ?? 1.2) * 100) / 100} poner={n => (vivo ?? poner)({ interlinea: n })} fin={fin} /></label>
    <Colores valor={e.color} poner={c => poner({ color: c })} vivo={vivo && (c => vivo({ color: c }))} fin={fin} etiqueta="Color" />
  </>;
}

/* Selector de fuente: lista agrupada, cada nombre escrito con su propia letra. */
function SelectorFuente({ valor, poner }: { valor: string; poner: (f: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  useEffect(() => { if (abierto) { FUENTES.forEach(f => cargarFuente(f.id)); lista.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(); } }, [abierto]);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (ev: PointerEvent) => { if (!ref.current?.contains(ev.target as Node)) setAbierto(false); };
    document.addEventListener('pointerdown', fuera); return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);
  const elegir = (id: string) => { poner(id); setAbierto(false); ref.current?.querySelector<HTMLElement>('.fuente-btn')?.focus(); };
  const teclas = (ev: React.KeyboardEvent) => {
    const items = [...lista.current!.querySelectorAll<HTMLElement>('[role="option"]')]; const i = items.indexOf(document.activeElement as HTMLElement);
    if (ev.key === 'ArrowDown') { ev.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); items[Math.max(0, i - 1)]?.focus(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); setAbierto(false); ref.current?.querySelector<HTMLElement>('.fuente-btn')?.focus(); }
    if (!ev.ctrlKey && !ev.metaKey) ev.stopPropagation();
  };
  const d = defFuente(valor);
  return <div className="campo fuente-sel" ref={ref}>
    <span id="et-fuente">Fuente</span>
    <button className="fuente-btn" aria-haspopup="listbox" aria-expanded={abierto} aria-labelledby="et-fuente" onClick={() => setAbierto(a => !a)} onMouseDown={x => x.preventDefault()}>
      <span style={{ fontFamily: familiaCss(d.id) }}>{d.nombre}</span>{d.como && <small>como {d.como}</small>}<Icono n="abajo" peque />
    </button>
    {abierto && <ul className="fuente-lista" role="listbox" aria-labelledby="et-fuente" ref={lista} onKeyDown={teclas}>
      {GRUPOS_FUENTE.map(g => <li key={g} role="presentation"><span className="fuente-grupo">{g}</span>
        <ul role="group" aria-label={g}>{FUENTES.filter(f => f.grupo === g).map(f =>
          <li key={f.id} role="option" tabIndex={-1} aria-selected={f.id === valor} onMouseDown={x => x.preventDefault()} onClick={() => elegir(f.id)} onKeyDown={x => { if (x.key === 'Enter' || x.key === ' ') { x.preventDefault(); elegir(f.id); } }}>
            <span style={{ fontFamily: familiaCss(f.id) }}>{f.nombre}</span>{f.como && <small>como {f.como}</small>}
          </li>)}</ul></li>)}
    </ul>}
  </div>;
}

/* ---------------- Propiedades ---------------- */
const AYUDA: Partial<Record<Herramienta, string>> = {
  seleccionar: 'Arrastra sobre el texto para copiarlo o resaltarlo. Haz clic en un elemento añadido para moverlo, girarlo o cambiar su tamaño. Doble clic en un texto para escribir. Arrastra desde un hueco para elegir varios.',
  editar: 'Haz clic en cualquier texto del PDF para cambiarlo o borrarlo. Haz clic en una imagen del PDF para moverla, achicarla, reemplazarla o eliminarla.',
  texto: 'Haz clic en la página donde quieras escribir.',
  resaltar: 'Arrastra sobre el texto que quieres marcar.', subrayar: 'Arrastra sobre el texto que quieres subrayar.', tachar: 'Arrastra sobre el texto que quieres tachar.',
  dibujar: 'Arrastra sobre la página para dibujar a mano alzada.',
  rect: 'Arrastra para dibujar la forma.', elipse: 'Arrastra para dibujar la forma.', linea: 'Arrastra de un punto a otro.', flecha: 'Arrastra desde el inicio hasta la punta.',
  nota: 'Haz clic donde quieras dejar un comentario.',
  marcar: 'Elige qué poner y haz clic en la página. Sirve para formularios escaneados o sin campos.',
  tapar: 'Arrastra sobre lo que quieras cubrir con un rectángulo blanco. Lo de debajo no se borra.',
  firma: 'Haz clic en la página donde quieras poner la firma. Esc cancela.',
  censurar: 'Arrastra sobre datos sensibles. Al guardar se borran para siempre y quedan como un recuadro negro.'
};

/* En pantallas angostas el panel solo aparece cuando hay algo que elegir. */
const CON_OPCIONES = new Set<Herramienta>(['texto', 'resaltar', 'subrayar', 'tachar', 'dibujar', 'rect', 'elipse', 'linea', 'flecha', 'marcar']);

export function Propiedades() {
  const ed = useEditor();
  const { doc, seleccion, herramienta } = ed;
  const [motor, setMotor] = useState(estadoMotor());
  useEffect(() => alCambiarMotor(setMotor), []);
  if (!doc.paginas.length) return <aside className="props" aria-label="Propiedades" />;
  const sel = doc.objetos.filter(o => seleccion.includes(o.id));
  // Mientras se escribe un texto nuevo, el estilo forma parte del mismo paso del historial.
  const cambiar = (o: Obj, c: Partial<Obj>) => ed.despachar({ t: 'cambiar', id: o.id, cambios: c, sinHistorial: ed.editando === o.id && o.tipo === 'texto' && !o.deOriginal });
  // Cambios continuos (deslizadores, escribir un número): se ven al momento y cuentan como un solo paso al terminar.
  const vivo = (o: Obj, c: Partial<Obj>) => ed.despachar({ t: 'cambiar', id: o.id, cambios: c, sinHistorial: true });
  const fin = () => ed.despachar({ t: 'confirmar' });
  let cont: React.ReactNode;

  if (sel.length > 1) cont = <><h2>{sel.length} elementos seleccionados</h2><p className="ayuda">Arrastra cualquiera para moverlos juntos.</p><Acciones /></>;
  else if (sel.length === 1) {
    const o = sel[0];
    switch (o.tipo) {
      case 'texto': if (bajoZona(o, ed.doc.quitar)) { cont = <><h2>Texto</h2><p className="ayuda">{AVISO_ZONA}</p><Acciones /></>; break; }
        cont = <>
        <h2>Texto</h2>
        {o.deOriginal && <p className="ayuda">Texto del documento. Al guardar, el original se borra y queda este en su lugar.</p>}
        <EstiloTextoControles e={o.estilo} fin={fin} vivo={c => { const estilo = { ...o.estilo, ...c }; vivo(o, { estilo, ...conTam(o, o.w, altoTexto({ ...(o as ObjTexto), estilo })) } as any); }}
          poner={c => { const estilo = { ...o.estilo, ...c }; cambiar(o, { estilo, ...conTam(o, o.w, altoTexto({ ...(o as ObjTexto), estilo })) } as any);
          if (c.fuente) cargarFuente(c.fuente).then(() => ed.despachar({ t: 'cambiar', id: o.id, cambios: conTam(o, o.w, altoTexto({ ...(o as ObjTexto), estilo })), ajuste: true })); }}
          extra={<button className={`btn btn-borde${ed.cuentagotas === o.id ? ' activo' : ''}`} aria-pressed={ed.cuentagotas === o.id} onClick={() => ed.setCuentagotas(ed.cuentagotas === o.id ? null : o.id)}><Icono n="cuentagotas" />{ed.cuentagotas === o.id ? 'Haz clic en un texto… (Esc cancela)' : 'Copiar estilo de otro texto'}</button>} />
        {o.opacidad !== undefined ? <label className="campo"><span>Opacidad</span><Rango min={0.05} max={1} step={0.05} valor={o.opacidad ?? 1} poner={n => vivo(o, { opacidad: n } as any)} fin={fin} /></label> : null}
        <button className="btn btn-borde" onClick={() => ed.setEditando(o.id)}><Icono n="editar" />Escribir</button>
        <label className="campo"><span>Ancho de la caja (pt)</span><Numero min={10} max={5000} valor={Math.round(o.w)} poner={w => vivo(o, conTam(o, w, altoTexto({ ...(o as ObjTexto), w })))} fin={fin} /></label>
        <Acciones /></>; break;
      case 'imagen': if (ed.recorte?.id === o.id) { cont = <PanelRecorte id={o.id} c={ed.recorte.c} />; break; }
        cont = <>
        <h2>Imagen</h2>
        <p className="ayuda">Arrástrala para moverla. Usa las esquinas para agrandarla o achicarla sin deformarla (con Mayús, libremente).</p>
        <Tamano o={o} cambiar={vivo} fin={fin} proporcion />
        <button className="btn btn-borde" onClick={() => ed.empezarRecorte(o.id)}><Icono n="recortar" />Recortar</button>
        {o.corte && <button className="btn btn-borde" onClick={() => cambiar(o, recortada(o, ENTERA))}><Icono n="deshacer" />Quitar recorte</button>}
        <button className="btn btn-borde" onClick={() => reemplazar(ed, o)}><Icono n="reemplazar" />Reemplazar imagen</button>
        <button className="btn btn-borde" onClick={() => { const r = recurso(o.recurso); const k = o.corte ?? ENTERA; if (r?.ancho && r.alto) cambiar(o, conTam(o, o.w, o.w * (r.alto * k.h) / (r.ancho * k.w))); }}><Icono n="ajustar" />Proporción original</button>
        <Acciones /></>; break;
      case 'forma': cont = <>
        <h2>{NOMBRE_H[o.forma]}</h2>
        <Colores valor={o.color} poner={c => cambiar(o, { color: c })} vivo={c => vivo(o, { color: c })} fin={fin} etiqueta="Color del borde" />
        <Grosor valor={o.grosor} poner={g => vivo(o, { grosor: g })} fin={fin} />
        {(o.forma === 'rect' || o.forma === 'elipse') && <Colores valor={o.relleno ?? '#ffffff'} poner={c => cambiar(o, { relleno: c })} vivo={c => vivo(o, { relleno: c })} fin={fin} etiqueta="Relleno" />}
        {o.relleno && <button className="btn btn-borde" onClick={() => cambiar(o, { relleno: null })}>Quitar relleno</button>}
        {(o.forma === 'rect' || o.forma === 'elipse') && <Tamano o={o} cambiar={vivo} fin={fin} />}
        <Acciones /></>; break;
      case 'sello': cont = <><h2>Sello</h2>
        <label className="campo"><span>Texto</span><input type="text" value={o.texto} maxLength={40} onChange={e => vivo(o, cambiosSello(o, e.target.value, o.sub))} onBlur={fin} /></label>
        <label className="campo"><span>Segunda línea</span><input type="text" value={o.sub} maxLength={60} onChange={e => vivo(o, cambiosSello(o, o.texto, e.target.value))} onBlur={fin} /></label>
        <Tamano o={o} cambiar={vivo} fin={fin} proporcion />
        <Colores valor={o.color} poner={c => cambiar(o, { color: c })} vivo={c => vivo(o, { color: c })} fin={fin} etiqueta="Color" sinBlanco /><Acciones /></>; break;
      case 'tinta': cont = <><h2>Dibujo</h2><Colores valor={o.color} poner={c => cambiar(o, { color: c })} vivo={c => vivo(o, { color: c })} fin={fin} etiqueta="Color" sinBlanco /><Grosor valor={o.grosor} poner={g => vivo(o, { grosor: g })} fin={fin} /><Acciones /></>; break;
      case 'marca': cont = <><h2>{NOMBRE_H[o.modo]}</h2><Colores valor={o.color} poner={c => cambiar(o, { color: c })} vivo={c => vivo(o, { color: c })} fin={fin} etiqueta="Color" paleta={o.modo === 'resaltar' ? COLORES_MARCA : COLORES} sinBlanco /><Acciones /></>; break;
      case 'tapar': cont = <><h2>Recuadro que tapa</h2><p className="ayuda">Cubre lo de debajo pero no lo borra. Para borrar de verdad usa «Borrar datos sensibles» en Más.</p><Colores valor={o.color} poner={c => cambiar(o, { color: c })} vivo={c => vivo(o, { color: c })} fin={fin} etiqueta="Color" /><Acciones /></>; break;
      case 'nota': cont = <><h2>Nota</h2>
        <label className="campo"><span>Comentario</span><textarea rows={5} value={o.texto} key={o.id} autoFocus={!o.texto} placeholder="Escribe tu comentario" onChange={e => vivo(o, { texto: e.target.value })} onBlur={fin} /></label>
        <p className="ayuda">Se guarda como comentario del PDF: se ve en Acrobat, Edge y Chrome.</p>
        <Colores valor={o.color} poner={c => cambiar(o, { color: c })} vivo={c => vivo(o, { color: c })} fin={fin} etiqueta="Color" sinBlanco /><Acciones /></>; break;
    }
  } else {
    const h = herramienta;
    cont = <>
      <h2>{NOMBRE_H[h]}</h2>
      {AYUDA[h] && <p className="ayuda">{AYUDA[h]}</p>}
      {h === 'editar' && motor === 'cargando' && <p className="estado-motor"><span className="girando" aria-hidden="true" />Cargando el motor de edición…</p>}
      {h === 'editar' && motor === 'fallo' && <p className="estado-motor error"><Icono n="alerta" peque />El motor avanzado no se pudo cargar en este equipo. Podrás editar el texto, pero lo original se tapará con blanco en vez de borrarse.</p>}
      {['resaltar', 'subrayar', 'tachar'].includes(h) && <div onKeyDown={flechas} className="segmentado ancho" role="radiogroup" aria-label="Tipo de marca">
        {(['resaltar', 'subrayar', 'tachar'] as const).map(x => <button key={x} role="radio" aria-checked={h === x} onClick={() => ed.setHerramienta(x)}><Icono n={x} peque />{NOMBRE_H[x].replace(' texto', '')}</button>)}</div>}
      {h === 'resaltar' && <Colores valor={ed.colorMarca} poner={ed.setColorMarca} etiqueta="Color" paleta={COLORES_MARCA} sinBlanco />}
      {['rect', 'elipse', 'linea', 'flecha'].includes(h) && <div onKeyDown={flechas} className="segmentado ancho" role="radiogroup" aria-label="Forma">
        {(['rect', 'elipse', 'linea', 'flecha'] as const).map(x => <button key={x} role="radio" aria-checked={h === x} aria-label={NOMBRE_H[x]} title={NOMBRE_H[x]} onClick={() => ed.setHerramienta(x)}><Icono n={x === 'rect' ? 'forma' : x} /></button>)}</div>}
      {['dibujar', 'rect', 'elipse', 'linea', 'flecha'].includes(h) && <><Colores valor={ed.tinta.color} poner={c => ed.setTinta({ ...ed.tinta, color: c })} etiqueta="Color" sinBlanco /><Grosor valor={ed.tinta.grosor} poner={g => ed.setTinta({ ...ed.tinta, grosor: g })} /></>}
      {h === 'marcar' && <OpcionesRelleno />}
      {h === 'texto' && <>
        <label className="check-fila"><input type="checkbox" checked={ed.imitarCercano} onChange={e => ed.setImitarCercano(e.target.checked)} />Imitar el texto de al lado (fuente, tamaño y color)</label>
        <p className="ayuda">{ed.imitarCercano ? 'Al hacer clic junto a un texto del PDF, el nuevo texto copiará su estilo. Si no hay texto cerca, se usa el de abajo.' : 'Se usará este estilo:'}</p>
        <EstiloTextoControles e={ed.estiloNuevo} poner={c => { ed.setEstiloNuevo({ ...ed.estiloNuevo, ...c }); if (ed.imitarCercano && Object.keys(c).some(k => k !== 'alinear' && k !== 'interlinea')) ed.setImitarCercano(false); }} /></>}
    </>;
  }
  return (
    <aside className={`props${sel.length || CON_OPCIONES.has(herramienta) ? ' con-opciones' : ''}`} aria-label="Propiedades">
      {cont}
      <div className="atajos">
        <div><kbd>Ctrl</kbd>+<kbd>Z</kbd> deshacer</div><div><kbd>Supr</kbd> eliminar selección</div><div><kbd>Flechas</kbd> mover un poco</div><div><kbd>Ctrl</kbd>+<kbd>S</kbd> guardar PDF</div>
      </div>
    </aside>
  );
}

function Acciones() {
  const ed = useEditor();
  const sel = ed.doc.objetos.filter(o => ed.seleccion.includes(o.id)), uno = sel.length === 1 ? sel[0] : null;
  return <div className="acciones">
    {uno && seGira(uno) && <Giro o={uno} />}
    {!(uno && (uno.tipo === 'marca' || uno.tipo === 'nota')) && <Alinear objs={sel} />}
    <button className="btn btn-borde" onClick={ed.duplicarSeleccion}><Icono n="copiar" />Duplicar</button>
    <div className="acciones-orden">
      <button className="btn btn-borde" title="Traer al frente" onClick={() => ed.despachar({ t: 'orden', ids: ed.seleccion, a: 'frente' })}><Icono n="frente" />Al frente</button>
      <button className="btn btn-borde" title="Enviar al fondo" onClick={() => ed.despachar({ t: 'orden', ids: ed.seleccion, a: 'fondo' })}><Icono n="fondo" />Al fondo</button>
    </div>
    <button className="btn btn-borde peligro" onClick={ed.borrarSeleccion}><Icono n="borrar" />Eliminar</button>
  </div>;
}
/* Recorte con números: lo mismo que arrastrar las asas, también con teclado. */
function PanelRecorte({ id, c }: { id: string; c: Corte }) {
  const ed = useEditor(), MIN = 0.02, der = 1 - c.x - c.w, aba = 1 - c.y - c.h;
  const lado = (nombre: string, v: number, poner: (v: number) => Corte) =>
    <label className="campo crece"><span>{nombre} (%)</span><Numero min={0} max={98} valor={Math.round(v * 100)}
      poner={n => ed.setRecorte({ id, c: poner(n / 100) })}
      onKeyDown={e => { if (e.key === 'Enter') ed.aplicarRecorte(); if (e.key === 'Escape') ed.setRecorte(null); }} /></label>;
  return <><h2>Recortar imagen</h2>
    <p className="ayuda">Arrastra las asas hasta dejar solo lo que quieres ver. Al guardar, lo recortado no queda dentro del PDF.</p>
    <div className="fila">
      {lado('Izquierda', c.x, v => { const x = Math.min(v, 1 - der - MIN); return { ...c, x, w: 1 - der - x }; })}
      {lado('Derecha', der, v => ({ ...c, w: Math.max(MIN, 1 - v - c.x) }))}
    </div>
    <div className="fila">
      {lado('Arriba', c.y, v => { const y = Math.min(v, 1 - aba - MIN); return { ...c, y, h: 1 - aba - y }; })}
      {lado('Abajo', aba, v => ({ ...c, h: Math.max(MIN, 1 - v - c.y) }))}
    </div>
    <button className="btn btn-primario" onClick={ed.aplicarRecorte}><Icono n="check" />Listo</button>
    <button className="btn btn-borde" onClick={() => ed.setRecorte({ id, c: ENTERA })}><Icono n="ajustar" />Imagen completa</button>
    <button className="btn btn-borde" onClick={() => ed.setRecorte(null)}><Icono n="cerrar" />Cancelar</button></>;
}
function Giro({ o }: { o: Obj }) {
  const ed = useEditor(), a = o.angulo ?? 0;
  const poner = (n: number) => ed.despachar({ t: 'cambiar', id: o.id, cambios: { angulo: angulo360(n) } });
  return <div className="campo"><span id="et-giro">Giro (grados)</span><div className="fila-giro">
    <button className="btn btn-borde btn-icono" title="Girar 90° a la izquierda" aria-label="Girar 90 grados a la izquierda" onClick={() => poner(a - 90)}><Icono n="girarIzq" /></button>
    <button className="btn btn-borde btn-icono" title="Girar 90° a la derecha" aria-label="Girar 90 grados a la derecha" onClick={() => poner(a + 90)}><Icono n="girar" /></button>
    <Numero step={1} aria-labelledby="et-giro" valor={angulo360(a)} poner={n => ed.despachar({ t: 'cambiar', id: o.id, cambios: { angulo: angulo360(n) }, sinHistorial: true })} fin={() => ed.despachar({ t: 'confirmar' })} />
  </div></div>;
}
const ALINEAR: [Alineacion, string, string][] = [['izquierda', 'alIzq', 'a la izquierda'], ['centro', 'alCentro', 'al centro'], ['derecha', 'alDer', 'a la derecha'], ['arriba', 'alArriba', 'arriba'], ['medio', 'alMedio', 'a media altura'], ['abajo', 'alAbajo', 'abajo']];
/* Uno solo se alinea con la página; varios, entre sí. */
function Alinear({ objs }: { objs: Obj[] }) {
  const ed = useEditor(), p = ed.doc.paginas.find(x => x.id === objs[0]?.pagina);
  if (!p) return null;
  const varios = objs.length > 1, titulo = varios ? 'Alinear entre sí' : 'Alinear en la página';
  const hacer = (a: Alineacion) => ed.despachar({ t: 'mover', a: alinear(objs, a, p.giro, varios ? undefined : { x: 0, y: 0, w: p.ancho, h: p.alto }) });
  return <div className="campo"><span>{titulo}</span>
    <div className="alinear" role="group" aria-label={titulo}>{ALINEAR.map(([a, n, t]) => <button key={a} title={`Alinear ${t}`} aria-label={`Alinear ${t}`} onClick={() => hacer(a)}><Icono n={n} /></button>)}</div>
    {objs.length > 2 && <><span>Repartir con huecos iguales</span><div className="acciones-orden">
      <button className="btn btn-borde" aria-label="Repartir a lo ancho" onClick={() => hacer('repartirH')}><Icono n="repartirH" />A lo ancho</button>
      <button className="btn btn-borde" aria-label="Repartir a lo alto" onClick={() => hacer('repartirV')}><Icono n="repartirV" />A lo alto</button></div></>}
  </div>;
}
const MARCAS_RELLENO: [QueRelleno, string, string][] = [['check', 'check', 'Visto'], ['cruz', 'cerrar', 'Equis'], ['punto', 'punto', 'Punto'], ['fecha', 'calendario', 'Fecha'], ['sello', 'sello', 'Sello']];
function OpcionesRelleno() {
  const { relleno: r, setRelleno } = useEditor();
  const poner = (c: Partial<typeof r>) => setRelleno({ ...r, ...c });
  return <>
    <div onKeyDown={flechas} className="opciones-relleno" role="radiogroup" aria-label="Qué poner">
      {MARCAS_RELLENO.map(([q, n, t]) => <button key={q} role="radio" aria-checked={r.que === q} onClick={() => poner({ que: q })}><Icono n={n} />{t}</button>)}
    </div>
    {r.que === 'fecha' && <label className="campo"><span>Formato</span><select value={r.formato} onChange={e => poner({ formato: e.target.value as FormatoFecha })}>
      {(['corta', 'guiones', 'larga'] as const).map(f => <option key={f} value={f}>{textoFecha(f)}</option>)}</select></label>}
    {r.que === 'sello' ? <>
      <div className="campo"><span>Modelos</span><div className="sellos" role="group" aria-label="Modelos de sello">
        {SELLOS.map(([t, c]) => <button key={t} aria-pressed={r.texto === t} style={{ color: c }} onClick={() => poner({ texto: t, colorSello: c })}>{t}</button>)}</div></div>
      <label className="campo"><span>Texto del sello</span><input type="text" value={r.texto} maxLength={40} onChange={e => poner({ texto: e.target.value })} /></label>
      <label className="check-fila"><input type="checkbox" checked={r.conFecha} onChange={e => poner({ conFecha: e.target.checked })} />Incluir la fecha de hoy</label>
      <Colores valor={r.colorSello} poner={c => poner({ colorSello: c })} etiqueta="Color" sinBlanco />
    </> : <>
      <label className="campo"><span>Tamaño: {r.tam} pt</span><input type="range" min={6} max={48} step={1} value={r.tam} onChange={e => poner({ tam: +e.target.value })} /></label>
      <Colores valor={r.color} poner={c => poner({ color: c })} etiqueta="Color" sinBlanco />
    </>}
    {['check', 'cruz', 'punto'].includes(r.que) && <p className="ayuda">Puedes poner varias seguidas. Pulsa Esc al terminar.</p>}
  </>;
}
function Grosor({ valor, poner, fin }: { valor: number; poner: (g: number) => void; fin?: () => void }) {
  return <label className="campo"><span>Grosor: {valor} pt</span><Rango min={0.5} max={12} step={0.5} valor={valor} poner={poner} fin={fin} /></label>;
}
function Tamano({ o, cambiar, fin, proporcion }: { o: Obj; cambiar: (o: Obj, c: Partial<Obj>) => void; fin: () => void; proporcion?: boolean }) {
  return <div className="fila">
    <label className="campo crece"><span>Ancho (pt)</span><Numero min={4} max={5000} valor={Math.round(o.w)} poner={n => cambiar(o, conTam(o, n, proporcion ? o.h * (n / o.w) : o.h))} fin={fin} /></label>
    <label className="campo crece"><span>Alto (pt)</span><Numero min={4} max={5000} valor={Math.round(o.h)} poner={n => cambiar(o, conTam(o, proporcion ? o.w * (n / o.h) : o.w, n))} fin={fin} /></label>
  </div>;
}
function reemplazar(ed: ReturnType<typeof useEditor>, o: Obj) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return;
    try { const { id, ancho, alto } = await importarImagen(f); ed.despachar({ t: 'cambiar', id: o.id, cambios: { recurso: id, corte: undefined, ...conTam(o, o.w, o.w * alto / ancho) } as any }); }
    catch (e) { ed.avisar(e instanceof ErrorImagen ? e.message : 'No se pudo leer esa imagen.', 'error'); } };
  inp.click();
}

/* ---------------- Lienzo ---------------- */
export function Lienzo() {
  const ed = useEditor();
  const ref = useRef<HTMLDivElement>(null);
  const [encima, setEncima] = useState(false);
  const { doc } = ed, objsDe = usePorPagina(doc.objetos), zonasDe = usePorPagina(doc.quitar);
  const elegidosDe = (id: string) => (ed.seleccion.length ? objsDe(id).filter(o => ed.seleccion.includes(o.id)).map(o => o.id).join(' ') : '');
  const editandoEn = (id: string) => (ed.editando && objsDe(id).some(o => o.id === ed.editando) ? ed.editando : null);
  useEffect(() => {
    const el = ref.current!;
    const rueda = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); ancla.x = e.clientX; ancla.y = e.clientY; ed.setZoom(z => z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } };
    el.addEventListener('wheel', rueda, { passive: false }); return () => el.removeEventListener('wheel', rueda);
  }, [ed.setZoom]);
  // Al cambiar el zoom, lo que estaba bajo el cursor (o en el centro) se queda donde estaba.
  useLayoutEffect(() => {
    if (!ancla.puesta) return; ancla.puesta = false;
    const l = ref.current!, m = l.querySelector(`[data-indice="${ancla.pagina}"]`)?.getBoundingClientRect(); if (!m) return;
    l.scrollLeft += m.left + ancla.fx * m.width - ancla.cx; l.scrollTop += m.top + ancla.fy * m.height - ancla.cy;
  }, [ed.zoom]);
  // Al volver de «Páginas» se sigue en la misma página.
  useLayoutEffect(() => { if (ed.paginaActual > 0) ref.current!.querySelector(`[data-indice="${ed.paginaActual}"]`)?.scrollIntoView({ block: 'start' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const alDesplazar = () => {
    if (destino.n !== null) return;
    const l = ref.current!, top = l.getBoundingClientRect().top + 120; let n = 0;
    if (l.scrollTop > 0 && l.scrollTop + l.clientHeight >= l.scrollHeight - 2) n = ed.doc.paginas.length - 1; // al final del todo, la última
    else l.querySelectorAll('.pagina-marco').forEach((m, i) => { if (m.getBoundingClientRect().top < top) n = i; });
    if (n !== ed.paginaActual) ed.setPaginaActual(n);
  };
  const soltar = (e: React.DragEvent) => {
    e.preventDefault(); setEncima(false);
    const fs = [...e.dataTransfer.files]; if (!fs.length) return;
    if (!ed.doc.paginas.length || fs.some(f => /pdf$/i.test(f.type || f.name))) { ed.recibir(fs); return; }
    fs.filter(f => f.type.startsWith('image/')).forEach(f => ed.insertarImagen(f));
  };
  const aMano = () => { destino.n = null; };
  return (
    <div className="zona-lienzo">
    <main onWheel={aMano} onPointerDown={aMano} onKeyDown={aMano} className={`lienzo${encima ? ' encima' : ''}`} ref={ref} tabIndex={-1} aria-label="Documento" onScroll={alDesplazar}
      onDragOver={e => { e.preventDefault(); setEncima(true); }} onDragLeave={e => { if (e.currentTarget === e.target) setEncima(false); }} onDrop={soltar}>
      {ed.doc.paginas.length ? ed.doc.paginas.map((p, i) => <PaginaVista key={p.id} p={p} indice={i} zoom={ed.zoom} herramienta={ed.herramienta}
        objetos={objsDe(p.id)} zonas={zonasDe(p.id)} elegidos={elegidosDe(p.id)} editando={editandoEn(p.id)} cuentagotas={ed.cuentagotas} actual={i === ed.paginaActual}
        busqueda={ed.busqueda} formulario={doc.formulario} conSello={!!ed.sello}
        unico={ed.seleccion.length === 1} recorte={ed.recorte && objsDe(p.id).some(o => o.id === ed.recorte!.id) ? ed.recorte : null} />) : <Inicio />}
    </main>
    {doc.paginas.length > 1 && <NavPagina />}
    </div>
  );
}

/* «Página X de Y»: escribir un número lleva a esa página. */
function NavPagina() {
  const ed = useEditor(), total = ed.doc.paginas.length, n = Math.min(ed.paginaActual, total - 1);
  const [texto, setTexto] = useState<string | null>(null);
  const ir = () => { const v = parseInt(texto || String(n + 1), 10); if (!isNaN(v)) ed.irAPagina(Math.min(total, Math.max(1, v)) - 1); setTexto(null); };
  return (
    <nav className="nav-pagina" aria-label="Ir a otra página">
      <button className="btn btn-icono" disabled={n === 0} onClick={() => ed.irAPagina(n - 1)} title="Página anterior (Re Pág)" aria-label="Página anterior"><Icono n="arriba" /></button>
      <label>Página <input type="text" inputMode="numeric" aria-label={`Página actual, de ${total}`} value={texto ?? n + 1} style={{ width: `${String(total).length + 3}ch` }}
        onFocus={e => e.target.select()} onChange={e => setTexto(e.target.value.replace(/\D/g, ''))} onBlur={() => setTexto(null)}
        onKeyDown={e => { if (e.key === 'Enter') { ir(); e.currentTarget.blur(); } else if (e.key === 'Escape') e.currentTarget.blur(); }} /> de {total}</label>
      <button className="btn btn-icono" disabled={n === total - 1} onClick={() => ed.irAPagina(n + 1)} title="Página siguiente (Av Pág)" aria-label="Página siguiente"><Icono n="abajo" /></button>
    </nav>
  );
}

function Inicio() {
  const ed = useEditor(), [seguro, setSeguro] = useState('');
  return (
    <section className="inicio" aria-labelledby="titulo-inicio">
      {ed.copias.length > 0 && <div className="recuperar" role="group" aria-label="Trabajos sin guardar">
        <strong>{ed.copias.every(c => c.descargado) ? 'Quedó una copia de lo que descargaste' : ed.copias.length > 1 ? 'Tienes trabajos sin guardar' : 'Tienes un trabajo sin guardar'}</strong>
        {ed.copias.map(c => <div key={c.id} className="copia"><span><b>{c.nombre || 'Documento'}</b><small>{c.descargado ? 'Ya se descargó · ' : ''}{c.paginas} página{c.paginas > 1 ? 's' : ''} · {new Date(c.fecha).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
          <button className="btn btn-primario" onClick={() => ed.recuperar(c.id)}>Recuperar</button><button className={`btn${seguro === c.id ? ' peligro' : ''}`} onBlur={() => setSeguro('')} onClick={() => (seguro === c.id ? ed.descartarCopia(c.id) : setSeguro(c.id))}>{seguro === c.id ? 'Sí, borrar' : 'Descartar'}</button></div>)}
      </div>}
      <div className="soltar">
        <Icono n="subir" className="i-grande" />
        <h1 id="titulo-inicio">Abre un PDF para empezar</h1>
        <p>Arrástralo aquí o elígelo desde tu equipo. Tus archivos no se suben a ningún sitio: todo ocurre en este navegador.</p>
        <button className="btn btn-primario grande" onClick={() => ed.elegirArchivos(false)}><Icono n="abrir" />Elegir PDF</button>
        <div className="fila centro">
          <button className="btn btn-borde" onClick={ed.nuevoEnBlanco}><Icono n="mas" />PDF en blanco</button>
          <button className="btn btn-borde" onClick={() => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = 'image/*'; i.onchange = () => ed.abrirArchivos([...(i.files ?? [])]); i.click(); }}><Icono n="imagen" />PDF desde imágenes</button>
        </div>
      </div>
    </section>
  );
}
