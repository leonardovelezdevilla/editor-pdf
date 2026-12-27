/* Contexto del editor: estado del documento, estado de la interfaz y acciones. */
import { flushSync } from 'react-dom';
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { reductor, estadoInicial, docVacio, soloAbierto, type Accion, type Estado } from '../core/estado';
import { conPaginas, ESTILO_TEXTO, nuevoId, type Corte, type Documento, type EstiloTexto, type Herramienta, type Obj, type Pagina, type Rect } from '../core/tipos';
import { abrirPdf, archivo, buscarEnPagina, ErrorContrasena, normalizar, olvidarArchivo, tieneFirmaDigital, paginaPdf, todosLosArchivos } from '../core/pdf';
import { ErrorImagen, guardarRecurso, importarImagen, quitarRecursos, recurso, todosLosRecursos } from '../core/recursos';
import { ErrorExportar, exportarDocumento } from '../core/exportar';
import { guardarCopia, leerCopia, listarCopias, borrarCopia, copiaOcupada, ocuparCopia, enUso, sinCopia, type ResumenCopia } from '../core/autoguardado';
import { descifrar, iniciarMotor } from '../core/motor';
import { altoTexto, trozosDeTexto } from './texto';
import { cargarFuente } from '../core/fuentes';
import { EN_CLAUDE, ErrorGuardar, guardarAjuste, guardarArchivo, leerAjuste, nombreEditado } from '../core/entorno';
import { ENTERA, enderezar, recortada, AVISO_ZONA, bajoZona, zoomDePantalla } from '../core/geometria';
import { RELLENO_INICIAL, type Relleno } from '../core/relleno';

/** dura: milisegundos en pantalla (0 = hasta que se cierre). */
export interface Aviso { id: number; dura: number; texto: string; tipo?: 'ok' | 'error' | 'info'; accion?: { texto: string; fn: () => void } }
export type Dialogo = null | { tipo: 'firma' } | { tipo: 'clave'; archivo: File; incorrecta: boolean; agregar: boolean; cola: File[] } | { tipo: 'proteger' } | { tipo: 'marca' } | { tipo: 'numerar' } | { tipo: 'ayuda' } | { tipo: 'herramientas' } | { tipo: 'abrir'; archivos: File[] } | { tipo: 'soltar'; archivos: File[] } | { tipo: 'comprimir' } | { tipo: 'fijar' } | { tipo: 'reemplazar' } | { tipo: 'dividir' } | { tipo: 'ocr' } | { tipo: 'excel' };

export interface Resultados { q: string; /** rects: una frase puede ocupar varias líneas. */
  lista: { pagina: string; rects: Rect[] }[]; i: number }

/** Menú contextual: posición en la ventana y punto de la página. */
export interface Menu { cx: number; cy: number; donde: { pagina: string; x: number; y: number } }

interface OpGuardar { nombre?: string; paginas?: string[]; copia?: boolean; transformar?: (b: Uint8Array) => Promise<Uint8Array> }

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
  /** Se entregó como descarga: el navegador no dice si terminó. */
  descargado: boolean;
  busqueda: Resultados | null; buscar: (q: string) => Promise<void>; siguienteResultado: (paso: number) => void; cerrarBusqueda: () => void;
  /** Trabajos sin guardar de otras veces. */
  copias: ResumenCopia[]; recuperar: (id: string) => void; descartarCopia: (id: string) => void; cerrarDocumento: (sinPreguntar?: boolean) => void; olvidarCopiados: () => void;
  /** Si hay cambios sin guardar, pregunta antes de reemplazar el documento (salvo con sinPreguntar). */
  abrirArchivos: (archivos: File[], agregar?: boolean, sinPreguntar?: boolean) => Promise<void>;
  /** Archivos soltados sobre la ventana: con un documento abierto, pregunta si añadirlos o abrirlos en su lugar. */
  recibir: (archivos: File[]) => void;
  /** Aviso con «Deshacer» para la acción que se acaba de despachar. */
  avisarDeshacer: (texto: string) => void;
  abrirConClave: (f: File, clave: string, agregar: boolean, cola: File[]) => Promise<void>;
  elegirArchivos: (agregar?: boolean) => void;
  nuevoEnBlanco: () => void;
  insertarImagen: (f: File, donde?: { pagina: string; x: number; y: number }) => Promise<void>;
  elegirImagen: () => void;
  agregarObjetos: (objs: Obj[]) => void;
  pegarLargo: (texto: string, pagina: string, margen: number) => void;
  borrarSeleccion: () => void;
  duplicarSeleccion: () => void;
  /** copia: variante que no sustituye al documento editable (no cuenta como guardado). Devuelve si se guardó. */
  guardarPdf: (opciones?: OpGuardar) => Promise<boolean>;
  terminarEdicion: () => Estado;
  imprimir: () => Promise<void>;
  paginaDeTrabajo: () => Pagina | undefined;
}

/** Tamaño de archivo para personas: KB hasta 1 MB. */
export const pesoLegible = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString('es', { maximumFractionDigits: 1 })} MB`);

const C = createContext<Ctx>(null!);
export const useEditor = () => useContext(C);
/** El mismo editor, pero sin volver a pintar con cada cambio: siempre lee lo más reciente.
    Las páginas y miniaturas reciben por propiedades lo que muestran y usan esto para actuar. */
const V = createContext<Ctx>(null!);
export const useEditorVivo = () => useContext(V);

const suave = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** Página pedida con irAPagina: mientras llega (y hasta que el usuario se desplace a mano) es la actual. */
export const destino: { n: number | null } = { n: null };

/** Punto de la página que debe quedar quieto al cambiar el zoom: lo fija setZoom y lo aplica el lienzo. */
export const ancla: { x: number | null; y: number | null; pagina: number; fx: number; fy: number; cx: number; cy: number; puesta: boolean } = { x: null, y: null, pagina: 0, fx: 0, fy: 0, cx: 0, cy: 0, puesta: false };
function fijarAncla() {
  const l = document.querySelector('.lienzo'); if (!l) return; const r = l.getBoundingClientRect();
  const cx = ancla.x ?? r.left + r.width / 2, cy = ancla.y ?? r.top + r.height / 2; ancla.x = ancla.y = null;
  let mejor: Element | null = null, d = Infinity;
  l.querySelectorAll('.pagina-marco').forEach(m => { const q = m.getBoundingClientRect(), k = Math.max(q.top - cy, 0, cy - q.bottom); if (k < d) { d = k; mejor = m; } });
  if (!mejor) return; const q = (mejor as HTMLElement).getBoundingClientRect();
  Object.assign(ancla, { pagina: +(mejor as HTMLElement).dataset.indice!, fx: (cx - q.left) / q.width, fy: (cy - q.top) / q.height, cx, cy, puesta: true });
}

export function EditorProvider({ children }: { children: ReactNode }) {
  const [estado, aplicar] = useReducer(reductor, undefined, estadoInicial);
  // Estado más reciente para acciones asíncronas (guardar, imprimir, deshacer desde un aviso).
  const estadoRef = useRef(estado); estadoRef.current = estado;
  const deshizo = useRef(false), docAntes = useRef(estado.doc);
  const avisarZona = useRef(() => {});
  const despachar = useCallback((a: Accion) => {
    // Un texto con una parte marcada como sensible no se mueve ni se cambia: el dato saldría de la zona.
    const ids = a.t === 'mover' ? a.a.map(m => m.id) : a.t === 'cambiar' && !a.ajuste ? [a.id] : [], d = estadoRef.current.base ?? estadoRef.current.doc;
    if (ids.some(id => { const o = d.objetos.find(x => x.id === id); return o && bajoZona(o, d.quitar); })) { avisarZona.current(); return; }
    if (a.t === 'deshacer' || a.t === 'rehacer') deshizo.current = true; aplicar(a); }, []);
  const doc = estado.doc;
  const [herramienta, setHerramientaS] = useState<Herramienta>('seleccionar');
  const [seleccion, seleccionar] = useState<string[]>([]);
  const [editando, ponerEditando] = useState<string | null>(null);
  const protegido = useRef<(id: string) => boolean>(() => false);
  const setEditando = useCallback((id: string | null) => { if (!id || !protegido.current(id)) ponerEditando(id); }, []);
  const [zoom, setZoomS] = useState(1);
  const [paginaActual, setPaginaActual] = useState(0);
  const [vista, setVistaS] = useState<'documento' | 'paginas'>('documento');
  const [estiloNuevo, setEstiloNuevo] = useState<EstiloTexto>(ESTILO_TEXTO);
  const [tinta, setTinta] = useState({ color: '#c62828', grosor: 2 });
  const [colorMarca, setColorMarca] = useState('#ffd400');
  const [imitarCercano, setImitarCercanoE] = useState(() => leerAjuste('imitar') !== 'no');
  const setImitarCercano = useCallback((v: boolean) => { guardarAjuste('imitar', v ? 'si' : 'no'); setImitarCercanoE(v); }, []);
  const [cuentagotas, setCuentagotas] = useState<string | null>(null);
  const [sello, setSello] = useState<{ recurso: string; w: number; h: number } | null>(null);
  const [relleno, setRellenoS] = useState<Relleno>(() => { try { return { ...RELLENO_INICIAL, ...JSON.parse(leerAjuste('relleno') || '{}') }; } catch { return RELLENO_INICIAL; } });
  const setRelleno = useCallback((r: Relleno) => { setRellenoS(r); guardarAjuste('relleno', JSON.stringify(r)); }, []);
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
  const [copias, setCopias] = useState<ResumenCopia[]>([]);
  // Documento tal como está en el último archivo guardado o abierto (null: nunca se guardó así).
  const [docGuardado, setDocGuardadoS] = useState<Documento | null>(null);
  const docGuardadoRef = useRef<Documento | null>(null);
  const [docDescargado, setDocDescargado] = useState<Documento | null>(null);
  const setDocGuardado = useCallback((d: Documento | null) => { docGuardadoRef.current = d; setDocGuardadoS(d); }, []);
  const sinGuardar = useCallback(() => { const d = estadoRef.current.doc; return d.paginas.length > 0 && d !== docGuardadoRef.current; }, []);
  // Abrir un texto del PDF para editarlo no es un cambio hasta que se escribe algo.
  const [escribio, setEscribio] = useState(false);
  useEffect(() => { setEscribio(false); if (!editando) return; const f = (e: Event) => { if ((e.target as HTMLElement).closest?.('.texto-editable')) setEscribio(true); }; document.addEventListener('input', f); return () => document.removeEventListener('input', f); }, [editando]);
  const guardado = !doc.paginas.length || doc === docGuardado || (!!editando && !escribio && estado.base !== null && estado.base === docGuardado && soloAbierto(estado.base, doc, editando));
  const idCopia = useRef(''), soltarCopia = useRef<() => void>(() => {});
  const miCopia = useRef(false);    // la copia del navegador es de este documento
  const avisoCopia = useRef(false); // ya se explicó por qué no hay copia
  const enDescarga = useRef(false); // se descargó, sin saber si terminó: la copia se conserva aunque se cierre el documento
  const avisoN = useRef(0);

  const avisar = useCallback((texto: string, tipo: Aviso['tipo'] = 'ok', accion?: Aviso['accion']) => {
    const id = ++avisoN.current, dura = Math.max(tipo === 'error' ? 9000 : accion ? 8000 : 6000, texto.length * 80);
    setAvisos(a => [...a.filter(x => x.texto !== texto).slice(-3), { id, texto, tipo, accion, dura }]);
  }, []);
  const cerrarAviso = useCallback((id: number) => setAvisos(a => a.filter(x => x.id !== id)), []);

  useEffect(() => setAvisos(a => (a.some(x => x.texto.startsWith('Haz clic en')) ? a.filter(x => !x.texto.startsWith('Haz clic en')) : a)), [estado.doc.objetos, editando]); // la indicación ya se cumplió
  const setHerramienta = useCallback((h: Herramienta) => {
    setHerramientaS(h); setEditando(null); setCuentagotas(null); if (h !== 'firma') setSello(null);
    if (h !== 'seleccionar' && h !== 'editar') seleccionar([]);
    if (h === 'editar') iniciarMotor();
  }, []);
  const zoomLibre = useRef(false); // la persona eligió el zoom: ya no se ajusta solo
  const setZoom = useCallback((z: number | ((z: number) => number)) => { zoomLibre.current = true; fijarAncla(); setZoomS(v => Math.min(4, Math.max(0.25, Math.round((typeof z === 'function' ? z(v) : z) * 100) / 100))); }, []);
  useEffect(() => { // girar el teléfono o achicar la ventana vuelve a ajustar la página, si no se eligió otro zoom
    let antes = innerWidth;
    const f = () => { const w = innerWidth, ps = estadoRef.current.doc.paginas; if (w === antes || (w >= 760 && antes >= 760)) return; antes = w; if (!zoomLibre.current && ps.length) setZoomS(zoomDePantalla(ps, w)); };
    window.addEventListener('resize', f); return () => window.removeEventListener('resize', f);
  }, []);
  avisarZona.current = () => avisar(AVISO_ZONA, 'info');
  const tapados = (objs: Obj[]) => { if (!objs.some(o => bajoZona(o, estadoRef.current.doc.quitar))) return false; avisar(AVISO_ZONA, 'info'); return true; };
  const tapadosRef = useRef(tapados); tapadosRef.current = tapados;
  protegido.current = id => { const o = estado.doc.objetos.find(x => x.id === id); if (!o || !bajoZona(o, estado.doc.quitar)) return false; avisar(AVISO_ZONA, 'info'); return true; };
  const irAPagina = useCallback((n: number) => {
    destino.n = n; setPaginaActual(n); setVista('documento');
    requestAnimationFrame(() => document.querySelector(`[data-indice="${n}"]`)?.scrollIntoView({ block: 'start', behavior: suave() }));
  }, []);
  // Deshacer o rehacer algo de una página que no se ve: se va hasta ella, para que el cambio se note.
  useEffect(() => {
    const a = docAntes.current; docAntes.current = doc; if (!deshizo.current) return; deshizo.current = false;
    if (a === doc || vista !== 'documento' || !a.paginas.length || !doc.paginas.length) return;
    const ids = new Set<string>(), dif = <T extends { pagina: string }>(x: T[], y: T[]) => { const sx = new Set(x), sy = new Set(y); x.forEach(o => sy.has(o) || ids.add(o.pagina)); y.forEach(o => sx.has(o) || ids.add(o.pagina)); };
    dif(a.objetos, doc.objetos); dif(a.quitar, doc.quitar);
    const ns = doc.paginas.flatMap((p, i) => (ids.has(p.id) ? [i] : [])), l = document.querySelector('.lienzo')?.getBoundingClientRect(); if (!ns.length || !l) return;
    const seVe = (n: number) => { const r = document.querySelector(`.lienzo [data-indice="${n}"]`)?.getBoundingClientRect(); return !!r && r.bottom > l.top + 20 && r.top < l.bottom - 20; };
    if (ns.some(seVe)) return; irAPagina(ns[0]); avisar(`El cambio está en la página ${ns[0] + 1}.`, 'info');
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const paginaDeTrabajo = useCallback(() => doc.paginas[Math.min(paginaActual, doc.paginas.length - 1)], [doc.paginas, paginaActual]);

  const setVista = useCallback((v: 'documento' | 'paginas') => { setVistaS(v); if (v === 'paginas') { seleccionar([]); setEditando(null); } }, []);
  // La selección nunca apunta a objetos que ya no existen (deshacer, borrar páginas…).
  useEffect(() => {
    seleccionar(s => { const n = s.filter(id => estado.doc.objetos.some(o => o.id === id)); return n.length === s.length ? s : n; });
  }, [estado.doc.objetos]);

  /* ---------- Abrir ---------- */
  const cargarDocumento = useCallback((nuevo: Documento, op: { guardado?: boolean; copia?: string } = {}) => {
    // Al reemplazar un documento su copia automática ya no hace falta: se guardó, o se eligió no guardarlo.
    if (miCopia.current && idCopia.current !== op.copia && !enDescarga.current) borrarCopia(idCopia.current);
    soltarCopia.current(); idCopia.current = op.copia ?? nuevoId('c'); soltarCopia.current = ocuparCopia(idCopia.current);
    miCopia.current = !!op.copia; avisoCopia.current = enDescarga.current = false;
    despachar({ t: 'cargar', doc: nuevo }); setDocGuardado(op.guardado ? nuevo : null);
    zoomLibre.current = false; if (innerWidth < 760 && nuevo.paginas[0]) setZoomS(zoomDePantalla(nuevo.paginas, innerWidth)); // en el teléfono, la página entra a lo ancho
    seleccionar([]); setEditando(null); setPaginaActual(0); destino.n = null; setBusqueda(null);
  }, [setDocGuardado]);
  const selloRef = useRef(sello); selloRef.current = sello;
  const copiadosRef = useRef(copiados); copiadosRef.current = copiados;
  /** Libera lo del documento anterior, salvo lo que se copió para pegarlo en el siguiente. */
  const liberar = useCallback((archivosViejos: string[], recursosViejos: string[]) => {
    const usados = new Set([...copiadosRef.current.flatMap(o => (o.tipo === 'imagen' ? [o.recurso] : [])), selloRef.current?.recurso]);
    archivosViejos.forEach(olvidarArchivo); quitarRecursos(recursosViejos.filter(r => !usados.has(r)));
  }, []);

  const terminarRef = useRef<() => unknown>(() => {});
  const abrirArchivos = useCallback(async (lista: File[], agregar = false, sinPreguntar = false, clave?: string, cola: File[] = []) => {
    if (!lista.length) return;
    if (estadoRef.current.doc.paginas.length) terminarRef.current(); // lo que se estaba escribiendo también cuenta
    if (!agregar && !sinPreguntar && sinGuardar()) { setDialogo({ tipo: 'abrir', archivos: lista }); return; }
    const nuevas: Pagina[] = []; let nombre = '', unPdf = false, conCampos = false;
    const protegidos: { f: File; incorrecta: boolean }[] = [], malos: string[] = [];
    const archivosViejos = agregar ? [] : [...todosLosArchivos().keys()], recursosViejos = agregar ? [] : [...todosLosRecursos().keys()];
    setOcupado('Abriendo…');
    try {
      for (const f of lista) {
        try { // un archivo malo no impide abrir los demás
          if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
            let bytes: Uint8Array = new Uint8Array(await f.arrayBuffer()), reparado = false;
            const firmado = tieneFirmaDigital(bytes);
            let res;
            try { res = await abrirPdf(bytes, f.name, clave); }
            catch (e) {
              if (e instanceof ErrorContrasena || !bytes.length) throw e;
              bytes = await descifrar(bytes, ''); res = await abrirPdf(bytes, f.name); reparado = true; // el motor reconstruye muchos PDF dañados
            }
            const { paginas, archivo: a } = res;
            if (a.cifrado) {
              // pdf-lib no trabaja con PDF cifrados (también los que solo tienen restricciones de permisos):
              // se descifra al abrir con la contraseña que el usuario ya escribió (o vacía).
              try { bytes = await descifrar(bytes, clave ?? ''); a.bytes = bytes; a.cifrado = false; }
              catch { avisar(`«${f.name}» está protegido y no se pudo quitar la protección en este equipo. Puedes verlo, pero no guardarlo editado.`, 'error'); }
            }
            if (reparado) avisar(`«${f.name}» estaba dañado y se reparó al abrirlo. Revisa que no falte nada.`, 'info');
            if (firmado) avisar(`«${f.name}» tiene una firma digital. Si lo cambias y lo guardas, esa firma dejará de ser válida.`, 'info');
            conCampos ||= a.tieneFormulario; unPdf = !nuevas.length && lista.length === 1 && !cola.length;
            nuevas.push(...paginas); nombre ||= f.name;
          } else if (f.type.startsWith('image/') || /\.(hei[cf]|jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name)) {
            const { id, ancho, alto } = await importarImagen(f);
            const esc = Math.min(1, 595 / ancho, 842 / alto) || 1;
            nuevas.push({ id: nuevoId('p'), origen: { tipo: 'imagen', recurso: id }, ancho: Math.round(ancho * esc), alto: Math.round(alto * esc), rotPropia: 0, giro: 0 });
            nombre ||= f.name.replace(/\.[^.]+$/, '') + '.pdf';
          } else avisar(`«${f.name}» no es un PDF ni una imagen.`, 'error');
        } catch (e) {
          if (e instanceof ErrorContrasena) { protegidos.push({ f, incorrecta: e.incorrecta }); continue; }
          console.warn(e); if (e instanceof ErrorImagen) avisar(e.message, 'error'); else malos.push(`«${f.name}»`);
        }
      }
      if (malos.length) avisar(`No se pudo abrir ${malos.join(', ')}. Puede estar dañado o no ser un PDF válido.`, 'error');
      // Los PDF con contraseña se piden de uno en uno, después de abrir los demás.
      const pendientes = [...protegidos.map(p => p.f), ...cola];
      if (pendientes.length) setDialogo({ tipo: 'clave', archivo: pendientes[0], incorrecta: protegidos[0]?.f === pendientes[0] && protegidos[0].incorrecta, agregar: agregar || nuevas.length > 0, cola: pendientes.slice(1) });
      if (!nuevas.length) return;
      if (agregar && estadoRef.current.doc.paginas.length) {
        const n = estadoRef.current.doc.paginas.length;
        despachar({ t: 'paginas', paginas: [...estadoRef.current.doc.paginas, ...nuevas] });
        avisar(nuevas.length > 1 ? `Se añadieron ${nuevas.length} páginas al final.` : 'Se añadió 1 página al final.', 'ok', { texto: 'Ver', fn: () => irAPagina(n) });
      } else {
        liberar(archivosViejos, recursosViejos);
        // Un PDF recién abierto ya está en un archivo; lo armado con varios archivos o con fotos, todavía no.
        cargarDocumento({ ...docVacio(), nombre, paginas: nuevas }, { guardado: unPdf });
        setHerramienta('seleccionar'); setVista('documento');
        if (conCampos) avisar('Este PDF tiene campos para rellenar: haz clic en ellos y escribe.', 'info');
      }
    } finally { setOcupado(null); }
  }, [avisar, cargarDocumento, irAPagina, liberar, setHerramienta, setVista, sinGuardar]);

  const elegirArchivos = useCallback((agregar = false) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = 'application/pdf,.pdf,image/*';
    inp.onchange = () => abrirArchivos([...(inp.files ?? [])], agregar); inp.click();
  }, [abrirArchivos]);

  const nuevoEnBlanco = useCallback(() => {
    cargarDocumento({ ...docVacio(), nombre: 'documento.pdf', paginas: [{ id: nuevoId('p'), origen: { tipo: 'blanca' }, ancho: 595.28, alto: 841.89, rotPropia: 0, giro: 0 }] }, { guardado: true });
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
    } catch (e) { avisar(e instanceof ErrorImagen ? e.message : 'No se pudo leer esa imagen.', 'error'); }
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
  const avisarDeshacer = useCallback((texto: string) => avisar(texto, 'ok', { texto: 'Deshacer', fn: deshacerSiSigue(estadoRef.current.version + 1) }), [avisar, deshacerSiSigue]);
  /** Un texto que no cabe en una página se reparte en páginas nuevas, detrás de la actual (o desde ella, si está en blanco). */
  const pegarLargo = useCallback((texto: string, pagina: string, margen: number) => {
    const d = estadoRef.current.doc, i = d.paginas.findIndex(p => p.id === pagina), p = d.paginas[i]; if (!p) return;
    const [ancho, alto] = p.giro % 180 ? [p.alto, p.ancho] : [p.ancho, p.alto], w = ancho - margen * 2, estilo = estiloNuevo;
    const trozos = trozosDeTexto(texto, estilo, w, alto - margen * 2), vacia = p.origen.tipo === 'blanca' && !p.giro && !d.objetos.some(o => o.pagina === p.id);
    const ps: Pagina[] = trozos.map((_, k) => (vacia && !k ? p : { id: nuevoId('p'), origen: { tipo: 'blanca' }, ancho, alto, rotPropia: 0, giro: 0 }));
    const objs: Obj[] = trozos.map((t, k) => ({ id: nuevoId(), tipo: 'texto', pagina: ps[k].id, x: margen, y: margen, w, h: altoTexto({ texto: t, estilo, w }), texto: t, estilo }));
    despachar({ t: 'documento', doc: { ...d, paginas: [...d.paginas.slice(0, vacia ? i : i + 1), ...ps, ...d.paginas.slice(i + 1)], objetos: [...d.objetos, ...objs] } });
    setHerramienta('seleccionar'); seleccionar([]); setTimeout(() => irAPagina(vacia ? i : i + 1), 50);
    const n = trozos.length; avisarDeshacer(vacia ? `El texto es largo: ocupa ${n} páginas, desde esta.` : `El texto es largo: se puso en ${n} páginas nuevas después de la página ${i + 1}.`);
  }, [avisarDeshacer, estiloNuevo, irAPagina, setHerramienta]);
  const borrarSeleccion = useCallback(() => {
    const ids = seleccion.filter(id => doc.objetos.some(o => o.id === id));
    seleccionar([]); setEditando(null);
    if (!ids.length) return;
    despachar({ t: 'borrar', ids });
    avisarDeshacer(ids.length > 1 ? 'Elementos eliminados' : 'Elemento eliminado');
    document.querySelector<HTMLElement>('.lienzo')?.focus({ preventScroll: true }); // el botón que tenía el foco desaparece
  }, [avisarDeshacer, seleccion, doc.objetos]);

  const duplicarSeleccion = useCallback(() => {
    if (tapadosRef.current(doc.objetos.filter(o => seleccion.includes(o.id)))) return;
    const copias = doc.objetos.filter(o => seleccion.includes(o.id)).map(o => ({ ...o, id: nuevoId(), x: o.x + 12, y: o.y + 12, deOriginal: false } as Obj));
    if (copias.length) agregarObjetos(copias);
  }, [agregarObjetos, doc.objetos, seleccion]);

  const copiar = useCallback(() => {
    const objs = doc.objetos.filter(o => seleccion.includes(o.id)); if (tapadosRef.current(objs)) return 0;
    if (objs.length) { setCopiados(objs); vecesPegado.current = 0; }
    return objs.length;
  }, [doc.objetos, seleccion]);
  const olvidarCopiados = useCallback(() => setCopiados(c => (c.length ? [] : c)), []);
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
  terminarRef.current = terminarEdicion;
  const generar = useCallback(async (d: Documento, paginas?: string[]) => {
    return exportarDocumento(paginas ? conPaginas(d, d.paginas.filter(p => paginas.includes(p.id))) : d);
  }, []);

  /* Copia del trabajo en el navegador. Datos protegidos o tachados: no se dejan sin proteger. Devuelve por qué no se pudo, si no se pudo. */
  const copiarAhora = useCallback(async (d: Documento, descargado = false): Promise<'protegido' | 'sin espacio' | null> => {
    if (sinCopia(d, id => !!archivo(id)?.confidencial)) {
      if (miCopia.current) { miCopia.current = false; borrarCopia(idCopia.current); }
      return 'protegido';
    }
    const usa = enUso(d);
    const archivos = [...todosLosArchivos().values()].filter(a => usa.has(a.id)).map(a => ({ id: a.id, nombre: a.nombre, bytes: a.bytes }));
    const recursos = [...todosLosRecursos().entries()].filter(([id]) => usa.has(id)).map(([id, r]) => ({ id, bytes: r.bytes, mime: r.mime, ancho: r.ancho, alto: r.alto }));
    miCopia.current = true; enDescarga.current = descargado;
    return (await guardarCopia(idCopia.current, { doc: d, archivos, recursos, fecha: Date.now(), descargado })) ? null : 'sin espacio';
  }, []);

  const guardando = useRef(false), ultimoGuardado = useRef(0);
  const guardarPdf = useCallback(async (op: OpGuardar = {}): Promise<boolean> => {
    if (guardando.current) return false;
    const e = terminarEdicion(); const d = e.doc;
    if (!d.paginas.length) return false;
    if (!op.copia && !op.paginas && d === docGuardadoRef.current && Date.now() - ultimoGuardado.current < 700) return false; // doble clic o Ctrl+S repetido
    guardando.current = true;
    setOcupado('Preparando el PDF…');
    try {
      let { bytes, avisos: av } = await generar(d, op.paginas);
      if (op.transformar) bytes = await op.transformar(bytes);
      const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' }), r = await guardarArchivo(blob, op.nombre ?? nombreEditado(d.nombre));
      if (!r) { avisar('No se guardó: cancelaste antes de terminar. Tus cambios siguen aquí.', 'info'); return false; }
      ultimoGuardado.current = Date.now();
      const olvidar = () => { if (miCopia.current) { miCopia.current = enDescarga.current = false; borrarCopia(idCopia.current); } };
      const entero = !op.paginas && !op.copia; let conCopia = false;
      if (entero) {
        setDocGuardado(d); setDocDescargado(r.descarga ? d : null);
        if (r.descarga && !op.transformar) conCopia = (await copiarAhora(d, true)) === null; else olvidar(); // ya está en un archivo (o se protegió con contraseña): no se deja copia en el equipo
      }
      av.forEach(a => avisar(a, 'info'));
      const que = `«${r.nombre}» (${pesoLegible(bytes.length)})`, id = idCopia.current;
      if (!r.descarga) avisar(`Guardado: ${que}`);
      else if (conCopia) avisar(`Descarga iniciada: ${que}. Por si la cancelaste, queda una copia en este navegador hasta mañana.`, 'ok', { texto: 'Borrar la copia', fn: () => { if (idCopia.current !== id) borrarCopia(id); else if (enDescarga.current) olvidar(); } });
      else avisar(`Descarga iniciada: ${que}.${entero ? ' Comprueba que terminó antes de cerrar.' : ''}`);
      return true;
    } catch (e) { console.error(e); avisar(e instanceof ErrorExportar || e instanceof ErrorGuardar ? e.message : 'No se pudo generar el PDF. Tus cambios siguen aquí; prueba de nuevo.', 'error'); return false; }
    finally { guardando.current = false; setOcupado(null); }
  }, [avisar, copiarAhora, generar, setDocGuardado, terminarEdicion]);

  const imprimir = useCallback(async () => {
    if (EN_CLAUDE) { avisar('Claude no deja imprimir desde aquí. Guarda el PDF, ábrelo e imprime desde allí.', 'info'); return; }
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
  const buscar = useCallback(async (q: string, callado = false) => {
    if (!q.trim()) { setBusqueda(null); return; }
    const lista: Resultados['lista'] = [];
    const enZona = (r: Rect, p: Pagina) => doc.quitar.some(z => z.pagina === p.id && z.que !== 'imagen' && r.x + r.w / 2 > z.x && r.x + r.w / 2 < z.x + z.w && r.y + r.h / 2 > z.y - 2 && r.y + r.h / 2 < z.y + z.h + 2);
    const nq = normalizar(q.trim()).replace(/\s+/g, ' ');
    for (const p of doc.paginas) {
      if (p.origen.tipo === 'pdf') try {
        const res = await buscarEnPagina(await paginaPdf(p.origen.archivo, p.origen.indice), q);
        res.filter(rs => !rs.every(r => enZona(r, p))).forEach(rects => lista.push({ pagina: p.id, rects })); // lo ya editado o borrado no cuenta
      } catch { /* una página ilegible no detiene la búsqueda */ }
      for (const o of doc.objetos) if (o.pagina === p.id && 'texto' in o && normalizar(o.texto).replace(/\s+/g, ' ').includes(nq)) lista.push({ pagina: p.id, rects: [o] });
    }
    if (callado) { setBusqueda(b => (b?.q === q ? { q, lista, i: Math.min(b.i, Math.max(0, lista.length - 1)) } : b)); return; }
    setBusqueda({ q, lista, i: 0 });
    if (lista.length) {
      irAPagina(doc.paginas.findIndex(p => p.id === lista[0].pagina));
      setTimeout(() => document.querySelector('.resultado.actual')?.scrollIntoView({ block: 'center', behavior: suave() }), 60); // puede estar al pie de la página
    } else avisar(`No se encontró «${q}».`, 'info');
  }, [avisar, doc.objetos, doc.paginas, doc.quitar, irAPagina]);
  const buscarRef = useRef(buscar); buscarRef.current = buscar;
  useEffect(() => { // lo editado cambia los resultados: se buscan otra vez, sin mover la página
    if (!busqueda) return; const t = setTimeout(() => buscarRef.current(busqueda.q, true), 350); return () => clearTimeout(t);
  }, [doc.objetos, doc.quitar, doc.paginas]); // eslint-disable-line react-hooks/exhaustive-deps
  // Los resultados de páginas que ya no están se quitan de la lista.
  useEffect(() => setBusqueda(b => {
    if (!b) return b; const vivas = new Set(doc.paginas.map(p => p.id)), lista = b.lista.filter(x => vivas.has(x.pagina));
    return lista.length === b.lista.length ? b : { ...b, lista, i: Math.min(b.i, Math.max(0, lista.length - 1)) };
  }), [doc.paginas]);
  const siguienteResultado = useCallback((paso: number) => setBusqueda(b => {
    if (!b || !b.lista.length) return b;
    const i = (b.i + paso + b.lista.length) % b.lista.length;
    const n = doc.paginas.findIndex(p => p.id === b.lista[i].pagina); destino.n = n; setPaginaActual(n);
    requestAnimationFrame(() => document.querySelector('.resultado.actual')?.scrollIntoView({ block: 'center', behavior: suave() }));
    return { ...b, i };
  }), [doc.paginas]);
  const cerrarBusqueda = useCallback(() => setBusqueda(null), []);

  /* ---------- Autoguardado ---------- */
  const hayDoc = doc.paginas.length > 0;
  useEffect(() => { // la lista se refresca al volver a la pestaña: otra pudo abrir o borrar un trabajo
    if (hayDoc) return; const f = () => { listarCopias().then(setCopias); }; f();
    window.addEventListener('focus', f); document.addEventListener('visibilitychange', f); return () => { window.removeEventListener('focus', f); document.removeEventListener('visibilitychange', f); };
  }, [hayDoc]);
  const ocupadaEnOtra = useCallback(async (id: string) => {
    if (!(await copiaOcupada(id))) return false;
    avisar('Ese trabajo está abierto en otra pestaña. Sigue allí, o ciérrala para recuperarlo aquí.', 'info'); listarCopias().then(setCopias); return true;
  }, [avisar]);
  useEffect(() => {
    if (guardado) return;
    const t = setTimeout(async () => {
      if (!sinGuardar()) return;
      const avisarUnaVez = (texto: string) => { if (!avisoCopia.current) { avisoCopia.current = true; avisar(texto, 'info'); } };
      const no = await copiarAhora(doc);
      if (no === 'protegido') avisarUnaVez('Por seguridad, este documento no se guarda en el navegador mientras trabajas. Guarda el PDF antes de cerrar.');
      if (no === 'sin espacio') avisarUnaVez('El navegador no tiene espacio para la copia automática. Guarda el PDF con frecuencia.');
    }, 1500);
    return () => clearTimeout(t);
  }, [avisar, copiarAhora, doc, guardado, sinGuardar]);
  const recuperar = useCallback(async (id: string) => {
    if (await ocupadaEnOtra(id)) return;
    setOcupado('Recuperando…');
    try {
      const c = await leerCopia(id); if (!c) throw new Error('Copia incompleta');
      liberar([...todosLosArchivos().keys()], [...todosLosRecursos().keys()]);
      c.recursos.forEach(r => { guardarRecurso(r.bytes, r.mime, r.id); const x = recurso(r.id)!; x.ancho = r.ancho; x.alto = r.alto; });
      for (const a of c.archivos) await abrirPdf(a.bytes, a.nombre, undefined, a.id);
      cargarDocumento(c.doc, { copia: id }); setCopias(l => l.filter(x => x.id !== id));
      avisar('Trabajo recuperado.');
    } catch { avisar('No se pudo recuperar ese trabajo: la copia está incompleta.', 'error'); listarCopias().then(setCopias); } finally { setOcupado(null); }
  }, [avisar, cargarDocumento, liberar, ocupadaEnOtra]);
  const descartarCopia = useCallback(async (id: string) => { if (await ocupadaEnOtra(id)) return; setCopias(l => l.filter(x => x.id !== id)); borrarCopia(id); }, [ocupadaEnOtra]);
  /** Vuelve al inicio. Si hay cambios, pregunta antes. */
  const cerrarDocumento = useCallback((sinPreguntar = false) => {
    terminarRef.current(); if (!sinPreguntar && sinGuardar()) { setDialogo({ tipo: 'abrir', archivos: [] }); return; }
    const a = [...todosLosArchivos().keys()], b = [...todosLosRecursos().keys()];
    cargarDocumento(docVacio(), { guardado: true }); liberar(a, b); setHerramienta('seleccionar'); setVista('documento');
  }, [cargarDocumento, liberar, setHerramienta, setVista, sinGuardar]);

  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (estadoRef.current.doc.paginas.length) terminarRef.current(); if (!guardado || sinGuardar()) e.preventDefault(); };
    window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f);
  }, [guardado, sinGuardar]);

  const valor = useMemo<Ctx>(() => ({
    estado, doc, despachar, herramienta, setHerramienta, seleccion, seleccionar, editando, setEditando, zoom, setZoom,
    paginaActual, setPaginaActual, irAPagina, vista, setVista, estiloNuevo, setEstiloNuevo, tinta, setTinta, colorMarca, setColorMarca, imitarCercano, setImitarCercano, cuentagotas, setCuentagotas, sello, setSello,
    relleno, setRelleno, copiar, pegar, hayCopiados: copiados.length > 0, menu, setMenu, recorte, setRecorte, empezarRecorte, aplicarRecorte,
    avisos, avisar, cerrarAviso, dialogo, setDialogo, ocupado, setOcupado, guardado, descargado: doc === docDescargado, busqueda, buscar, siguienteResultado, cerrarBusqueda,
    copias, recuperar, descartarCopia, cerrarDocumento, olvidarCopiados, abrirArchivos: (l, a, s) => abrirArchivos(l, a, s), recibir: l => (estadoRef.current.doc.paginas.length ? setDialogo({ tipo: 'soltar', archivos: l }) : abrirArchivos(l)), avisarDeshacer, terminarEdicion, abrirConClave: (f, c, a, cola) => abrirArchivos([f], a, true, c, cola), elegirArchivos, nuevoEnBlanco, insertarImagen, elegirImagen,
    agregarObjetos, pegarLargo, borrarSeleccion, duplicarSeleccion, guardarPdf, imprimir, paginaDeTrabajo
  }), [estado, doc, herramienta, setHerramienta, seleccion, editando, zoom, setZoom, paginaActual, irAPagina, vista, estiloNuevo, tinta, colorMarca, imitarCercano, setImitarCercano, cuentagotas, sello, relleno, setRelleno, copiar, pegar, copiados, menu, recorte, setRecorte, empezarRecorte, aplicarRecorte, avisos, avisar, cerrarAviso, dialogo, ocupado, guardado, docDescargado, busqueda, buscar, siguienteResultado, cerrarBusqueda, copias, avisarDeshacer, terminarEdicion, cerrarDocumento, olvidarCopiados, recuperar, descartarCopia, abrirArchivos, elegirArchivos, nuevoEnBlanco, insertarImagen, elegirImagen, agregarObjetos, borrarSeleccion, duplicarSeleccion, guardarPdf, imprimir, paginaDeTrabajo]);

  const valorRef = useRef(valor); valorRef.current = valor;
  const vivo = useMemo(() => new Proxy({} as Ctx, { get: (_, k) => valorRef.current[k as keyof Ctx] }), []);

  return <C.Provider value={valor}><V.Provider value={vivo}>{children}</V.Provider></C.Provider>;
}

export { archivo };
