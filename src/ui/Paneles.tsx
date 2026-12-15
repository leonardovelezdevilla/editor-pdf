/* Cabecera, riel de herramientas, miniaturas, propiedades y lienzo (distribución elegida: opción A). */
import { guardarAjuste } from '../core/entorno';
import { memo, useEffect, useRef, useState } from 'react';
import { destino, useEditor } from './Editor';
import { Icono } from './Icono';
import { PaginaVista, ObjetoVista } from './Pagina';
import { paginaPdf, renderizar } from '../core/pdf';
import { recurso, importarImagen } from '../core/recursos';
import { estadoMotor, alCambiarMotor } from '../core/motor';
import { SELLOS, cambiosSello, textoFecha, type FormatoFecha, type QueRelleno } from '../core/relleno';
import { ENTERA, alinear, angulo360, conTam, recortada, seGira, type Alineacion } from '../core/geometria';
import { usePorPagina } from './porPagina';
import type { Corte, Herramienta, Obj, ObjTexto, Pagina, EstiloTexto, Quitar } from '../core/tipos';
import { nombreFuente, altoTexto } from './texto';
import { FUENTES, GRUPOS as GRUPOS_FUENTE, defFuente, familiaCss, cargarFuente } from '../core/fuentes';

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
      <button className="btn btn-borde" onClick={() => ed.elegirArchivos(false)} title="Abrir (Ctrl+O)"><Icono n="abrir" />Abrir</button>
      {hay && <div className="archivo"><strong title={ed.doc.nombre}>{ed.doc.nombre || 'Documento'}</strong><small>{ed.guardado ? "Todo guardado" : "Cambios sin guardar"}</small></div>}
      <span className="sep" />
      <div className="grupo">
        <button className="btn btn-icono" onClick={() => ed.despachar({ t: 'deshacer' })} disabled={!ed.estado.pasado.length} title="Deshacer (Ctrl+Z)" aria-label="Deshacer"><Icono n="deshacer" /></button>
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
      </div>}
      <button className="btn btn-icono" onClick={cambiarTema} aria-label={tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} title="Modo claro u oscuro"><Icono n={tema === 'oscuro' ? 'sol' : 'luna'} /></button>
      <button className="btn btn-icono" onClick={() => ed.setDialogo({ tipo: 'ayuda' })} aria-label="Ayuda y atajos" title="Ayuda"><Icono n="info" /></button>
      <span className="sep" />
      <button className="btn btn-primario" disabled={!hay} onClick={() => ed.guardarPdf()} title="Guardar PDF (Ctrl+S)"><Icono n="descargar" />Guardar PDF</button>
    </header>
  );
}

export function ajustarAncho(ed: ReturnType<typeof useEditor>) {
  const l = document.querySelector('.lienzo'); if (!l || !ed.doc.paginas.length) return;
  const max = Math.max(...ed.doc.paginas.map(p => (p.giro % 180 ? p.alto : p.ancho)));
  ed.setZoom(Math.min(2, (l.clientWidth - 64) / max));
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
    const h = g.sub ? (ultimo[g.h] ?? g.h) : g.h; ed.setHerramienta(h);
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
          {zonas.map(q => <div key={q.id} style={{ position: 'absolute', left: q.x * esc, top: q.y * esc, width: q.w * esc, height: q.h * esc, background: q.que === 'todo' ? '#000' : '#fff' }} />)}
          {objetos.map(o => <ObjetoVista key={o.id} o={o} zoom={esc} sel={false} editando={false} alTerminar={nada} />)}
        </div>}
      </div>
    </div>
  );
});

export function Miniaturas() {
  const ed = useEditor();
  const objsDe = usePorPagina(ed.doc.objetos), zonasDe = usePorPagina(ed.doc.quitar);
  return (
    <aside className="miniaturas" aria-label="Páginas del documento">
      <h2>Páginas <span>{ed.doc.paginas.length}</span></h2>
      {ed.doc.paginas.map((p, i) => (
        <button key={p.id} className="mini" aria-current={i === ed.paginaActual} aria-label={`Ir a la página ${i + 1}`} onClick={() => ed.irAPagina(i)}>
          <Miniatura p={p} objetos={objsDe(p.id)} zonas={zonasDe(p.id)} /><span>{i + 1}</span>
        </button>))}
      <button className="btn btn-borde mini-agregar" onClick={() => ed.elegirArchivos(true)}><Icono n="mas" peque />Añadir páginas</button>
    </aside>
  );
}

/* ---------------- Controles reutilizables ---------------- */
export function Colores({ valor, poner, etiqueta, sinBlanco, paleta = COLORES }: { valor: string; poner: (c: string) => void; etiqueta: string; sinBlanco?: boolean; paleta?: string[] }) {
  return <div className="campo"><span>{etiqueta}</span><div className="colores" role="radiogroup" aria-label={etiqueta}>
    {paleta.filter(c => !sinBlanco || c !== '#ffffff').map(c => <button key={c} className="color" role="radio" aria-checked={valor.toLowerCase() === c} style={{ background: c }} aria-label={`Color ${c}`} onClick={() => poner(c)} />)}
    <label className="color color-libre" title="Otro color"><input type="color" value={valor} onChange={e => poner(e.target.value)} aria-label="Elegir otro color" /></label>
  </div></div>;
}

function EstiloTextoControles({ e, poner, extra }: { e: EstiloTexto; poner: (c: Partial<EstiloTexto>) => void; extra?: React.ReactNode }) {
  return <>
    <SelectorFuente valor={e.fuente} poner={f => poner({ fuente: f, original: undefined })} />
    {e.original && <p className="ayuda imita">Imita la fuente original <strong>{e.original}</strong>{defFuente(e.fuente).como || defFuente(e.fuente).estandar ? '' : ' (la más parecida disponible)'}.</p>}
    {extra}
    <div className="fila">
      <label className="campo crece"><span>Tamaño</span><input type="number" min={4} max={200} step={0.5} value={e.tam} onChange={x => +x.target.value > 0 && poner({ tam: +x.target.value })} /></label>
      <div className="campo"><span>Estilo</span><div className="fila apretada">
        <button className="btn btn-borde btn-icono" aria-pressed={e.negrita} aria-label="Negrita" onMouseDown={x => x.preventDefault()} onClick={() => poner({ negrita: !e.negrita })}><Icono n="negrita" /></button>
        <button className="btn btn-borde btn-icono" aria-pressed={e.cursiva} aria-label="Cursiva" onMouseDown={x => x.preventDefault()} onClick={() => poner({ cursiva: !e.cursiva })}><Icono n="cursiva" /></button>
      </div></div>
    </div>
    <div className="campo"><span>Alineación</span><div className="segmentado" role="radiogroup" aria-label="Alineación">
      {([['left', 'izquierda', 'Izquierda'], ['center', 'centro', 'Centro'], ['right', 'derecha', 'Derecha']] as const).map(([v, n, t]) =>
        <button key={v} role="radio" aria-checked={e.alinear === v} aria-label={t} onMouseDown={x => x.preventDefault()} onClick={() => poner({ alinear: v })}><Icono n={n} /></button>)}
    </div></div>
    <Colores valor={e.color} poner={c => poner({ color: c })} etiqueta="Color" />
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
    ev.stopPropagation();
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
  seleccionar: 'Haz clic en un elemento añadido para moverlo, girarlo o cambiar su tamaño. Doble clic en un texto para escribir. Arrastra desde un hueco para elegir varios.',
  editar: 'Haz clic en cualquier texto del PDF para cambiarlo o borrarlo. Haz clic en una imagen del PDF para moverla, achicarla, reemplazarla o eliminarla.',
  texto: 'Haz clic en la página donde quieras escribir.',
  resaltar: 'Arrastra sobre el texto que quieres marcar.', subrayar: 'Arrastra sobre el texto que quieres subrayar.', tachar: 'Arrastra sobre el texto que quieres tachar.',
  dibujar: 'Arrastra sobre la página para dibujar a mano alzada.',
  rect: 'Arrastra para dibujar la forma.', elipse: 'Arrastra para dibujar la forma.', linea: 'Arrastra de un punto a otro.', flecha: 'Arrastra desde el inicio hasta la punta.',
  nota: 'Haz clic donde quieras dejar un comentario.',
  marcar: 'Elige qué poner y haz clic en la página. Sirve para formularios escaneados o sin campos.',
  tapar: 'Arrastra sobre lo que quieras cubrir con un rectángulo blanco. Lo de debajo no se borra.',
  censurar: 'Arrastra sobre datos sensibles. Al guardar se borran para siempre y quedan como un recuadro negro.'
};

export function Propiedades() {
  const ed = useEditor();
  const { doc, seleccion, herramienta } = ed;
  const [motor, setMotor] = useState(estadoMotor());
  useEffect(() => alCambiarMotor(setMotor), []);
  if (!doc.paginas.length) return <aside className="props" aria-label="Propiedades" />;
  const sel = doc.objetos.filter(o => seleccion.includes(o.id));
  const cambiar = (o: Obj, c: Partial<Obj>) => ed.despachar({ t: 'cambiar', id: o.id, cambios: c });
  let cont: React.ReactNode;

  if (sel.length > 1) cont = <><h2>{sel.length} elementos seleccionados</h2><p className="ayuda">Arrastra cualquiera para moverlos juntos.</p><Acciones /></>;
  else if (sel.length === 1) {
    const o = sel[0];
    switch (o.tipo) {
      case 'texto': cont = <>
        <h2>Texto</h2>
        {o.deOriginal && <p className="ayuda">Texto del documento. Al guardar, el original se borra y queda este en su lugar.</p>}
        <EstiloTextoControles e={o.estilo} poner={c => { const estilo = { ...o.estilo, ...c }; cambiar(o, { estilo, ...conTam(o, o.w, altoTexto({ ...(o as ObjTexto), estilo })) } as any);
          if (c.fuente) cargarFuente(c.fuente).then(() => ed.despachar({ t: 'cambiar', id: o.id, cambios: conTam(o, o.w, altoTexto({ ...(o as ObjTexto), estilo })), sinHistorial: true })); }}
          extra={<button className={`btn btn-borde${ed.cuentagotas === o.id ? ' activo' : ''}`} aria-pressed={ed.cuentagotas === o.id} onClick={() => ed.setCuentagotas(ed.cuentagotas === o.id ? null : o.id)}><Icono n="cuentagotas" />{ed.cuentagotas === o.id ? 'Haz clic en un texto… (Esc cancela)' : 'Copiar estilo de otro texto'}</button>} />
        {o.opacidad !== undefined ? <label className="campo"><span>Opacidad</span><input type="range" min={0.05} max={1} step={0.05} value={o.opacidad ?? 1} onChange={e => cambiar(o, { opacidad: +e.target.value } as any)} /></label> : null}
        <button className="btn btn-borde" onClick={() => ed.setEditando(o.id)}><Icono n="editar" />Escribir</button>
        <Acciones /></>; break;
      case 'imagen': if (ed.recorte?.id === o.id) { cont = <PanelRecorte id={o.id} c={ed.recorte.c} />; break; }
        cont = <>
        <h2>Imagen</h2>
        <p className="ayuda">Arrástrala para moverla. Usa las esquinas para agrandarla o achicarla sin deformarla (con Mayús, libremente).</p>
        <Tamano o={o} cambiar={cambiar} />
        <button className="btn btn-borde" onClick={() => ed.empezarRecorte(o.id)}><Icono n="recortar" />Recortar</button>
        {o.corte && <button className="btn btn-borde" onClick={() => cambiar(o, recortada(o, ENTERA))}><Icono n="deshacer" />Quitar recorte</button>}
        <button className="btn btn-borde" onClick={() => reemplazar(ed, o)}><Icono n="reemplazar" />Reemplazar imagen</button>
        <button className="btn btn-borde" onClick={() => { const r = recurso(o.recurso); const k = o.corte ?? ENTERA; if (r?.ancho && r.alto) cambiar(o, conTam(o, o.w, o.w * (r.alto * k.h) / (r.ancho * k.w))); }}><Icono n="ajustar" />Proporción original</button>
        <Acciones /></>; break;
      case 'forma': cont = <>
        <h2>{NOMBRE_H[o.forma]}</h2>
        <Colores valor={o.color} poner={c => cambiar(o, { color: c })} etiqueta="Color del borde" />
        <Grosor valor={o.grosor} poner={g => cambiar(o, { grosor: g })} />
        {(o.forma === 'rect' || o.forma === 'elipse') && <Colores valor={o.relleno ?? '#ffffff'} poner={c => cambiar(o, { relleno: c })} etiqueta="Relleno" />}
        {o.relleno && <button className="btn btn-borde" onClick={() => cambiar(o, { relleno: null })}>Quitar relleno</button>}
        <Acciones /></>; break;
      case 'sello': cont = <><h2>Sello</h2>
        <label className="campo"><span>Texto</span><input type="text" value={o.texto} maxLength={40} onChange={e => cambiar(o, cambiosSello(o, e.target.value, o.sub))} /></label>
        <label className="campo"><span>Segunda línea</span><input type="text" value={o.sub} maxLength={60} onChange={e => cambiar(o, cambiosSello(o, o.texto, e.target.value))} /></label>
        <Colores valor={o.color} poner={c => cambiar(o, { color: c })} etiqueta="Color" sinBlanco /><Acciones /></>; break;
      case 'tinta': cont = <><h2>Dibujo</h2><Colores valor={o.color} poner={c => cambiar(o, { color: c })} etiqueta="Color" sinBlanco /><Grosor valor={o.grosor} poner={g => cambiar(o, { grosor: g })} /><Acciones /></>; break;
      case 'marca': cont = <><h2>{NOMBRE_H[o.modo]}</h2><Colores valor={o.color} poner={c => cambiar(o, { color: c })} etiqueta="Color" paleta={o.modo === 'resaltar' ? COLORES_MARCA : COLORES} sinBlanco /><Acciones /></>; break;
      case 'tapar': cont = <><h2>Recuadro que tapa</h2><p className="ayuda">Cubre lo de debajo pero no lo borra. Para borrar de verdad usa «Borrar datos sensibles» en Más.</p><Colores valor={o.color} poner={c => cambiar(o, { color: c })} etiqueta="Color" /><Acciones /></>; break;
      case 'nota': cont = <><h2>Nota</h2>
        <label className="campo"><span>Comentario</span><textarea rows={5} defaultValue={o.texto} key={o.id} autoFocus={!o.texto} placeholder="Escribe tu comentario" onBlur={e => e.target.value !== o.texto && cambiar(o, { texto: e.target.value })} onKeyDown={e => e.stopPropagation()} /></label>
        <p className="ayuda">Se guarda como comentario del PDF: se ve en Acrobat, Edge y Chrome.</p>
        <Colores valor={o.color} poner={c => cambiar(o, { color: c })} etiqueta="Color" sinBlanco /><Acciones /></>; break;
    }
  } else {
    const h = herramienta;
    cont = <>
      <h2>{NOMBRE_H[h]}</h2>
      {AYUDA[h] && <p className="ayuda">{AYUDA[h]}</p>}
      {h === 'editar' && motor === 'cargando' && <p className="estado-motor"><span className="girando" aria-hidden="true" />Cargando el motor de edición…</p>}
      {h === 'editar' && motor === 'fallo' && <p className="estado-motor error"><Icono n="alerta" peque />El motor avanzado no se pudo cargar en este equipo. Podrás editar el texto, pero lo original se tapará con blanco en vez de borrarse.</p>}
      {['resaltar', 'subrayar', 'tachar'].includes(h) && <div className="segmentado ancho" role="radiogroup" aria-label="Tipo de marca">
        {(['resaltar', 'subrayar', 'tachar'] as const).map(x => <button key={x} role="radio" aria-checked={h === x} onClick={() => ed.setHerramienta(x)}><Icono n={x} peque />{NOMBRE_H[x].replace(' texto', '')}</button>)}</div>}
      {h === 'resaltar' && <Colores valor={ed.colorMarca} poner={ed.setColorMarca} etiqueta="Color" paleta={COLORES_MARCA} sinBlanco />}
      {['rect', 'elipse', 'linea', 'flecha'].includes(h) && <div className="segmentado ancho" role="radiogroup" aria-label="Forma">
        {(['rect', 'elipse', 'linea', 'flecha'] as const).map(x => <button key={x} role="radio" aria-checked={h === x} aria-label={NOMBRE_H[x]} title={NOMBRE_H[x]} onClick={() => ed.setHerramienta(x)}><Icono n={x === 'rect' ? 'forma' : x} /></button>)}</div>}
      {['dibujar', 'rect', 'elipse', 'linea', 'flecha'].includes(h) && <><Colores valor={ed.tinta.color} poner={c => ed.setTinta({ ...ed.tinta, color: c })} etiqueta="Color" sinBlanco /><Grosor valor={ed.tinta.grosor} poner={g => ed.setTinta({ ...ed.tinta, grosor: g })} /></>}
      {h === 'marcar' && <OpcionesRelleno />}
      {h === 'texto' && <>
        <label className="check-fila"><input type="checkbox" checked={ed.imitarCercano} onChange={e => ed.setImitarCercano(e.target.checked)} />Imitar el texto de al lado (fuente, tamaño y color)</label>
        <p className="ayuda">{ed.imitarCercano ? 'Al hacer clic junto a un texto del PDF, el nuevo texto copiará su estilo. Si no hay texto cerca, se usa el de abajo.' : 'Se usará este estilo:'}</p>
        <EstiloTextoControles e={ed.estiloNuevo} poner={c => ed.setEstiloNuevo({ ...ed.estiloNuevo, ...c })} /></>}
    </>;
  }
  return (
    <aside className="props" aria-label="Propiedades" aria-live="polite">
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
    <label className="campo crece"><span>{nombre} (%)</span><input type="number" min={0} max={98} value={Math.round(v * 100)}
      onChange={e => ed.setRecorte({ id, c: poner(Math.min(98, Math.max(0, +e.target.value)) / 100) })}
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
    <input type="number" step={1} aria-labelledby="et-giro" value={angulo360(a)} onChange={e => e.target.value !== '' && poner(+e.target.value)} />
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
    <div className="opciones-relleno" role="radiogroup" aria-label="Qué poner">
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
function Grosor({ valor, poner }: { valor: number; poner: (g: number) => void }) {
  return <label className="campo"><span>Grosor: {valor} pt</span><input type="range" min={0.5} max={12} step={0.5} value={valor} onChange={e => poner(+e.target.value)} /></label>;
}
function Tamano({ o, cambiar }: { o: Obj; cambiar: (o: Obj, c: Partial<Obj>) => void }) {
  return <div className="fila">
    <label className="campo crece"><span>Ancho (pt)</span><input type="number" min={4} value={Math.round(o.w)} onChange={e => +e.target.value > 3 && cambiar(o, conTam(o, +e.target.value, o.h * (+e.target.value / o.w)))} /></label>
    <label className="campo crece"><span>Alto (pt)</span><input type="number" min={4} value={Math.round(o.h)} onChange={e => +e.target.value > 3 && cambiar(o, conTam(o, o.w * (+e.target.value / o.h), +e.target.value))} /></label>
  </div>;
}
function reemplazar(ed: ReturnType<typeof useEditor>, o: Obj) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; const { id, ancho, alto } = await importarImagen(f); ed.despachar({ t: 'cambiar', id: o.id, cambios: { recurso: id, corte: undefined, ...conTam(o, o.w, o.w * alto / ancho) } as any }); };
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
    const rueda = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); ed.setZoom(z => z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } };
    el.addEventListener('wheel', rueda, { passive: false }); return () => el.removeEventListener('wheel', rueda);
  }, [ed.setZoom]);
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
    if (!ed.doc.paginas.length || fs.some(f => /pdf$/i.test(f.type || f.name))) { ed.abrirArchivos(fs, ed.doc.paginas.length > 0); return; }
    fs.filter(f => f.type.startsWith('image/')).forEach(f => ed.insertarImagen(f));
  };
  const aMano = () => { destino.n = null; };
  return (
    <div className="zona-lienzo">
    <main onWheel={aMano} onPointerDown={aMano} onKeyDown={aMano} className={`lienzo${encima ? ' encima' : ''}`} ref={ref} aria-label="Documento" onScroll={alDesplazar}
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
  const ir = () => { const v = parseInt(texto ?? '', 10); if (!isNaN(v)) ed.irAPagina(Math.min(total, Math.max(1, v)) - 1); setTexto(null); };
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
  const ed = useEditor();
  return (
    <section className="inicio" aria-labelledby="titulo-inicio">
      {ed.copiaPendiente && <div className="recuperar" role="alert">
        <Icono n="info" /><div><strong>Tienes un trabajo sin guardar</strong><span>«{ed.copiaPendiente.doc.nombre || 'Documento'}», {new Date(ed.copiaPendiente.fecha).toLocaleString('es')}</span></div>
        <button className="btn btn-primario" onClick={ed.recuperar}>Recuperar</button><button className="btn" onClick={ed.descartarCopia}>Descartar</button>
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
