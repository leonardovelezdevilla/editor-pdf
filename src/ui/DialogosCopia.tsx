/* Diálogos que preparan otro archivo o cambian todo el documento: abrir otro, comprimir, dejar fijo, dividir, buscar y reemplazar. */
import { useEffect, useRef, useState } from 'react';
import { pesoLegible, useEditor } from './Editor';
import { Dialogo, ErrorTexto } from './Dialogo';
import { Icono } from './Icono';
import { Numero, flechas } from './controles';
import { bloquesDe, colorDe, fondoDe, lienzoDe } from './Pagina';
import { altoTexto } from './texto';
import { reemplazarEnBloque } from './bloque';
import { bloquesVivos, lineasProtegidas } from '../core/bloques';
import { aplanar, comprimir } from '../core/motor';
import { exportarDocumento, ErrorExportar } from '../core/comun';
import { ErrorGuardar, guardarArchivo, textoEntrega } from '../core/entorno';
import { Cancelado, paginasSinTexto, type Avance } from '../core/sin-texto';
import { aExcel } from '../core/excel';
import { crearZip } from '../core/zip';
import { normalizar, paginaPdf, renderizar } from '../core/pdf';
import { patronBusqueda } from '../core/reemplazo';
import { cargarFuente } from '../core/fuentes';
import { conTam, bajoZona } from '../core/geometria';
import type { Obj, ObjTexto, Pagina, Quitar } from '../core/tipos';
import { conPaginas } from '../core/tipos';

const nombreCon = (nombre: string, fin: string) => (nombre || 'documento.pdf').replace(/(\.pdf)?$/i, fin);
const mensaje = (e: unknown, otro: string) => (e instanceof ErrorExportar || e instanceof ErrorGuardar ? e.message : otro);

/* ---------------- Abrir otro con cambios sin guardar ---------------- */
export function AbrirDialogo({ archivos }: { archivos: File[] }) {
  const ed = useEditor();
  const cerrar = !archivos.length, hacer = () => (cerrar ? ed.cerrarDocumento(true) : ed.abrirArchivos(archivos, false, true));
  const seguir = () => { ed.setDialogo(null); hacer(); };
  return (
    <Dialogo titulo={cerrar ? '¿Guardar antes de cerrar?' : '¿Guardar antes de abrir otro?'} fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      <button className="btn btn-borde" onClick={seguir}>{cerrar ? 'Cerrar sin guardar' : 'Abrir sin guardar'}</button>
      <button className="btn btn-primario" autoFocus data-foco onClick={async () => { ed.setDialogo(null); if (await ed.guardarPdf()) hacer(); }}>{cerrar ? 'Guardar y cerrar' : 'Guardar y abrir'}</button></>}>
      <p>«{ed.doc.nombre || 'Documento'}» tiene cambios que no has guardado. {cerrar ? 'Si lo cierras' : `Si abres «${archivos[0].name}»${archivos.length > 1 ? ` y ${archivos.length - 1} más` : ''}`} sin guardar, se perderán.</p>
    </Dialogo>
  );
}

/* ---------------- Soltar un PDF con otro abierto ---------------- */
export function SoltarDialogo({ archivos }: { archivos: File[] }) {
  const ed = useEditor(), que = `«${archivos[0].name}»${archivos.length > 1 ? ` y ${archivos.length - 1} más` : ''}`;
  const hacer = (agregar: boolean) => { ed.setDialogo(null); ed.abrirArchivos(archivos, agregar); };
  return (
    <Dialogo titulo="¿Qué hago con este archivo?" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      <button className="btn btn-borde" onClick={() => hacer(false)}>Abrir en su lugar</button>
      <button className="btn btn-primario" autoFocus data-foco onClick={() => hacer(true)}>Añadir al final</button></>}>
      <p>Tienes abierto «{ed.doc.nombre || 'Documento'}». Puedes añadirle las páginas de {que} o cerrarlo y abrir {archivos.length > 1 ? 'los nuevos' : 'el nuevo'}.</p>
    </Dialogo>
  );
}

/* ---------------- Comprimir ---------------- */
const NIVELES = [[150, 'Para correo', 'Fotos a 150 puntos por pulgada. Se ven e imprimen bien.'], [100, 'Solo pantalla', 'Fotos a 100 puntos por pulgada. El archivo más liviano.'], [0, 'Sin perder calidad', 'Solo quita lo que sobra dentro del archivo.']] as const;
export function ComprimirDialogo() {
  const ed = useEditor();
  const [ppp, setPpp] = useState<number>(150), [res, setRes] = useState<{ antes: number; bytes: Uint8Array } | null>(null), [error, setError] = useState(''), [va, setVa] = useState(false);
  const original = useRef<Uint8Array>(null), avisosRef = useRef<string[]>([]);
  const calcular = async () => {
    setVa(true); setError('');
    try {
      if (!original.current) { const r = await exportarDocumento(ed.terminarEdicion().doc); original.current = r.bytes; avisosRef.current = r.avisos; }
      const c = await comprimir(original.current, ppp); setRes({ antes: original.current.length, bytes: c.length < original.current.length ? c : original.current });
    } catch (e) { setError(mensaje(e, 'No se pudo comprimir en este equipo. El documento sigue igual.')); }
    setVa(false);
  };
  const guardar = async () => {
    try { const r = await guardarArchivo(new Blob([res!.bytes as BlobPart], { type: 'application/pdf' }), nombreCon(ed.doc.nombre, '-comprimido.pdf')); if (r) { ed.setDialogo(null); avisosRef.current.forEach(a => ed.avisar(a, 'info')); ed.avisar(textoEntrega(r, `Copia comprimida guardada (${pesoLegible(res!.bytes.length)}).`)); } }
    catch (e) { setError(mensaje(e, 'No se pudo guardar la copia.')); }
  };
  const menos = res ? Math.round((1 - res.bytes.length / res.antes) * 100) : 0;
  return (
    <Dialogo titulo="Comprimir" pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      {res ? <button className="btn btn-primario" onClick={guardar}><Icono n="descargar" />Guardar copia</button> : <button className="btn btn-primario" disabled={va} onClick={calcular}>{va ? 'Calculando…' : 'Ver cuánto baja'}</button>}</>}>
      <fieldset className="opciones" disabled={va}><legend className="sr">Calidad</legend>{NIVELES.map(([v, t, d]) => <label key={v}><input type="radio" name="ppp" checked={ppp === v} onChange={() => { setPpp(v); setRes(null); }} /><span><strong>{t}</strong><small>{d}</small></span></label>)}</fieldset>
      <p className="resultado-tam" role="status">{res && (menos > 0 ? <>De {pesoLegible(res.antes)} a <strong>{pesoLegible(res.bytes.length)}</strong> ({menos} % menos).</> : 'Ya estaba optimizado: con esta opción no baja más.')}</p>
      <ErrorTexto t={error} />
    </Dialogo>
  );
}

/* ---------------- Dejar fijo ---------------- */
export function FijarDialogo() {
  const ed = useEditor();
  const hayNotas = ed.doc.objetos.some(o => o.tipo === 'nota');
  const [campos, setCampos] = useState(true), [notas, setNotas] = useState(false);
  return (
    <Dialogo titulo="Dejar fijo para enviar" pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      <button className="btn btn-primario" disabled={!campos && !notas} onClick={() => { ed.setDialogo(null); ed.guardarPdf({ copia: true, nombre: nombreCon(ed.doc.nombre, '-final.pdf'), transformar: b => aplanar(b, notas, campos) }); }}><Icono n="descargar" />Guardar copia final</button></>}>
      <p>Guarda una copia en la que ya no se puede cambiar lo rellenado. Tu documento de trabajo sigue igual.</p>
      <label className="check-fila"><input type="checkbox" checked={campos} onChange={e => setCampos(e.target.checked)} />Campos del formulario</label>
      <label className="check-fila"><input type="checkbox" checked={notas} onChange={e => setNotas(e.target.checked)} />Comentarios y marcas del PDF</label>
      {notas && <p className="ayuda">Los comentarios quedan dibujados en la página. {hayNotas ? 'De las notas se verá el icono, pero ya no se podrá leer su texto.' : 'Si hay notas, se verá el icono, pero ya no se podrá leer su texto.'}</p>}
    </Dialogo>
  );
}

/* ---------------- Dividir ---------------- */
/** «1-3, 5» → [[1,2,3],[5]]; null si algo no se entiende o se sale del documento. */
export function leerRangos(t: string, total: number): number[][] | null {
  // Vale «1-3, 5», «1 al 3», «1 a 3 y 5» o separar con espacios.
  const partes = t.toLowerCase().replace(/(\d)\s*(?:[-–]|al?)\s*(?=\d)/g, '$1-').replace(/\by\b/g, ' ').split(/[,;\s]+/).filter(Boolean); if (!partes.length) return null;
  const r = partes.map(p => { const m = p.match(/^(\d+)(?:-(\d+))?$/); if (!m) return null; const a = +m[1], b = +(m[2] ?? m[1]); return a >= 1 && b >= a && b <= total ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : null; });
  return r.every(Boolean) ? r as number[][] : null;
}
export function DividirDialogo() {
  const ed = useEditor(), total = ed.doc.paginas.length;
  const [modo, setModo] = useState<'cada' | 'rangos'>('cada'), [cada, setCada] = useState(1), [texto, setTexto] = useState(''), [va, setVa] = useState(0), [error, setError] = useState('');
  const parar = useRef(false); useEffect(() => () => { parar.current = true; }, []);
  const partes = modo === 'cada' ? Array.from({ length: Math.ceil(total / cada) }, (_, i) => Array.from({ length: Math.min(cada, total - i * cada) }, (_, k) => i * cada + k + 1)) : leerRangos(texto, total);
  const dividir = async () => {
    if (!partes) return; setError(''); parar.current = false;
    const d = ed.terminarEdicion().doc, base = (d.nombre || 'documento').replace(/\.pdf$/i, ''), salida: { nombre: string; bytes: Uint8Array }[] = [], avisos = new Set<string>();
    try {
      for (const [i, ns] of partes.entries()) {
        setVa(i + 1); const ids = new Set(ns.map(n => d.paginas[n - 1].id));
        const { bytes, avisos: av } = await exportarDocumento(conPaginas(d, d.paginas.filter(p => ids.has(p.id)))); if (parar.current) return; av.forEach(a => avisos.add(a));
        let nombre = `${base}-${ns[0]}${ns.length > 1 ? `-${ns[ns.length - 1]}` : ''}`; if (salida.some(x => x.nombre === `${nombre}.pdf`)) nombre += `-${i + 1}`;
        salida.push({ nombre: `${nombre}.pdf`, bytes });
      }
      const una = salida.length === 1;
      const r = await guardarArchivo(una ? new Blob([salida[0].bytes as BlobPart], { type: 'application/pdf' }) : crearZip(salida), una ? salida[0].nombre : `${base}-dividido.zip`);
      if (r) { ed.setDialogo(null); avisos.forEach(a => ed.avisar(a, 'info')); ed.avisar(textoEntrega(r, una ? 'PDF guardado.' : `${salida.length} PDF guardados en un archivo ZIP.`)); }
    } catch (e) { setError(mensaje(e, 'No se pudo dividir el documento.')); }
    setVa(0);
  };
  return (
    <Dialogo titulo="Dividir en varios PDF" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      <button className="btn btn-primario" disabled={!partes || va > 0} onClick={dividir}><Icono n="tijera" />{va ? `Preparando ${va} de ${partes?.length}…` : partes ? `Crear ${partes.length} PDF` : 'Crear los PDF'}</button></>}>
      <div className="segmentado ancho" role="radiogroup" aria-label="Cómo dividir" onKeyDown={flechas}>
        {([['cada', 'Cada cierto número'], ['rangos', 'Elegir páginas']] as const).map(([m, t]) => <button key={m} role="radio" aria-checked={modo === m} onClick={() => setModo(m)}>{t}</button>)}</div>
      {modo === 'cada' ? <label className="campo"><span>Páginas en cada PDF</span><Numero min={1} max={total} valor={cada} poner={n => setCada(Math.round(n))} /></label>
        : <label className="campo"><span>Páginas de cada PDF, separadas por comas</span><input type="text" value={texto} autoFocus data-foco placeholder="1-3, 4-10, 12" onChange={e => setTexto(e.target.value)} aria-invalid={!!texto && !partes} /></label>}
      {modo === 'rangos' && texto && !partes ? <ErrorTexto t={`Escribe números del 1 al ${total}, por ejemplo «${total > 2 ? `1-2, ${total}` : total > 1 ? '1, 2' : '1'}».`} /> : <p className="ayuda">{partes && partes.length > 1 ? 'Se descargan juntos en un solo archivo ZIP.' : 'Cada grupo será un PDF aparte.'}</p>}
      <ErrorTexto t={error} />
    </Dialogo>
  );
}

/* ---------------- Reconocer texto (OCR) ---------------- */
export function OcrDialogo() {
  const ed = useEditor();
  const [cuales, setCuales] = useState<Pagina[] | null>(null), [av, setAv] = useState<Avance | null>(null), [error, setError] = useState('');
  const control = useRef<AbortController>(null);
  useEffect(() => { let vivo = true; paginasSinTexto(ed.doc.paginas).then(r => { if (vivo) setCuales(r); }); return () => { vivo = false; control.current?.abort(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const n = cuales?.length ?? 0;
  const empezar = async () => {
    setError(''); const c = control.current = new AbortController();
    try {
      const { doc, palabras } = await (await import('../core/ocr')).reconocer(ed.terminarEdicion().doc, cuales!, setAv, c.signal);
      if (!palabras) { setError('No se encontró texto legible en estas páginas.'); setAv(null); return; }
      ed.despachar({ t: 'documento', doc }); ed.setDialogo(null);
      ed.avisarDeshacer(`Texto reconocido en ${n} página${n > 1 ? 's' : ''}. Ya se puede buscar, copiar y corregir. Revísalo: puede haber letras confundidas.`);
    } catch (e) { setAv(null); if (!(e instanceof Cancelado)) { console.warn(e); setError('No se pudo cargar el reconocimiento de texto. Revisa tu conexión y prueba otra vez.'); } }
  };
  const pct = av ? Math.round((av.hechas + av.parte) / av.total * 100) : 0;
  return (
    <Dialogo titulo="Reconocer texto" fijo pie={<><button className="btn" onClick={() => { control.current?.abort(); ed.setDialogo(null); }}>{n || !cuales ? 'Cancelar' : 'Cerrar'}</button>{(n > 0 || !cuales) && <button className="btn btn-primario" disabled={!n || !!av} onClick={empezar}><Icono n="ocr" />{av ? 'Reconociendo…' : 'Reconocer'}</button>}</>}>
      <p>{!cuales ? 'Buscando páginas escaneadas…' : n ? `Hay ${n} página${n > 1 ? 's escaneadas o de foto' : ' escaneada o de foto'}. Se leerá el texto en español para que puedas buscarlo, copiarlo y corregirlo. La página se verá igual.` : 'Todas las páginas ya tienen texto: se puede buscar, copiar y editar.'}</p>
      {av ? <div role="status"><progress className="avance" max={100} value={av.preparando ? undefined : pct} aria-label="Avance" /><p className="ayuda">{av.preparando ? 'Preparando el lector (solo tarda la primera vez)…' : `Página ${Math.min(av.hechas + 1, av.total)} de ${av.total}`}</p></div> : n > 0 && <p className="ayuda">Todo se hace en este equipo. Tarda unos segundos por página.</p>}
      <ErrorTexto t={error} />
    </Dialogo>
  );
}

/* ---------------- Tablas a Excel ---------------- */
export function ExcelDialogo() {
  const ed = useEditor(), total = ed.doc.paginas.length;
  const [texto, setTexto] = useState(''), [todas, setTodas] = useState(total === 1), [va, setVa] = useState(false), [error, setError] = useState('');
  const elegidas = todas ? Array.from({ length: total }, (_, i) => i + 1) : leerRangos(texto || String(ed.paginaActual + 1), total)?.flat() ?? null;
  const crear = async () => {
    if (!elegidas || va) return; setVa(true); setError('');
    try {
      const { blob, filas } = await aExcel(ed.terminarEdicion().doc, [...new Set(elegidas)].map(n => n - 1));
      if (!filas) setError('Estas páginas no tienen texto. Si son escaneadas, usa antes «Reconocer texto».');
      else { const r = await guardarArchivo(blob, nombreCon(ed.doc.nombre, '.xlsx')); if (r) { ed.setDialogo(null); ed.avisar(`${textoEntrega(r, 'Excel guardado.')} Tiene ${filas} filas. Compáralo con el PDF: alguna columna puede necesitar ajuste.`); } }
    } catch (e) { setError(mensaje(e, 'No se pudo crear el archivo de Excel.')); }
    setVa(false);
  };
  return (
    <Dialogo titulo="Pasar tablas a Excel" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" form="f-excel" disabled={!elegidas || va}><Icono n="tabla" />{va ? 'Creando…' : 'Crear Excel'}</button></>}>
      <form id="f-excel" onSubmit={e => { e.preventDefault(); crear(); }}>
        <p>Crea una hoja por página, con el texto repartido en filas y columnas.</p>
        {total > 1 && <label className="check-fila"><input type="checkbox" checked={todas} onChange={e => setTodas(e.target.checked)} />Todas las páginas ({total})</label>}
        {!todas && <label className="campo"><span>Páginas</span><input type="text" value={texto} placeholder={String(ed.paginaActual + 1)} autoFocus data-foco onChange={e => setTexto(e.target.value)} aria-invalid={!elegidas} /></label>}
        <ErrorTexto t={!elegidas ? `Escribe números del 1 al ${total}, separados por comas o con guion.` : error} />
      </form>
    </Dialogo>
  );
}

/* ---------------- Buscar y reemplazar ---------------- */
export function ReemplazarDialogo() {
  const ed = useEditor();
  const [q, setQ] = useState(''), [por, setPor] = useState(''), [exacto, setExacto] = useState(false), [entera, setEntera] = useState(false), [n, setN] = useState<number | null>(null), [protegidas, setProtegidas] = useState(0), [parecido, setParecido] = useState(false), [va, setVa] = useState(false);
  const parar = useRef(false); useEffect(() => { parar.current = false; return () => { parar.current = true; }; }, []); // cancelar a media tarea no cambia nada
  const patron = (t: string) => patronBusqueda(t, exacto, entera);
  const vivosDe = async (p: Pagina) => bloquesVivos(await bloquesDe(p), ed.doc.quitar.filter(z => z.pagina === p.id));
  useEffect(() => {
    setN(null); if (!q.trim()) return; let vivo = true;
    const t = setTimeout(async () => {
      const re = patron(q), nq = normalizar(q.trim()).replace(/\s+/g, ' '); let c = 0, otro = false, prot = 0;
      const ver = (t: string) => { c += t.match(re)?.length ?? 0; otro ||= normalizar(t).replace(/\s+/g, ' ').includes(nq); };
      for (const o of ed.doc.objetos) if (o.tipo === 'texto' && !bajoZona(o, ed.doc.quitar)) ver(o.texto);
      for (const p of ed.doc.paginas) { if (!vivo) return; for (const b of await vivosDe(p)) ver(b.texto); const zs = ed.doc.quitar.filter(z => z.pagina === p.id && z.que === 'todo'); if (zs.length) for (const t of lineasProtegidas(await bloquesDe(p), zs)) prot += t.match(re)?.length ?? 0; }
      for (const o of ed.doc.objetos) if (o.tipo === 'texto' && bajoZona(o, ed.doc.quitar)) prot += o.texto.match(re)?.length ?? 0;
      if (vivo) { setProtegidas(prot); setN(c); setParecido(otro); }
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, exacto, entera]); // eslint-disable-line react-hooks/exhaustive-deps
  const reemplazar = async () => {
    setVa(true); let simples = 0; const re = patron(q), cambiados: Obj[] = [], nuevos: Obj[] = [], quitar: Quitar[] = [];
    for (const o of ed.doc.objetos) if (o.tipo === 'texto' && !bajoZona(o, ed.doc.quitar) && o.texto.search(re) >= 0) { const x: ObjTexto = { ...o, texto: o.texto.replace(re, () => por) }; cambiados.push({ ...x, ...conTam(o, o.w, altoTexto(x)) }); }
    for (const p of ed.doc.paginas) {
      if (parar.current) return;
      const bs = (await vivosDe(p)).filter(b => b.texto.search(re) >= 0); if (!bs.length) continue;
      const c = await lienzoDe(p);
      for (const b of bs) {
        for (const f of new Set(b.filas.flatMap(f => f.tramos.map(t => t.estilo.fuente)))) await cargarFuente(f);
        const r = reemplazarEnBloque(b, p.id, re, por, x => colorDe(c, p.ancho, x.lineas[0] ?? x), b.oculto ? fondoDe(c, p.ancho, b) : undefined);
        nuevos.push(...r.objs); quitar.push(...r.zonas); if (r.simple) simples++;
      }
    }
    if (parar.current) return;
    ed.despachar({ t: 'reemplazar', cambiados, nuevos, quitar }); ed.setDialogo(null);
    ed.avisarDeshacer(`${n} cambio${n === 1 ? '' : 's'} hecho${n === 1 ? '' : 's'}. ${simples ? `En ${simples} párrafo${simples === 1 ? '' : 's'} con letras mezcladas (negrita, cursiva…) quedó una sola: revísalo${simples === 1 ? '' : 's'}.` : 'Revisa cómo quedó.'}`);
  };
  return (
    <Dialogo titulo="Buscar y reemplazar" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" form="f-reemplazar" disabled={!n || va}>{va ? 'Cambiando…' : 'Reemplazar todo'}</button></>}>
      <form id="f-reemplazar" onSubmit={e => { e.preventDefault(); if (n && !va) reemplazar(); }}>
        <label className="campo"><span>Buscar</span><input type="text" value={q} onChange={e => setQ(e.target.value)} autoFocus data-foco /></label>
        <label className="campo"><span>Reemplazar por</span><input type="text" value={por} onChange={e => setPor(e.target.value)} /></label>
        <label className="check-fila"><input type="checkbox" checked={exacto} onChange={e => setExacto(e.target.checked)} />Distinguir mayúsculas y minúsculas</label>
        <label className="check-fila"><input type="checkbox" checked={entera} onChange={e => setEntera(e.target.checked)} />Solo palabras completas</label>
        <p className="ayuda" role="status">{!q.trim() ? 'Cambia una palabra o frase en todo el documento. En páginas escaneadas, usa antes «Reconocer texto».' : n === null ? 'Buscando…' : n ? `Aparece ${n} ${n === 1 ? 'vez' : 'veces'}.${por ? '' : ' Si dejas vacío el segundo cuadro, se borra.'}${protegidas ? ` No se cambiará${protegidas === 1 ? '' : 'n'} ${protegidas} más, en líneas con una parte marcada para borrar.` : ''}` : protegidas ? 'Solo aparece en líneas con una parte marcada para borrar, y esas no se cambian. Quita la zona con su ✕ si quieres cambiarlas.' : parecido ? entera ? 'Solo aparece dentro de otras palabras o escrito de otra forma. Quita «Solo palabras completas» si quieres cambiarlo.' : 'Aparece escrito de otra forma. Aquí cuentan las tildes: escríbelo igual que en el documento.' : 'No aparece en el documento.'}</p>
      </form>
    </Dialogo>
  );
}
