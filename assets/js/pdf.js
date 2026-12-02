/* Ficha PDF de un proyecto (hoja carta), armada en el navegador con pdfmake a partir de los MISMOS datos que dibuja la página del proyecto:
   siempre refleja lo último publicado (o el borrador, en la vista previa del panel). La librería (~1,7 MB) solo se descarga al tocar el botón.
   Cada tipo de sección del tablero tiene aquí su versión para papel; si se agrega un tipo nuevo en render.js, agréguelo también en SEC. */
(function (root) {
  'use strict';
  var R = root.SETPRender;
  var me = document.currentScript && document.currentScript.src;
  var url = function (p) { return me ? new URL('../../' + p, me).href : p; };

  var CAT = { vias: ['Vías', '#1D4ED8'], semaforos: ['Semáforos', '#00913A'], paraderos: ['Paraderos', '#D98F00'], complementaria: ['Infraestructura complementaria', '#7C3AED'], tecnologia: ['Tecnología', '#BE185D'], patiotalleres: ['Patiotalleres', '#0F766E'] };
  var C = { navy: '#0A1F5C', ink: '#0B1220', muted: '#5A6785', line: '#E2E8F0', soft: '#F4F6FB', royal: '#1D4ED8', green: '#00A830', gold: '#F0A800', pending: '#94A3B8' };
  var TONO = { oscuro: [C.navy, '#fff'], azul: ['#E3EAFB', C.royal], verde: ['#E3F6E9', '#0F7A35'], ambar: ['#FFF3D6', '#8A5A00'], gris: ['#EEF1F6', C.muted] };
  var FASE = { hecho: [C.green, 'Hecho'], 'en curso': [C.royal, 'En curso'], pendiente: [C.pending, 'Pendiente'] };
  var W = 516;                       /* ancho útil: 612 pt de la hoja carta menos 48 pt de margen a cada lado */
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  var str = function (v) { return String(v == null ? '' : v); };
  var has = function (v) { return str(v).trim() !== ''; };
  var paras = function (t) { return str(t).split(/\n{2,}|\r\n\r\n/).map(function (s) { return s.trim(); }).filter(Boolean); };
  var sinVineta = function (t) { return str(t).replace(/^[\s●•◉○·]+/, ''); };   /* la fuente del PDF no trae esos símbolos */
  var fechaLarga = function (d) { d = d instanceof Date ? d : new Date(d); return isNaN(d) ? '' : d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear(); };
  var hora = function (d) { return d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }); };
  var slug = function (t) { return str(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); };

  /* ---------- carga perezosa de la librería ---------- */
  var libP = null;
  function script(src) {
    return new Promise(function (ok, ko) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { ko(new Error('No se pudo cargar ' + src)); }; document.head.appendChild(s); });
  }
  function lib() {
    return libP || (libP = script(url('assets/vendor/pdfmake/pdfmake.min.js')).then(function () { return script(url('assets/vendor/pdfmake/vfs_fonts.js')); })
      .then(function () { return root.pdfMake; }).catch(function (e) { libP = null; throw e; }));
  }

  /* ---------- imágenes: se redibujan en un lienzo (así entran también las WEBP, que el PDF no admite) ---------- */
  /* Todo se pasa a JPEG sobre blanco: con la CSP del sitio (sin worker-src blob:) pdfmake se queda esperando al decodificar PNG */
  function imagen(src, max) {
    return new Promise(function (ok) {
      if (!src) return ok(null);
      var im = new Image();
      im.onload = function () {
        try {
          var k = Math.min(1, (max || 1400) / Math.max(im.naturalWidth || 1, im.naturalHeight || 1));
          var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
          var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
          x.drawImage(im, 0, 0, c.width, c.height);
          ok({ data: c.toDataURL('image/jpeg', 0.86), w: c.width, h: c.height });
        } catch (e) { ok(null); }
      };
      im.onerror = function () { ok(null); };
      im.src = src;
    });
  }

  /* ---------- mapa estático: mosaicos satelitales de Esri + todas las capas dibujadas encima ---------- */
  var TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';
  function mosaico(z, x, y) {
    return new Promise(function (ok) {
      var im = new Image(), t = setTimeout(function () { ok(null); }, 12000);
      im.crossOrigin = 'anonymous';
      im.onload = function () { clearTimeout(t); ok(im); };
      im.onerror = function () { clearTimeout(t); ok(null); };
      im.src = TILE + z + '/' + y + '/' + x;
    });
  }
  function capasCon(b) { return (b.capas || []).filter(function (c) { return c && (c.elementos || []).length; }); }
  async function mapa(b) {
    var L = root.L, capas = capasCon(b);
    if (!L || !capas.length) return null;
    var pr = function (q, z) { return L.CRS.EPSG3857.latLngToPoint(L.latLng(q[0], q[1]), z); };
    var pts = [];
    capas.forEach(function (c) {
      c.elementos.forEach(function (e) {
        if (c.tipo === 'lineas') (e.coords || []).forEach(function (q) { if (isFinite(q[0]) && isFinite(q[1])) pts.push(q); });
        else if (R.num(e.lat) !== null && R.num(e.lon) !== null) pts.push([+e.lat, +e.lon]);
      });
    });
    if (!pts.length) return null;
    var CW = 1600, CH = 900, PAD = 70, z, x0, y0, x1, y1;
    for (z = 17; z >= 3; z--) {
      x0 = y0 = Infinity; x1 = y1 = -Infinity;
      pts.forEach(function (q) { var p = pr(q, z); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
      if (x1 - x0 <= CW - 2 * PAD && y1 - y0 <= CH - 2 * PAD) break;
    }
    var ox = (x0 + x1) / 2 - CW / 2, oy = (y0 + y1) / 2 - CH / 2, n = Math.pow(2, z), lista = [];
    for (var tx = Math.floor(ox / 256); tx <= Math.floor((ox + CW) / 256); tx++) {
      for (var ty = Math.floor(oy / 256); ty <= Math.floor((oy + CH) / 256); ty++) {
        if (ty >= 0 && ty < n) lista.push({ x: ((tx % n) + n) % n, y: ty, dx: tx * 256 - ox, dy: ty * 256 - oy });
      }
    }
    var fondos = await Promise.all(lista.map(function (t) { return mosaico(z, t.x, t.y).then(function (im) { t.im = im; return t; }); }));
    function pintar(conFondo) {
      var c = document.createElement('canvas'); c.width = CW; c.height = CH;
      var x = c.getContext('2d');
      x.fillStyle = '#DCE3EE'; x.fillRect(0, 0, CW, CH);
      if (conFondo) fondos.forEach(function (t) { if (t.im) x.drawImage(t.im, t.dx, t.dy); });
      x.lineCap = x.lineJoin = 'round';
      capas.forEach(function (cp) {
        if (cp.tipo !== 'lineas') return;
        cp.elementos.forEach(function (e) {
          var cs = (e.coords || []).filter(function (q) { return isFinite(q[0]) && isFinite(q[1]); }).map(function (q) { return pr(q, z); });
          if (cs.length < 2) return;
          [[13, 'rgba(255,255,255,.85)'], [7, R.ESTADO_LINEA[e.estado] || R.ESTADO_LINEA.pendiente]].forEach(function (s) {
            x.beginPath(); cs.forEach(function (p, i) { if (i) x.lineTo(p.x - ox, p.y - oy); else x.moveTo(p.x - ox, p.y - oy); });
            x.lineWidth = s[0]; x.strokeStyle = s[1]; x.stroke();
          });
        });
      });
      capas.forEach(function (cp) {
        if (cp.tipo === 'lineas') return;
        var muchos = cp.elementos.length > 300;
        x.fillStyle = R.HEX[cp.color] || R.HEX.azul; x.strokeStyle = '#fff'; x.lineWidth = muchos ? 2 : 4;
        cp.elementos.forEach(function (e) {
          if (R.num(e.lat) === null || R.num(e.lon) === null) return;
          var p = pr([+e.lat, +e.lon], z);
          x.beginPath(); x.arc(p.x - ox, p.y - oy, muchos ? 6 : 12, 0, 2 * Math.PI); x.fill(); x.stroke();
        });
      });
      var a = conFondo ? 'Imágenes © Esri' : 'Sin imagen satelital de fondo';
      x.font = '600 22px sans-serif'; var aw = x.measureText(a).width + 24;
      x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(CW - aw, CH - 36, aw, 36);
      x.fillStyle = '#334155'; x.fillText(a, CW - aw + 12, CH - 11);
      return c.toDataURL('image/jpeg', 0.85);
    }
    try { return { data: pintar(true), w: CW, h: CH }; } catch (e) { return { data: pintar(false), w: CW, h: CH }; }   /* si el lienzo queda "contaminado", va sin fondo */
  }

  /* ---------- piezas de diseño ---------- */
  var sinBordes = { hLineWidth: function () { return 0; }, vLineWidth: function () { return 0; }, paddingLeft: function () { return 0; }, paddingRight: function () { return 0; }, paddingTop: function () { return 0; }, paddingBottom: function () { return 0; } };
  function pastilla(texto, fondo, color) {
    return { width: 'auto', table: { body: [[{ text: texto, color: color || '#fff', bold: true, fontSize: 8.5, fillColor: fondo, margin: [7, 3, 7, 3] }]] }, layout: sinBordes };
  }
  function fila(items, gap, margin) { return { columns: items, columnGap: gap || 6, margin: margin || [0, 0, 0, 0] }; }
  /* reparte tarjetas en filas de n columnas del mismo ancho */
  function rejilla(items, n, gap) {
    var out = [];
    for (var i = 0; i < items.length; i += n) {
      var cols = items.slice(i, i + n).map(function (it) { return { width: '*', stack: [it] }; });
      while (cols.length < n) cols.push({ width: '*', text: '' });
      out.push({ columns: cols, columnGap: gap || 8, margin: [0, 0, 0, gap || 8] });
    }
    return out;
  }
  function caja(contenido, fondo, borde) {
    return { unbreakable: true, table: { widths: ['*'], body: [[{ stack: contenido, fillColor: fondo || C.soft, margin: [9, 7, 9, 8] }]] },
      layout: { hLineWidth: function () { return borde ? 1 : 0; }, vLineWidth: function () { return borde ? 1 : 0; }, hLineColor: function () { return borde; }, vLineColor: function () { return borde; }, paddingLeft: function () { return 0; }, paddingRight: function () { return 0; }, paddingTop: function () { return 0; }, paddingBottom: function () { return 0; } } };
  }
  var nota = function (t) { return has(t) ? { text: str(t), fontSize: 7.5, color: C.muted, italics: true, margin: [0, 4, 0, 0] } : null; };
  var limpia = function (a) { return a.filter(function (x) { return x !== null && x !== undefined && x !== ''; }); };

  function icono(tipo) {
    var m = /^<svg[^>]*>([\s\S]*)<\/svg>$/.exec(R.icon(tipo)), trazos = m ? m[1] : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="' + C.navy + '"/>' +
      '<g transform="translate(5 5) scale(.5833)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + trazos + '</g></svg>';
  }
  function cabeza(titulo, sub, tipo) {
    return { headlineLevel: 1, margin: [0, 16, 0, 8], columns: [
      { svg: icono(tipo), width: 20 },
      { width: '*', margin: [8, 0, 0, 0], stack: limpia([{ text: titulo, fontSize: 12.5, bold: true, color: C.navy }, has(sub) ? { text: sub, fontSize: 8.5, color: C.muted, margin: [0, 1, 0, 0] } : null]) }
    ] };
  }
  function anillo(v) {
    var r = 26, c = 32, s = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="' + r + '" fill="none" stroke="#E2E8F0" stroke-width="7"/>';
    if (v !== null && v > 0) {
      if (v >= 99.95) s += '<circle cx="32" cy="32" r="' + r + '" fill="none" stroke="' + C.green + '" stroke-width="7"/>';
      else {
        var a = (v / 100) * 2 * Math.PI - Math.PI / 2, x = c + r * Math.cos(a), y = c + r * Math.sin(a);
        s += '<path d="M32 ' + (c - r) + ' A' + r + ' ' + r + ' 0 ' + (v > 50 ? 1 : 0) + ' 1 ' + x.toFixed(2) + ' ' + y.toFixed(2) + '" fill="none" stroke="' + C.green + '" stroke-width="7" stroke-linecap="round"/>';
      }
    }
    return s + '</svg>';
  }
  function dona(partes, pal) {
    var tot = partes.reduce(function (a, x) { return a + x.v; }, 0), r = 52, c = 70, ang = -Math.PI / 2;
    var s = '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140" viewBox="0 0 140 140">';
    partes.forEach(function (p, i) {
      var col = pal[i % pal.length], d = p.v / tot * 2 * Math.PI;
      if (d >= 2 * Math.PI - 1e-6) { s += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="30"/>'; return; }
      var x0 = c + r * Math.cos(ang), y0 = c + r * Math.sin(ang), x1 = c + r * Math.cos(ang + d), y1 = c + r * Math.sin(ang + d);
      s += '<path d="M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + (d > Math.PI ? 1 : 0) + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2) + '" fill="none" stroke="' + col + '" stroke-width="30"/>';
      ang += d;
    });
    return s + '</svg>';
  }
  var cuadrito = function (col) { return { canvas: [{ type: 'rect', x: 0, y: 1.5, w: 8, h: 8, r: 2, color: col }], width: 10 }; };
  var pct = function (n) { return n.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + '%'; };

  /* ---------- secciones (una por tipo, en el mismo orden de datos que render.js) ---------- */
  var SEC = {};
  SEC.kpis = function (b) {
    var t = (b.tarjetas || []).filter(function (c) { return c && c.titulo && has(c.valor); });
    var n = t.length <= 3 ? Math.max(t.length, 1) : t.length === 4 ? 2 : 3;
    return rejilla(t.map(function (c) {
      var v = str(c.valor);
      return { unbreakable: true, table: { widths: [4, '*'], body: [[{ text: '', fillColor: R.HEX[c.color] || C.navy }, { fillColor: C.soft, margin: [8, 6, 8, 7], stack: limpia([
        { text: str(c.titulo), fontSize: 8, bold: true, color: C.muted },
        { text: limpia([{ text: v, fontSize: v.length > 12 ? 12 : v.length > 8 ? 14 : 18, bold: true, color: C.navy }, has(c.unidad) ? { text: ' ' + c.unidad, fontSize: 9, bold: true, color: C.muted } : null]), margin: [0, 2, 0, 0] },
        has(c.nota) ? { text: str(c.nota), fontSize: 7.5, color: C.muted, margin: [0, 2, 0, 0] } : null
      ]) }]] }, layout: sinBordes };
    }), n);
  };
  SEC.progreso = function (b) {
    return (b.filas || []).filter(function (r) { return r && r.nombre; }).map(function (r) {
      var p = R.num(r.porcentaje), pp = p === null ? null : Math.max(0, Math.min(100, p));
      return { unbreakable: true, margin: [0, 0, 0, 7], stack: limpia([
        { columns: [{ text: str(r.nombre), fontSize: 9.5, bold: true, color: C.ink }, { width: 'auto', text: limpia([pp !== null ? { text: pct(pp) + ' ', bold: true, color: C.navy } : null, { text: str(r.texto), color: C.muted }]), fontSize: 9 }] },
        pp !== null ? { canvas: [{ type: 'rect', x: 0, y: 0, w: W, h: 6, r: 3, color: C.line }].concat(pp > 0 ? [{ type: 'rect', x: 0, y: 0, w: Math.max(6, W * pp / 100), h: 6, r: 3, color: C.royal }] : []), margin: [0, 3, 0, 0] } : null
      ]) };
    });
  };
  SEC.datos = function (b) {
    var t = (b.tarjetas || []).filter(function (c) { return c && ((c.filas || []).some(function (r) { return r && r.etiqueta && has(r.valor); }) || c.nota); });
    var tarjeta = function (c) {
      var filas = (c.filas || []).filter(function (r) { return r && r.etiqueta && has(r.valor); });
      return caja(limpia([
        has(c.titulo) ? { text: str(c.titulo), fontSize: 10, bold: true, color: C.navy, margin: [0, 0, 0, 4] } : null,
        filas.length ? { table: { widths: t.length > 1 ? ['*'] : [170, '*'], body: filas.map(function (r) {
          return t.length > 1 ? [{ stack: [{ text: str(r.etiqueta), fontSize: 7.5, bold: true, color: C.muted }, { text: str(r.valor), fontSize: 9.5, color: C.ink }], margin: [0, 3, 0, 3] }]
            : [{ text: str(r.etiqueta), fontSize: 8.5, bold: true, color: C.muted, margin: [0, 3, 0, 3] }, { text: str(r.valor), fontSize: 9.5, color: C.ink, margin: [0, 3, 0, 3] }];
        }) }, layout: { hLineWidth: function (i, node) { return i > 0 && i < node.table.body.length ? 0.6 : 0; }, vLineWidth: function () { return 0; }, hLineColor: function () { return C.line; }, paddingLeft: function () { return 0; }, paddingRight: function (i) { return i === 0 ? 8 : 0; } } } : null,
        nota(c.nota)
      ]));
    };
    return t.length === 1 ? [tarjeta(t[0])] : rejilla(t.map(tarjeta), 2);
  };
  var PAL = ['#1D4ED8', '#0A1F5C', '#F0A800', '#00A830', '#94A3B8', '#166534', '#D98F00', '#5B8DEF'];
  SEC.torta = function (b) {
    var partes = (b.partes || []).map(function (x) { return { e: x.etiqueta, v: R.num(x.valor, 0) }; }).filter(function (x) { return x.e && x.v > 0; });
    var tot = partes.reduce(function (a, x) { return a + x.v; }, 0);
    return [{ unbreakable: true, columns: [{ svg: dona(partes, PAL), width: 130 }, { width: '*', margin: [16, 10, 0, 0], table: { widths: [10, '*', 'auto'], body: partes.map(function (x, i) {
      return [cuadrito(PAL[i % PAL.length]), { text: str(x.e), fontSize: 9, color: C.ink }, { text: pct(x.v / tot * 100), fontSize: 9, bold: true, color: C.navy }];
    }) }, layout: { hLineWidth: function () { return 0; }, vLineWidth: function () { return 0; }, paddingTop: function () { return 3; }, paddingBottom: function () { return 3; } } }] }];
  };
  SEC.cronograma = function (b) {
    var rows = (b.fases || []).map(function (f) { return { n: f.nombre, d: f.detalle, a: Date.parse(f.inicio), z: Date.parse(f.fin), s: f.estado, i: f.inicio, f: f.fin }; })
      .filter(function (f) { return f.n && isFinite(f.a) && isFinite(f.z) && f.z >= f.a; });
    var min = Math.min.apply(null, rows.map(function (r) { return r.a; })), max = Math.max.apply(null, rows.map(function (r) { return r.z; })), span = Math.max(max - min, 864e5), BW = 170;
    var cab = function (t) { return { text: t, fontSize: 7.5, bold: true, color: C.muted }; };
    var body = [[cab('FASE'), cab('PERIODO'), cab('ESTADO'), cab('LÍNEA DE TIEMPO')]].concat(rows.map(function (r) {
      var e = FASE[r.s] || FASE.pendiente, l = (r.a - min) / span * BW, w = Math.max((r.z - r.a) / span * BW, 4);
      return [
        { stack: limpia([{ text: str(r.n), fontSize: 9, bold: true, color: C.ink }, has(r.d) ? { text: str(r.d), fontSize: 7.5, color: C.muted } : null]) },
        { text: R.fmtFecha(r.i) + ' a ' + R.fmtFecha(r.f), fontSize: 8, color: C.ink },
        { text: e[1], fontSize: 8, bold: true, color: e[0] },
        { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="' + BW + '" height="12"><rect x="0" y="5" width="' + BW + '" height="2" fill="#E2E8F0"/><rect x="' + l.toFixed(1) + '" y="1" width="' + Math.min(w, BW - l).toFixed(1) + '" height="10" rx="3" fill="' + e[0] + '"/></svg>', width: BW, margin: [0, 2, 0, 0] }
      ];
    }));
    return [{ table: { headerRows: 1, dontBreakRows: true, widths: [140, 98, 52, BW], body: body }, layout: { hLineWidth: function (i) { return i === 1 ? 1 : i > 1 ? 0.5 : 0; }, vLineWidth: function () { return 0; }, hLineColor: function () { return C.line; }, paddingTop: function () { return 4; }, paddingBottom: function () { return 4; } } },
      { text: 'Línea de tiempo del ' + R.fmtFecha(new Date(min).toISOString()) + ' al ' + R.fmtFecha(new Date(max).toISOString()) + '.', fontSize: 7.5, color: C.muted, margin: [0, 4, 0, 0] }];
  };
  SEC.cifras = function (b) {
    var t = (b.tarjetas || []).filter(function (c) { return c && has(c.valor); });
    return rejilla(t.map(function (c) { return caja([{ text: str(c.valor), fontSize: 16, bold: true, color: C.navy, alignment: 'center' }, { text: str(c.etiqueta), fontSize: 8, color: C.muted, alignment: 'center', margin: [0, 2, 0, 0] }]); }), Math.min(Math.max(t.length, 1), 4));
  };
  SEC.texto = function (b, im) {
    var fig = figura(b.imagen, im, W, 300);
    return limpia([fig].concat(paras(b.texto).map(function (t) { return { text: t, fontSize: 9.5, color: C.ink, lineHeight: 1.3, margin: [0, 0, 0, 6] }; })));
  };
  SEC.tarjetas = function (b) {
    var it = (b.items || []).filter(function (c) { return c && c.titulo; });
    return rejilla(it.map(function (c) {
      return caja(limpia([
        has(c.etiqueta) ? { text: str(c.etiqueta).toUpperCase(), fontSize: 7, bold: true, color: '#8A5A00', characterSpacing: 0.6, margin: [0, 0, 0, 2] } : null,
        { text: str(c.titulo), fontSize: 10, bold: true, color: C.navy },
        has(c.texto) ? { text: str(c.texto), fontSize: 8.5, color: C.ink, margin: [0, 3, 0, 0] } : null,
        (has(c.dato) || has(c.dato_nota)) ? { text: limpia([{ text: str(c.dato), fontSize: 12, bold: true, color: C.navy }, has(c.dato_nota) ? { text: '  ' + c.dato_nota, fontSize: 7.5, color: C.muted } : null]), margin: [0, 4, 0, 0] } : null
      ]), c.destacado ? '#FFF7E0' : C.soft, c.destacado ? C.gold : null);
    }), 2);
  };
  SEC.destacado = function (b) {
    var st = (b.cifras || []).filter(function (c) { return c && c.valor; });
    return [caja(limpia([
      has(b.etiqueta) ? { text: str(b.etiqueta).toUpperCase(), fontSize: 7.5, bold: true, color: C.gold, characterSpacing: 0.8 } : null,
      { text: str(b.destacado_titulo || b.titulo), fontSize: 13, bold: true, color: '#fff', margin: [0, 2, 0, 0] },
      has(b.texto) ? { text: str(b.texto), fontSize: 9, color: '#E6ECF7', lineHeight: 1.25, margin: [0, 5, 0, 0] } : null,
      st.length ? { columns: st.map(function (c) { return { width: '*', stack: [{ text: str(c.valor), fontSize: 14, bold: true, color: '#8CF0A8' }, { text: str(c.texto), fontSize: 8, color: '#E6ECF7' }] }; }), columnGap: 10, margin: [0, 8, 0, 0] } : null,
      (b.etiquetas || []).filter(Boolean).length ? { text: b.etiquetas.filter(Boolean).join('  ·  '), fontSize: 8, color: '#C9D4EA', margin: [0, 8, 0, 0] } : null,
      has(b.fuente) ? { text: str(b.fuente), fontSize: 7, color: '#AFBEDB', margin: [0, 6, 0, 0] } : null
    ]), C.navy)];
  };
  SEC.galeria = function (b, im) {
    var g = (b.imagenes || []).map(function (i) { return figura(i, im, 250, 190); }).filter(Boolean);
    return rejilla(g, 2, 10);
  };
  SEC.documentos = function (b) {
    var d = (b.items || []).filter(function (x) { return x && x.nombre && /^https?:\/\//i.test(x.url || ''); });
    return d.map(function (x) {
      return { unbreakable: true, margin: [0, 0, 0, 6], stack: limpia([
        { text: str(x.nombre), fontSize: 9.5, bold: true, color: C.royal, link: x.url },
        has(x.detalle) ? { text: str(x.detalle), fontSize: 8, color: C.muted } : null,
        { text: x.url, fontSize: 7, color: C.muted, link: x.url }
      ]) };
    });
  };
  var INTERACTIVO = /interactiv|desplaza|zoom|haz clic|toca |casilla|marca la/i;   /* ponytail: frases de uso del mapa en pantalla; no aplican al papel */
  SEC.mapa = function (b, im) {
    var capas = capasCon(b), m = im['mapa:' + b.id];
    var leyenda = capas.map(function (c) {
      var lineas = c.tipo === 'lineas';
      var cuenta = c.elementos.length.toLocaleString('es-CO') + (lineas ? (c.elementos.length === 1 ? ' tramo' : ' tramos') : (c.elementos.length === 1 ? ' punto' : ' puntos'));
      var marcas = lineas ? Object.keys(R.ESTADO_LINEA).filter(function (k) { return c.elementos.some(function (e) { return (e.estado || 'pendiente') === k; }); })
        .map(function (k) { var n = c.elementos.filter(function (e) { return (e.estado || 'pendiente') === k; }).length; return [cuadrito(R.ESTADO_LINEA[k]), { width: 'auto', text: k.charAt(0).toUpperCase() + k.slice(1) + ' (' + n + ')', fontSize: 8, color: C.muted, margin: [0, 0, 8, 0] }]; })
        .reduce(function (a, x) { return a.concat(x); }, []) : [cuadrito(R.HEX[c.color] || R.HEX.azul)];
      return { columns: marcas.concat([{ width: '*', text: [{ text: str(c.nombre || 'Capa'), bold: true }, ' · ' + cuenta], fontSize: 8.5, color: C.ink }]), columnGap: 3, margin: [0, 0, 0, 3] };
    });
    var txt = paras(b.nota).join(' ').replace(/\.\s+(?=[A-ZÁÉÍÓÚÑ¿¡(])/g, '.\u0001').split('\u0001').map(function (s) { return s.trim(); }).filter(function (s) { return s && !INTERACTIVO.test(s); }).join(' ');
    return limpia([
      m ? { image: m.data, width: W, margin: [0, 0, 0, 6] } : { text: 'No fue posible dibujar el mapa en este momento; las capas y su contenido se listan a continuación.', fontSize: 8, color: C.muted, italics: true, margin: [0, 0, 0, 6] },
      { stack: leyenda },
      capas.some(function (c) { return c.apagada; }) ? { text: 'En la ficha se muestran todas las capas, incluidas las que en el tablero aparecen apagadas al abrir el mapa.', fontSize: 7.5, color: C.muted, margin: [0, 2, 0, 0] } : null,
      txt ? nota(txt) : null
    ]);
  };
  function figura(img, im, ancho, alto) {
    var u = R.imgUrl(img), d = u && im['img:' + u];
    if (!d) return null;
    var pie = limpia([has(img.pie) ? str(img.pie) : null, (has(img.credito) || has(img.licencia)) ? 'Foto: ' + limpia([img.credito, img.licencia].map(function (x) { return has(x) ? str(x) : null; })).join(' · ') : null]).join(' — ');
    return { unbreakable: true, margin: [0, 0, 0, 8], stack: limpia([{ image: d.data, fit: [ancho, alto], alignment: 'center' }, pie ? { text: pie, fontSize: 7.5, color: C.muted, margin: [0, 3, 0, 0], link: has(img.enlace) ? img.enlace : undefined } : null]) };
  }

  /* ---------- documento ---------- */
  function portada(p, cat, img) {
    var h = p.portada || {}, v = h.valores || {}, et = v.etiquetas || {}, ob = R.num(v.obra), it = R.num(v.interventoria);
    var titulo = h.titulo || (p.nombre + (p.fase ? ' — ' + p.fase : ''));
    var estado = [pastilla(p.estado || 'Sin estado', cat[1])];
    if (has(p.hito)) estado.push(pastilla(p.hito, '#E3F6E9', '#0F7A35'));
    var chips = (h.chips || []).filter(function (c) { return c && has(c.texto) && sinVineta(c.texto).trim().toLowerCase() !== String(p.estado || '').trim().toLowerCase(); }).map(function (c) { var t = TONO[c.tono] || TONO.oscuro; return pastilla(sinVineta(c.texto), t[0], t[1]); });
    var datos = (h.datos || []).filter(function (d) { return d && d.etiqueta && has(d.valor); }).map(function (d) { return [str(d.etiqueta), str(d.valor)]; });
    if (ob !== null) datos.push([et.obra || 'Contrato de obra', R.fmtM(ob)]);
    if (it !== null) datos.push([et.interventoria || 'Contrato de interventoría', R.fmtM(it)]);
    if (ob !== null && it !== null) datos.push([et.total || 'Valor del proyecto', R.fmtM(Math.round((ob + it) * 10) / 10)]);
    var celdas = datos.map(function (d) { return { margin: [0, 4, 0, 4], stack: [{ text: d[0].toUpperCase(), fontSize: 7, bold: true, color: C.muted, characterSpacing: 0.4 }, { text: d[1], fontSize: 10.5, bold: true, color: C.ink, margin: [0, 1, 0, 0] }] }; });
    var tabla = [];
    for (var i = 0; i < celdas.length; i += 2) tabla.push([celdas[i], celdas[i + 1] || { text: '' }]);
    var ind = ['EyD', 'Físico', 'Financiero'].map(function (n) {
      var x = (h.indicadores || []).filter(function (i) { return i && str(i.nombre).toLowerCase() === n.toLowerCase(); })[0] || { nombre: n, valor: null, texto: 'Sin dato' };
      var val = R.num(x.valor); val = val === null ? null : Math.max(0, Math.min(100, val));
      return { width: '*', alignment: 'center', stack: limpia([{ svg: anillo(val), width: 46, alignment: 'center' }, { text: val === null ? '—' : pct(val), fontSize: 13, bold: true, color: val > 0 ? C.green : C.pending, alignment: 'center', margin: [0, 3, 0, 0] },
        { text: n, fontSize: 8.5, bold: true, color: C.navy, alignment: 'center' }, has(x.texto) ? { text: str(x.texto), fontSize: 7.5, color: C.muted, alignment: 'center' } : null]) };
    });
    return limpia([
      { text: cat[0].toUpperCase(), fontSize: 8, bold: true, color: cat[1], characterSpacing: 1.4 },
      { text: titulo, fontSize: 19, bold: true, color: C.navy, margin: [0, 3, 0, 0], lineHeight: 1.05 },
      h.titulo ? { text: p.nombre + (p.fase ? ' · ' + p.fase : ''), fontSize: 9.5, color: C.muted, margin: [0, 3, 0, 0] } : null,
      fila(estado, 6, [0, 9, 0, 0]), chips.length ? fila(chips, 5, [0, 5, 0, 0]) : null,
      paras(h.descripcion).length ? { stack: paras(h.descripcion).map(function (t) { return { text: t, fontSize: 10, color: C.ink, lineHeight: 1.3, margin: [0, 0, 0, 5] }; }), margin: [0, 10, 0, 0] } : null,
      has(v.nota) ? nota(v.nota) : null,
      tabla.length ? { margin: [0, 8, 0, 0], table: { widths: ['*', '*'], body: tabla }, layout: { hLineWidth: function (i, node) { return i > 0 && i < node.table.body.length ? 0.6 : 0; }, vLineWidth: function () { return 0; }, hLineColor: function () { return C.line; }, paddingLeft: function (i) { return i ? 10 : 0; } } } : null,
      { unbreakable: true, margin: [0, 12, 0, 0], stack: [{ text: 'Indicadores de avance', fontSize: 9, bold: true, color: C.navy, margin: [0, 0, 0, 6] }, caja([{ columns: ind }])] }
    ]);
  }

  async function descargar(p, info) {
    info = info || {};
    var pdfMake = await lib();
    var cat = CAT[p.categoria] || CAT.vias, ahora = new Date();
    var bloques = (p.bloques || []).filter(function (b) { return b && SEC[b.tipo] && R.conContenido(b); });

    /* imágenes que necesita el documento: logos, fotos de las secciones y mapas */
    var im = {}, tareas = [];
    var pedir = function (u, max) { if (u && !im['img:' + u]) { im['img:' + u] = null; tareas.push(imagen(u, max).then(function (d) { im['img:' + u] = d; })); } };
    pedir(url('img/setp-logo-color.png'), 500); pedir(url('img/alcaldia.png'), 400);
    bloques.forEach(function (b) {
      if (b.tipo === 'texto' && b.imagen) pedir(R.imgUrl(b.imagen), 1400);
      if (b.tipo === 'galeria') (b.imagenes || []).forEach(function (i) { pedir(R.imgUrl(i), 1100); });
      if (b.tipo === 'mapa') tareas.push(mapa(b).then(function (m) { im['mapa:' + b.id] = m; }).catch(function () { im['mapa:' + b.id] = null; }));
    });
    await Promise.all(tareas);
    var logoS = im['img:' + url('img/setp-logo-color.png')], logoA = im['img:' + url('img/alcaldia.png')];

    var cuerpo = portada(p, cat, im);
    bloques.forEach(function (b) {
      cuerpo.push(cabeza(str(b.titulo || ({ mapa: 'Mapa', cronograma: 'Cronograma', documentos: 'Documentos' })[b.tipo] || ''), b.subtitulo, b.tipo));
      cuerpo = cuerpo.concat(SEC[b.tipo](b, im));
      if (b.tipo !== 'mapa' && b.tipo !== 'datos') { var n = nota(b.nota); if (n) cuerpo.push(n); }
    });
    var enlace = info.enlace || (location.origin + location.pathname + '#/p/' + p.id);
    cuerpo.push({ unbreakable: true, margin: [0, 20, 0, 0], stack: [
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: W, y2: 0, lineWidth: 0.6, lineColor: C.line }] },
      { margin: [0, 6, 0, 0], fontSize: 7.5, color: C.muted, lineHeight: 1.3, text: [
        'Ficha generada el ' + fechaLarga(ahora) + ' a las ' + hora(ahora) + ' desde el Tablero de Seguimiento de Proyectos del SETP Ibagué',
        info.actualizado ? ', con la información publicada el ' + fechaLarga(info.actualizado) + '. ' : '. ',
        info.borrador ? 'Es una VISTA PREVIA del borrador: todavía no es información publicada. ' : '',
        'La versión vigente se consulta en ', { text: enlace, color: C.royal, link: enlace }, '.'
      ] }
    ] });

    var doc = {
      pageSize: 'LETTER', pageMargins: [48, 84, 48, 56],
      info: { title: p.nombre + (p.fase ? ' — ' + p.fase : ''), author: 'SETP Ibagué', subject: 'Ficha de proyecto — Tablero de Seguimiento SETP', creator: 'Tablero de Seguimiento de Proyectos SETP' },
      defaultStyle: { font: 'Roboto', fontSize: 10, color: C.ink },
      images: limpia([logoS ? ['logoS', logoS.data] : null, logoA ? ['logoA', logoA.data] : null]).reduce(function (o, x) { o[x[0]] = x[1]; return o; }, {}),
      header: function () {
        return { margin: [48, 22, 48, 0], stack: [
          { columns: limpia([
            logoS ? { image: 'logoS', fit: [110, 36], width: 110 } : { text: '', width: 110 },
            { width: '*', alignment: 'center', margin: [0, 4, 0, 0], stack: [{ text: 'TABLERO DE SEGUIMIENTO DE PROYECTOS', fontSize: 8.5, bold: true, color: C.navy, characterSpacing: 0.8 }, { text: 'Sistema Estratégico de Transporte Público · Ibagué', fontSize: 7.5, color: C.muted, margin: [0, 2, 0, 0] }] },
            logoA ? { image: 'logoA', fit: [110, 36], width: 110, alignment: 'right' } : { text: '', width: 110 }
          ]) },
          { canvas: [{ type: 'rect', x: 0, y: 0, w: W, h: 2.5, color: cat[1] }], margin: [0, 8, 0, 0] }
        ] };
      },
      footer: function (pag, total) {
        return { margin: [48, 18, 48, 0], columns: [
          { text: (info.borrador ? 'VISTA PREVIA DEL BORRADOR · ' : '') + p.nombre + (p.fase ? ' · ' + p.fase : ''), fontSize: 7, color: C.muted },
          { width: 'auto', text: 'Página ' + pag + ' de ' + total, fontSize: 7, color: C.muted, bold: true }
        ], columnGap: 10 };
      },
      /* un título de sección nunca queda solo al pie de una hoja */
      /* un título de sección no queda solo al pie de la página: si está muy abajo, o si nada de su contenido cabe debajo de él, pasa a la siguiente */
      pageBreakBefore: function (nodo, f) {
        if (nodo.headlineLevel !== 1 || !nodo.startPosition) return false;
        if (nodo.startPosition.top > 792 - 56 - 130) return true;
        var y = nodo.startPosition.top + 26;   /* las líneas del propio título empiezan antes de eso */
        return !!f && f.getNodesOnNextPage().length > 0 && !f.getFollowingNodesOnPage().some(function (n) { return n.startPosition && n.startPosition.top > y; });
      },
      content: cuerpo
    };
    var nombre = ['Ficha-SETP', slug(p.nombre), slug(p.fase), ahora.toISOString().slice(0, 10)].filter(Boolean).join('_') + '.pdf';
    await pdfMake.createPdf(doc).download(nombre);
    return nombre;
  }

  /* Botón «Descargar ficha PDF» (lo dibuja render.js en la portada del proyecto) */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-pdf]');
    if (!b || b.getAttribute('aria-busy') === 'true') return;
    var id = b.getAttribute('data-pdf'), S = root.SETP;
    var p = (S && S.find && S.find(id)) || (root.SETPVista && root.SETPVista.p && root.SETPVista.p.id === id ? root.SETPVista.p : null);
    if (!p) return;
    var lbl = b.querySelector('.lbl') || b, txt0 = lbl.textContent;
    b.setAttribute('aria-busy', 'true'); b.classList.add('busy'); lbl.textContent = 'Preparando el PDF…';
    descargar(p, { actualizado: S && S.data && !S.isPreview ? S.data.actualizado : null, borrador: !S || !!S.isPreview })
      .then(function () { lbl.textContent = 'PDF descargado'; })
      .catch(function (err) { if (root.console) console.error(err); lbl.textContent = 'No se pudo generar. Intenta de nuevo'; })
      .then(function () { setTimeout(function () { lbl.textContent = txt0; b.removeAttribute('aria-busy'); b.classList.remove('busy'); }, 2600); });
  });

  root.SETPPdf = { descargar: descargar };
})(window);
