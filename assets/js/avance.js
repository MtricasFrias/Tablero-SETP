/* Tecnología (avances ya hechos, p. ej. rutas en Google Maps): los beneficios se muestran con íconos y el paso a paso con un
   celular animado que cambia de pantalla en cada paso. render.js lo usa para las secciones de tarjetas de las páginas de Tecnología:
   si alguna tarjeta tiene la etiqueta «Paso N» la sección es un paso a paso (las tarjetas destacadas salen como consejo); si no, son beneficios. */
(function (root) {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var MAG = '#BE185D', NAVY = '#1E3A8A', TINTA = '#0B1220', GRIS = '#8A94AD';

  /* ---------- beneficios: un ícono según el título ---------- */
  var IC = {
    bus: '<rect x="12" y="7" width="24" height="29" rx="6" fill="#F26A1B"/><rect x="15.5" y="12" width="17" height="10" rx="2.5" fill="#2B3A55"/><rect x="18" y="9" width="12" height="2" rx="1" fill="#FFC531"/><rect x="12" y="25" width="24" height="2.4" fill="#fff"/><circle cx="17.5" cy="31" r="2" fill="#FFE08A"/><circle cx="30.5" cy="31" r="2" fill="#FFE08A"/><rect x="14" y="36" width="5" height="5" rx="1.5" fill="#1E2433"/><rect x="29" y="36" width="5" height="5" rx="1.5" fill="#1E2433"/>',
    parada: '<path d="M13 42V17" stroke="#7E8AA3" stroke-width="3" stroke-linecap="round"/><rect x="5" y="7" width="16" height="13" rx="3.5" fill="#1E3A8A"/><rect x="8.5" y="10" width="9" height="6" rx="1.5" fill="#fff"/><path d="M33 10c-5 0-8.6 3.6-8.6 8.3 0 6.2 8.6 14 8.6 14s8.6-7.8 8.6-14c0-4.7-3.6-8.3-8.6-8.3z" fill="#BE185D"/><circle cx="33" cy="18.3" r="3.2" fill="#fff"/><path d="M22 41h22" stroke="#BE185D" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 5"/>',
    reloj: '<circle cx="24" cy="25" r="15" fill="#fff" stroke="#BE185D" stroke-width="3.2"/><path d="M24 16.5V25l5.5 3.5" stroke="#1E3A8A" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M17 6.5h14" stroke="#BE185D" stroke-width="3.2" stroke-linecap="round"/>',
    mapa: '<path d="M6 13l11-4.5 14 4.5 11-4.5v27l-11 4.5-14-4.5-11 4.5z" fill="#fff" stroke="#BE185D" stroke-width="2.8" stroke-linejoin="round"/><path d="M17 8.5v27M31 13v27" stroke="#F3B6D2" stroke-width="2.4"/><path d="M11 30c4-1 6-6 10-7s6 3 10 1 4-7 6-8" fill="none" stroke="#1E3A8A" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 4.5"/>',
    celular: '<rect x="14" y="5" width="20" height="38" rx="5" fill="#1E2433"/><rect x="16.8" y="10" width="14.4" height="27" rx="2" fill="#E3F1DA"/><path d="M20 32l4-7 3 3.5 3-8" fill="none" stroke="#BE185D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="36" cy="11" r="7.5" fill="#16A34A"/><path d="M32.6 11.2l2.3 2.3 4.3-4.6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    confianza: '<path d="M24 41S8 32 8 20.5A8.5 8.5 0 0 1 24 16a8.5 8.5 0 0 1 16 4.5C40 32 24 41 24 41z" fill="#BE185D"/><path d="M17.5 23.5l4.5 4.5 8.5-9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
    ok: '<circle cx="24" cy="24" r="16" fill="#BE185D"/><path d="M16.5 24.5l5 5 10-10.5" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  function icono(t) {
    t = String(t || '').toLowerCase();
    var k = /buseta|\bbus\b/.test(t) ? 'bus' : /subir|bajar|paradero/.test(t) ? 'parada' : /antes|planea|salir|tiempo/.test(t) ? 'reloj' :
      /ciudad|conozca|turista|visitante/.test(t) ? 'mapa' : /gratis|celular|aplicaci/.test(t) ? 'celular' : /confianza|segur|anima/.test(t) ? 'confianza' : 'ok';
    return '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">' + IC[k] + '</svg>';
  }
  /* dato destacado y su nota, como en las tarjetas de los demás proyectos */
  var dato = function (c, cl) { return (c.dato || c.dato_nota) ? '<span class="' + cl + '"><b>' + esc(c.dato || '') + '</b> ' + esc(c.dato_nota || '') + '</span>' : ''; };
  function beneficios(it) {
    return '<div class="bn-grid" data-anim>' + it.map(function (c, i) {
      return '<div class="bn-item" style="--i:' + i + '"><div class="bn-ic">' + icono(c.titulo) + '</div><div class="bn-tx">' + (c.etiqueta ? '<span class="bn-e">' + esc(c.etiqueta) + '</span>' : '') +
        '<h4 class="bn-t">' + esc(c.titulo) + '</h4>' + (c.texto ? '<p class="bn-x">' + esc(c.texto) + '</p>' : '') + dato(c, 'bn-q') + '</div></div>';
    }).join('') + '</div>';
  }

  /* ---------- paso a paso: el celular ---------- */
  var walk = function (x, y) { return '<g transform="translate(' + x + ' ' + y + ')" fill="none" stroke="#5A6785" stroke-width="1.8" stroke-linecap="round"><circle cy="-7" r="2.2" fill="#5A6785" stroke="none"/><path d="M0 -4V2M0 2l-2.6 5M0 2l2.6 5M-3 -1.5l3-1.5 3 1.5"/></g>'; };
  var chev = function (x, y) { return '<path d="M' + (x - 2) + ' ' + (y - 4) + 'l4 4-4 4" fill="none" stroke="#C5CCDB" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'; };
  var badge = function (x, y) { return '<g transform="translate(' + x + ' ' + y + ')"><rect width="40" height="20" rx="6" fill="#F26A1B"/><rect x="6" y="4.5" width="12" height="10" rx="2.5" fill="#fff"/><rect x="7.6" y="6" width="8.8" height="3.6" rx="1" fill="#F26A1B"/><rect x="22" y="8.5" width="12" height="3" rx="1.5" fill="#fff" opacity=".85"/></g>'; };
  var busG = function (x, y) { return '<g transform="translate(' + x + ' ' + y + ')"><rect x="-6" y="-7" width="12" height="13" rx="3" fill="#F26A1B"/><rect x="-4.2" y="-5" width="8.4" height="4.5" rx="1" fill="#2B3A55"/><circle cx="-3" cy="3" r="1.1" fill="#FFE08A"/><circle cx="3" cy="3" r="1.1" fill="#FFE08A"/></g>'; };
  var carG = function (x, y) { return '<g transform="translate(' + x + ' ' + y + ')" fill="#8A94AD"><rect x="-8" y="-3" width="16" height="7" rx="2.5"/><path d="M-5.5 -3l2-4h7l2 4z"/><circle cx="-4.5" cy="4.5" r="2" fill="#5A6785"/><circle cx="4.5" cy="4.5" r="2" fill="#5A6785"/></g>'; };
  var pin = function (x, y, c, s) { return '<g transform="translate(' + x + ' ' + y + ') scale(' + (s || 1) + ')"><path d="M0 -30c-7.2 0-12.5 5.4-12.5 12.2C-12.5 -8.8 0 0 0 0S12.5 -8.8 12.5 -17.8C12.5 -24.6 7.2 -30 0 -30z" fill="' + c + '"/><circle cy="-18" r="4.6" fill="#fff"/></g>'; };
  var stop = function (x, y) { return '<g transform="translate(' + x + ' ' + y + ')"><rect x="-9" y="-9" width="18" height="18" rx="4.5" fill="#1E3A8A" stroke="#fff" stroke-width="2"/><rect x="-5" y="-4.5" width="10" height="8" rx="2" fill="#fff"/><rect x="-3.5" y="-3" width="7" height="3" rx="1" fill="#1E3A8A"/></g>'; };
  var txt = function (x, y, t, o) { o = o || {}; return '<text x="' + x + '" y="' + y + '" font-size="' + (o.s || 11) + '"' + (o.b ? ' font-weight="800"' : '') + (o.a ? ' text-anchor="' + o.a + '"' : '') + ' fill="' + (o.c || TINTA) + '">' + esc(t) + '</text>'; };
  var DEST = 'Terminal de Transportes', RUTA = 'M52 360V250H160V140H190';

  function mapa(P) {
    var xs = [[14, 46], [58, 154], [166, 226]], ys = [[16, 134], [146, 244], [256, 354], [366, 464]], h = '<rect x="14" y="16" width="212" height="448" fill="#EAF0E6"/>';
    ys.forEach(function (y, j) { xs.forEach(function (x, i) {
      var parque = (i === 1 && j === 1) || (i === 2 && j === 2);
      h += '<rect x="' + (x[0] + 5) + '" y="' + (y[0] + 5) + '" width="' + (x[1] - x[0] - 10) + '" height="' + (y[1] - y[0] - 10) + '" rx="4" fill="' + (parque ? '#CFE6C4' : '#E1E7DC') + '"/>';
    }); });
    return '<g id="' + P + 'm">' + h + '<path d="M14 140H226M14 250H226M14 360H226M52 16V464M160 16V464" stroke="#fff" stroke-width="11"/></g>';
  }
  function teclado() {
    var h = '<rect x="14" y="318" width="212" height="146" fill="#D5D9E2"/>', k = function (x, y, w, f) { return '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + w.toFixed(1) + '" height="24" rx="4" fill="' + (f || '#fff') + '"/>'; };
    [[10, 20], [9, 30.1], [7, 50.3]].forEach(function (r, j) { for (var i = 0; i < r[0]; i++) h += k(r[1] + i * 20.4, 330 + j * 30, 17.2); });
    return h + k(20, 390, 26, '#B9BFCC') + k(194, 390, 26, '#B9BFCC') + k(20, 420, 34, '#B9BFCC') + k(60, 420, 120) + k(186, 420, 34, MAG) +
      '<circle cx="201.5" cy="430.5" r="4.2" fill="none" stroke="#fff" stroke-width="1.8"/><path d="M204.6 433.6l3 3" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>';
  }
  var PANTALLAS = [
    /* 1 · abre la aplicación con la ubicación activada */
    function (P) {
      return '<use href="#' + P + 'm"/><rect x="26" y="52" width="188" height="36" rx="18" fill="#fff" stroke="#E2E6EF"/><circle cx="45" cy="69" r="6" fill="none" stroke="#5A6785" stroke-width="2"/><path d="M49.5 73.5l4.5 4.5" stroke="#5A6785" stroke-width="2" stroke-linecap="round"/>' +
        txt(62, 74, '¿A dónde vas?', { s: 11.5, c: GRIS }) +
        '<circle class="st-pulse" cx="106" cy="250" r="30" fill="#2563EB" opacity=".25"/><circle cx="106" cy="250" r="8.5" fill="#2563EB" stroke="#fff" stroke-width="3"/>' +
        '<g class="st-rise"><rect x="30" y="400" width="180" height="42" rx="13" fill="#0B1220" opacity=".9"/><rect x="44" y="413" width="28" height="16" rx="8" fill="#22C55E"/><circle cx="64" cy="421" r="6" fill="#fff"/>' + txt(82, 425, 'Ubicación activada', { s: 11.5, b: 1, c: '#fff' }) + '</g>';
    },
    /* 2 · escribe a dónde vas */
    function (P) {
      var filas = '';
      for (var i = 0; i < 3; i++) {
        var y = 100 + i * 50;
        filas += '<g class="st-rise" style="--i:' + (i + 1) + '"><rect x="26" y="' + y + '" width="188" height="44" rx="10" fill="' + (i ? '#fff' : '#FDF2F8') + '"/>' + pin(42, y + 32, i ? '#B8C0D2' : MAG, 0.62) +
          (i ? '<rect x="58" y="' + (y + 13) + '" width="' + (110 - i * 22) + '" height="7" rx="3.5" fill="#D5DAE6"/><rect x="58" y="' + (y + 26) + '" width="70" height="6" rx="3" fill="#E7EAF1"/>'
            : txt(58, y + 19, DEST, { s: 11, b: 1 }) + txt(58, y + 34, 'Ibagué, Tolima', { s: 9.5, c: GRIS })) + '</g>';
      }
      return '<use href="#' + P + 'm"/><rect x="14" y="16" width="212" height="448" fill="#fff" opacity=".86"/>' +
        '<rect x="26" y="52" width="188" height="36" rx="18" fill="#fff" stroke="' + MAG + '" stroke-width="2"/><path d="M47 63l-6 6 6 6M41 69h13" fill="none" stroke="#5A6785" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<g clip-path="url(#' + P + 't)">' + txt(62, 74, DEST, { s: 11.5, b: 1 }) + '<rect class="st-type" x="60" y="56" width="152" height="28" fill="#fff"/></g>' + filas + teclado();
    },
    /* 3 · «Cómo llegar» y «Transporte público» */
    function (P) {
      return '<use href="#' + P + 'm"/><g transform="translate(190 132)"><g class="st-drop">' + pin(0, 0, MAG) + '</g></g>' +
        '<g class="st-rise"><rect x="14" y="290" width="212" height="190" rx="20" fill="#fff"/><rect x="104" y="298" width="32" height="4" rx="2" fill="#D5DAE6"/>' +
        txt(30, 326, DEST, { s: 13, b: 1 }) + txt(30, 342, 'Ibagué, Tolima', { s: 10, c: GRIS }) +
        '<rect x="30" y="356" width="112" height="34" rx="17" fill="' + NAVY + '"/><path d="M45 381v-6.5a4 4 0 0 1 4-4h8M53.5 366.5l4 4-4 4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
        txt(64, 377.5, 'Cómo llegar', { s: 11.5, b: 1, c: '#fff' }) +
        '<rect x="150" y="356" width="60" height="34" rx="17" fill="none" stroke="#D5DAE6" stroke-width="1.5"/><rect x="164" y="370" width="32" height="6" rx="3" fill="#D5DAE6"/>' +
        carG(44, 421) + '<rect x="70" y="406" width="122" height="28" rx="14" fill="#FCE7F3" stroke="' + MAG + '" stroke-width="1.5"/>' + busG(85, 421) + txt(96, 424, 'Transporte público', { s: 9, b: 1, c: MAG }) + walk(210, 423) +
        '<circle class="st-tap" cx="86" cy="373" r="24" fill="' + MAG + '" opacity=".35"/></g>';
    },
    /* 4 · elige la ruta */
    function () {
      var h = '<rect x="14" y="16" width="212" height="448" fill="#F2F4F8"/><rect x="14" y="16" width="212" height="142" fill="#fff"/>' +
        '<circle cx="34" cy="64" r="5" fill="#2563EB"/><rect x="46" y="53" width="166" height="22" rx="6" fill="#F1F4FA"/>' + txt(54, 68, 'Tu ubicación', { s: 10.5 }) +
        '<path d="M34 72v12" stroke="#C5CCDB" stroke-width="2" stroke-dasharray="2 3"/>' + pin(34, 100, MAG, 0.5) + '<rect x="46" y="83" width="166" height="22" rx="6" fill="#F1F4FA"/>' + txt(54, 98, DEST, { s: 10.5 }) +
        carG(52, 131) + '<rect x="96" y="118" width="48" height="26" rx="13" fill="#FCE7F3"/>' + busG(120, 131) + walk(190, 133) + '<rect x="96" y="152" width="48" height="3" rx="1.5" fill="' + MAG + '"/>';
      for (var i = 0; i < 3; i++) {
        h += '<g transform="translate(26 ' + (170 + i * 84) + ')"><g class="st-rise" style="--i:' + i + '"><rect width="188" height="72" rx="12" fill="#fff" stroke="' + (i ? '#E2E6EF' : MAG) + '" stroke-width="' + (i ? 1 : 2) + '"/>' +
          walk(18, 30) + chev(31, 26) + badge(40, 16) + chev(89, 26) + walk(102, 30) + txt(176, 31, ['22', '27', '34'][i] + ' min', { s: 13, b: 1, a: 'end' }) +
          '<rect x="14" y="48" width="' + [112, 92, 124][i] + '" height="7" rx="3.5" fill="#E2E6EF"/></g></g>';
      }
      return h + '<circle class="st-tap" cx="120" cy="206" r="26" fill="' + MAG + '" opacity=".3"/>';
    },
    /* 5 · sigue las indicaciones: a pie al paradero, en buseta y a pie al destino */
    function (P) {
      return '<use href="#' + P + 'm"/><path d="M52 412V368M190 140V122" fill="none" stroke="#5A6785" stroke-width="3" stroke-linecap="round" stroke-dasharray=".5 6"/>' +
        '<path d="' + RUTA + '" fill="none" stroke="' + MAG + '" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>' +
        stop(52, 360) + stop(190, 140) + pin(190, 120, MAG, 0.8) + '<circle cx="52" cy="414" r="8" fill="#2563EB" stroke="#fff" stroke-width="3"/>' +
        '<g><circle r="9" fill="#F26A1B" stroke="#fff" stroke-width="2.2"/><rect x="-4.5" y="-4.5" width="9" height="8" rx="2" fill="#fff"/><rect x="-3.2" y="-3.2" width="6.4" height="3" rx="1" fill="#F26A1B"/>' +
        '<animateMotion dur="5s" repeatCount="indefinite" calcMode="linear" keyPoints="0;1;1" keyTimes="0;0.85;1" path="' + RUTA + '"/></g>' +
        '<g class="st-rise" style="--i:1"><rect x="64" y="368" width="78" height="22" rx="11" fill="' + NAVY + '"/>' + txt(103, 383, 'Súbete aquí', { s: 10, b: 1, a: 'middle', c: '#fff' }) + '</g>' +
        '<g class="st-rise" style="--i:2"><rect x="96" y="150" width="80" height="22" rx="11" fill="' + MAG + '"/>' + txt(136, 165, 'Bájate aquí', { s: 10, b: 1, a: 'middle', c: '#fff' }) + '</g>' +
        '<g class="st-rise" style="--i:3"><rect x="26" y="426" width="188" height="30" rx="12" fill="#fff"/>' + walk(44, 444) + chev(57, 441) + badge(66, 431) + chev(115, 441) + walk(128, 444) +
        '<path d="M148 450v-15l11 4-11 4" fill="' + MAG + '"/></g>';
    }
  ];
  function celular(P, n) {
    var scr = '';
    for (var i = 0; i < Math.min(n, PANTALLAS.length); i++) scr += '<g class="st-scr' + (i ? '' : ' on') + '">' + PANTALLAS[i](P) + '</g>';
    return '<svg viewBox="0 0 240 480" aria-hidden="true" focusable="false"><defs><clipPath id="' + P + 'c"><rect x="14" y="16" width="212" height="448" rx="24"/></clipPath>' +
      '<clipPath id="' + P + 't"><rect x="60" y="56" width="152" height="28"/></clipPath>' + mapa(P) + '</defs>' +
      '<rect x="4" y="4" width="232" height="472" rx="34" fill="#1E2433"/><rect x="236" y="120" width="3" height="44" rx="1.5" fill="#1E2433"/>' +
      '<g clip-path="url(#' + P + 'c)"><rect x="14" y="16" width="212" height="448" fill="#EAF0E6"/>' + scr +
      '<rect x="14" y="16" width="212" height="28" fill="#fff" opacity=".92"/>' + txt(32, 35, '9:41', { s: 10, b: 1 }) +
      '<rect x="194" y="27" width="17" height="9" rx="2.5" fill="none" stroke="#0B1220" stroke-width="1.4"/><rect x="196" y="29" width="11" height="5" rx="1" fill="#0B1220"/>' +
      '<path d="M174 35v-3M178 35v-5M182 35v-7M186 35v-9" stroke="#0B1220" stroke-width="2" stroke-linecap="round"/></g>' +
      '<rect x="98" y="22" width="44" height="10" rx="5" fill="#1E2433"/></svg>';
  }
  var FOCO = '<svg viewBox="0 0 24 24" fill="none" stroke="#16A34A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>';
  var esPaso = function (c) { return /^\s*paso(\b|\s*\d)/i.test(c.etiqueta || ''); };   /* «Paso 1», «Paso1», « paso 1»; no «Pasos» */
  /* conCel: el celular solo va donde sus pantallas corresponden (las rutas en Google Maps); otro paso a paso sale como lista numerada.
     Las tarjetas resaltadas sin etiqueta «Paso N» salen como consejo; un paso resaltado sigue en su lugar. */
  function pasos(b, it, conCel) {
    var st = it.filter(function (c) { return esPaso(c) || !c.destacado; }), tips = it.filter(function (c) { return c.destacado && !esPaso(c); });
    var P = 'st' + String(b.id || 'x').replace(/[^\w-]/g, '') + '-';
    var paso = function (c, i) { return '<span class="st-n">' + (i + 1) + '</span><span class="st-tx"><b>' + esc(c.titulo) + '</b>' + (c.texto ? '<small>' + esc(c.texto) + '</small>' : '') + dato(c, 'st-q') + '</span>'; };
    return '<div class="st-wrap' + (conCel ? '" data-stepper><div class="st-phone">' + celular(P, st.length) + '</div>' : ' sin-cel">') + '<ol class="st-list">' + st.map(function (c, i) {
      return conCel ? '<li><button type="button" class="st-step' + (i ? '' : ' on') + '" aria-current="' + (i ? 'false' : 'step') + '">' + paso(c, i) + '<i class="st-bar" aria-hidden="true"></i></button></li>'
        : '<li><div class="st-step">' + paso(c, i) + '</div></li>';
    }).join('') + '</ol>' + (tips.length ? '<div class="st-tips">' + tips.map(function (c) {
      return '<div class="st-tip">' + FOCO + '<p><b>' + esc(c.titulo) + '</b> ' + esc(c.texto || '') + dato(c, 'st-q') + '</p></div>';
    }).join('') + '</div>' : '') + '</div>';
  }
  function tarjetas(b, p) {
    var it = (b.items || []).filter(function (c) { return c && c.titulo; });
    if (!it.length) return '';
    return it.some(esPaso) ? pasos(b, it, !!p && p.id === 'rutas-google-maps') : beneficios(it);
  }

  /* ---------- en pantalla: entrada de los beneficios y avance automático del paso a paso ---------- */
  var DUR = 4800;
  function hydrate(el) {
    var quieto = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches, IO = 'IntersectionObserver' in root;
    Array.prototype.forEach.call(el.querySelectorAll('[data-anim]'), function (g) {
      if (g._an || quieto || !IO) return; g._an = 1; g.classList.add('pre');
      var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { g.classList.remove('pre'); g.classList.add('in'); io.disconnect(); } }, { threshold: 0 });   /* 0: una cuadrícula más alta que la pantalla también entra */
      io.observe(g);
    });
    Array.prototype.forEach.call(el.querySelectorAll('[data-stepper]'), function (w) {
      if (w._st) return; w._st = 1;
      var bs = w.querySelectorAll('.st-step'), sc = w.querySelectorAll('.st-scr'), svg = w.querySelector('svg'), ph = w.querySelector('.st-phone'), k = 0, t = 0, ve = false, mano = quieto;
      if (quieto) { w.classList.add('manual'); if (svg && svg.pauseAnimations) svg.pauseAnimations(); }
      function ir(i) {
        k = (i + bs.length) % bs.length;
        Array.prototype.forEach.call(bs, function (b, j) { b.classList.toggle('on', j === k); b.setAttribute('aria-current', j === k ? 'step' : 'false'); });
        Array.prototype.forEach.call(sc, function (s, j) { s.classList.toggle('on', j === Math.min(k, sc.length - 1)); });
      }
      function sigue() { clearTimeout(t); if (!mano && ve) t = setTimeout(function () { ir(k + 1); sigue(); }, DUR); }
      Array.prototype.forEach.call(bs, function (b, j) { b.addEventListener('click', function () {
        mano = true; w.classList.add('manual'); clearTimeout(t); ir(j);
        /* en el teléfono el celular va arriba de la lista: al tocar los últimos pasos quedaría fuera de la vista */
        if (ph && root.matchMedia && root.matchMedia('(max-width:760px)').matches) ph.scrollIntoView({ block: 'nearest', behavior: quieto ? 'auto' : 'smooth' });
      }); });
      if (IO) new IntersectionObserver(function (es) { ve = es[es.length - 1].isIntersecting; w.classList.toggle('vis', ve); if (ve) { ir(k); sigue(); } else clearTimeout(t); }, { threshold: 0.35 }).observe(w);
      ir(0);
    });
  }

  root.SETPAvance = { tarjetas: tarjetas, hydrate: hydrate };
})(window);
