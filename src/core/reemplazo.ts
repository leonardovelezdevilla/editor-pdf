/** Busca tal cual se escribe (los signos no tienen significado especial); cualquier espacio vale por un salto de línea.
    entera: «sol» no aparece dentro de «solicitud». */
export function patronBusqueda(t: string, exacto: boolean, entera = false): RegExp {
  const p = t.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), letra = '[\\p{L}\\p{M}\\p{N}_]', borde = new RegExp(letra, 'u');
  const [a, b] = entera ? [borde.test(t.trim()[0] ?? '') ? `(?<!${letra})` : '', borde.test(t.trim().at(-1) ?? '') ? `(?!${letra})` : ''] : ['', ''];
  return new RegExp(a + p + b, exacto ? 'gu' : 'giu');
}
