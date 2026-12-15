/* Reparte una lista por página conservando la misma referencia cuando nada cambió en esa página,
   para que solo se vuelva a pintar la página afectada. */
import { useRef } from 'react';

const VACIA: readonly never[] = [];
export function usePorPagina<T extends { pagina: string }>(lista: T[]): (pagina: string) => T[] {
  const previo = useRef<{ lista: T[] | null; mapa: Map<string, T[]> }>({ lista: null, mapa: new Map() });
  if (previo.current.lista !== lista) {
    const mapa = new Map<string, T[]>();
    for (const x of lista) { const l = mapa.get(x.pagina); if (l) l.push(x); else mapa.set(x.pagina, [x]); }
    for (const [k, l] of mapa) { const v = previo.current.mapa.get(k); if (v && v.length === l.length && v.every((x, i) => x === l[i])) mapa.set(k, v); }
    previo.current = { lista, mapa };
  }
  return pagina => previo.current.mapa.get(pagina) ?? (VACIA as unknown as T[]);
}
