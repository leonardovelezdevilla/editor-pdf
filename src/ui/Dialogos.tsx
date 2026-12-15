/* Diálogos: firma, contraseña, proteger, marca de agua, numerar, más herramientas y ayuda. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useEditor } from './Editor';
import { Icono } from './Icono';
import { Colores } from './Paneles';
import { canvasARecurso, importarImagen } from '../core/recursos';
import { cifrar, comprimir } from '../core/motor';
import { exportarDocumento, ErrorExportar } from '../core/exportar';
import { EN_CLAUDE, ErrorGuardar, guardarAjuste, guardarArchivo, leerAjuste } from '../core/entorno';
import { crearZip } from '../core/zip';
import { abrirPdf, renderizar, olvidarArchivo } from '../core/pdf';
import { ESTILO_TEXTO, nuevoId, type Obj, type ObjTexto } from '../core/tipos';
import { altoTexto } from './texto';

function Dialogo({ titulo, children, pie, ancho = 460, alCerrar }: { titulo: string; children: ReactNode; pie?: ReactNode; ancho?: number; alCerrar?: () => void }) {
  const ed = useEditor();
  const ref = useRef<HTMLDialogElement>(null);
  const cerrar = alCerrar ?? (() => ed.setDialogo(null));
  // Al cerrarse, el foco vuelve al botón que abrió el diálogo.
  useEffect(() => { const d = ref.current!; const antes = document.activeElement as HTMLElement | null; if (!d.open) d.showModal(); return () => { d.close(); antes?.focus?.(); }; }, []);
  return (
    <dialog ref={ref} className="dialogo" style={{ width: ancho }} onCancel={e => { e.preventDefault(); cerrar(); }} onClick={e => { if (e.target === ref.current) cerrar(); }} aria-labelledby="dlg-titulo">
      <header><h2 id="dlg-titulo">{titulo}</h2><button className="btn btn-icono" onClick={cerrar} aria-label="Cerrar"><Icono n="cerrar" /></button></header>
      <div className="dlg-cuerpo">{children}</div>
      {pie && <footer>{pie}</footer>}
    </dialog>
  );
}

/* ---------------- Firma ---------------- */
const CLAVE_FIRMAS = 'firmas';
function FirmaDialogo() {
  const ed = useEditor();
  const [modo, setModo] = useState<'dibujar' | 'escribir' | 'imagen'>('dibujar');
  const [texto, setTexto] = useState('');
  const [color, setColor] = useState('#1f2f8a');
  const [guardadas, setGuardadas] = useState<string[]>(() => { try { return JSON.parse(leerAjuste(CLAVE_FIRMAS) || '[]'); } catch { return []; } });
  const [recordar, setRecordar] = useState(true);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const trazando = useRef(false); const hayTrazo = useRef(false);

  useEffect(() => { const c = lienzo.current; if (!c) return; const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height); hayTrazo.current = false; }, [modo]);
  const pos = (e: React.PointerEvent) => { const r = lienzo.current!.getBoundingClientRect(); return [(e.clientX - r.left) * (lienzo.current!.width / r.width), (e.clientY - r.top) * (lienzo.current!.height / r.height)]; };
  const ini = (e: React.PointerEvent) => { trazando.current = true; hayTrazo.current = true; const x = lienzo.current!.getContext('2d')!; const [a, b] = pos(e); x.beginPath(); x.moveTo(a, b); x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = color; lienzo.current!.setPointerCapture(e.pointerId); };
  const mov = (e: React.PointerEvent) => { if (!trazando.current) return; const x = lienzo.current!.getContext('2d')!; const [a, b] = pos(e); x.lineTo(a, b); x.stroke(); };

  async function colocar(dataUrl?: string) {
    let c: HTMLCanvasElement;
    if (dataUrl) { c = await canvasDesdeUrl(dataUrl); }
    else if (modo === 'escribir') {
      if (!texto.trim()) return ed.avisar('Escribe tu nombre para crear la firma.', 'error');
      const fuente = '120px "Segoe Script", "Brush Script MT", "Lucida Handwriting", cursive';
      c = document.createElement('canvas'); const m = c.getContext('2d')!; m.font = fuente;
      c.width = Math.ceil(m.measureText(texto).width) + 60; c.height = 220; const x = c.getContext('2d')!;
      x.font = fuente; x.fillStyle = color; x.textBaseline = 'middle'; x.fillText(texto, 20, 115);
    } else {
      if (!hayTrazo.current) return ed.avisar('Dibuja tu firma en el recuadro.', 'error');
      c = lienzo.current!;
    }
    const rec = recortar(c);
    const url = rec.toDataURL('image/png');
    if (recordar && !dataUrl) { const g = [url, ...guardadas.filter(x => x !== url)].slice(0, 4); if (!guardarAjuste(CLAVE_FIRMAS, JSON.stringify(g))) ed.avisar('La firma se añadió, pero este navegador no deja recordarla.', 'info'); }
    const id = await canvasARecurso(rec);
    prepararSello(id, rec.width, rec.height);
  }
  /* La firma queda «en la mano»: se coloca con un clic donde el usuario quiera. */
  function prepararSello(recurso: string, ancho: number, alto: number) {
    const w = 160, h = w * alto / ancho;
    ed.setSello({ recurso, w, h }); ed.setVista('documento'); ed.setHerramienta('firma'); ed.setDialogo(null);
    ed.avisar('Haz clic en la página donde quieras poner la firma. Esc para cancelar.', 'info');
  }
  async function subir() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    i.onchange = async () => { const f = i.files?.[0]; if (!f) return; const { id, ancho, alto } = await importarImagen(f);
      prepararSello(id, ancho, alto); };
    i.click();
  }
  return (
    <Dialogo titulo="Añadir firma" ancho={560} pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" onClick={() => (modo === 'imagen' ? subir() : colocar())}><Icono n="check" />Colocar firma</button></>}>
      {guardadas.length > 0 && <div className="campo"><span>Firmas guardadas en este navegador</span><div className="firmas-guardadas">
        {guardadas.map((g, i) => <div key={i} className="firma-g"><button className="btn btn-borde" onClick={() => colocar(g)} aria-label={`Usar firma guardada ${i + 1}`}><img src={g} alt="" /></button>
          <button className="btn btn-icono" aria-label="Olvidar esta firma" onClick={() => { const n = guardadas.filter(x => x !== g); setGuardadas(n); guardarAjuste(CLAVE_FIRMAS, JSON.stringify(n)); }}><Icono n="cerrar" peque /></button></div>)}
      </div></div>}
      <div className="segmentado ancho" role="tablist">
        {(['dibujar', 'escribir', 'imagen'] as const).map(m => <button key={m} role="tab" aria-selected={modo === m} onClick={() => setModo(m)}>{{ dibujar: 'Dibujar', escribir: 'Escribir', imagen: 'Subir imagen' }[m]}</button>)}
      </div>
      {modo === 'dibujar' && <div className="firma-zona"><canvas ref={lienzo} width={1000} height={300} onPointerDown={ini} onPointerMove={mov} onPointerUp={() => (trazando.current = false)} aria-label="Zona para dibujar la firma" />
        <button className="btn btn-borde limpiar" onClick={() => { const c = lienzo.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); hayTrazo.current = false; }}>Borrar</button></div>}
      {modo === 'escribir' && <label className="campo"><span>Tu nombre</span><input value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escribe tu nombre" autoFocus />
        <div className="firma-muestra" style={{ color }}>{texto || 'Tu firma'}</div></label>}
      {modo === 'imagen' && <p className="ayuda">Elige una foto o escaneo de tu firma (mejor con fondo blanco o transparente).</p>}
      {modo !== 'imagen' && <><Colores valor={color} poner={setColor} etiqueta="Color de tinta" sinBlanco />
        <label className="check-fila"><input type="checkbox" checked={recordar} onChange={e => setRecordar(e.target.checked)} />Guardar esta firma en este navegador para reutilizarla</label></>}
    </Dialogo>
  );
}
function recortar(c: HTMLCanvasElement): HTMLCanvasElement {
  const x = c.getContext('2d')!; const { width: W, height: H } = c; const d = x.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) if (d[(y * W + i) * 4 + 3] > 10) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) return c;
  const m = 8, out = document.createElement('canvas'); out.width = x1 - x0 + m * 2; out.height = y1 - y0 + m * 2;
  out.getContext('2d')!.drawImage(c, x0 - m, y0 - m, out.width, out.height, 0, 0, out.width, out.height); return out;
}
function canvasDesdeUrl(url: string): Promise<HTMLCanvasElement> {
  return new Promise(ok => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d')!.drawImage(i, 0, 0); ok(c); }; i.src = url; });
}

/* ---------------- Contraseña para abrir ---------------- */
function ClaveDialogo({ d }: { d: { archivo: File; incorrecta: boolean; agregar: boolean; cola: File[] } }) {
  const ed = useEditor(); const [clave, setClave] = useState('');
  return (
    <Dialogo titulo="Este PDF tiene contraseña" pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" form="f-clave">Abrir</button></>}>
      <form id="f-clave" onSubmit={e => { e.preventDefault(); ed.setDialogo(null); ed.abrirConClave(d.archivo, clave, d.agregar, d.cola); }}>
        <p>Escribe la contraseña de «{d.archivo.name}».</p>
        {d.incorrecta && <p className="error-texto" role="alert"><Icono n="alerta" peque />La contraseña no es correcta. Prueba de nuevo.</p>}
        <label className="campo"><span>Contraseña</span><input type="password" value={clave} onChange={e => setClave(e.target.value)} autoFocus autoComplete="off" /></label>
      </form>
    </Dialogo>
  );
}

/* ---------------- Proteger con contraseña ---------------- */
function ProtegerDialogo() {
  const ed = useEditor(); const [a, setA] = useState(''); const [b, setB] = useState('');
  const error = a && b && a !== b ? 'Las contraseñas no coinciden.' : /[,=]/.test(a) ? 'Evita usar comas o el signo «=» en la contraseña.' : '';
  return (
    <Dialogo titulo="Proteger con contraseña" pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button>
      <button className="btn btn-primario" disabled={!a || a !== b || !!error} onClick={() => { ed.setDialogo(null); ed.guardarPdf({ nombre: (ed.doc.nombre || 'documento.pdf').replace(/(\.pdf)?$/i, '-protegido.pdf'), transformar: x => cifrar(x, a, a) }); }}><Icono n="candado" />Guardar protegido</button></>}>
      <p>Se guardará una copia del PDF que pedirá esta contraseña para abrirse (cifrado AES de 256 bits).</p>
      <label className="campo"><span>Contraseña</span><input type="password" value={a} onChange={e => setA(e.target.value)} autoFocus autoComplete="new-password" /></label>
      <label className="campo"><span>Repite la contraseña</span><input type="password" value={b} onChange={e => setB(e.target.value)} autoComplete="new-password" /></label>
      {error && <p className="error-texto" role="alert">{error}</p>}
      <p className="ayuda">Guárdala bien: si la olvidas no hay forma de recuperar el contenido.</p>
    </Dialogo>
  );
}

/* ---------------- Marca de agua ---------------- */
function MarcaDialogo() {
  const ed = useEditor();
  const [texto, setTexto] = useState('CONFIDENCIAL'); const [tam, setTam] = useState(60); const [color, setColor] = useState('#c62828'); const [op, setOp] = useState(0.2); const [diag, setDiag] = useState(true);
  const aplicar = () => {
    const objs: ObjTexto[] = ed.doc.paginas.map(p => {
      const estilo = { ...ESTILO_TEXTO, tam, color, negrita: true, alinear: 'center' as const };
      const w = Math.min(p.ancho * 1.1, texto.length * tam * 0.7 + 20);
      const o: ObjTexto = { id: nuevoId(), tipo: 'texto', pagina: p.id, x: (p.ancho - w) / 2, y: 0, w, h: 0, texto, estilo, angulo: diag ? -45 : 0, opacidad: op };
      o.h = altoTexto(o); o.y = (p.alto - o.h) / 2; return o;
    });
    ed.agregarObjetos(objs); ed.seleccionar([]); ed.setDialogo(null); ed.avisar(`Marca de agua añadida en ${objs.length} página${objs.length > 1 ? 's' : ''}. Puedes moverla o borrarla en cada página.`);
  };
  return (
    <Dialogo titulo="Marca de agua" pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" disabled={!texto.trim()} onClick={aplicar}>Añadir a todas las páginas</button></>}>
      <label className="campo"><span>Texto</span><input value={texto} onChange={e => setTexto(e.target.value)} autoFocus /></label>
      <div className="fila"><label className="campo crece"><span>Tamaño</span><input type="number" min={8} max={200} value={tam} onChange={e => setTam(+e.target.value || 60)} /></label>
        <label className="campo crece"><span>Transparencia: {Math.round((1 - op) * 100)} %</span><input type="range" min={0.05} max={1} step={0.05} value={op} onChange={e => setOp(+e.target.value)} /></label></div>
      <Colores valor={color} poner={setColor} etiqueta="Color" sinBlanco />
      <label className="check-fila"><input type="checkbox" checked={diag} onChange={e => setDiag(e.target.checked)} />En diagonal</label>
      <div className="muestra-marca"><span style={{ color, opacity: op, fontSize: Math.min(tam, 40), transform: diag ? 'rotate(-30deg)' : undefined }}>{texto}</span></div>
    </Dialogo>
  );
}

/* ---------------- Numerar / encabezado y pie ---------------- */
function NumerarDialogo() {
  const ed = useEditor();
  const [formato, setFormato] = useState('Página {n} de {total}'); const [pos, setPos] = useState<'abajo-centro' | 'abajo-derecha' | 'arriba-derecha' | 'arriba-centro' | 'abajo-izquierda'>('abajo-centro');
  const [tam, setTam] = useState(10); const [desde, setDesde] = useState(1); const [omitirPrimera, setOmitir] = useState(false);
  const aplicar = () => {
    const total = ed.doc.paginas.length; const objs: ObjTexto[] = [];
    ed.doc.paginas.forEach((p, i) => {
      if (omitirPrimera && i === 0) return;
      const texto = formato.replace(/\{n\}/g, String(i + desde)).replace(/\{total\}/g, String(total + desde - 1));
      const w = Math.min(p.ancho - 72, 260); const alinear = pos.endsWith('centro') ? 'center' : pos.endsWith('derecha') ? 'right' : 'left';
      const x = alinear === 'center' ? (p.ancho - w) / 2 : alinear === 'right' ? p.ancho - 36 - w : 36;
      const y = pos.startsWith('arriba') ? 22 : p.alto - 22 - tam * 1.2;
      objs.push({ id: nuevoId(), tipo: 'texto', pagina: p.id, x, y, w, h: tam * 1.2, texto, estilo: { ...ESTILO_TEXTO, tam, color: '#333333', alinear } });
    });
    ed.agregarObjetos(objs); ed.seleccionar([]); ed.setDialogo(null); ed.avisar('Numeración añadida. Puedes editar o mover cada número.');
  };
  return (
    <Dialogo titulo="Numerar páginas, encabezado o pie" pie={<><button className="btn" onClick={() => ed.setDialogo(null)}>Cancelar</button><button className="btn btn-primario" onClick={aplicar}>Aplicar</button></>}>
      <label className="campo"><span>Texto ({'{n}'} = número de página, {'{total}'} = total)</span><input value={formato} onChange={e => setFormato(e.target.value)} autoFocus /></label>
      <div className="fila apretada">{['Página {n} de {total}', '{n}', '- {n} -', 'Confidencial · {n}'].map(f => <button key={f} className="btn btn-borde" onClick={() => setFormato(f)}>{f.replace('{n}', '1').replace('{total}', '5')}</button>)}</div>
      <label className="campo"><span>Posición</span><select value={pos} onChange={e => setPos(e.target.value as any)}>
        <option value="abajo-centro">Abajo, centro</option><option value="abajo-derecha">Abajo, derecha</option><option value="abajo-izquierda">Abajo, izquierda</option><option value="arriba-centro">Arriba, centro (encabezado)</option><option value="arriba-derecha">Arriba, derecha</option></select></label>
      <div className="fila"><label className="campo crece"><span>Tamaño</span><input type="number" min={6} max={36} value={tam} onChange={e => setTam(+e.target.value || 10)} /></label>
        <label className="campo crece"><span>Empezar en</span><input type="number" min={0} value={desde} onChange={e => setDesde(+e.target.value || 1)} /></label></div>
      <label className="check-fila"><input type="checkbox" checked={omitirPrimera} onChange={e => setOmitir(e.target.checked)} />No numerar la primera página (portada)</label>
    </Dialogo>
  );
}

/* ---------------- Más herramientas ---------------- */
function HerramientasDialogo() {
  const ed = useEditor();
  const ir = (f: () => void) => () => { ed.setDialogo(null); f(); };
  const comprimirPdf = () => ed.guardarPdf({ nombre: (ed.doc.nombre || 'documento.pdf').replace(/(\.pdf)?$/i, '-comprimido.pdf'), transformar: async b => { const c = await comprimir(b); if (c.length >= b.length) { ed.avisar('El archivo ya estaba optimizado; se guarda igual.', 'info'); return b; } ed.avisar(`Reducido un ${Math.round((1 - c.length / b.length) * 100)} %.`); return c; } });
  const aImagenes = async () => {
    ed.setOcupado('Convirtiendo páginas en imágenes…');
    try {
      const { bytes } = await exportarDocumento(ed.doc);
      const { archivo: a } = await abrirPdf(bytes, 'tmp', undefined, 'tmp-imagenes');
      const base = (ed.doc.nombre || 'documento').replace(/\.pdf$/i, '');
      const imagenes: { nombre: string; bytes: Uint8Array }[] = [], cifras = String(a.pdf.numPages).length;
      for (let i = 1; i <= a.pdf.numPages; i++) {
        const pg = await a.pdf.getPage(i); const c = document.createElement('canvas'); await renderizar(pg, c, 2).promise;
        const blob: Blob = await new Promise(r => c.toBlob(x => r(x!), 'image/png'));
        imagenes.push({ nombre: `${base}-pagina-${String(i).padStart(cifras, '0')}.png`, bytes: new Uint8Array(await blob.arrayBuffer()) }); c.width = c.height = 0;
      }
      const una = imagenes.length === 1;
      if (await guardarArchivo(una ? new Blob([imagenes[0].bytes as BlobPart], { type: 'image/png' }) : crearZip(imagenes), una ? imagenes[0].nombre : `${base}-imagenes.zip`)) ed.avisar(una ? 'Imagen guardada.' : `${imagenes.length} imágenes guardadas en un archivo ZIP.`);
    } catch (e) { ed.avisar(e instanceof ErrorExportar || e instanceof ErrorGuardar ? e.message : 'No se pudieron crear las imágenes.', 'error'); } finally { olvidarArchivo('tmp-imagenes'); ed.setOcupado(null); }
  };
  const items: [string, string, string, () => void][] = [
    ['tapar', 'Tapar con blanco', 'Cubre texto o manchas con un recuadro blanco.', ir(() => ed.setHerramienta('tapar'))],
    ['censurar', 'Borrar datos sensibles', 'Elimina para siempre lo que marques (queda en negro).', ir(() => ed.setHerramienta('censurar'))],
    ['gota', 'Marca de agua', 'Texto en diagonal en todas las páginas.', ir(() => ed.setDialogo({ tipo: 'marca' }))],
    ['numeral', 'Numerar páginas', 'Números, encabezado o pie en cada página.', ir(() => ed.setDialogo({ tipo: 'numerar' }))],
    ['comprimir', 'Comprimir', 'Guarda una copia más liviana.', ir(comprimirPdf)],
    ['candado', 'Proteger con contraseña', 'Guarda una copia cifrada.', ir(() => ed.setDialogo({ tipo: 'proteger' }))],
    ['imagen', 'Guardar páginas como imágenes', 'Una imagen PNG por página, juntas en un ZIP.', ir(aImagenes)],
    ...(EN_CLAUDE ? [] : [['imprimir', 'Imprimir', 'Imprime el documento con tus cambios.', ir(ed.imprimir)] as [string, string, string, () => void]]),
    ['unir', 'Unir con otros PDF', 'Añade páginas de otros archivos al final.', ir(() => ed.elegirArchivos(true))],
    ['paginas', 'Organizar páginas', 'Ordenar, girar, eliminar, extraer y dividir.', ir(() => ed.setVista('paginas'))]
  ];
  return (
    <Dialogo titulo="Más herramientas" ancho={620}>
      <ul className="lista-herr">{items.map(([n, t, d, f]) => <li key={t}><button onClick={f}><span className="ico"><Icono n={n} /></span><span><strong>{t}</strong><small>{d}</small></span></button></li>)}</ul>
    </Dialogo>
  );
}

/* ---------------- Ayuda ---------------- */
function AyudaDialogo() {
  const filas: [string, string][] = [['Ctrl + O', 'Abrir PDF'], ['Ctrl + S', 'Guardar PDF'], ['Ctrl + P', 'Imprimir'], ['Ctrl + Z / Ctrl + Y', 'Deshacer / rehacer'], ['Ctrl + F', 'Buscar'], ['Ctrl + rueda, Ctrl + / −', 'Acercar o alejar'], ['Ctrl + 0', 'Ajustar al ancho'],
    ['V · E · T · I', 'Seleccionar · Editar · Texto · Imagen'], ['H · D · R · N · M', 'Resaltar · Dibujar · Formas · Nota · Rellenar'], ['Supr', 'Eliminar lo seleccionado'], ['Flechas (Mayús)', 'Mover 1 pt (10 pt)'], ['Ctrl + D', 'Duplicar'], ['Arrastrar desde un hueco', 'Seleccionar varios (Mayús suma)'], ['Doble clic en una imagen', 'Recortar'], ['Re Pág / Av Pág, Inicio / Fin', 'Cambiar de página'], ['Ctrl + C / X / V', 'Copiar, cortar y pegar (también en otra página o una imagen)'], ['Clic derecho', 'Menú de acciones'], ['Esc', 'Terminar o cancelar']];
  return (
    <Dialogo titulo="Ayuda y atajos" ancho={560}>
      <p>Abre un PDF, elige una herramienta a la izquierda y trabaja sobre la página. Pulsa <strong>Guardar PDF</strong> cuando termines. Nada se sube a internet: todo se hace en este navegador, y mientras trabajas queda una copia en este equipo por si cierras la pestaña; se borra al guardar. Los PDF con contraseña y los que tienen datos borrados no dejan copia.</p>
      <table className="tabla-atajos"><tbody>{filas.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
    </Dialogo>
  );
}

export function Dialogos() {
  const { dialogo } = useEditor();
  if (!dialogo) return null;
  switch (dialogo.tipo) {
    case 'firma': return <FirmaDialogo />;
    case 'clave': return <ClaveDialogo d={dialogo} />;
    case 'proteger': return <ProtegerDialogo />;
    case 'marca': return <MarcaDialogo />;
    case 'numerar': return <NumerarDialogo />;
    case 'herramientas': return <HerramientasDialogo />;
    case 'ayuda': return <AyudaDialogo />;
  }
}
