/* Catálogo de fuentes. Todas viajan con la app (mismo origen), así funcionan en equipos bloqueados y sin conexión.
   Las «gemelas» tienen las mismas medidas que las fuentes comerciales más comunes (Arial, Times, Calibri, Cambria, Georgia, Courier),
   así un texto reescrito ocupa lo mismo que el original. */
import { EN_CLAUDE, traerRecurso } from './entorno';

export type Variante = '00' | '10' | '01' | '11'; // negrita, cursiva
export interface DefFuente {
  id: string; nombre: string; como?: string;
  grupo: 'Sin serifa' | 'Con serifa' | 'Monoespaciada' | 'Manuscrita';
  /** Fuente estándar del PDF (no se incrusta): solo las tres clásicas. */
  estandar?: boolean;
  respaldo: string; // familia CSS genérica
}

export const FUENTES: DefFuente[] = [
  { id: 'sans', nombre: 'Helvetica / Arial', grupo: 'Sin serifa', estandar: true, respaldo: 'sans-serif' },
  { id: 'carlito', nombre: 'Carlito', como: 'Calibri', grupo: 'Sin serifa', respaldo: 'sans-serif' },
  { id: 'open-sans', nombre: 'Open Sans', como: 'Segoe UI, Verdana', grupo: 'Sin serifa', respaldo: 'sans-serif' },
  { id: 'roboto', nombre: 'Roboto', grupo: 'Sin serifa', respaldo: 'sans-serif' },
  { id: 'lato', nombre: 'Lato', grupo: 'Sin serifa', respaldo: 'sans-serif' },
  { id: 'montserrat', nombre: 'Montserrat', como: 'Gotham', grupo: 'Sin serifa', respaldo: 'sans-serif' },
  { id: 'arimo', nombre: 'Arimo', como: 'Arial', grupo: 'Sin serifa', respaldo: 'sans-serif' },
  { id: 'serif', nombre: 'Times New Roman', grupo: 'Con serifa', estandar: true, respaldo: 'serif' },
  { id: 'tinos', nombre: 'Tinos', como: 'Times New Roman', grupo: 'Con serifa', respaldo: 'serif' },
  { id: 'caladea', nombre: 'Caladea', como: 'Cambria', grupo: 'Con serifa', respaldo: 'serif' },
  { id: 'gelasio', nombre: 'Gelasio', como: 'Georgia', grupo: 'Con serifa', respaldo: 'serif' },
  { id: 'eb-garamond', nombre: 'EB Garamond', como: 'Garamond', grupo: 'Con serifa', respaldo: 'serif' },
  { id: 'lora', nombre: 'Lora', grupo: 'Con serifa', respaldo: 'serif' },
  { id: 'mono', nombre: 'Courier New', grupo: 'Monoespaciada', estandar: true, respaldo: 'monospace' },
  { id: 'cousine', nombre: 'Cousine', como: 'Courier New', grupo: 'Monoespaciada', respaldo: 'monospace' },
  { id: 'caveat', nombre: 'Caveat', como: 'letra a mano', grupo: 'Manuscrita', respaldo: 'cursive' }
];
export const GRUPOS = ['Sin serifa', 'Con serifa', 'Monoespaciada', 'Manuscrita'] as const;
export const defFuente = (id: string) => FUENTES.find(f => f.id === id) ?? FUENTES[0];

/* Archivos WOFF de cada variante (latín: cubre todo el español). */
const ARCHIVOS = import.meta.glob('/node_modules/@fontsource/*/files/*-latin-{400,700}-{normal,italic}.woff', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export function urlFuente(id: string, v: Variante): string | null {
  const peso = v[0] === '1' ? 700 : 400, estilo = v[1] === '1' ? 'italic' : 'normal';
  const buscar = (p: number, e: string) => Object.entries(ARCHIVOS).find(([k]) => k.endsWith(`/${id}-latin-${p}-${e}.woff`))?.[1];
  return buscar(peso, estilo) ?? buscar(peso, 'normal') ?? buscar(400, estilo) ?? buscar(400, 'normal') ?? null;
}

/* Familia CSS para mostrar el texto igual que quedará en el PDF. */
const ESTANDAR: Record<string, string> = {
  sans: 'Arial, Helvetica, "Liberation Sans", Arimo, sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", Tinos, serif',
  mono: '"Courier New", Courier, "Liberation Mono", Cousine, monospace'
};
export function familiaCss(id: string): string {
  const d = defFuente(id);
  if (d.estandar) return ESTANDAR[d.id];
  registrar(d.id);
  return `"pdf-${d.id}", ${d.respaldo}`;
}

const registradas = new Set<string>();
const cargas = new Map<string, Promise<void>>();
const empaquetadas = new Map<string, Promise<void>[]>();
function registrar(id: string) {
  if (registradas.has(id) || typeof document === 'undefined') return;
  registradas.add(id);
  for (const v of ['00', '10', '01', '11'] as Variante[]) {
    const url = urlFuente(id, v); if (!url) continue;
    const rasgos = { weight: v[0] === '1' ? '700' : '400', style: v[1] === '1' ? 'italic' : 'normal' };
    if (EN_CLAUDE) empaquetadas.set(id, [...(empaquetadas.get(id) ?? []), traerRecurso(url).then(b => { document.fonts.add(new FontFace(`pdf-${id}`, b as BufferSource, rasgos)); }).catch(() => {})]);
    else document.fonts.add(new FontFace(`pdf-${id}`, `url("${url}") format("woff")`, rasgos));
  }
}
/** Espera a que la fuente esté lista en pantalla (para medir bien el texto). */
export function cargarFuente(id: string): Promise<void> {
  const d = defFuente(id); if (d.estandar) return Promise.resolve();
  registrar(d.id);
  if (!cargas.has(d.id)) cargas.set(d.id, Promise.all(empaquetadas.get(d.id) ?? []).then(() => Promise.all([`400 12px "pdf-${d.id}"`, `700 12px "pdf-${d.id}"`, `italic 400 12px "pdf-${d.id}"`, `italic 700 12px "pdf-${d.id}"`].map(f => document.fonts.load(f)))).then(() => {}, () => {}));
  return cargas.get(d.id)!;
}

/* Letras que no están en las fuentes principales (otros idiomas europeos, griego, cirílico). */
const OTRAS = import.meta.glob('/node_modules/@fontsource/{arimo,tinos,cousine}/files/*-{latin-ext,cyrillic,greek}-{400,700}-normal.woff', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
export const ALFABETOS = ['latin', 'latin-ext', 'cyrillic', 'greek'] as const;
export function bytesRespaldo(id: string, alfabeto: string, negrita: boolean): Promise<Uint8Array> {
  const d = defFuente(id), f = d.grupo === 'Monoespaciada' ? 'cousine' : d.grupo === 'Con serifa' ? 'tinos' : 'arimo';
  if (alfabeto === 'latin') return bytesFuente(f, negrita ? '10' : '00');
  const url = Object.entries(OTRAS).find(([k]) => k.endsWith(`/${f}-${alfabeto}-${negrita ? 700 : 400}-normal.woff`))?.[1];
  return url ? traerRecurso(url) : Promise.reject(new Error('Fuente no disponible'));
}

const bytes = new Map<string, Promise<Uint8Array>>();
/** Bytes de la fuente para incrustarla en el PDF. */
export function bytesFuente(id: string, v: Variante): Promise<Uint8Array> {
  const url = urlFuente(id, v); if (!url) return Promise.reject(new Error('Fuente no disponible'));
  if (!bytes.has(url)) bytes.set(url, traerRecurso(url).catch(e => { bytes.delete(url); throw e; }));
  return bytes.get(url)!;
}

/* ---------- Imitar la fuente original ---------- */
export interface DatosFuente { nombre: string; negrita: boolean; cursiva: boolean; serif: boolean; mono: boolean }
const PARECIDAS: [RegExp, string][] = [
  [/calibri|carlito/, 'carlito'], [/cambria|caladea/, 'caladea'], [/georgia|gelasio/, 'gelasio'],
  [/garamond|palatino|book ?antiqua|minion|sabon/, 'eb-garamond'], [/courier|cousine|nimbusmono|liberationmono/, 'mono'],
  [/consolas|menlo|monaco|mono/, 'cousine'], [/times|tinos|nimbusrom|liberationserif/, 'serif'],
  [/arial|helvetica|arimo|nimbussan|liberationsans|aptos/, 'sans'], [/segoe|verdana|tahoma|opensans|noto ?sans|dejavu ?sans/, 'open-sans'],
  [/roboto/, 'roboto'], [/lato/, 'lato'], [/montserrat|gotham|century ?gothic|avenir|futura|poppins|proxima/, 'montserrat'],
  [/lora|merriweather|baskerville|charter|bookman/, 'lora'], [/comic|script|hand|caveat|brush|marker/, 'caveat']
];
/** Elige la fuente del catálogo más parecida a la original. */
export function fuenteParecida(d: DatosFuente): string {
  const n = d.nombre.replace(/^[A-Z]{6}\+/, '').toLowerCase().replace(/[\s_-]+/g, '');
  for (const [re, id] of PARECIDAS) if (re.test(n)) return id;
  return d.mono ? 'mono' : d.serif ? 'serif' : 'sans';
}
/** Nombre legible de la fuente original («ABCDEF+Calibri-Bold» → «Calibri»). */
export const nombreLegible = (n: string) => n.replace(/^[A-Z]{6}\+/, '').replace(/[-,](Bold|Italic|Oblique|Regular|Roman|BoldItalic|BoldOblique|MT|PS|Semibold|Light|Medium|Black)+.*$/i, '').replace(/(PSMT|MT|PS)$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
