/* Contexto del editor: estado del documento, estado de la interfaz y acciones. */
import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { reductor, estadoInicial, docVacio, type Accion, type Estado } from '../core/estado';
import { ESTILO_TEXTO, nuevoId, type Corte, type Documento, type EstiloTexto, type Herramienta, type Obj, type Pagina, type Rect } from '../core/tipos';
import { abrirPdf, archivo, buscarEnPagina, cerrarArchivos, ErrorContrasena, olvidarArchivo, paginaPdf, todosLosArchivos } from '../core/pdf';
import { guardarRecurso, importarImagen, limpiarRecursos, quitarRecursos, recurso, todosLosRecursos } from '../core/recursos';
import { ErrorExportar, exportarDocumento } from '../core/exportar';
import { guardarCopia, leerCopia, borrarCopia, type Copia } from '../core/autoguardado';
import { descifrar, iniciarMotor } from '../core/motor';
import { cargarFuente } from '../core/fuentes';
import { ENTERA, enderezar, recortada } from '../core/geometria';
import { RELLENO_INICIAL, type Relleno } from '../core/relleno';

export interface Aviso { id: number; texto: string; tipo?: 'ok' | 'error' | 'info'; accion?: { texto: string; fn: () => void } }
export type Dialogo = null | { tipo: 'firma' } | { tipo: 'clave'; archivo: File; incorrecta: boolean; agregar: boolean; cola: File[] } | { tipo: 'proteger' } | { tipo: 'marca' } | { tipo: 'numerar' } | { tipo: 'ayuda' } | { tipo: 'herramientas' };

export interface Resultados { q: string; lista: { pagina: string; rect: Rect }[]; i: number }

/** Menú contextual: posición en la ventana y punto de la página. */
export interface Menu { cx: number; cy: number; donde: { pagina: string; x: number; y: number } }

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
  /** Firma lista para colocarse con un clic en la página. */
  sello: { recurso: string; w: number; h: number } | null; setSello: (s: { recurso: string; w: number; h: number } | null) => void;
  relleno: Relleno; setRelleno: (r: Relleno) => void;
  /** Copiar/pegar elementos: pegar sin punto los deja en la misma posición de la página actual. */
  copiar: () => number; pegar: (donde?: { pagina: string; x: number; y: number }) => void; hayCopiados: boolean;
  menu: Menu | null; setMenu: (m: Menu | null) => void;
  /** Imagen que se está recortando y la parte que quedará. */
  recorte: { id: string; c: Corte } | null; setRecorte: (r: { id: string; c: Corte } | null) => void; empezarRecorte: (id: string) => void; aplicarRecorte: () => void;
  avisos: Aviso[]; avisar: (texto: string, tipo?: Aviso['tipo'], accion?: Aviso['accion']) => void; cerrarAviso: (id: number) => void;
  dialogo: Dialogo; setDialogo: (d: Dialogo) => void;
  ocupado: string | null; setOcupado: (s: string | null) => void;
  guardado: boolean;
  busqueda: Resultados | null; buscar: (q: string) => Promise<void>; siguienteResultado: (paso: number) => void; cerrarBusqueda: () => void;
  copiaPendiente: Copia | null; recuperar: () => void; descartarCopia: () => void;
  abrirArchivos: (archivos: File[], agregar?: boolean) => Promise<void>;
  abrirConClave: (f: File, clave: string, agregar: boolean, cola: File[]) => Promise<void>;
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
/** El mismo editor, pero sin volver a pintar con cada cambio: siempre lee lo más reciente.
    Las páginas y miniaturas reciben por propiedades lo que muestran y usan esto para actuar. */
const V = createContext<Ctx>(null!);
export const useEditorVivo = () => useContext(V);

/** Página pedida con irAPagina: mientras llega (y hasta que el usuario se desplace a mano) es la actual. */
export const destino: { n: number | null } = { n: null };

export function EditorProvider({ children }: { children: ReactNode }) {
  const [estado, despachar] = useReducer(reductor, undefined, estadoInicial);
  // Estado más reciente para acciones asíncronas (guardar, imprimir, deshacer desde un aviso).
  const estadoRef = useRef(estado); estadoRef.current = estado;
  const doc = estado.doc;
  const [herramienta, setHerramientaS] = useState<Herramienta>('seleccionar');
  const [seleccion, seleccionar] = useState<string[]>([]);
  const [editando, setEditando] = useState<string | null>(null);
  const [zoom, setZoomS] = useState(1);
  const [paginaActual, setPaginaActual] = useState(0);
  const [vista, setVistaS] = useState<'documento' | 'paginas'>('documento');
  const [estiloNuevo, setEstiloNuevo] = useState<EstiloTexto>(ESTILO_TEXTO);
  const [tinta, setTinta] = useState({ color: '#c62828', grosor: 2 });
  const [colorMarca, setColorMarca] = useState('#ffd400');
  const [imitarCercano, setImitarCercanoE] = useState(() => localStorage.getItem('imitar') !== 'no');
  const setImitarCercano = useCallback((v: boolean) => { localStorage.setItem('imitar', v ? 'si' : 'no'); setImitarCercanoE(v); }, []);
  const [cuentagotas, setCuentagotas] = useState<string | null>(null);
  const [sello, setSello] = useState<{ recurso: string; w: number; h: number } | null>(null);
  const [relleno, setRellenoS] = useState<Relleno>(() => { try { return { ...RELLENO_INICIAL, ...JSON.parse(localStorage.getItem('relleno') || '{}') }; } catch { return RELLENO_INICIAL; } });
  const setRelleno = useCallback((r: Relleno) => { setRellenoS(r); try { localStorage.setItem('relleno', JSON.stringify(r)); } catch { /* sin almacenamiento */ } }, []);
  const [copiados, setCopiados] = useState<Obj[]>([]);
  const vecesPegado = useRef(0);
  const [menu, setMenu] = useState<Menu | null>(null);
  // Prepara en pantalla las fuentes que usa el documento.
  useEffect(() => { new Set(doc.objetos.flatMap(o => (o.tipo === 'texto' ? [o.estilo.fuente] : []))).forEach(f => cargarFuente(f)); }, [doc.objetos]);
  const [recorte, setRecorteS] = useState<{ id: string; c: Corte } | null>(null);
  const recorteRef = useRef(recorte);
  const setRecorte = useCallback((r: { id: string; c: Corte } | null) => { recorteRef.current = r; setRecorteS(r); }, []);
  const empezarRecorte = useCallback((id: string) => {
    const o = estadoRef.current.doc.objetos.find(x => x.id === id); if (o?.tipo !== 'imagen') return;
    setHerramientaS(h => (h === 'editar' ? h : 'seleccionar')); seleccionar([id]); setEditando(null); setRecorte({ id, c: o.corte ?? ENTERA });
  }, [setRecorte]);
  const aplicarRecorte = useCallback(() => {
    const r = recorteRef.current; if (!r) return;
    setRecorte(null);
    const o = estadoRef.current.doc.objetos.find(x => x.id === r.id); if (o?.tipo !== 'imagen') return;
    const k = o.corte ?? ENTERA;
    if ((['x', 'y', 'w', 'h'] as const).some(l => Math.abs(k[l] - r.c[l]) > 0.0005)) despachar({ t: 'cambiar', id: o.id, cambios: recortada(o, r.c) });
  }, [setRecorte]);
  // Al pasar a otra cosa (otro elemento, otra herramienta, otra vista) el recorte se da por terminado.
  useEffect(() => { if (recorteRef.current && (seleccion.length !== 1 || seleccion[0] !== recorteRef.current.id)) aplicarRecorte(); }, [seleccion, aplicarRecorte]);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState<Resultados | null>(null);
  const [copiaPendiente, setCopia] = useState<Copia | null>(null);
  const [versionGuardada, setVersionGuardada] = useState(0);
  const versionGuardadaRef = useRef(-1);
  const miCopia = useRef(false);    // la copia del navegador es de este documento
  const avisoCopia = useRef(false); // ya se explicó por qué no hay copia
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
    destino.n = n; setPaginaActual(n); setVista('documento');
    requestAnimationFrame(() => document.querySelector(`[data-indice="${n}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }, []);
  const paginaDeTrabajo = useCallback(() => doc.paginas[Math.min(paginaActual, doc.paginas.length - 1)], [doc.paginas, paginaActual]);

  const setVista = useCallback((v: 'documento' | 'paginas') => { setVistaS(v); if (v === 'paginas') { seleccionar([]); setEditando(null); } }, []);
  // La selección nunca apunta a objetos que ya no existen (deshacer, borrar páginas…).
  useEffect(() => {
    seleccionar(s => { const n = s.filter(id => estado.doc.objetos.some(o => o.id === id)); return n.length === s.length ? s : n; });
  }, [estado.doc.objetos]);

  /* ---------- Abrir ---------- */
  const cargarDocumento = useCallback((nuevo: Documento) => {
    despachar({ t: 'cargar', doc: nuevo }); seleccionar([]); setEditando(null); setPaginaActual(0); destino.n = null; setBusqueda(null); setVersionGuardada(-1);
    versionGuardadaRef.current = -1; miCopia.current = false; avisoCopia.current = false;
  }, []);

  const abrirArchivos = useCallback(async (lista: File[], agregar = false, clave?: string, cola: File[] = []) => {
    if (!lista.length) return;
    const nuevas: Pagina[] = []; let nombre = '';
    const protegidos: { f: File; incorrecta: boolean }[] = [];
    // Lo del documento anterior se libera solo si de verdad se reemplaza (si se cancela una contraseña, sigue abierto).
    const archivosViejos = agregar ? [] : [...todosLosArchivos().keys()], recursosViejos = agregar ? [] : [...todosLosRecursos().keys()];
    setOcupado('Abriendo…');
    try {
      for (const f of lista) {
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          let bytes: Uint8Array = new Uint8Array(await f.arrayBuffer());
          try {
            const { paginas, archivo: a } = await abrirPdf(bytes, f.name, clave);
            if (a.cifrado) {
              // pdf-lib no trabaja con PDF cifrados (también los que solo tienen restricciones de permisos):
              // se descifra al abrir con la contraseña que el usuario ya escribió (o vacía).
              try { bytes = await descifrar(bytes, clave ?? ''); a.bytes = bytes; a.cifrado = false; }
              catch { avisar(`«${f.name}» está protegido y no se pudo quitar la protección en este equipo. Puedes verlo, pero no guardarlo editado.`, 'error'); }
            }
            nuevas.push(...paginas); nombre ||= f.name;
          } catch (e) {
            if (e instanceof ErrorContrasena) { protegidos.push({ f, incorrecta: e.incorrecta }); continue; }
            throw e;
          }
        } else if (f.type.startsWith('image/')) {
          const { id, ancho, alto } = await importarImagen(f);
          const esc = Math.min(1, 595 / ancho, 842 / alto) || 1;
          nuevas.push({ id: nuevoId('p'), origen: { tipo: 'imagen', recurso: id }, ancho: Math.round(ancho * esc), alto: Math.round(alto * esc), rotPropia: 0, giro: 0 });
          nombre ||= f.name.replace(/\.[^.]+$/, '') + '.pdf';
        } else avisar(`«${f.name}» no es un PDF ni una imagen.`, 'error');
      }
      // Los PDF con contraseña se piden de uno en uno, después de abrir los demás.
      const pendientes = [...protegidos.map(p => p.f), ...cola];
      if (pendientes.length) setDialogo({ tipo: 'clave', archivo: pendientes[0], incorrecta: protegidos[0]?.f === pendientes[0] && protegidos[0].incorrecta, agregar: agregar || nuevas.length > 0, cola: pendientes.slice(1) });
      if (!nuevas.length) return;
      if (agregar && estadoRef.current.doc.paginas.length) {
        despachar({ t: 'paginas', paginas: [...estadoRef.current.doc.paginas, ...nuevas] });
        avisar(`Se añadieron ${nuevas.length} página${nuevas.length > 1 ? 's' : ''} al final.`);
      } else {
        archivosViejos.forEach(olvidarArchivo); quitarRecursos(recursosViejos);
        cargarDocumento({ ...docVacio(), nombre, paginas: nuevas });
        setHerramienta('seleccionar'); setVista('documento');
      }
    } catch (e: any) {
      console.error(e);
      avisar('No se pudo abrir el archivo. Puede estar dañado o no ser un PDF válido.', 'error');
    } finally { setOcupado(null); }
  }, [avisar, cargarDocumento, setHerramienta]);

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
      const [anchoV, altoV] = pag.giro % 180 ? [pag.alto, pag.ancho] : [pag.ancho, pag.alto]; // tal como se ve
      const esc = Math.min(1, Math.min(anchoV * 0.6, 320) / ancho, (altoV * 0.5) / alto);
      const w = ancho * esc, h = alto * esc;
      const x = donde ? donde.x - w / 2 : (pag.ancho - w) / 2, y = donde ? donde.y - h / 2 : (pag.alto - h) / (pag.giro ? 2 : 3);
      agregarObjetos([enderezar({ id: nuevoId(), tipo: 'imagen', pagina: pag.id, x, y, w, h, recurso: id } as Obj, pag.giro)]);
      setHerramienta('seleccionar');
      avisar('Imagen añadida. Arrástrala para moverla y usa las esquinas para cambiar su tamaño.');
    } catch { avisar('No se pudo leer esa imagen.', 'error'); }
  }, [agregarObjetos, avisar, doc.paginas, paginaDeTrabajo, setHerramienta]);

  const elegirImagen = useCallback(() => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = () => { const f = inp.files?.[0]; if (f) insertarImagen(f); }; inp.click();
  }, [insertarImagen]);

  /** «Deshacer» de un aviso: solo deshace si no hubo otros cambios después (si no, desharía otra cosa). */
  const deshacerSiSigue = useCallback((version: number) => () => {
    if (estadoRef.current.version === version) despachar({ t: 'deshacer' });
    else avisar('Hiciste otros cambios después; usa Deshacer (Ctrl+Z) paso a paso.', 'info');
  }, [avisar]);
  const borrarSeleccion = useCallback(() => {
    const ids = seleccion.filter(id => doc.objetos.some(o => o.id === id));
    seleccionar([]); setEditando(null);
    if (!ids.length) return;
    despachar({ t: 'borrar', ids });
    avisar(ids.length > 1 ? 'Elementos eliminados' : 'Elemento eliminado', 'ok', { texto: 'Deshacer', fn: deshacerSiSigue(estado.version + 1) });
  }, [avisar, seleccion, doc.objetos, estado.version, deshacerSiSigue]);

  const duplicarSeleccion = useCallback(() => {
    const copias = doc.objetos.filter(o => seleccion.includes(o.id)).map(o => ({ ...o, id: nuevoId(), x: o.x + 12, y: o.y + 12, deOriginal: false } as Obj));
    if (copias.length) agregarObjetos(copias);
  }, [agregarObjetos, doc.objetos, seleccion]);

  const copiar = useCallback(() => {
    const objs = doc.objetos.filter(o => seleccion.includes(o.id));
    if (objs.length) { setCopiados(objs); vecesPegado.current = 0; }
    return objs.length;
  }, [doc.objetos, seleccion]);
  const pegar = useCallback((donde?: { pagina: string; x: number; y: number }) => {
    const pag = donde ? doc.paginas.find(p => p.id === donde.pagina) : paginaDeTrabajo();
    if (!pag || !copiados.length) return;
    const x0 = Math.min(...copiados.map(o => Math.min(o.x, o.x + o.w))), y0 = Math.min(...copiados.map(o => Math.min(o.y, o.y + o.h)));
    const x1 = Math.max(...copiados.map(o => Math.max(o.x, o.x + o.w))), y1 = Math.max(...copiados.map(o => Math.max(o.y, o.y + o.h)));
    // En la misma página se desplaza un poco para que se vea la copia; en otra queda en el mismo lugar.
    const paso = copiados[0].pagina === pag.id ? ++vecesPegado.current * 12 : 0;
    const dentro = (v: number, tam: number, max: number) => Math.max(0, Math.min(v, max - tam));
    const dx = dentro(donde ? donde.x : x0 + paso, x1 - x0, pag.ancho) - x0, dy = dentro(donde ? donde.y : y0 + paso, y1 - y0, pag.alto) - y0;
    setHerramienta('seleccionar');
    agregarObjetos(copiados.map(o => ({ ...o, id: nuevoId(), pagina: pag.id, x: o.x + dx, y: o.y + dy, ...('deOriginal' in o ? { deOriginal: false } : {}) } as Obj)));
  }, [agregarObjetos, copiados, doc.paginas, paginaDeTrabajo, setHerramienta]);

  /* ---------- Guardar ---------- */
  /* Termina la edición en curso (texto, campo, nota) y devuelve el estado ya con ese cambio. */
  const terminarEdicion = useCallback(() => {
    flushSync(() => { (document.activeElement as HTMLElement)?.blur?.(); setEditando(null); aplicarRecorte(); });
    return estadoRef.current;
  }, [aplicarRecorte]);
  const generar = useCallback(async (d: Documento, paginas?: string[]) => {
    return exportarDocumento(paginas ? { ...d, paginas: d.paginas.filter(p => paginas.includes(p.id)) } : d);
  }, []);

  const guardarPdf = useCallback(async (op: { nombre?: string; paginas?: string[]; transformar?: (b: Uint8Array) => Promise<Uint8Array> } = {}) => {
    const e = terminarEdicion(); const d = e.doc;
    if (!d.paginas.length) return;
    setOcupado('Preparando el PDF…');
    try {
      let { bytes, avisos: av } = await generar(d, op.paginas);
      if (op.transformar) bytes = await op.transformar(bytes);
      const nombre = op.nombre ?? (d.nombre ? d.nombre.replace(/(\.pdf)?$/i, '-editado.pdf') : 'documento-editado.pdf');
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
      const w = window as any;
      if (w.showSaveFilePicker) {
        try {
          const h = await w.showSaveFilePicker({ suggestedName: nombre, types: [{ description: 'Documento PDF', accept: { 'application/pdf': ['.pdf'] } }] });
          const s = await h.createWritable(); await s.write(blob); await s.close();
        } catch (e: any) { if (e?.name === 'AbortError') return; descargar(blob, nombre); }
      } else descargar(blob, nombre);
      if (!op.paginas) {
        setVersionGuardada(e.version); versionGuardadaRef.current = e.version;
        if (miCopia.current) { miCopia.current = false; borrarCopia(); } // ya está en un archivo: no se deja copia en el equipo
      }
      av.forEach(a => avisar(a, 'info'));
      avisar(`Guardado: «${nombre}» (${(bytes.length / 1024 / 1024).toFixed(2)} MB)`);
    } catch (e) { console.error(e); avisar(e instanceof ErrorExportar ? e.message : 'No se pudo generar el PDF. Tus cambios siguen aquí; prueba de nuevo.', 'error'); }
    finally { setOcupado(null); }
  }, [avisar, generar, terminarEdicion]);

  const imprimir = useCallback(async () => {
    const e = terminarEdicion();
    setOcupado('Preparando para imprimir…');
    try {
      const { bytes } = await generar(e.doc);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; f.src = url;
      f.onload = () => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.open(url); } setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000); };
      document.body.append(f);
    } catch { avisar('No se pudo preparar la impresión.', 'error'); } finally { setOcupado(null); }
  }, [avisar, generar, terminarEdicion]);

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
    const n = doc.paginas.findIndex(p => p.id === b.lista[i].pagina); destino.n = n; setPaginaActual(n);
    requestAnimationFrame(() => document.querySelector('.resultado.actual')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
    return { ...b, i };
  }), [doc.paginas]);
  const cerrarBusqueda = useCallback(() => setBusqueda(null), []);

  /* ---------- Autoguardado ---------- */
  useEffect(() => { leerCopia().then(c => { if (c && c.doc.paginas.length) setCopia(c); }); }, []);
  useEffect(() => {
    if (!doc.paginas.length || estado.pasado.length === 0) return;
    const t = setTimeout(async () => {
      if (versionGuardadaRef.current === estadoRef.current.version) return;
      const avisarUnaVez = (texto: string) => { if (!avisoCopia.current) { avisoCopia.current = true; avisar(texto, 'info'); } };
      // Datos protegidos o tachados: no se dejan sin proteger en el navegador.
      const enUso = new Set(doc.paginas.flatMap(p => (p.origen.tipo === 'pdf' ? [p.origen.archivo] : [])));
      if (doc.quitar.some(q => q.que === 'todo') || [...enUso].some(id => archivo(id)?.confidencial)) {
        if (miCopia.current) { miCopia.current = false; borrarCopia(); }
        avisarUnaVez('Por seguridad, este documento no se guarda en el navegador mientras trabajas. Guarda el PDF antes de cerrar.');
        return;
      }
      const archivos = [...todosLosArchivos().values()].map(a => ({ id: a.id, nombre: a.nombre, bytes: a.bytes }));
      const recursos = [...todosLosRecursos().entries()].map(([id, r]) => ({ id, bytes: r.bytes, mime: r.mime, ancho: r.ancho, alto: r.alto }));
      miCopia.current = true;
      if (!(await guardarCopia({ doc, archivos, recursos, fecha: Date.now() }))) avisarUnaVez('El navegador no tiene espacio para la copia automática. Guarda el PDF con frecuencia.');
    }, 1500);
    return () => clearTimeout(t);
  }, [avisar, doc, estado.pasado.length]);
  const recuperar = useCallback(async () => {
    const c = copiaPendiente; if (!c) return; setCopia(null); setOcupado('Recuperando…');
    try {
      cerrarArchivos(); limpiarRecursos();
      c.recursos.forEach(r => { guardarRecurso(r.bytes, r.mime, r.id); const x = recurso(r.id)!; x.ancho = r.ancho; x.alto = r.alto; });
      for (const a of c.archivos) await abrirPdf(a.bytes, a.nombre, undefined, a.id);
      cargarDocumento(c.doc); miCopia.current = true; despachar({ t: 'agregar', objs: [] }); // marca como modificado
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
    paginaActual, setPaginaActual, irAPagina, vista, setVista, estiloNuevo, setEstiloNuevo, tinta, setTinta, colorMarca, setColorMarca, imitarCercano, setImitarCercano, cuentagotas, setCuentagotas, sello, setSello,
    relleno, setRelleno, copiar, pegar, hayCopiados: copiados.length > 0, menu, setMenu, recorte, setRecorte, empezarRecorte, aplicarRecorte,
    avisos, avisar, cerrarAviso, dialogo, setDialogo, ocupado, setOcupado, guardado, busqueda, buscar, siguienteResultado, cerrarBusqueda,
    copiaPendiente, recuperar, descartarCopia, abrirArchivos: (l, a) => abrirArchivos(l, a), abrirConClave: (f, c, a, cola) => abrirArchivos([f], a, c, cola), elegirArchivos, nuevoEnBlanco, insertarImagen, elegirImagen,
    agregarObjetos, borrarSeleccion, duplicarSeleccion, guardarPdf, imprimir, paginaDeTrabajo
  }), [estado, doc, herramienta, setHerramienta, seleccion, editando, zoom, setZoom, paginaActual, irAPagina, vista, estiloNuevo, tinta, colorMarca, imitarCercano, setImitarCercano, cuentagotas, sello, relleno, setRelleno, copiar, pegar, copiados, menu, recorte, setRecorte, empezarRecorte, aplicarRecorte, avisos, avisar, cerrarAviso, dialogo, ocupado, guardado, busqueda, buscar, siguienteResultado, cerrarBusqueda, copiaPendiente, recuperar, descartarCopia, abrirArchivos, elegirArchivos, nuevoEnBlanco, insertarImagen, elegirImagen, agregarObjetos, borrarSeleccion, duplicarSeleccion, guardarPdf, imprimir, paginaDeTrabajo]);

  const valorRef = useRef(valor); valorRef.current = valor;
  const vivo = useMemo(() => new Proxy({} as Ctx, { get: (_, k) => valorRef.current[k as keyof Ctx] }), []);

  return <C.Provider value={valor}><V.Provider value={vivo}>{children}</V.Provider></C.Provider>;
}

function descargar(blob: Blob, nombre: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export { archivo };
