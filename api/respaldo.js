/* Respaldo por correo: copia completa de lo que guarda el panel (publicado, borrador, últimas versiones, usuarios sin claves,
   registro de cambios y fotos subidas), con un resumen legible y la actividad de la semana.
   - Semanal: lo dispara Vercel Cron (vercel.json: lunes 12:00 UTC = 7:00 a. m. en Colombia) si un administrador lo activó en el panel.
     Sale como mucho una vez por semana; si existe la variable CRON_SECRET, además exige la cabecera que manda Vercel.
   - Prueba: desde el panel (Versiones → Respaldo semanal por correo), a cualquier correo.
   Envío por SMTP con TLS, sin dependencias. Variables en Vercel: SMTP_USER (la cuenta que envía) y SMTP_PASS (contraseña de aplicación
   de Google); opcionales SMTP_HOST (smtp.gmail.com) y SMTP_PORT (465).
   GET /api/respaldo (cron) · GET ?a=estado · POST ?a=config {destinatarios, activo} · POST ?a=prueba {para}   (estas tres, solo administradores) */
'use strict';
const net = require('node:net'), tls = require('node:tls'), crypto = require('node:crypto');
const L = require('./_lib');
const R = require('./_registro');

const POR_DEFECTO = { destinatarios: ['diroperativa@transmusical.gov.co'], activo: false };   /* apagado hasta que alguien lo active en el panel */
const EMAIL = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[A-Za-z]{2,}$/;
const MAX_FOTOS = 15 * 1024 * 1024;
const smtpListo = () => !!(L.env('SMTP_USER') && L.env('SMTP_PASS'));
const config = async () => Object.assign({}, POR_DEFECTO, await L.getJSON('setp:respaldo'));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (ts, o) => new Intl.DateTimeFormat('es-CO', Object.assign({ timeZone: 'America/Bogota' }, o)).format(ts);
const corta = ts => fecha(ts, { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + fecha(ts, { hour: 'numeric', minute: '2-digit' });
const recorta = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
/* lunes de la semana en curso (hora de Colombia): llave para no enviar dos veces la misma semana */
const lunes = () => { const d = new Date(Date.now() - 5 * 3600e3); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
const fotosDe = d => { const out = []; (function w(x) { if (Array.isArray(x)) x.forEach(w); else if (x && typeof x === 'object') { if (x.id && ('credito' in x || 'licencia' in x)) out.push(x.id); Object.values(x).forEach(w); } })(d); return out; };

/* ---------- SMTP mínimo: TLS directo (puerto 465), AUTH PLAIN, un mensaje ----------
   ponytail: sin STARTTLS (puerto 587); Gmail y Google Workspace funcionan con 465. */
function smtp(o) {
  return new Promise((ok, mal) => {
    const s = (o.plano ? net : tls).connect({ host: o.host, port: o.port, servername: o.host });
    const pasos = [['', 2], ['EHLO tablero-setp', 2], ['AUTH PLAIN ' + Buffer.from('\0' + o.user + '\0' + o.pass).toString('base64'), 2], ['MAIL FROM:<' + o.de + '>', 2]]
      .concat(o.para.map(x => ['RCPT TO:<' + x + '>', 2]), [['DATA', 3], [o.mensaje.replace(/\r\n\./g, '\r\n..') + '\r\n.', 2], ['QUIT', 2]]);
    let i = 0, buf = '', listo = false;
    const fin = e => { if (listo) return; listo = true; clearTimeout(t); s.destroy(); if (e) mal(e); else ok(); };
    const t = setTimeout(() => fin(new Error('El servidor de correo no respondió a tiempo.')), 30000);
    s.setEncoding('utf8');
    s.on('error', e => fin(new Error('No se pudo conectar con el servidor de correo (' + (e.code || e.message) + ').')));
    s.on('close', () => fin(new Error('El servidor de correo cerró la conexión antes de terminar.')));
    s.on('data', d => {
      buf += d; let n;
      while ((n = buf.indexOf('\n')) >= 0) {
        const l = buf.slice(0, n).replace(/\r$/, ''); buf = buf.slice(n + 1);
        if (/^\d{3}-/.test(l)) continue;                                    /* respuesta de varias líneas: se espera la última */
        if (l[0] !== String(pasos[i][1])) return fin(new Error(l));
        if (++i === pasos.length) return fin();
        s.write(pasos[i][0] + '\r\n');
      }
    });
  });
}
const motivo = e => /^535/.test(e.message) ? 'El servidor de correo rechazó la cuenta o la contraseña de aplicación (SMTP_USER / SMTP_PASS en Vercel).'
  : /^[45]\d\d/.test(e.message) ? 'El servidor de correo rechazó el envío: ' + e.message.slice(0, 160) : e.message;

/* ---------- mensaje MIME: HTML + adjuntos en base64 ---------- */
function mime(o) {
  const b = 'setp-' + crypto.randomBytes(12).toString('hex');
  const b64 = d => Buffer.from(d).toString('base64').replace(/.{76}(?=.)/g, '$&\r\n');
  const enc = s => { if (/^[\x20-\x7e]*$/.test(s)) return s; const out = []; let cur = ''; for (const ch of s) { if (Buffer.byteLength(cur + ch) > 45) { out.push(cur); cur = ''; } cur += ch; } out.push(cur); return out.map(x => '=?UTF-8?B?' + Buffer.from(x).toString('base64') + '?=').join('\r\n '); };
  const partes = [['text/html; charset=UTF-8', '', o.html]].concat(o.adjuntos.map(a => [a.tipo + '; name="' + a.nombre + '"', a.nombre, a.datos]));
  return ['From: Tablero SETP <' + o.de + '>', 'To: ' + o.para.join(', '), 'Subject: ' + enc(o.asunto), 'Date: ' + new Date().toUTCString().replace('GMT', '+0000'),
    'Message-ID: <' + crypto.randomUUID() + '@tablero-setp>', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + b + '"', '']
    .concat(...partes.map(([tipo, nombre, datos]) => ['--' + b, 'Content-Type: ' + tipo, 'Content-Transfer-Encoding: base64'].concat(nombre ? ['Content-Disposition: attachment; filename="' + nombre + '"'] : [], ['', b64(datos)])), ['--' + b + '--', ''])
    .join('\r\n');
}

/* ---------- contenido del respaldo ---------- */
async function armar() {
  const ts = Date.now();
  const [pub, draft, pubmeta, hist, users, cfg] = (await L.pipeline([['GET', 'setp:pub'], ['GET', 'setp:draft'], ['GET', 'setp:pubmeta'], ['LRANGE', 'setp:hist', 0, 14], ['GET', 'setp:users'], ['GET', 'setp:respaldo']]))
    .map((x, i) => i === 3 ? (x || []).map(y => JSON.parse(y)) : x ? JSON.parse(x) : null);
  const ks = Object.keys(users || {}), pedir = hist.map(v => ['GET', 'setp:h:' + v.id]).concat(ks.map(k => ['GET', 'setp:acept:' + k]));
  const extra = pedir.length ? await L.pipeline(pedir) : [];
  const versiones = hist.map((v, i) => Object.assign({}, v, { datos: extra[i] ? JSON.parse(extra[i]) : null }));
  const usuarios = ks.map((k, i) => { const u = users[k], ac = extra[hist.length + i];
    return { usuario: u.usuario, nombre: u.nombre, area: u.area || '', rol: u.rol, activo: u.activo !== false, debe_cambiar_clave: !!u.cambiar, creado: u.creado || null, creado_por: u.por || '', ultimo_ingreso: u.ultimo || null, acepto_terminos: ac ? JSON.parse(ac).ts : null }; })
    .sort((a, b) => (b.activo - a.activo) || a.nombre.localeCompare(b.nombre, 'es'));
  const registros = await R.leer(), dia = R.hora(ts).slice(0, 10);
  const ids = [...new Set(fotosDe(pub).concat(fotosDe(draft && draft.datos)))], raw = ids.length ? await L.pipeline(ids.map(id => ['GET', 'setp:img:' + id])) : [];
  const fotos = []; let peso = 0, fuera = 0;
  ids.forEach((id, i) => { if (!raw[i]) return; const v = JSON.parse(raw[i]), buf = Buffer.from(v.b, 'base64');
    if (peso + buf.length > MAX_FOTOS) { fuera++; return; } peso += buf.length; fotos.push({ id, tipo: v.m, archivo: 'foto-' + id + '.' + v.m.split('/')[1].replace('jpeg', 'jpg'), buf }); });
  const json = { descripcion: 'Respaldo del Tablero SETP. Para recuperarlo: panel → Versiones → «Cargar un respaldo» (entra al borrador; el público no ve nada hasta publicar).',
    generado: new Date(ts).toISOString(), sitio: 'https://' + (L.env('VERCEL_PROJECT_PRODUCTION_URL') || 'tablero-setp.vercel.app'),
    publicado: pub, publicacion: pubmeta, borrador: draft ? draft.datos : null, borrador_guardado: draft ? { ts: draft.ts, por: draft.by, rev: draft.rev } : null,
    versiones, usuarios, registro: registros, respaldo_por_correo: Object.assign({}, POR_DEFECTO, cfg), fotos: fotos.map(f => ({ id: f.id, tipo: f.tipo, archivo: f.archivo })), fotos_no_adjuntas: fuera };
  const adjuntos = [{ nombre: 'tablero-setp-respaldo-' + dia + '.json', tipo: 'application/json', datos: JSON.stringify(json) },
    { nombre: 'registro-de-cambios-' + dia + '.csv', tipo: 'text/csv; charset=UTF-8', datos: R.csv(registros) }].concat(fotos.map(f => ({ nombre: f.archivo, tipo: f.tipo, datos: f.buf })));
  return { ts, dia, pub, draft, pubmeta, versiones, usuarios, registros, adjuntos, fotos, fuera };
}

function html(b, para, prueba) {
  const H = 'font-size:17px;color:#0A1F5C;margin:22px 0 10px;font-weight:700', TD = 'padding:9px 10px;border-top:1px solid #E3E8F2;vertical-align:top', M = 'color:#5B6788';
  const ps = (b.pub && b.pub.proyectos) || [], vis = ps.filter(p => p.visible).length, m = b.pubmeta;
  const pend = b.draft && (!m || m.rev !== b.draft.rev), semana = b.registros.filter(r => r.fin >= b.ts - 7 * 864e5);
  const act = b.usuarios.filter(u => u.activo), adm = act.filter(u => u.rol === 'admin').length;
  const fila = (k, v) => '<tr><td style="' + TD + ';' + M + ';width:44%">' + esc(k) + '</td><td style="' + TD + ';font-weight:600">' + v + '</td></tr>';
  const cambio = c => '<div style="margin:3px 0;font-size:13.5px"><span style="' + M + '">' + esc(c.p) + ' › ' + esc(c.que) + ':</span> ' +
    (!c.antes ? 'agregó «' + esc(recorta(c.despues, 120)) + '»' : !c.despues ? 'quitó «' + esc(recorta(c.antes, 120)) + '»'
      : '<span style="color:#8A93AD;text-decoration:line-through">' + esc(recorta(c.antes, 120)) + '</span> → ' + esc(recorta(c.despues, 120))) + '</div>';
  const reg = r => '<tr><td style="' + TD + ';width:112px;' + M + ';font-size:13px;white-space:nowrap">' + esc(fecha(r.fin, { weekday: 'short', day: 'numeric', month: 'short' })) + '<br>' + esc(fecha(r.fin, { hour: 'numeric', minute: '2-digit' })) + '</td><td style="' + TD + '">' +
    '<b>' + esc(r.n) + '</b>' + (r.a ? ' <span style="' + M + '">· ' + esc(r.a) + '</span>' : '') +
    '<div style="margin-top:3px">' + esc(r.texto || ('Editó ' + r.cambios.length + (r.cambios.length === 1 ? ' dato:' : ' datos:'))) + '</div>' +
    (r.cambios || []).slice(0, 6).map(cambio).join('') + ((r.cambios || []).length > 6 ? '<div style="font-size:13px;' + M + '">… y ' + (r.cambios.length - 6) + ' más (ver el archivo del registro).</div>' : '') + '</td></tr>';
  const usu = u => '<tr><td style="' + TD + '"><b>' + esc(u.nombre) + '</b><br><span style="' + M + ';font-size:13px">' + esc(u.usuario) + '</span></td><td style="' + TD + '">' + esc(u.area) + '</td><td style="' + TD + '">' + (u.rol === 'admin' ? 'Administrador' : 'Editor') +
    '</td><td style="' + TD + '">' + (u.activo ? (u.debe_cambiar_clave ? 'Activo · aún no crea su contraseña' : 'Activo') : 'Desactivado') + '</td><td style="' + TD + ';font-size:13px">' + (u.ultimo_ingreso ? esc(corta(u.ultimo_ingreso)) : 'Nunca') + '</td></tr>';
  const th = t => '<th style="text-align:left;padding:8px 10px;font-size:12px;text-transform:uppercase;letter-spacing:.5px;color:#5B6788;background:#F3F6FB">' + t + '</th>';
  return '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Respaldo del Tablero SETP</title></head>' +
    '<body style="margin:0;background:#EEF1F7"><div style="background:#EEF1F7;padding:24px 10px;font-family:\'Segoe UI\',Arial,Helvetica,sans-serif;color:#1B2440;font-size:15px;line-height:1.5">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:680px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border-collapse:separate">' +
    '<tr><td style="background:#0A1F5C;padding:24px 28px;color:#ffffff"><div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#F0A800;font-weight:700">Tablero SETP · Respaldo semanal</div>' +
    '<div style="font-size:23px;font-weight:700;margin-top:6px;line-height:1.25">Copia de seguridad de la información del tablero</div>' +
    '<div style="font-size:14px;color:#C9D3F0;margin-top:6px">Generada el ' + esc(fecha(b.ts, { dateStyle: 'full', timeStyle: 'short' })) + ' (hora de Colombia)</div></td></tr>' +
    (prueba ? '<tr><td style="background:#FFF1CC;color:#5C4000;padding:12px 28px;font-weight:600;font-size:14px">Correo de PRUEBA: así se verá el respaldo semanal. Los datos y los adjuntos son los reales de este momento.</td></tr>' : '') +
    '<tr><td style="padding:22px 28px 4px"><p style="margin:0 0 14px">Este correo trae una copia completa de lo que guarda el panel del Tablero de seguimiento de proyectos del SETP: lo que ve el público, el borrador con los cambios sin publicar, las últimas versiones publicadas, los usuarios del panel y el registro de quién cambió qué. Consérvalo: sirve para recuperar la información si algo falla.</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14.5px">' +
    fila('Proyectos publicados', ps.length + ' (' + vis + ' visibles al público)') +
    fila('Última publicación', m && m.ts ? esc(corta(m.ts)) + (m.by ? ' · ' + esc(m.by) : '') + (m.nota ? '<br><span style="font-weight:400;' + M + '">«' + esc(m.nota) + '»</span>' : '') : 'Aún no se ha publicado desde el panel') +
    fila('Borrador del panel', pend ? 'Tiene cambios sin publicar (último guardado: ' + esc(corta(b.draft.ts)) + (b.draft.by ? ' · ' + esc(b.draft.by) : '') + ')' : 'Al día con lo publicado') +
    fila('Usuarios activos', act.length + ' (' + adm + (adm === 1 ? ' administrador, ' : ' administradores, ') + (act.length - adm) + (act.length - adm === 1 ? ' editor)' : ' editores)')) +
    fila('Cambios registrados esta semana', String(semana.length)) +
    fila('Versiones publicadas guardadas', String(b.versiones.length)) + '</table></td></tr>' +
    '<tr><td style="padding:4px 28px"><h2 style="' + H + '">Cambios de los últimos 7 días</h2>' +
    (semana.length ? '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">' + semana.slice(0, 25).map(reg).join('') + '</table>' +
      (semana.length > 25 ? '<p style="font-size:13px;' + M + '">… y ' + (semana.length - 25) + ' registros más en el archivo del registro.</p>' : '') : '<p style="margin:0;' + M + '">No hubo cambios en el panel esta semana.</p>') + '</td></tr>' +
    '<tr><td style="padding:4px 28px"><h2 style="' + H + '">Usuarios del panel</h2><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px"><tr>' +
    th('Persona') + th('Área') + th('Rol') + th('Estado') + th('Último ingreso') + '</tr>' + b.usuarios.map(usu).join('') + '</table></td></tr>' +
    '<tr><td style="padding:4px 28px 22px"><h2 style="' + H + '">Archivos adjuntos</h2><ul style="margin:0;padding-left:20px">' +
    '<li style="margin-bottom:8px"><b>' + esc(b.adjuntos[0].nombre) + '</b>: toda la información. Para recuperarla: panel → Versiones → «Cargar un respaldo». Entra al borrador; el público no ve nada hasta que alguien lo revise y publique.</li>' +
    '<li style="margin-bottom:8px"><b>' + esc(b.adjuntos[1].nombre) + '</b>: el registro de cambios completo (fecha, persona, área, qué cambió, antes y después). Se abre con Excel.</li>' +
    (b.fotos.length ? '<li style="margin-bottom:8px"><b>' + b.fotos.length + (b.fotos.length === 1 ? ' foto' : ' fotos') + '</b> subidas desde el panel.' + (b.fuera ? ' Otras ' + b.fuera + ' no se adjuntaron por tamaño: siguen en el sitio.' : '') + '</li>' : '') + '</ul></td></tr>' +
    '<tr><td style="background:#F6F8FC;padding:16px 28px;font-size:12.5px;color:#5B6788;line-height:1.55">Correo automático del panel del Tablero SETP. Lo recibe: ' + esc(para.join(', ')) +
    '. Para cambiar quién lo recibe o apagarlo: panel → Versiones → Respaldo semanal por correo (solo administradores). Contiene información interna del SETP: no lo reenvíes fuera de la entidad.</td></tr>' +
    '</table></div></body></html>';
}

async function enviar(para, prueba) {
  const b = await armar(), user = L.env('SMTP_USER');
  const asunto = (prueba ? '[PRUEBA] ' : '') + 'Respaldo semanal del Tablero SETP · ' + fecha(b.ts, { day: 'numeric', month: 'short', year: 'numeric' });
  await module.exports.smtp({ host: L.env('SMTP_HOST') || 'smtp.gmail.com', port: parseInt(L.env('SMTP_PORT'), 10) || 465, user, pass: L.env('SMTP_PASS').replace(/\s+/g, ''),
    de: user, para, mensaje: mime({ de: user, para, asunto, html: html(b, para, prueba), adjuntos: b.adjuntos }) });
}
const ultimo = (para, e, prueba) => L.setJSON('setp:respaldo:ultimo', Object.assign({ ts: Date.now(), para, ok: !e, prueba: !!prueba }, e ? { error: e } : {}));

/* envío semanal (Vercel Cron) */
async function programado(req, res) {
  if (req.method !== 'GET') return L.send(res, 405, { error: 'metodo' });
  const cs = L.env('CRON_SECRET'); if (cs && req.headers.authorization !== 'Bearer ' + cs) return L.send(res, 401, { error: 'no_autorizado' });
  if (!L.hasStorage()) return L.send(res, 200, { omitido: 'sin almacenamiento' });
  const cfg = await config(); if (!cfg.activo || !cfg.destinatarios.length) return L.send(res, 200, { omitido: 'envío semanal apagado' });
  const sem = 'setp:respaldo:sem:' + lunes();
  if (await L.redis(['SET', sem, String(Date.now()), 'NX', 'EX', 8 * 86400]) !== 'OK') return L.send(res, 200, { omitido: 'ya se envió esta semana' });
  const sis = { k: 'sistema', nombre: 'Envío automático', area: '' };
  try {
    if (!smtpListo()) throw new Error('Falta configurar la cuenta de envío (SMTP_USER y SMTP_PASS) en Vercel.');
    await enviar(cfg.destinatarios, false);
  } catch (e) {
    const m = motivo(e); await L.redis(['DEL', sem]); await ultimo(cfg.destinatarios, m);
    await R.accion(sis, 'No se pudo enviar el respaldo semanal: ' + m);
    return L.send(res, 500, { ok: false, error: m });
  }
  await ultimo(cfg.destinatarios);
  await R.accion(sis, 'Envió el respaldo semanal a ' + cfg.destinatarios.join(', '));
  return L.send(res, 200, { ok: true });
}

module.exports = async function handler(req, res) {
  try {
    const a = L.query(req).a;
    if (!a) return await programado(req, res);
    const ses = await L.requireAdmin(req, res, true); if (!ses) return;
    if (a === 'estado' && req.method === 'GET') return L.send(res, 200, { smtp: smtpListo(), remitente: L.env('SMTP_USER'), config: await config(), ultimo: await L.getJSON('setp:respaldo:ultimo') });
    if (req.method !== 'POST') return L.send(res, 405, { error: 'metodo' });
    const body = await L.readBody(req, 5000), no = m => L.send(res, 400, { error: 'datos_invalidos', mensaje: m });
    if (a === 'config') {
      const lista = Array.isArray(body.destinatarios) ? body.destinatarios : String(body.destinatarios || '').split(/[\s,;]+/);
      const dest = [...new Set(lista.map(x => String(x).trim().toLowerCase()).filter(Boolean))], activo = body.activo === true;
      if (dest.length > 10 || dest.some(x => x.length > 120 || !EMAIL.test(x))) return no('Revisa los correos: alguno no parece válido (máximo 10, separados por coma).');
      if (activo && !dest.length) return no('Escribe al menos un correo para activar el envío semanal.');
      const antes = await config(), cfg = { destinatarios: dest, activo, ts: Date.now(), by: L.firma(ses) };
      await L.setJSON('setp:respaldo', cfg);
      const cambios = [['Destinatarios', antes.destinatarios.join(', '), dest.join(', ')], ['Envío semanal', antes.activo ? 'Activo' : 'Apagado', activo ? 'Activo' : 'Apagado']]
        .filter(x => x[1] !== x[2]).map(x => ({ p: 'Respaldo semanal por correo', c: 'respaldo/' + x[0], que: x[0], antes: x[1], despues: x[2] }));
      if (cambios.length) await R.accion(ses, 'Cambió la configuración del respaldo semanal por correo', cambios);
      return L.send(res, 200, { ok: true, config: cfg });
    }
    if (a === 'prueba') {
      const para = String(body.para || '').trim().toLowerCase();
      if (para.length > 120 || !EMAIL.test(para)) return no('Escribe un correo válido.');
      if (!smtpListo()) return L.send(res, 409, { error: 'sin_smtp', mensaje: 'Falta configurar la cuenta de envío (SMTP_USER y SMTP_PASS) en Vercel.' });
      try { await enviar([para], true); } catch (e) { const m = motivo(e); await ultimo([para], m, true); return L.send(res, 502, { error: 'envio', mensaje: 'No se pudo enviar: ' + m }); }
      await ultimo([para], null, true);
      await R.accion(ses, 'Envió una prueba del respaldo por correo a ' + para);
      return L.send(res, 200, { ok: true });
    }
    return L.send(res, 404, { error: 'no_existe' });
  } catch (e) {
    const st = e && e.status ? e.status : 500;
    return L.send(res, st, { error: 'error', mensaje: st === 413 ? 'Solicitud demasiado grande.' : st === 400 ? 'Solicitud no válida.' : 'Ocurrió un error. Inténtalo de nuevo.' });
  }
};
module.exports.smtp = smtp;   /* las pruebas lo reemplazan por un buzón simulado */
module.exports.mime = mime;
