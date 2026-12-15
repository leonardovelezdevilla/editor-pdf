/* Campos de formulario del PDF (AcroForm) rellenables directamente sobre la página. */
import { useEffect, useState } from 'react';
import { paginaPdf } from '../core/pdf';
import { claveCampo } from '../core/exportar';
import type { Pagina } from '../core/tipos';
import { useEditorVivo } from './Editor';

interface Campo { id: string; nombre: string; tipo: 'texto' | 'casilla' | 'radio' | 'lista'; x: number; y: number; w: number; h: number; valorInicial: string | boolean; exportar?: string; opciones?: { v: string; t: string }[]; multilinea?: boolean; soloLectura?: boolean; tam: number; max?: number; ayuda?: string }

const cache = new Map<string, Promise<Campo[]>>();
export function camposDe(p: Pagina): Promise<Campo[]> {
  if (p.origen.tipo !== 'pdf') return Promise.resolve([]);
  const o = p.origen, k = `${o.archivo}:${o.indice}`;
  if (!cache.has(k)) cache.set(k, paginaPdf(o.archivo, o.indice).then(async pg => {
    const v = pg.getViewport({ scale: 1 });
    const anots = await pg.getAnnotations({ intent: 'display' });
    return anots.filter((a: any) => a.subtype === 'Widget' && a.fieldName && !a.hidden).map((a: any): Campo | null => {
      const [x1, y1] = v.convertToViewportPoint(a.rect[0], a.rect[1]), [x2, y2] = v.convertToViewportPoint(a.rect[2], a.rect[3]);
      const base = { id: a.id, nombre: a.fieldName, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), soloLectura: a.readOnly, ayuda: a.alternativeText || undefined, tam: a.defaultAppearanceData?.fontSize || 0 };
      if (a.fieldType === 'Tx') return { ...base, tipo: 'texto', valorInicial: a.fieldValue ?? '', multilinea: a.multiLine, max: a.maxLen > 0 ? a.maxLen : undefined };
      if (a.fieldType === 'Btn' && a.checkBox) return { ...base, tipo: 'casilla', valorInicial: a.fieldValue && a.fieldValue !== 'Off' ? a.fieldValue : '', exportar: a.exportValue };
      if (a.fieldType === 'Btn' && a.radioButton) return { ...base, tipo: 'radio', valorInicial: a.fieldValue ?? '', exportar: a.buttonValue };
      if (a.fieldType === 'Ch') return { ...base, tipo: 'lista', valorInicial: Array.isArray(a.fieldValue) ? a.fieldValue[0] ?? '' : a.fieldValue ?? '', opciones: (a.options ?? []).map((x: any) => ({ v: x.exportValue, t: x.displayValue })) };
      return null;
    }).filter(Boolean) as Campo[];
  }).catch(() => []));
  return cache.get(k)!;
}

export function CamposFormulario({ p, zoom, formulario }: { p: Pagina; zoom: number; formulario: Record<string, string | boolean> }) {
  const { despachar } = useEditorVivo();
  const [campos, setCampos] = useState<Campo[]>([]);
  useEffect(() => { camposDe(p).then(setCampos); }, [p]);
  const clave = (c: Campo) => (p.origen.tipo === 'pdf' ? claveCampo(p.origen.archivo, c.nombre) : c.nombre);
  const valor = (c: Campo) => formulario[clave(c)] ?? formulario[c.nombre] ?? c.valorInicial;
  const poner = (c: Campo, v: string | boolean) => { if (v !== valor(c)) despachar({ t: 'formulario', nombre: clave(c), valor: v }); };

  return <>{campos.map(c => {
    const css: React.CSSProperties = { left: c.x * zoom, top: c.y * zoom, width: c.w * zoom, height: c.h * zoom, fontSize: Math.max(8, (c.tam || Math.min(c.h * 0.7, 12)) * zoom) };
    const etiqueta = c.ayuda || `Campo ${c.nombre}`;
    if (c.tipo === 'texto') {
      const P = c.multilinea ? 'textarea' : 'input';
      return <P key={c.id} className="campo-form" style={css} aria-label={etiqueta} disabled={c.soloLectura} value={String(valor(c))} maxLength={c.max} title={c.ayuda}
        onChange={(e: any) => despachar({ t: 'formulario', nombre: clave(c), valor: e.currentTarget.value, sinHistorial: true })} onBlur={() => despachar({ t: 'confirmar' })} onKeyDown={(e: any) => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); if (e.key === 'Enter' && !c.multilinea) e.currentTarget.blur(); }} />;
    }
    if (c.tipo === 'casilla') return <input key={c.id} type="checkbox" className="campo-form casilla" style={css} aria-label={etiqueta} disabled={c.soloLectura} checked={valor(c) === true || (!!valor(c) && valor(c) === c.exportar)} onChange={e => poner(c, e.currentTarget.checked ? c.exportar ?? true : c.exportar ? '' : false)} />;
    if (c.tipo === 'radio') return <input key={c.id} type="radio" name={`${p.id}-${c.nombre}`} className="campo-form casilla" style={css} aria-label={`${etiqueta}: ${c.exportar}`} disabled={c.soloLectura} checked={valor(c) === c.exportar} onChange={() => poner(c, c.exportar!)} />;
    return <select key={c.id} className="campo-form" style={css} aria-label={etiqueta} disabled={c.soloLectura} value={String(valor(c))} onChange={e => poner(c, e.currentTarget.value)}>
      <option value="" />{c.opciones!.map(o => <option key={o.v} value={o.v}>{o.t}</option>)}</select>;
  })}</>;
}
