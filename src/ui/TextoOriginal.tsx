/* Texto del PDF seleccionable con el ratón (capa invisible de pdf.js) y barra de acciones sobre lo elegido. */
import { useEffect, useRef, useState } from 'react';
import { TextLayer, Util } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { paginaPdf } from '../core/pdf';
import { nuevoId, type Obj, type Pagina, type Quitar, type Rect } from '../core/tipos';
import { useEditor } from './Editor';
import { Icono } from './Icono';

export function CapaTexto({ p, zoom, zonas }: { p: Pagina; zoom: number; zonas: Quitar[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [capa, setCapa] = useState<{ divs: HTMLElement[]; centros: [number, number][] } | null>(null);
  useEffect(() => {
    const el = ref.current!, o = p.origen; if (o.tipo !== 'pdf') return;
    let vivo = true, t: TextLayer | undefined;
    (async () => {
      const pg = await paginaPdf(o.archivo, o.indice), contenido = await pg.getTextContent(); if (!vivo) return;
      const v = pg.getViewport({ scale: 1 });
      t = new TextLayer({ textContentSource: contenido, container: el, viewport: v } as any);
      el.style.setProperty('--unidad', String(v.userUnit)); await t.render(); if (!vivo) return;
      const fin = document.createElement('div'); fin.className = 'fin-texto'; el.append(fin);
      const items = contenido.items.filter((i): i is TextItem => 'str' in i);
      setCapa({ divs: t.textDivs, centros: items.map(i => { const m = Util.transform(v.transform, i.transform), k = Math.hypot(m[0], m[1]) || 1; return [m[4] + m[0] / k * i.width * v.userUnit / 2 + m[2] * 0.3, m[5] + m[1] / k * i.width * v.userUnit / 2 + m[3] * 0.3]; }) });
    })().catch(() => { /* sin capa de texto la página se sigue viendo y editando */ });
    return () => { vivo = false; t?.cancel(); el.replaceChildren(); setCapa(null); };
  }, [p.origen]);
  // Lo que ya se editó o se borró no se puede elegir: ya no es parte del documento.
  useEffect(() => {
    capa?.divs.forEach((d, i) => { const c = capa.centros[i]; d.hidden = !!c && zonas.some(z => z.que !== 'imagen' && c[0] > z.x && c[0] < z.x + z.w && c[1] > z.y - 2 && c[1] < z.y + z.h + 2); });
  }, [capa, zonas]);
  return <div ref={ref} className="textLayer" style={{ ['--zoom' as any]: zoom }} />;
}

const enCapa = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest('.textLayer') as HTMLElement | null;

/* Mientras se arrastra por un hueco entre líneas, evita que la selección salte hasta el final de la página (igual que el visor de pdf.js). */
function seguirSeleccion(previo: { r: Range | null }) {
  const s = getSelection(); if (!s?.rangeCount) return; const r = s.getRangeAt(0);
  const inicio = !!previo.r && (r.compareBoundaryPoints(Range.END_TO_END, previo.r) === 0 || r.compareBoundaryPoints(Range.START_TO_END, previo.r) === 0);
  let n: Node | null = inicio ? r.startContainer : r.endContainer;
  if (n.nodeType === Node.TEXT_NODE) n = n.parentNode;
  if (!inicio && r.endOffset === 0) {
    do { while (n && !n.previousSibling) n = n.parentNode; n = n?.previousSibling ?? null; } while (n && !n.childNodes.length);
  }
  const capa = n?.parentElement?.closest('.textLayer') as HTMLElement | null, fin = capa?.querySelector('.fin-texto');
  if (n && capa && fin && n !== fin) n.parentElement!.insertBefore(fin, inicio ? n : n.nextSibling);
  previo.r = r.cloneRange();
}

/** Zonas elegidas, en coordenadas de cada página, unidas por línea. */
function zonasElegidas(paginas: Pagina[], zoom: number): { pagina: string; r: Rect }[] {
  const s = getSelection(); if (!s?.rangeCount || s.isCollapsed) return [];
  const rg = s.getRangeAt(0), salida: { pagina: string; r: Rect }[] = [];
  document.querySelectorAll<HTMLElement>('.lienzo .pagina-marco').forEach(m => {
    const p = paginas[+m.dataset.indice!]; if (!p || !rg.intersectsNode(m)) return;
    const c = m.querySelector('.capa')!.getBoundingClientRect(), t = -p.giro * Math.PI / 180, W = p.ancho * zoom, H = p.alto * zoom;
    const punto = (x: number, y: number) => { const dx = x - c.left - c.width / 2, dy = y - c.top - c.height / 2; return [(dx * Math.cos(t) - dy * Math.sin(t) + W / 2) / zoom, (dx * Math.sin(t) + dy * Math.cos(t) + H / 2) / zoom]; };
    const rects: Rect[] = [];
    m.querySelectorAll<HTMLElement>('.textLayer span').forEach(sp => {
      if (!sp.firstChild || sp.firstChild.nodeType !== Node.TEXT_NODE || !rg.intersectsNode(sp) || !sp.textContent!.trim()) return;
      const x = document.createRange(); x.selectNodeContents(sp);
      if (sp.contains(rg.startContainer)) x.setStart(rg.startContainer, rg.startOffset);
      if (sp.contains(rg.endContainer)) x.setEnd(rg.endContainer, rg.endOffset);
      for (const q of x.getClientRects()) {
        if (q.width < 1) continue; const [a, b] = punto(q.left, q.top), [d, e] = punto(q.right, q.bottom);
        rects.push({ x: Math.min(a, d), y: Math.min(b, e), w: Math.abs(d - a), h: Math.abs(e - b) });
      }
    });
    const unidas: Rect[] = [];
    for (const r of rects) {
      const u = unidas.find(u => Math.abs(u.y + u.h / 2 - r.y - r.h / 2) < Math.min(u.h, r.h) * 0.4 && r.x < u.x + u.w + u.h && r.x + r.w > u.x - u.h);
      if (u) { const x = Math.min(u.x, r.x), y = Math.min(u.y, r.y); u.w = Math.max(u.x + u.w, r.x + r.w) - x; u.h = Math.max(u.y + u.h, r.y + r.h) - y; u.x = x; u.y = y; } else unidas.push({ ...r });
    }
    unidas.forEach(r => salida.push({ pagina: p.id, r }));
  });
  return salida;
}

export function BarraTexto() {
  const ed = useEditor();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    const previo: { r: Range | null } = { r: null }; let pulsado = false;
    const mirar = () => {
      const s = getSelection();
      if (!s?.rangeCount || s.isCollapsed || !s.toString().trim() || !enCapa(s.anchorNode)) { setPos(null); return; }
      const rs = [...s.getRangeAt(0).getClientRects()].filter(r => r.width > 1); if (!rs.length) { setPos(null); return; }
      const arriba = Math.min(...rs.map(r => r.top)), abajo = Math.max(...rs.map(r => r.bottom)), izq = Math.min(...rs.map(r => r.left));
      const top = arriba > 110 ? arriba - 48 : abajo + 10;
      setPos({ left: Math.max(8, Math.min(izq, innerWidth - 470)), top: Math.max(60, Math.min(top, innerHeight - 60)) });
    };
    const abajo = (e: PointerEvent) => { if ((e.target as HTMLElement).closest?.('.barra-texto')) return; pulsado = true; setPos(null); if (enCapa(e.target as Node)) document.body.classList.add('eligiendo-texto'); };
    const arriba = () => {
      if (!pulsado) return; pulsado = false; previo.r = null; document.body.classList.remove('eligiendo-texto');
      document.querySelectorAll('.textLayer > .fin-texto').forEach(f => f.parentElement!.append(f));
      setTimeout(mirar, 0);
    };
    const cambio = () => { if (pulsado) { if (document.body.classList.contains('eligiendo-texto')) seguirSeleccion(previo); } else mirar(); };
    document.addEventListener('pointerdown', abajo, true); document.addEventListener('pointerup', arriba); document.addEventListener('pointercancel', arriba);
    document.addEventListener('selectionchange', cambio); document.addEventListener('scroll', mirar, true);
    return () => { document.removeEventListener('pointerdown', abajo, true); document.removeEventListener('pointerup', arriba); document.removeEventListener('pointercancel', arriba); document.removeEventListener('selectionchange', cambio); document.removeEventListener('scroll', mirar, true); };
  }, []);
  if (!pos || ed.vista !== 'documento' || ed.dialogo) return null;
  const soltar = () => { getSelection()?.removeAllRanges(); setPos(null); };
  const copiar = async () => {
    const texto = getSelection()!.toString(); let bien = false;
    try { bien = document.execCommand('copy'); } catch { /* se prueba la otra vía */ }
    if (!bien) try { await navigator.clipboard.writeText(texto); bien = true; } catch { /* sin permiso */ }
    ed.avisar(bien ? 'Texto copiado.' : 'El navegador no dejó copiar. Prueba con Ctrl+C.', bien ? 'ok' : 'error'); if (bien) soltar();
  };
  const marcar = (modo: 'resaltar' | 'subrayar' | 'tachar') => {
    const color = modo === 'resaltar' ? ed.colorMarca : modo === 'subrayar' ? '#1f4fd1' : '#c62828';
    const objs: Obj[] = zonasElegidas(ed.doc.paginas, ed.zoom).map(z => ({ id: nuevoId(), tipo: 'marca', pagina: z.pagina, ...z.r, modo, color }));
    if (objs.length) ed.despachar({ t: 'agregar', objs }); soltar();
  };
  return <div className="barra-texto" role="toolbar" aria-label="Texto elegido" style={pos} onMouseDown={e => e.preventDefault()}>
    <button className="btn" onClick={copiar}><Icono n="copiar" peque />Copiar</button>
    <button className="btn" onClick={() => marcar('resaltar')}><Icono n="resaltar" peque />Resaltar</button>
    <button className="btn" onClick={() => marcar('subrayar')}><Icono n="subrayar" peque />Subrayar</button>
    <button className="btn" onClick={() => marcar('tachar')}><Icono n="tachar" peque />Tachar</button>
    <button className="btn" onClick={() => { soltar(); ed.setHerramienta('editar'); ed.avisar('Haz clic en el texto que quieres cambiar.', 'info'); }}><Icono n="editar" peque />Editar</button>
  </div>;
}
