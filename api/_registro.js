/* Registro de cambios: quién tocó, reemplazó, agregó o quitó qué, y cuándo.
   El servidor compara el borrador antes y después de cada guardado (nadie puede «dictar» su propio registro).
   Mientras una persona sigue editando, sus cambios se juntan en un registro abierto (setp:reg:abierto:<usuario>): de cada dato queda
   el valor original y el último. Tras 20 minutos sin cambios, o al hacer otra acción (publicar, ocultar…), pasa a la lista setp:reg
   (se guardan los 500 más recientes; el respaldo semanal por correo los conserva todos). */
'use strict';
const L = require('./_lib');

const PAUSA = 20 * 60e3, MAX_REG = 500, MAX_CAMBIOS = 80;
const N = { nombre: 'Nombre', fase: 'Fase', estado: 'Estado', hito: 'Hito', categoria: 'Tipo de proyecto', pestana: 'Nombre corto', proximo: 'Próximamente', visible: 'Visible',
  titulo: 'Título', subtitulo: 'Subtítulo', descripcion: 'Descripción', chips: 'Etiquetas de estado', datos: 'Datos clave', valores: 'Valor del proyecto', obra: 'Obra',
  interventoria: 'Interventoría', total: 'Total', indicadores: 'Círculos de avance', nota: 'Nota', texto: 'Texto', valor: 'Valor', unidad: 'Unidad', color: 'Color', tono: 'Color',
  tarjetas: 'Tarjetas', filas: 'Filas', porcentaje: 'Avance (%)', fases: 'Fases', detalle: 'Detalle', inicio: 'Inicio', fin: 'Fin', partes: 'Partes', items: 'Elementos',
  etiqueta: 'Etiqueta', etiquetas: 'Etiquetas', dato: 'Dato', dato_nota: 'Nota del dato', destacado: 'Resaltada', destacado_titulo: 'Título', cifras: 'Cifras', fuente: 'Fuente',
  imagen: 'Foto', imagenes: 'Fotos', alt: 'Descripción de la foto', pie: 'Pie de foto', credito: 'Crédito', licencia: 'Licencia', enlace: 'Enlace', url: 'Enlace',
  confirmado: 'Permiso confirmado', capas: 'Mapa', elementos: 'Puntos o tramos', apagada: 'Apagada al abrir', gestiones: 'Gestiones' };
const CAT = { vias: 'Vías', semaforos: 'Semáforos', paraderos: 'Paraderos', complementaria: 'Infraestructura complementaria', tecnologia: 'Tecnología', patiotalleres: 'Patiotalleres' };
const TIPO = { kpis: 'Cifras destacadas', progreso: 'Avance por componentes', datos: 'Tabla de datos', mapa: 'Mapa', torta: 'Gráfico de distribución', cronograma: 'Cronograma',
  cifras: 'Cifras sociales', texto: 'Texto con foto', tarjetas: 'Lista de tarjetas', destacado: 'Recuadro destacado', galeria: 'Galería de fotos', documentos: 'Documentos y enlaces' };
const OMITIR = new Set(['id', 'plantilla', 'src', 'tipo']);

const corto = (s, n) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const esObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const esFoto = x => esObj(x) && ('credito' in x || 'licencia' in x);
const nombreDe = (x, i) => { const t = esObj(x) && (x.titulo || x.nombre || x.etiqueta || x.destacado_titulo || x.valor || x.texto || x.pie || x.alt); return t ? '«' + corto(t, 40) + '»' : 'N.º ' + (i + 1); };
function fmt(v, k) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (k === 'categoria') return CAT[v] || String(v);
  if (k === 'elementos') return v.length + (v.length === 1 ? ' punto o tramo' : ' puntos o tramos');
  if (esFoto(v)) return 'Foto' + (v.pie || v.alt ? ': ' + corto(v.pie || v.alt, 60) : '');
  if (Array.isArray(v)) return corto(v.map((x, i) => esObj(x) ? nombreDe(x, i).replace(/[«»]/g, '') : x).join(' · '), 200);
  if (esObj(v)) return corto(Object.keys(v).filter(x => !OMITIR.has(x) && x !== 'color' && x !== 'tono' && v[x] !== '' && v[x] !== null && typeof v[x] !== 'object').map(x => fmt(v[x], x)).join(' · '), 200);
  return corto(v, 300);
}
/* recorre dos valores y anota cada dato distinto como { c, que: 'Portada › Descripción', antes, despues }.
   c es la ruta estable (ids e índices): junta los guardados de un mismo dato aunque cambie su título mientras se escribe. */
function dif(a, b, ruta, c, out, k) {
  if (out.length >= MAX_CAMBIOS || JSON.stringify(a) === JSON.stringify(b)) return;
  const fotoDistinta = (esFoto(a) || esFoto(b)) && !(esFoto(a) && esFoto(b) && (a.id || a.src) === (b.id || b.src));
  if (k !== 'elementos' && !fotoDistinta) {
    if (esObj(a) && esObj(b)) { for (const x of new Set(Object.keys(a).concat(Object.keys(b)))) if (!OMITIR.has(x)) dif(a[x], b[x], ruta.concat(N[x] || x), c + '/' + x, out, x); return; }
    if (Array.isArray(a) && Array.isArray(b)) { for (let i = 0; i < Math.max(a.length, b.length); i++) dif(a[i], b[i], ruta.concat(nombreDe(b[i] === undefined ? a[i] : b[i], i)), c + '/' + i, out); return; }
  }
  out.push({ c, que: ruta.join(' › '), antes: fmt(a, k), despues: fmt(b, k) });
}
const seccion = b => 'Sección «' + corto(b.titulo || b.destacado_titulo || TIPO[b.tipo] || 'sin título', 50) + '»';
/* cambios entre dos documentos del tablero: proyectos por id, sus secciones por id, y gestiones */
function cambiosDoc(a, b) {
  const out = [], antes = new Map(((a && a.proyectos) || []).map(p => [p.id, p]));
  const mas = (p, l) => l.forEach(x => out.push(Object.assign({ p }, x)));
  for (const p of (b && b.proyectos) || []) {
    const q = antes.get(p.id), c = 'p:' + p.id; antes.delete(p.id);
    if (!q) { out.push({ p: p.nombre, c, que: 'Proyecto', antes: '', despues: 'Proyecto nuevo' }); continue; }
    const l = [];
    for (const k of ['nombre', 'fase', 'estado', 'hito', 'categoria', 'pestana', 'proximo', 'visible']) dif(q[k], p[k], [N[k]], c + '/' + k, l, k);
    dif(q.portada, p.portada, ['Portada'], c + '/portada', l);
    const qb = new Map((q.bloques || []).map(x => [x.id, x])), cb = x => c + '/b:' + x.id;
    for (const x of p.bloques || []) { const y = qb.get(x.id); qb.delete(x.id); if (y) dif(y, x, [seccion(x)], cb(x), l); else l.push({ c: cb(x), que: seccion(x), antes: '', despues: TIPO[x.tipo] || 'Sección nueva' }); }
    for (const y of qb.values()) l.push({ c: cb(y), que: seccion(y), antes: TIPO[y.tipo] || 'Sección', despues: '' });
    const ambos = y => (q.bloques || []).some(z => z.id === y.id) && (p.bloques || []).some(z => z.id === y.id);
    const orden = x => corto((x.bloques || []).filter(ambos).map(y => corto(y.titulo || TIPO[y.tipo], 30)).join(' · '), 300);
    if ((q.bloques || []).filter(ambos).map(y => y.id).join() !== (p.bloques || []).filter(ambos).map(y => y.id).join()) l.push({ c: c + '/orden', que: 'Orden de las secciones', antes: orden(q), despues: orden(p) });
    mas(p.nombre, l);
  }
  for (const q of antes.values()) out.push({ p: q.nombre, c: 'p:' + q.id, que: 'Proyecto', antes: 'Proyecto eliminado del borrador', despues: '' });
  const g = []; dif((a && a.gestiones) || [], (b && b.gestiones) || [], [], 'gestiones', g); mas('Gestiones (página de inicio)', g);
  if (out.length > MAX_CAMBIOS) out.splice(MAX_CAMBIOS, out.length, { p: '…', c: '…', que: 'y ' + (out.length - MAX_CAMBIOS) + ' cambios más', antes: '', despues: '' });
  return out;
}

const abierto = k => 'setp:reg:abierto:' + k;
const nuevo = (s, ts) => ({ ts, fin: ts, u: s.k, n: s.nombre, a: s.area || '' });
/* guardado del borrador: junta los cambios en el registro abierto de esa persona */
async function edicion(s, cambios) {
  if (!cambios.length) return;
  const now = Date.now(), cmds = [];
  let ab = await L.getJSON(abierto(s.k));
  if (ab && (now - ab.fin > PAUSA || ab.cambios.length >= MAX_CAMBIOS)) { cmds.push(['LPUSH', 'setp:reg', JSON.stringify(ab)], ['LTRIM', 'setp:reg', 0, MAX_REG - 1]); ab = null; }
  ab = ab || Object.assign(nuevo(s, now), { cambios: [] });
  for (const c of cambios) {
    const i = ab.cambios.findIndex(x => x.c === c.c);
    if (i < 0) { ab.cambios.push(c); continue; }
    Object.assign(ab.cambios[i], { p: c.p, que: c.que, despues: c.despues });   /* se conserva el valor original («antes») */
    if (ab.cambios[i].antes === c.despues) ab.cambios.splice(i, 1);             /* volvió a como estaba: no hay cambio */
  }
  Object.assign(ab, { fin: now, n: s.nombre, a: s.area || '' });
  cmds.push(ab.cambios.length ? ['SET', abierto(s.k), JSON.stringify(ab)] : ['DEL', abierto(s.k)]);
  await L.pipeline(cmds);
}
/* acción puntual (publicar, ocultar, crear usuario…): cierra antes el registro abierto de esa persona para que el orden se lea bien */
async function accion(s, texto, cambios) {
  const now = Date.now(), cmds = [], ab = s.k === 'sistema' ? null : await L.getJSON(abierto(s.k));
  if (ab) cmds.push(['LPUSH', 'setp:reg', JSON.stringify(ab)], ['DEL', abierto(s.k)]);
  const e = Object.assign(nuevo(s, now), { texto: String(texto).slice(0, 400) }); if (cambios && cambios.length) e.cambios = cambios;
  cmds.push(['LPUSH', 'setp:reg', JSON.stringify(e)], ['LTRIM', 'setp:reg', 0, MAX_REG - 1]);
  await L.pipeline(cmds);
}
/* todo el registro, lo más reciente primero (incluye lo que cada persona está editando ahora) */
async function leer() {
  const ks = Object.keys((await L.getUsers()) || {});
  const [lista, ...ab] = await L.pipeline([['LRANGE', 'setp:reg', 0, MAX_REG - 1]].concat(ks.map(k => ['GET', abierto(k)])));
  return ab.filter(Boolean).concat(lista || []).map(x => JSON.parse(x)).sort((x, y) => y.fin - x.fin);
}
/* hora de Colombia (UTC−5, sin horario de verano) en formato que Excel reconoce */
const hora = ts => new Date(ts - 5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const verbo = c => !c.antes ? 'Agregó' : !c.despues ? 'Quitó' : 'Cambió';
/* CSV para Excel (punto y coma, UTF-8 con BOM). Las celdas que empiezan por = + - @ se escriben como texto para que Excel no las ejecute. */
function csv(regs) {
  const q = v => { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[";\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const rows = [['Fecha y hora', 'Persona', 'Área', 'Usuario', 'Acción', 'Proyecto', 'Dónde', 'Antes', 'Después']];
  for (const r of regs) {
    if (r.texto) rows.push([hora(r.fin), r.n, r.a, r.u, r.texto, '', '', '', '']);
    for (const c of r.cambios || []) rows.push([hora(r.fin), r.n, r.a, r.u, r.texto ? '' : verbo(c), c.p, c.que, c.antes, c.despues]);
  }
  return '﻿' + rows.map(r => r.map(q).join(';')).join('\r\n') + '\r\n';
}

module.exports = { cambiosDoc, edicion, accion, leer, csv, hora, verbo, MAX_REG };
