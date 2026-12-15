/* Diálogos que preparan otro archivo o cambian todo el documento: abrir otro, comprimir, dejar fijo, dividir, buscar y reemplazar. */
import { useEffect, useRef, useState } from 'react';
import { pesoLegible, useEditor } from './Editor';
import { Dialogo, ErrorTexto } from './Dialogo';
import { Icono } from './Icono';
import { Numero, flechas } from './controles';
import { bloquesDe, colorDe, fondoDe } from './Pagina';
import { altoTexto } from './texto';
import { objetoDeBloque } from './bloque';
import { aplanar, comprimir } from '../core/motor';
import { exportarDocumento, ErrorExportar } from '../core/exportar';
import { ErrorGuardar, guardarArchivo } from '../core/entorno';
import { Cancelado, paginasSinTexto, reconocer, type Avance } from '../core/ocr';
import { aExcel } from '../core/excel';
import { crearZip } from '../core/zip';
import { paginaPdf, renderizar } from '../core/pdf';
import { cargarFuente } from '../core/fuentes';
import { conTam } from '../core/geometria';
import type { Obj, ObjTexto, Pagina, Quitar } from '../core/tipos';

const nombreCon = (nombre: string, fin: string) => (nombre || 'documento.pdf').replace(/(\.pdf)?$/i, fin);
const mensaje = (e: unknown, otro: string) => (e instanceof ErrorExportar || e instanceof ErrorGuardar ? e.message : otro);

/* ---------------- Abrir otro con cambios sin guardar ---------------- */
export function AbrirDialogo({ archivos }: { archivos: File[] }) {
  const ed = useEditor();
  const seguir = () => { ed.setDialogo(null); ed.abrirArchivos(archivos, false, true); };
  return (
    <Dialogo titulo="¿Guardar antes de abrir otro?" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      <button className="btn btn-borde" onClick={seguir}>Abrir sin guardar</button>
      <button className="btn btn-primario" autoFocus onClick={async () => { ed.setDialogo(null); if (await ed.guardarPdf()) ed.abrirArchivos(archivos, false, true); }}>Guardar y abrir</button></>}>
      <p>«{ed.doc.nombre || 'Documento'}» tiene cambios que no has guardado. Si abres «{archivos[0].name}»{archivos.length > 1 ? ` y ${archivos.length - 1} más` : ''} sin guardar, se perderán.</p>
    </Dialogo>
  );
}

/* ---------------- Comprimir ---------------- */
const NIVELES = [[150, 'Para correo', 'Fotos a 150 puntos por pulgada. Se ven e imprimen bien.'], [100, 'Solo pantalla', 'Fotos a 100 puntos por pulgada. El archivo más liviano.'], [0, 'Sin perder calidad', 'Solo quita lo que sobra dentro del archivo.']] as const;
export function ComprimirDialogo() {
  const ed = useEditor();
  const [ppp, setPpp] = useState<number>(150), [res, setRes] = useState<{ antes: number; bytes: Uint8Array } | null>(null), [error, setError] = useState(''), [va, setVa] = useState(false);
  const original = useRef<Uint8Array>(null);
  const calcular = async () => {
    setVa(true); setError('');
    try {
      original.current ??= (await exportarDocumento(ed.terminarEdicion().doc)).bytes;
      const c = await comprimir(original.current, ppp); setRes({ antes: original.current.length, bytes: c.length < original.current.length ? c : original.current });
    } catch (e) { setError(mensaje(e, 'No se pudo comprimir en este equipo. El documento sigue igual.')); }
    setVa(false);
  };
  const guardar = async () => {
    try { if (await guardarArchivo(new Blob([res!.bytes as BlobPart], { type: 'application/pdf' }), nombreCon(ed.doc.nombre, '-comprimido.pdf'))) { ed.setDialogo(null); ed.avisar(`Copia comprimida guardada (${pesoLegible(res!.bytes.length)}).`); } }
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
  const partes = t.split(/[,;]/).map(x => x.trim()).filter(Boolean); if (!partes.length) return null;
  const r = partes.map(p => { const m = p.match(/^(\d+)(?:\s*[-–a]\s*(\d+))?$/); if (!m) return null; const a = +m[1], b = +(m[2] ?? m[1]); return a >= 1 && b >= a && b <= total ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : null; });
  return r.every(Boolean) ? r as number[][] : null;
}
export function DividirDialogo() {
  const ed = useEditor(), total = ed.doc.paginas.length;
  const [modo, setModo] = useState<'cada' | 'rangos'>('cada'), [cada, setCada] = useState(1), [texto, setTexto] = useState(''), [va, setVa] = useState(0), [error, setError] = useState('');
  const parar = useRef(false); useEffect(() => () => { parar.current = true; }, []);
  const partes = modo === 'cada' ? Array.from({ length: Math.ceil(total / cada) }, (_, i) => Array.from({ length: Math.min(cada, total - i * cada) }, (_, k) => i * cada + k + 1)) : leerRangos(texto, total);
  const dividir = async () => {
    if (!partes) return; setError(''); parar.current = false;
    const d = ed.terminarEdicion().doc, base = (d.nombre || 'documento').replace(/\.pdf$/i, ''), salida: { nombre: string; bytes: Uint8Array }[] = [];
    try {
      for (const [i, ns] of partes.entries()) {
        setVa(i + 1); const ids = new Set(ns.map(n => d.paginas[n - 1].id));
        const { bytes } = await exportarDocumento({ ...d, paginas: d.paginas.filter(p => ids.has(p.id)) }); if (parar.current) return;
        let nombre = `${base}-${ns[0]}${ns.length > 1 ? `-${ns[ns.length - 1]}` : ''}`; if (salida.some(x => x.nombre === `${nombre}.pdf`)) nombre += `-${i + 1}`;
        salida.push({ nombre: `${nombre}.pdf`, bytes });
      }
      const una = salida.length === 1;
      if (await guardarArchivo(una ? new Blob([salida[0].bytes as BlobPart], { type: 'application/pdf' }) : crearZip(salida), una ? salida[0].nombre : `${base}-dividido.zip`)) { ed.setDialogo(null); ed.avisar(una ? 'PDF guardado.' : `${salida.length} PDF guardados en un archivo ZIP.`); }
    } catch (e) { setError(mensaje(e, 'No se pudo dividir el documento.')); }
    setVa(0);
  };
  return (
    <Dialogo titulo="Dividir en varios PDF" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      <button className="btn btn-primario" disabled={!partes || va > 0} onClick={dividir}><Icono n="tijera" />{va ? `Preparando ${va} de ${partes?.length}…` : partes ? `Crear ${partes.length} PDF` : 'Crear los PDF'}</button></>}>
      <div className="segmentado ancho" role="radiogroup" aria-label="Cómo dividir" onKeyDown={flechas}>
        {([['cada', 'Cada cierto número'], ['rangos', 'Elegir páginas']] as const).map(([m, t]) => <button key={m} role="radio" aria-checked={modo === m} onClick={() => setModo(m)}>{t}</button>)}</div>
      {modo === 'cada' ? <label className="campo"><span>Páginas en cada PDF</span><Numero min={1} max={total} valor={cada} poner={n => setCada(Math.round(n))} /></label>
        : <label className="campo"><span>Páginas de cada PDF, separadas por comas</span><input type="text" value={texto} autoFocus placeholder="1-3, 4-10, 12" onChange={e => setTexto(e.target.value)} aria-invalid={!!texto && !partes} /></label>}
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
      const { doc, palabras } = await reconocer(ed.terminarEdicion().doc, cuales!, setAv, c.signal);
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
      else if (await guardarArchivo(blob, nombreCon(ed.doc.nombre, '.xlsx'))) { ed.setDialogo(null); ed.avisar(`Excel guardado con ${filas} filas. Compáralo con el PDF: alguna columna puede necesitar ajuste.`); }
    } catch (e) { setError(mensaje(e, 'No se pudo crear el archivo de Excel.')); }
    setVa(false);
  };
  return (
    <Dialogo titulo="Pasar tablas a Excel" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" form="f-excel" disabled={!elegidas || va}><Icono n="tabla" />{va ? 'Creando…' : 'Crear Excel'}</button></>}>
      <form id="f-excel" onSubmit={e => { e.preventDefault(); crear(); }}>
        <p>Crea una hoja por página, con el texto repartido en filas y columnas.</p>
        {total > 1 && <label className="check-fila"><input type="checkbox" checked={todas} onChange={e => setTodas(e.target.checked)} />Todas las páginas ({total})</label>}
        {!todas && <label className="campo"><span>Páginas</span><input type="text" value={texto} placeholder={String(ed.paginaActual + 1)} autoFocus onChange={e => setTexto(e.target.value)} aria-invalid={!elegidas} /></label>}
        <ErrorTexto t={!elegidas ? `Escribe números del 1 al ${total}, separados por comas o con guion.` : error} />
      </form>
    </Dialogo>
  );
}

/* ---------------- Buscar y reemplazar ---------------- */
async function lienzoDe(p: Pagina): Promise<HTMLCanvasElement | null> {
  if (p.origen.tipo !== 'pdf') return null;
  const c = document.createElement('canvas');
  try { await renderizar(await paginaPdf(p.origen.archivo, p.origen.indice), c, 1.5).promise; return c; } catch { return null; }
}
export function ReemplazarDialogo() {
  const ed = useEditor();
  const [q, setQ] = useState(''), [por, setPor] = useState(''), [exacto, setExacto] = useState(false), [n, setN] = useState<number | null>(null), [va, setVa] = useState(false);
  // Busca tal cual se escribe (los signos no tienen significado especial); cualquier espacio vale por un salto de línea.
  const patron = (t: string) => new RegExp(t.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), exacto ? 'gu' : 'giu');
  const bloquesVivos = async (p: Pagina) => (await bloquesDe(p)).filter(b => !ed.doc.quitar.some(z => z.pagina === p.id && z.que !== 'imagen' && b.lineas.some(l => l.x < z.x + z.w && l.x + l.w > z.x && l.y + l.h * 0.5 > z.y && l.y + l.h * 0.5 < z.y + z.h)));
  useEffect(() => {
    setN(null); if (!q.trim()) return; let vivo = true;
    const t = setTimeout(async () => {
      const re = patron(q); let c = 0;
      for (const o of ed.doc.objetos) if (o.tipo === 'texto') c += o.texto.match(re)?.length ?? 0;
      for (const p of ed.doc.paginas) { if (!vivo) return; for (const b of await bloquesVivos(p)) c += b.texto.match(re)?.length ?? 0; }
      if (vivo) setN(c);
    }, 250);
    return () => { vivo = false; clearTimeout(t); };
  }, [q, exacto]); // eslint-disable-line react-hooks/exhaustive-deps
  const reemplazar = async () => {
    setVa(true); const re = patron(q), cambiados: Obj[] = [], nuevos: Obj[] = [], quitar: Quitar[] = [];
    for (const o of ed.doc.objetos) if (o.tipo === 'texto' && o.texto.search(re) >= 0) { const x: ObjTexto = { ...o, texto: o.texto.replace(re, () => por) }; cambiados.push({ ...x, ...conTam(o, o.w, altoTexto(x)) }); }
    for (const p of ed.doc.paginas) {
      const bs = (await bloquesVivos(p)).filter(b => b.texto.search(re) >= 0); if (!bs.length) continue;
      const c = await lienzoDe(p);
      for (const b of bs) {
        await cargarFuente(b.estilo.fuente);
        const { o, zonas } = objetoDeBloque(b, p.id, { ...b.estilo, color: colorDe(c, p.ancho, b.lineas[0] ?? b) }, b.texto.replace(re, () => por), b.oculto ? fondoDe(c, p.ancho, b) : undefined);
        nuevos.push(o); quitar.push(...zonas);
      }
      if (c) c.width = c.height = 0;
    }
    ed.despachar({ t: 'reemplazar', cambiados, nuevos, quitar }); ed.setDialogo(null);
    ed.avisarDeshacer(`${n} cambio${n === 1 ? '' : 's'} hecho${n === 1 ? '' : 's'}. Revisa los párrafos: si el texto nuevo es más largo, pueden ocupar más líneas.`);
  };
  return (
    <Dialogo titulo="Buscar y reemplazar" fijo pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" form="f-reemplazar" disabled={!n || va}>{va ? 'Cambiando…' : 'Reemplazar todo'}</button></>}>
      <form id="f-reemplazar" onSubmit={e => { e.preventDefault(); if (n && !va) reemplazar(); }}>
        <label className="campo"><span>Buscar</span><input type="text" value={q} onChange={e => setQ(e.target.value)} autoFocus /></label>
        <label className="campo"><span>Reemplazar por</span><input type="text" value={por} onChange={e => setPor(e.target.value)} /></label>
        <label className="check-fila"><input type="checkbox" checked={exacto} onChange={e => setExacto(e.target.checked)} />Distinguir mayúsculas y minúsculas</label>
        <p className="ayuda" role="status">{!q.trim() ? 'Cambia una palabra o frase en todo el documento. En páginas escaneadas, usa antes «Reconocer texto».' : n === null ? 'Buscando…' : n ? `Aparece ${n} ${n === 1 ? 'vez' : 'veces'}.${por ? '' : ' Si dejas vacío el segundo cuadro, se borra.'}` : 'No aparece en el documento.'}</p>
      </form>
    </Dialogo>
  );
}
