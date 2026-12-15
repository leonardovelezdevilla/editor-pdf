/* Contexto del editor: estado del documento, estado de la interfaz y acciones. */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { reductor, estadoInicial, docVacio, type Accion, type Estado } from '../core/estado';
import { ESTILO_TEXTO, nuevoId, type Documento, type EstiloTexto, type Herramienta, type Obj, type Pagina, type Rect } from '../core/tipos';
import { abrirPdf, archivo, buscarEnPagina, cerrarArchivos, ErrorContrasena, paginaPdf, todosLosArchivos } from '../core/pdf';
import { guardarRecurso, importarImagen, limpiarRecursos, recurso, todosLosRecursos } from '../core/recursos';
import { exportarDocumento } from '../core/exportar';
import { guardarCopia, leerCopia, borrarCopia, type Copia } from '../core/autoguardado';
import { descifrar, iniciarMotor } from '../core/motor';
import { cargarFuente } from '../core/fuentes';

export interface Aviso { id: number; texto: string; tipo?: 'ok' | 'error' | 'info'; accion?: { texto: string; fn: () => void } }
export type Dialogo = null | { tipo: 'firma' } | { tipo: 'clave'; archivo: File; incorrecta: boolean; agregar: boolean } | { tipo: 'proteger' } | { tipo: 'marca' } | { tipo: 'numerar' } | { tipo: 'ayuda' } | { tipo: 'herramientas' };

export interface Resultados { q: string; lista: { pagina: string; rect: Rect }[]; i: number }

interface Ctx {
  estado: Estado; doc: Documento; despachar: (a: Accion) => void;
  herramienta: Herramienta; setHerramienta: (h: Herramienta) => void;
  seleccion: string[]; seleccionar: (ids: string[]) => void;
  editando: string | null; setEditando: (id: string | null) => void;
  zoom: number; setZoom: (z: number | ((z: number) => number)) => void;
  paginaActual: number; setPaginaActual: (n: number) => void; irAPagina: (n: number) => void;
  vista: 'documento' | 'paginas'; setVista: (v: 'documento' | 'paginas') => void;
  estiloNuevo: EstiloTexto; setEstiloNuevo: (e: EstiloTexto) => void;
  tinta: { color: string; grosor: number }; setTinta: (t: { color: string; grosor: number }) => void;
  colorMarca: string; setColorMarca: (c: string) => void;
  imitarCercano: boolean; setImitarCercano: (v: boolean) => void;
  /** Id del texto al que se le copiará el estilo del próximo texto en que se haga clic. */
  cuentagotas: string | null; setCuentagotas: (id: string | null) => void;
  avisos: Aviso[]; avisar: (texto: string, tipo?: Aviso['tipo'], accion?: Aviso['accion']) => void; cerrarAviso: (id: number) => void;
  dialogo: Dialogo; setDialogo: (d: Dialogo) => void;
  ocupado: string | null; setOcupado: (s: string | null) => void;
  guardado: boolean;
  busqueda: Resultados | null; buscar: (q: string) => Promise<void>; siguienteResultado: (paso: number) => void; cerrarBusqueda: () => void;
  copiaPendiente: Copia | null; recuperar: () => void; descartarCopia: () => void;
  abrirArchivos: (archivos: File[], agregar?: boolean) => Promise<void>;
  abrirConClave: (f: File, clave: string, agregar: boolean) => Promise<void>;
  elegirArchivos: (agregar?: boolean) => void;
  nuevoEnBlanco: () => void;
  insertarImagen: (f: File, donde?: { pagina: string; x: number; y: number }) => Promise<void>;
  elegirImagen: () => void;
  agregarObjetos: (objs: Obj[]) => void;
  borrarSeleccion: () => void;
  duplicarSeleccion: () => void;
  guardarPdf: (opciones?: { nombre?: string; paginas?: string[]; transformar?: (b: Uint8Array) => Promise<Uint8Array> }) => Promise<void>;
  imprimir: () => Promise<void>;
  paginaDeTrabajo: () => Pagina | undefined;
}

const C = createContext<Ctx>(null!);
export const useEditor = () => useContext(C);

export function EditorProvider({ children }: { children: ReactNode }) {
  const [estado, despachar] = useReducer(reductor, undefined, estadoInicial);
  const doc = estado.doc;
  const [herramienta, setHerramientaS] = useState<Herramienta>('seleccionar');
  const [seleccion, seleccionar] = useState<string[]>([]);
  const [editando, setEditando] = useState<string | null>(null);
  const [zoom, setZoomS] = useState(1);
  const [paginaActual, setPaginaActual] = useState(0);
  const [vista, setVista] = useState<'documento' | 'paginas'>('documento');
  const [estiloNuevo, setEstiloNuevo] = useState<EstiloTexto>(ESTILO_TEXTO);
  const [tinta, setTinta] = useState({ color: '#c62828', grosor: 2 });
  const [colorMarca, setColorMarca] = useState('#ffd400');
  const [imitarCercano, setImitarCercanoE] = useState(() => localStorage.getItem('imitar') !== 'no');
  const setImitarCercano = useCallback((v: boolean) => { localStorage.setItem('imitar', v ? 'si' : 'no'); setImitarCercanoE(v); }, []);
  const [cuentagotas, setCuentagotas] = useState<string | null>(null);
  // Prepara en pantalla las fuentes que usa el documento.
  useEffect(() => { new Set(doc.objetos.flatMap(o => (o.tipo === 'texto' ? [o.estilo.fuente] : []))).forEach(f => cargarFuente(f)); }, [doc.objetos]);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState<Resultados | null>(null);
  const [copiaPendiente, setCopia] = useState<Copia | null>(null);
  const [versionGuardada, setVersionGuardada] = useState(0);
  const avisoN = useRef(0);

  const avisar = useCallback((texto: string, tipo: Aviso['tipo'] = 'ok', accion?: Aviso['accion']) => {
    const id = ++avisoN.current;
    setAvisos(a => [...a.slice(-3), { id, texto, tipo, accion }]);
    setTimeout(() => setAvisos(a => a.filter(x => x.id !== id)), tipo === 'error' ? 9000 : accion ? 7000 : 4200);
  }, []);
  const cerrarAviso = useCallback((id: number) => setAvisos(a => a.filter(x => x.id !== id)), []);

  const setHerramienta = useCallback((h: Herramienta) => {
    setHerramientaS(h); setEditando(null);
    if (h !== 'seleccionar' && h !== 'editar') seleccionar([]);
    if (h === 'editar') iniciarMotor();
  }, []);
  const setZoom = useCallback((z: number | ((z: number) => number)) => setZoomS(v => Math.min(4, Math.max(0.25, Math.round((typeof z === 'function' ? z(v) : z) * 100) / 100))), []);
  const irAPagina = useCallback((n: number) => {
    setPaginaActual(n); setVista('documento');
    requestAnimationFrame(() => document.querySelector(`[data-indice="${n}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }, []);
  const paginaDeTrabajo = useCallback(() => doc.paginas[Math.min(paginaActual, doc.paginas.length - 1)], [doc.paginas, paginaActual]);

  /* ---------- Abrir ---------- */
  const cargarDocumento = useCallback((nuevo: Documento) => {
    despachar({ t: 'cargar', doc: nuevo }); seleccionar([]); setEditando(null); setPaginaActual(0); setBusqueda(null); setVersionGuardada(-1);
  }, []);

  const abrirArchivos = useCallback(async (lista: File[], agregar = false, clave?: string) => {
    if (!lista.length) return;
    const nuevas: Pagina[] = []; let nombre = '';
    setOcupado('Abriendo…');
    try {
      if (!agregar) { cerrarArchivos(); limpiarRecursos(); }
      for (const f of lista) {
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          let bytes: Uint8Array = new Uint8Array(await f.arrayBuffer());
          try {
            const { paginas, archivo: a } = await abrirPdf(bytes, f.name, clave);
            if (clave) {
              // pdf-lib no trabaja con PDF cifrados: se quita la contraseña al abrir (el usuario la conoce).
              try { bytes = await descifrar(bytes, clave); a.bytes = bytes; } catch { avisar('Se abrió el PDF protegido, pero no se pudo quitar la protección: algunas funciones podrían fallar al guardar.', 'info'); }
            }
            nuevas.push(...paginas); nombre ||= f.name;
          } catch (e) {
            if (e instanceof ErrorContrasena) { setDialogo({ tipo: 'clave', archivo: f, incorrecta: e.incorrecta, agregar: agregar || nuevas.length > 0 }); continue; }
            throw e;
          }
        } else if (f.type.startsWith('image/')) {
          const { id, ancho, alto } = await importarImagen(f);
          const esc = Math.min(1, 595 / ancho, 842 / alto) || 1;
          nuevas.push({ id: nuevoId('p'), origen: { tipo: 'imagen', recurso: id }, ancho: Math.round(ancho * esc), alto: Math.round(alto * esc), rotPropia: 0, giro: 0 });
          nombre ||= f.name.replace(/\.[^.]+$/, '') + '.pdf';
        } else avisar(`«${f.name}» no es un PDF ni una imagen.`, 'error');
      }
      if (!nuevas.length) return;
      if (agregar && doc.paginas.length) {
        despachar({ t: 'paginas', paginas: [...doc.paginas, ...nuevas] });
        avisar(`Se añadieron ${nuevas.length} página${nuevas.length > 1 ? 's' : ''} al final.`);
      } else {
        cargarDocumento({ ...docVacio(), nombre, paginas: nuevas });
        setHerramienta('seleccionar'); setVista('documento');
      }
    } catch (e: any) {
      console.error(e);
      avisar('No se pudo abrir el archivo. Puede estar dañado o no ser un PDF válido.', 'error');
    } finally { setOcupado(null); }
  }, [avisar, cargarDocumento, doc.paginas, setHerramienta]);

  const elegirArchivos = useCallback((agregar = false) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = 'application/pdf,.pdf,image/*';
    inp.onchange = () => abrirArchivos([...(inp.files ?? [])], agregar); inp.click();
  }, [abrirArchivos]);

  const nuevoEnBlanco = useCallback(() => {
    cargarDocumento({ ...docVacio(), nombre: 'documento.pdf', paginas: [{ id: nuevoId('p'), origen: { tipo: 'blanca' }, ancho: 595.28, alto: 841.89, rotPropia: 0, giro: 0 }] });
    setHerramienta('texto');
  }, [cargarDocumento, setHerramienta]);

  /* ---------- Objetos ---------- */
  const agregarObjetos = useCallback((objs: Obj[]) => { despachar({ t: 'agregar', objs }); seleccionar(objs.map(o => o.id)); }, []);

  const insertarImagen = useCallback(async (f: File, donde?: { pagina: string; x: number; y: number }) => {
    const pag = donde ? doc.paginas.find(p => p.id === donde.pagina) : paginaDeTrabajo(); if (!pag) return;
    try {
      const { id, ancho, alto } = await importarImagen(f);
      const max = Math.min(pag.ancho * 0.6, 320); const esc = Math.min(1, max / ancho, (pag.alto * 0.5) / alto);
      const w = ancho * esc, h = alto * esc;
      const x = donde ? donde.x - w / 2 : (pag.ancho - w) / 2, y = donde ? donde.y - h / 2 : (pag.alto - h) / 3;
      agregarObjetos([{ id: nuevoId(), tipo: 'imagen', pagina: pag.id, x, y, w, h, recurso: id }]);
      setHerramienta('seleccionar');
      avisar('Imagen añadida. Arrástrala para moverla y usa las esquinas para cambiar su tamaño.');
    } catch { avisar('No se pudo leer esa imagen.', 'error'); }
  }, [agregarObjetos, avisar, doc.paginas, paginaDeTrabajo, setHerramienta]);

  const elegirImagen = useCallback(() => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => { const f = inp.files?.[0]; if (f) insertarImagen(f); }; inp.click();
  }, [insertarImagen]);

  const borrarSeleccion = useCallback(() => {
    if (!seleccion.length) return;
    despachar({ t: 'borrar', ids: seleccion }); seleccionar([]); setEditando(null);
    avisar(seleccion.length > 1 ? 'Elementos eliminados' : 'Elemento eliminado', 'ok', { texto: 'Deshacer', fn: () => despachar({ t: 'deshacer' }) });
  }, [avisar, seleccion]);

  const duplicarSeleccion = useCallback(() => {
    const copias = doc.objetos.filter(o => seleccion.includes(o.id)).map(o => ({ ...o, id: nuevoId(), x: o.x + 12, y: o.y + 12, deOriginal: false } as Obj));
    if (copias.length) agregarObjetos(copias);
  }, [agregarObjetos, doc.objetos, seleccion]);

  /* ---------- Guardar ---------- */
  const generar = useCallback(async (paginas?: string[]) => {
    const d = paginas ? { ...doc, paginas: doc.paginas.filter(p => paginas.includes(p.id)) } : doc;
    return exportarDocumento(d);
  }, [doc]);

  const guardarPdf = useCallback(async (op: { nombre?: string; paginas?: string[]; transformar?: (b: Uint8Array) => Promise<Uint8Array> } = {}) => {
    if (!doc.paginas.length) return;
    setEditando(null); (document.activeElement as HTMLElement)?.blur?.();
    setOcupado('Preparando el PDF…');
    try {
      let { bytes, avisos: av } = await generar(op.paginas);
      if (op.transformar) bytes = await op.transformar(bytes);
      const nombre = op.nombre ?? (doc.nombre ? doc.nombre.replace(/(\.pdf)?$/i, '-editado.pdf') : 'documento-editado.pdf');
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
      const w = window as any;
      if (w.showSaveFilePicker) {
        try {
          const h = await w.showSaveFilePicker({ suggestedName: nombre, types: [{ description: 'Documento PDF', accept: { 'application/pdf': ['.pdf'] } }] });
          const s = await h.createWritable(); await s.write(blob); await s.close();
        } catch (e: any) { if (e?.name === 'AbortError') return; descargar(blob, nombre); }
      } else descargar(blob, nombre);
      if (!op.paginas) setVersionGuardada(estado.version);
      av.forEach(a => avisar(a, 'info'));
      avisar(`Guardado: «${nombre}» (${(bytes.length / 1024 / 1024).toFixed(2)} MB)`);
    } catch (e) { console.error(e); avisar('No se pudo generar el PDF. Tus cambios siguen aquí; prueba de nuevo.', 'error'); }
    finally { setOcupado(null); }
  }, [avisar, doc, estado.version, generar]);

  const imprimir = useCallback(async () => {
    setOcupado('Preparando para imprimir…');
    try {
      const { bytes } = await generar();
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; f.src = url;
      f.onload = () => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.open(url); } setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000); };
      document.body.append(f);
    } catch { avisar('No se pudo preparar la impresión.', 'error'); } finally { setOcupado(null); }
  }, [avisar, generar]);

  /* ---------- Búsqueda ---------- */
  const buscar = useCallback(async (q: string) => {
    if (!q.trim()) { setBusqueda(null); return; }
    const lista: Resultados['lista'] = [];
    for (const p of doc.paginas) {
      if (p.origen.tipo !== 'pdf') continue;
      const rects = await buscarEnPagina(await paginaPdf(p.origen.archivo, p.origen.indice), q);
      rects.forEach(rect => lista.push({ pagina: p.id, rect }));
    }
    for (const o of doc.objetos) if (o.tipo === 'texto' && o.texto.toLowerCase().includes(q.toLowerCase())) lista.push({ pagina: o.pagina, rect: o });
    setBusqueda({ q, lista, i: 0 });
    if (lista.length) irAPagina(doc.paginas.findIndex(p => p.id === lista[0].pagina)); else avisar(`No se encontró «${q}».`, 'info');
  }, [avisar, doc.objetos, doc.paginas, irAPagina]);
  const siguienteResultado = useCallback((paso: number) => setBusqueda(b => {
    if (!b || !b.lista.length) return b;
    const i = (b.i + paso + b.lista.length) % b.lista.length;
    const n = doc.paginas.findIndex(p => p.id === b.lista[i].pagina); setPaginaActual(n);
    requestAnimationFrame(() => document.querySelector('.resultado.actual')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    return { ...b, i };
  }), [doc.paginas]);
  const cerrarBusqueda = useCallback(() => setBusqueda(null), []);

  /* ---------- Autoguardado ---------- */
  useEffect(() => { leerCopia().then(c => { if (c && c.doc.paginas.length) setCopia(c); }); }, []);
  useEffect(() => {
    if (!doc.paginas.length || estado.pasado.length === 0) return;
    const t = setTimeout(() => {
      const archivos = [...todosLosArchivos().values()].map(a => ({ id: a.id, nombre: a.nombre, bytes: a.bytes }));
      const recursos = [...todosLosRecursos().entries()].map(([id, r]) => ({ id, bytes: r.bytes, mime: r.mime, ancho: r.ancho, alto: r.alto }));
      guardarCopia({ doc, archivos, recursos, fecha: Date.now() });
    }, 1500);
    return () => clearTimeout(t);
  }, [doc, estado.pasado.length]);
  const recuperar = useCallback(async () => {
    const c = copiaPendiente; if (!c) return; setCopia(null); setOcupado('Recuperando…');
    try {
      cerrarArchivos(); limpiarRecursos();
      c.recursos.forEach(r => { guardarRecurso(r.bytes, r.mime, r.id); const x = recurso(r.id)!; x.ancho = r.ancho; x.alto = r.alto; });
      for (const a of c.archivos) await abrirPdf(a.bytes, a.nombre, undefined, a.id);
      cargarDocumento(c.doc); despachar({ t: 'agregar', objs: [] }); // marca como modificado
      avisar('Trabajo recuperado.');
    } catch { avisar('No se pudo recuperar el trabajo anterior.', 'error'); } finally { setOcupado(null); }
  }, [avisar, cargarDocumento, copiaPendiente]);
  const descartarCopia = useCallback(() => { setCopia(null); borrarCopia(); }, []);

  const guardado = versionGuardada === estado.version || estado.pasado.length === 0;
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (!guardado) { e.preventDefault(); } };
    window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f);
  }, [guardado]);

  const valor = useMemo<Ctx>(() => ({
    estado, doc, despachar, herramienta, setHerramienta, seleccion, seleccionar, editando, setEditando, zoom, setZoom,
    paginaActual, setPaginaActual, irAPagina, vista, setVista, estiloNuevo, setEstiloNuevo, tinta, setTinta, colorMarca, setColorMarca, imitarCercano, setImitarCercano, cuentagotas, setCuentagotas,
    avisos, avisar, cerrarAviso, dialogo, setDialogo, ocupado, setOcupado, guardado, busqueda, buscar, siguienteResultado, cerrarBusqueda,
    copiaPendiente, recuperar, descartarCopia, abrirArchivos: (l, a) => abrirArchivos(l, a), abrirConClave: (f, c, a) => abrirArchivos([f], a, c), elegirArchivos, nuevoEnBlanco, insertarImagen, elegirImagen,
    agregarObjetos, borrarSeleccion, duplicarSeleccion, guardarPdf, imprimir, paginaDeTrabajo
  }), [estado, doc, herramienta, setHerramienta, seleccion, editando, zoom, setZoom, paginaActual, irAPagina, vista, estiloNuevo, tinta, colorMarca, imitarCercano, setImitarCercano, cuentagotas, avisos, avisar, cerrarAviso, dialogo, ocupado, guardado, busqueda, buscar, siguienteResultado, cerrarBusqueda, copiaPendiente, recuperar, descartarCopia, abrirArchivos, elegirArchivos, nuevoEnBlanco, insertarImagen, elegirImagen, agregarObjetos, borrarSeleccion, duplicarSeleccion, guardarPdf, imprimir, paginaDeTrabajo]);


  return <C.Provider value={valor}>{children}</C.Provider>;
}

function descargar(blob: Blob, nombre: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export { archivo };
