/* Índice (marcadores) que traen los PDF: un clic lleva al capítulo. */
import { useEffect, useState } from 'react';
import { archivo } from '../core/pdf';
import type { Pagina } from '../core/tipos';
import { useEditor } from './Editor';

export interface Entrada { titulo: string; nivel: number; archivo: string; indice: number }
const cache = new Map<string, Promise<Entrada[]>>();
async function leer(id: string): Promise<Entrada[]> {
  const { pdf } = archivo(id), r: Entrada[] = [];
  const ver = async (ns: any[], nivel: number) => {
    for (const n of ns) {
      if (r.length >= 2000) return;
      try {
        const d = typeof n.dest === 'string' ? await pdf.getDestination(n.dest) : n.dest, ref = d?.[0];
        const indice = typeof ref === 'number' ? ref : ref ? await pdf.getPageIndex(ref) : -1;
        if (indice >= 0 && n.title.trim()) r.push({ titulo: n.title.trim(), nivel, archivo: id, indice });
      } catch { /* destino roto */ }
      if (n.items?.length && nivel < 5) await ver(n.items, nivel + 1);
    }
  };
  await ver(await pdf.getOutline() ?? [], 0); return r;
}
/** Entradas cuyas páginas siguen en el documento, de todos los PDF unidos. */
export function useIndice(paginas: Pagina[]): Entrada[] {
  const [r, setR] = useState<Entrada[]>([]);
  const ids = [...new Set(paginas.flatMap(p => (p.origen.tipo === 'pdf' ? [p.origen.archivo] : [])))].join();
  useEffect(() => {
    let vivo = true;
    Promise.all(ids.split(',').filter(Boolean).map(id => { if (!cache.has(id)) cache.set(id, leer(id).catch(() => [])); return cache.get(id)!; })).then(l => { if (vivo) setR(l.flat()); });
    return () => { vivo = false; };
  }, [ids]);
  return r;
}
export function ListaIndice({ entradas }: { entradas: Entrada[] }) {
  const ed = useEditor();
  return <ul className="indice">{entradas.map((e, k) => {
    const i = ed.doc.paginas.findIndex(p => p.origen.tipo === 'pdf' && p.origen.archivo === e.archivo && p.origen.indice === e.indice);
    return i >= 0 && <li key={k}><button style={{ paddingLeft: 6 + e.nivel * 10 }} title={`${e.titulo} (página ${i + 1})`} onClick={() => ed.irAPagina(i)}><span>{e.titulo}</span><small>{i + 1}</small></button></li>;
  })}</ul>;
}
