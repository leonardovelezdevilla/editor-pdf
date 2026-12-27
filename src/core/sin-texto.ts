/* Lo ligero del reconocimiento de texto: saber qué páginas lo necesitan. El resto (ocr.ts) se carga al usarlo. */
import { paginaPdf } from './pdf';
import type { Pagina } from './tipos';

export class Cancelado extends Error {}
export interface Avance { hechas: number; total: number; parte: number; preparando: boolean }

/** Páginas que no tienen texto propio (escaneos y fotos). */
export async function paginasSinTexto(paginas: Pagina[]): Promise<Pagina[]> {
  const r: Pagina[] = [];
  for (const p of paginas) {
    if (p.origen.tipo === 'imagen') r.push(p);
    else if (p.origen.tipo === 'pdf') try {
      const pg = await paginaPdf(p.origen.archivo, p.origen.indice), t = (await pg.getTextContent()).items.map(i => ('str' in i ? i.str : '')).join('').replace(/\s/g, '');
      if (t.length < 8 && (await pg.getOperatorList()).fnArray.length > 0) r.push(p);
    } catch { /* ilegible */ }
  }
  return r;
}
