/* Controles pequeños compartidos: números, deslizadores y grupos que se recorren con las flechas. */
import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type RefObject } from 'react';

type Base = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>;

/** Avisa al terminar un cambio continuo (soltar el deslizador, cerrar el selector de color): evento «change» nativo. */
function useAlTerminar(ref: RefObject<HTMLInputElement | null>, fin?: () => void) {
  const f = useRef(fin); f.current = fin;
  useEffect(() => { const el = ref.current!, g = () => f.current?.(); el.addEventListener('change', g); return () => el.removeEventListener('change', g); }, [ref]);
}

/** Número que se puede borrar y escribir con calma: mientras tanto vale lo último válido, y al salir se ajusta a los límites. */
export function Numero({ valor, poner, fin, min = -Infinity, max = Infinity, ...resto }: Base & { valor: number; poner: (n: number) => void; fin?: () => void; min?: number; max?: number }) {
  const [texto, setTexto] = useState<string | null>(null);
  const terminar = () => {
    const n = texto === null || texto.trim() === '' ? NaN : +texto;
    if (!isNaN(n) && (n < min || n > max)) poner(Math.min(max, Math.max(min, n)));
    setTexto(null); fin?.();
  };
  return <input {...resto} type="number" min={isFinite(min) ? min : undefined} max={isFinite(max) ? max : undefined} value={texto ?? valor}
    aria-invalid={(texto !== null && texto !== '' && (+texto < min || +texto > max)) || undefined}
    onChange={e => { setTexto(e.target.value); const n = +e.target.value; if (e.target.value !== '' && n >= min && n <= max) poner(n); }}
    onBlur={terminar} onKeyDown={e => { if (e.key === 'Enter') terminar(); resto.onKeyDown?.(e); }} />;
}

export function Rango({ valor, poner, fin, ...resto }: Base & { valor: number; poner: (n: number) => void; fin?: () => void }) {
  const ref = useRef<HTMLInputElement>(null); useAlTerminar(ref, fin);
  return <input {...resto} ref={ref} type="range" value={valor} onChange={e => poner(+e.target.value)} />;
}

export function ColorLibre({ valor, poner, fin }: { valor: string; poner: (c: string) => void; fin?: () => void }) {
  const ref = useRef<HTMLInputElement>(null); useAlTerminar(ref, fin);
  return <label className="color color-libre" title="Otro color"><input ref={ref} type="color" value={valor} onChange={e => poner(e.target.value)} aria-label="Elegir otro color" /></label>;
}

/** Flechas dentro de un grupo de opciones o pestañas: pasan a la siguiente y la eligen. */
export function flechas(e: KeyboardEvent<HTMLElement>, elegir = true) {
  const paso = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!paso) return;
  const bs = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = bs.indexOf(document.activeElement as HTMLElement); if (i < 0) return;
  e.preventDefault(); const b = bs[(i + paso + bs.length) % bs.length]; b.focus(); if (elegir) b.click();
}
