/* Lógica común de los prototipos: iconos, documento de muestra, edición, mover/achicar, deshacer. */
(function () {
  const ICONOS = {
    abrir: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
    descargar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    subir: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    deshacer: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    rehacer: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    texto: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    editar: '<path d="M12.5 22H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v9.5"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M13.378 15.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>',
    imagen: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    lapiz: '<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
    resaltar: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
    forma: '<rect x="3" y="3" width="18" height="18" rx="2"/>',
    flecha: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    nota: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>',
    firma: '<path d="m21 17-2.156-1.868A.5.5 0 0 0 18 15.5v.5a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1c0-2.545-3.991-3.97-8.5-4a1 1 0 0 0 0 5c4.153 0 4.745-11.295 5.708-13.5a2.5 2.5 0 1 1 3.31 3.284"/><path d="M3 21h18"/>',
    paginas: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    girar: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    borrar: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    mas: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    acercar: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M11 8v6"/><path d="M8 11h6"/>',
    alejar: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/><path d="M8 11h6"/>',
    buscar: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    luna: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    tijera: '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    unir: '<path d="M15 2H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7Z"/><path d="M15 2v5h5"/><path d="M2 8v12a2 2 0 0 0 2 2h10"/>',
    candado: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    gota: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    comprimir: '<path d="m15 15 6 6m-6-6v4.8m0-4.8h4.8"/><path d="M9 19.8V15m0 0H4.2M9 15l-6 6"/><path d="M15 4.2V9m0 0h4.8M15 9l6-6"/><path d="M9 4.2V9m0 0H4.2M9 9 3 3"/>',
    cursor: '<path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/>',
    formulario: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    sello: '<path d="M5 22h14"/><path d="M19.27 13.73A2.5 2.5 0 0 0 17.5 13h-11A2.5 2.5 0 0 0 4 15.5V17a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1.5c0-.66-.26-1.3-.73-1.77Z"/><path d="M14 13V8.5C14 7 15 7 15 5a3 3 0 0 0-3-3c-1.66 0-3 1-3 3s1 2 1 3.5V13"/>',
    abajo: '<path d="m6 9 6 6 6-6"/>',
    cerrar: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    goma: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    numeral: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21"/><path d="M16 3l-2 18"/>',
    ocr: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/>',
    panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    recortar: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    copiar: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    negrita: '<path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"/>',
    cursiva: '<path d="M19 4h-9"/><path d="M14 20H5"/><path d="M15 4 9 20"/>',
    izquierda: '<path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/>',
    centro: '<path d="M17 12H7"/><path d="M19 18H5"/><path d="M21 6H3"/>',
    inicio: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    ocultar: '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    reemplazar: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>'
  };

  function inyectarIconos() {
    const defs = Object.entries(ICONOS).map(([n, d]) => `<symbol id="i-${n}" viewBox="0 0 24 24">${d}</symbol>`).join('');
    const s = document.createElement('div');
    s.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${defs}</svg>`;
    document.body.prepend(s.firstChild);
  }
  window.icono = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;

  /* Ilustración propia para la "foto" del documento de muestra (sintética). */
  const FOTO = `<svg class="foto" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc3e6"/><stop offset="1" stop-color="#e8f0f7"/></linearGradient></defs>
    <rect width="400" height="240" fill="url(#cielo)"/>
    <circle cx="318" cy="62" r="26" fill="#ffd877"/>
    <path d="M0 176 70 120l58 40 70-62 86 70 52-34 64 44v62H0z" fill="#7aa58a"/>
    <path d="M0 200 92 160l80 30 96-36 132 52v34H0z" fill="#4f7f63"/>
    <rect x="152" y="118" width="96" height="74" fill="#f3efe6"/><path d="M144 122 200 84l56 38z" fill="#b5523b"/>
    <rect x="190" y="152" width="20" height="40" fill="#6b4a36"/><rect x="164" y="132" width="18" height="16" fill="#8db4d6"/><rect x="218" y="132" width="18" height="16" fill="#8db4d6"/>
  </svg>`;

  const PAGINAS = [
    `<h1 data-texto>Informe de actividades</h1>
     <p class="sub" data-texto>Área de Proyectos · Noviembre 2026 · Documento de ejemplo</p>
     <p data-texto>Durante noviembre se completaron las tres etapas previstas del proyecto de mejora de la sede. El equipo cerró la revisión de planos, firmó los contratos con proveedores y programó la obra para el primer trimestre.</p>
     <div class="obj foto-obj" style="left:64px;top:262px;width:300px;height:180px" data-original>${FOTO}<span class="asa" data-asa="nw"></span><span class="asa" data-asa="ne"></span><span class="asa" data-asa="sw"></span><span class="asa" data-asa="se"></span></div>
     <p data-texto style="margin-top:236px">La fotografía muestra la propuesta de fachada aprobada en la reunión del 14 de noviembre.</p>
     <h2 data-texto>Resumen de costos</h2>
     <table><tr><th>Partida</th><th>Monto</th></tr><tr><td data-texto>Planos y licencias</td><td data-texto>S/ 12 400</td></tr><tr><td data-texto>Materiales</td><td data-texto>S/ 48 900</td></tr><tr><td data-texto>Mano de obra</td><td data-texto>S/ 31 250</td></tr></table>
     <div class="pie"><span>Informe de actividades</span><span>1 de 3</span></div>`,
    `<h2 data-texto style="margin-top:0">Cronograma</h2>
     <p data-texto>Enero: demolición de tabiques y retiro de acabados. Febrero: instalaciones eléctricas y sanitarias. Marzo: acabados, pintura y entrega.</p>
     <h2 data-texto>Responsables</h2>
     <p data-texto>Coordinación general: Jefatura de Proyectos. Supervisión de obra: empresa contratista. Control de calidad: Área de Mantenimiento.</p>
     <h2 data-texto>Observaciones</h2>
     <p data-texto>Se recomienda reservar un 8 % adicional del presupuesto para imprevistos.</p>
     <div class="pie"><span>Informe de actividades</span><span>2 de 3</span></div>`,
    `<h2 data-texto style="margin-top:0">Conformidad</h2>
     <p data-texto>Firmo en señal de conformidad con el contenido del presente informe.</p>
     <p data-texto style="margin-top:120px;border-top:1px solid #999;width:240px;padding-top:6px">Firma del responsable</p>
     <div class="pie"><span>Informe de actividades</span><span>3 de 3</span></div>`
  ];

  function crearEditor(op = {}) {
    inyectarIconos();
    const lienzo = document.querySelector(op.lienzo || '#lienzo');
    const estado = { herramienta: 'seleccionar', zoom: 1, sel: null, pila: [], rehacer: [], paginaActual: 0 };
    const avisos = document.createElement('div'); avisos.className = 'avisos'; avisos.setAttribute('role', 'status'); document.body.append(avisos);

    PAGINAS.forEach((html, i) => {
      const marco = document.createElement('div'); marco.className = 'pagina-marco';
      marco.innerHTML = `<div class="pagina" data-n="${i}" aria-label="Página ${i + 1}">${html}<svg class="tinta"></svg></div>`;
      lienzo.append(marco);
    });
    const paginas = () => [...lienzo.querySelectorAll('.pagina')];

    function foto() { return lienzo.innerHTML; }
    function guardar() { estado.pila.push(foto()); if (estado.pila.length > 80) estado.pila.shift(); estado.rehacer = []; avisar('cambio'); }
    function restaurar(html) { lienzo.innerHTML = html; deseleccionar(); refrescarMinis(); avisar('cambio'); }
    function deshacer() { if (!estado.pila.length) return toast('No hay nada que deshacer'); estado.rehacer.push(foto()); restaurar(estado.pila.pop()); }
    function rehacerF() { if (!estado.rehacer.length) return; estado.pila.push(foto()); restaurar(estado.rehacer.pop()); }

    const oyentes = {};
    function on(ev, fn) { (oyentes[ev] ||= []).push(fn); }
    function avisar(ev, d) { (oyentes[ev] || []).forEach(f => f(d)); }

    function toast(msg, accion) {
      const t = document.createElement('div'); t.className = 'aviso';
      t.innerHTML = `${icono('check')}<span>${msg}</span>`;
      if (accion) { const b = document.createElement('button'); b.textContent = accion.texto; b.onclick = () => { accion.fn(); t.remove(); }; t.append(b); }
      avisos.append(t); setTimeout(() => t.remove(), 3600);
    }

    function setHerramienta(h) {
      estado.herramienta = h;
      document.body.classList.remove('modo-editar', 'modo-texto', 'modo-dibujar');
      if (h === 'editar') document.body.classList.add('modo-editar');
      if (h === 'texto') document.body.classList.add('modo-texto');
      if (h === 'dibujar') document.body.classList.add('modo-dibujar');
      terminarEdicion();
      avisar('herramienta', h);
    }

    function seleccionar(el) {
      deseleccionar(); estado.sel = el; el.classList.add('sel');
      avisar('seleccion', { tipo: el.classList.contains('foto-obj') ? 'imagen' : el.classList.contains('obj-texto') ? 'texto-nuevo' : 'objeto', el });
    }
    function deseleccionar() { lienzo.querySelectorAll('.obj.sel').forEach(o => o.classList.remove('sel')); estado.sel = null; avisar('seleccion', null); }
    function terminarEdicion() { lienzo.querySelectorAll('[data-texto][contenteditable]').forEach(e => { e.removeAttribute('contenteditable'); }); }

    function editarTexto(el) {
      terminarEdicion(); deseleccionar(); guardar();
      el.setAttribute('contenteditable', 'true'); el.focus();
      avisar('seleccion', { tipo: 'texto', el });
    }

    function nuevoObj(pagina, x, y, html, clase, ancho, alto) {
      const o = document.createElement('div'); o.className = `obj ${clase}`;
      o.style.left = x + 'px'; o.style.top = y + 'px'; if (ancho) o.style.width = ancho + 'px'; if (alto) o.style.height = alto + 'px';
      o.innerHTML = html + '<span class="asa" data-asa="nw"></span><span class="asa" data-asa="ne"></span><span class="asa" data-asa="sw"></span><span class="asa" data-asa="se"></span>';
      pagina.append(o); return o;
    }

    function agregarTexto(pagina, x, y) {
      guardar();
      const o = nuevoObj(pagina, x, y, '<div contenteditable="true">Escribe aquí</div>', 'obj-texto');
      seleccionar(o); const d = o.firstChild; d.focus(); document.getSelection().selectAllChildren(d);
      avisar('seleccion', { tipo: 'texto-nuevo', el: o });
    }
    function agregarImagen(src) {
      const p = paginas()[estado.paginaActual] || paginas()[0]; guardar();
      const o = nuevoObj(p, 180, 300, src ? `<img src="${src}" alt="">` : FOTO, 'foto-obj', 260, 160); seleccionar(o);
      toast('Imagen añadida: arrástrala o usa las esquinas para cambiar el tamaño');
    }
    function agregarFirma() {
      const p = paginas()[2]; guardar();
      const o = nuevoObj(p, 70, 176, 'Leonardo V.', 'obj-firma'); seleccionar(o); irAPagina(2);
      toast('Firma colocada en la página 3');
    }
    function pedirImagen() {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => { const f = inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => agregarImagen(r.result); r.readAsDataURL(f); };
      inp.click();
    }

    /* Arrastrar y redimensionar */
    let arr = null;
    lienzo.addEventListener('pointerdown', e => {
      const pag = e.target.closest('.pagina'); if (!pag) return;
      estado.paginaActual = +pag.dataset.n; avisar('pagina', estado.paginaActual);
      const h = estado.herramienta;
      if (h === 'dibujar') { iniciarTrazo(e, pag); return; }
      const obj = e.target.closest('.obj');
      if (obj && !(e.target.isContentEditable)) {
        e.preventDefault(); seleccionar(obj); terminarEdicion();
        const asa = e.target.dataset.asa; const r = obj.getBoundingClientRect();
        arr = { obj, asa, x0: e.clientX, y0: e.clientY, l: obj.offsetLeft, t: obj.offsetTop, w: obj.offsetWidth, hgt: obj.offsetHeight, ratio: r.width / r.height, movido: false, antes: foto() };
        obj.setPointerCapture(e.pointerId); return;
      }
      const t = e.target.closest('[data-texto]');
      if (t && h === 'editar') { if (t.isContentEditable) return; e.preventDefault(); editarTexto(t); return; }
      if (h === 'texto' && !t) { const r = pag.getBoundingClientRect(); agregarTexto(pag, (e.clientX - r.left) / estado.zoom, (e.clientY - r.top) / estado.zoom); setHerramienta('seleccionar'); return; }
      if (!t || !t.isContentEditable) { deseleccionar(); terminarEdicion(); }
    });
    lienzo.addEventListener('dblclick', e => { const t = e.target.closest('[data-texto]'); if (t && !t.isContentEditable) editarTexto(t); });
    window.addEventListener('pointermove', e => {
      if (!arr) return; const dx = (e.clientX - arr.x0) / estado.zoom, dy = (e.clientY - arr.y0) / estado.zoom;
      if (Math.abs(dx) + Math.abs(dy) > 2) arr.movido = true;
      const o = arr.obj;
      if (!arr.asa) { o.style.left = arr.l + dx + 'px'; o.style.top = arr.t + dy + 'px'; return; }
      let w = arr.w + (arr.asa.includes('e') ? dx : -dx); w = Math.max(40, w);
      const hh = o.classList.contains('foto-obj') ? w / arr.ratio : arr.hgt;
      o.style.width = w + 'px'; if (o.classList.contains('foto-obj')) o.style.height = hh + 'px';
      if (arr.asa.includes('w')) o.style.left = arr.l + (arr.w - w) + 'px';
      if (arr.asa.includes('n')) o.style.top = arr.t + (arr.hgt - hh) + 'px';
      avisar('tamano', { w: Math.round(w), h: Math.round(hh) });
    });
    window.addEventListener('pointerup', () => { if (arr && arr.movido) { estado.pila.push(arr.antes); estado.rehacer = []; avisar('cambio'); refrescarMinis(); } arr = null; });

    /* Dibujo a mano */
    function iniciarTrazo(e, pag) {
      guardar(); const svg = pag.querySelector('svg.tinta'); const r = pag.getBoundingClientRect();
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('fill', 'none'); p.setAttribute('stroke', estado.colorTinta || '#c62828'); p.setAttribute('stroke-width', '2.5'); p.setAttribute('stroke-linecap', 'round');
      let d = `M${(e.clientX - r.left) / estado.zoom} ${(e.clientY - r.top) / estado.zoom}`; p.setAttribute('d', d); svg.append(p);
      const mv = ev => { d += ` L${(ev.clientX - r.left) / estado.zoom} ${(ev.clientY - r.top) / estado.zoom}`; p.setAttribute('d', d); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); refrescarMinis(); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    }

    function resaltar() {
      const s = document.getSelection(); if (!s.rangeCount || s.isCollapsed) return toast('Selecciona primero el texto que quieres resaltar');
      const rg = s.getRangeAt(0); if (!rg.commonAncestorContainer.parentElement.closest('.pagina')) return;
      guardar(); const m = document.createElement('mark'); m.className = 'resaltado';
      try { rg.surroundContents(m); } catch { toast('Resalta dentro de un mismo párrafo'); } s.removeAllRanges(); refrescarMinis();
    }

    function borrarSeleccion() {
      if (estado.sel) { guardar(); estado.sel.remove(); deseleccionar(); refrescarMinis(); toast('Elemento eliminado', { texto: 'Deshacer', fn: deshacer }); }
    }

    function setZoom(z) {
      estado.zoom = Math.min(3, Math.max(.4, Math.round(z * 100) / 100));
      lienzo.querySelectorAll('.pagina-marco').forEach(m => { m.style.zoom = estado.zoom; });
      avisar('zoom', estado.zoom);
    }

    function irAPagina(n) { const p = paginas()[n]; if (p) { p.scrollIntoView({ block: 'start' }); estado.paginaActual = n; avisar('pagina', n); } }

    function girarPagina(n) { guardar(); const p = paginas()[n]; const g = ((+p.dataset.giro || 0) + 90) % 360; p.dataset.giro = g; p.style.transform = g ? `rotate(${g}deg) scale(${g % 180 ? .77 : 1})` : ''; refrescarMinis(); }
    function borrarPagina(n) { if (paginas().length === 1) return toast('El documento necesita al menos una página'); guardar(); paginas()[n].parentElement.remove(); renumerar(); toast(`Página ${n + 1} eliminada`, { texto: 'Deshacer', fn: deshacer }); }
    function renumerar() { paginas().forEach((p, i) => { p.dataset.n = i; p.setAttribute('aria-label', `Página ${i + 1}`); }); refrescarMinis(); }

    function refrescarMinis() { avisar('minis', paginas()); }
    function pintarMinis(cont) {
      cont.innerHTML = '';
      paginas().forEach((p, i) => {
        const b = document.createElement('button'); b.className = 'mini'; b.type = 'button';
        b.setAttribute('aria-label', `Ir a la página ${i + 1}`); if (i === estado.paginaActual) b.setAttribute('aria-current', 'true');
        const hoja = document.createElement('div'); hoja.className = 'mini-hoja'; const c = p.cloneNode(true); c.removeAttribute('aria-label'); c.style.transform = p.style.transform; hoja.append(c);
        b.append(hoja, Object.assign(document.createElement('span'), { textContent: i + 1 }));
        b.onclick = () => { irAPagina(i); pintarMinis(cont); };
        cont.append(b);
      });
    }

    function exportar() {
      terminarEdicion(); deseleccionar();
      toast('Guardado como «informe-editado.pdf» en Descargas');
    }
    function abrir() {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/pdf';
      inp.onchange = () => { if (inp.files[0]) toast(`Abierto «${inp.files[0].name}» (en el prototipo se muestra el documento de ejemplo)`); };
      inp.click();
    }

    function tema() { const r = document.documentElement; r.dataset.tema = r.dataset.tema === 'oscuro' ? '' : 'oscuro'; }

    document.addEventListener('keydown', e => {
      const enTexto = e.target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !enTexto) { e.preventDefault(); e.shiftKey ? rehacerF() : deshacer(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !enTexto) { e.preventDefault(); rehacerF(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); exportar(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && !enTexto) borrarSeleccion();
      else if (e.key === 'Escape') { terminarEdicion(); deseleccionar(); setHerramienta('seleccionar'); }
      else if (!enTexto && estado.sel && e.key.startsWith('Arrow')) {
        e.preventDefault(); const paso = e.shiftKey ? 10 : 1; const o = estado.sel;
        if (e.key === 'ArrowLeft') o.style.left = o.offsetLeft - paso + 'px'; if (e.key === 'ArrowRight') o.style.left = o.offsetLeft + paso + 'px';
        if (e.key === 'ArrowUp') o.style.top = o.offsetTop - paso + 'px'; if (e.key === 'ArrowDown') o.style.top = o.offsetTop + paso + 'px';
      }
    });

    lienzo.addEventListener('scroll', () => {
      const top = lienzo.getBoundingClientRect().top + 80; let n = 0;
      paginas().forEach((p, i) => { if (p.getBoundingClientRect().top < top) n = i; });
      if (n !== estado.paginaActual) { estado.paginaActual = n; avisar('pagina', n); }
    }, { passive: true });

    return { estado, on, setHerramienta, deshacer, rehacer: rehacerF, setZoom, irAPagina, girarPagina, borrarPagina, pintarMinis, exportar, abrir, tema, toast, resaltar, borrarSeleccion, agregarImagen, pedirImagen, agregarFirma, paginas, guardar,
      reemplazarSeleccion: () => pedirImagenReemplazo(), estiloTexto };

    function pedirImagenReemplazo() {
      const o = estado.sel; if (!o) return;
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => { const f = inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { guardar(); o.querySelector('svg.foto, img').outerHTML = `<img src="${r.result}" alt="">`; refrescarMinis(); }; r.readAsDataURL(f); };
      inp.click();
    }
    function estiloTexto(prop, val) {
      const el = lienzo.querySelector('[data-texto][contenteditable="true"]') || (estado.sel && estado.sel.classList.contains('obj-texto') ? estado.sel : null);
      if (!el) return toast('Haz clic en un texto para cambiar su formato');
      el.style[prop] = el.style[prop] === val ? '' : val;
    }
  }

  window.crearEditor = crearEditor;
})();
