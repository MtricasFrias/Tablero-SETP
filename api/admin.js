/* Operaciones del panel de administración (todas exigen sesión). Se elige con ?a=
   draft (GET/PUT) · compare · publish · discard · visibility · img · history · restore · seed · export · registro
   Solo administradores: usuarios (GET) · usuario (POST: crear, editar, clave) · importar */
'use strict';
const crypto = require('node:crypto');
const L = require('./_lib');
const R = require('./_registro');
const { sanitizeDoc } = require('./_schema');
const ROL = { admin: 'Administrador', editor: 'Editor' };
const fechaCO = ts => R.hora(ts).split(' ').map((x, i) => i ? x : x.split('-').reverse().join('/')).join(' ');
const listaUsuarios = users => Object.keys(users || {}).map(k => { const u = users[k]; return { k, usuario: u.usuario, nombre: u.nombre, area: u.area || '', rol: u.rol, activo: u.activo !== false, cambiar: !!u.cambiar, creado: u.creado, por: u.por || '', ultimo: u.ultimo || null }; })
  .sort((a, b) => (b.activo - a.activo) || a.nombre.localeCompare(b.nombre, 'es'));

const clone = o => JSON.parse(JSON.stringify(o));

async function meta() { return (await L.getJSON('setp:pubmeta')) || null; }
async function ensureDraft(req, by) {
  let d = await L.getJSON('setp:draft');
  if (d) return d;
  const pub = await L.getJSON('setp:pub');
  const datos = sanitizeDoc(pub || await L.loadSeed(req));
  d = { rev: 1, datos, ts: Date.now(), by: by || 'sistema' };
  await L.setJSON('setp:draft', d);
  if (!(await meta())) await L.setJSON('setp:pubmeta', { rev: 1, ts: Date.now(), by: 'inicial', nota: pub ? 'Versión publicada' : 'Contenido inicial del tablero' });
  return d;
}
const CONFLICTO = { error: 'conflicto', mensaje: 'Otra persona guardó cambios mientras editabas. Recarga el panel para ver la versión más reciente.' };
const estado = (d, m) => ({ rev: d.rev, hayCambios: !m || m.rev !== d.rev, publicado: m });

module.exports = async function handler(req, res) {
  try {
    const a = L.query(req).a;
    const ses = await L.requireAdmin(req, res, ['usuarios', 'usuario', 'importar'].includes(a)); if (!ses) return;
    const by = L.firma(ses);

    if (a === 'draft' && req.method === 'GET') {
      const d = await ensureDraft(req, by), m = await meta();
      return L.send(res, 200, Object.assign({ datos: d.datos }, estado(d, m)));
    }
    if (a === 'compare' && req.method === 'GET') { /* borrador y lo que ve hoy el público, ambos ya validados, para mostrar qué cambiaría al publicar */
      const d = await ensureDraft(req, by), m = await meta();
      const pub = (await L.getJSON('setp:pub')) || sanitizeDoc(await L.loadSeed(req));
      const e = estado(d, m); delete e.rev;   /* sin rev: el panel no puede darse por enterado de una versión cuyos datos no cargó (al guardar pisaría cambios ajenos) */
      return L.send(res, 200, Object.assign({ draft: d.datos, pub }, e));
    }
    if (a === 'draft' && req.method === 'PUT') {
      const body = await L.readBody(req);
      const cur = await ensureDraft(req, by), m = await meta();
      if (Number(body.rev) !== cur.rev) return L.send(res, 409, Object.assign({ rev: cur.rev }, CONFLICTO));
      const datos = sanitizeDoc(body.datos);
      const nd = { rev: cur.rev + 1, datos, ts: Date.now(), by };
      await L.setJSON('setp:draft', nd);
      await R.edicion(ses, R.cambiosDoc(cur.datos, datos)).catch(() => {});   /* el guardado ya quedó; un fallo del registro no lo deshace */
      return L.send(res, 200, estado(nd, m));
    }

    if (a === 'registro' && req.method === 'GET') {
      const regs = await R.leer();
      if (L.query(req).formato === 'csv') return L.send(res, 200, R.csv(regs), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="registro-de-cambios-tablero-setp.csv"' });
      return L.send(res, 200, { registros: regs });
    }
    if (a === 'usuarios' && req.method === 'GET') return L.send(res, 200, { usuarios: listaUsuarios(await L.getUsers()), yo: ses.k });

    if (req.method !== 'POST' && a !== 'history' && a !== 'export') return L.send(res, 405, { error: 'metodo' });

    if (a === 'usuario') {
      const b = await L.readBody(req, 5000), users = (await L.getUsers()) || {};
      const nombre = String(b.nombre || '').trim().slice(0, 80), area = String(b.area || '').trim().slice(0, 80), rol = L.ROLES.includes(b.rol) ? b.rol : 'editor';
      const no = m => L.send(res, 400, { error: 'datos_invalidos', mensaje: m });
      const claveMala = 'La contraseña temporal debe tener al menos 10 caracteres, con mayúscula, minúscula y número.';
      if (b.accion === 'crear') {
        const usuario = String(b.usuario || '').trim(), k = L.userKey(usuario);
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(usuario)) return no('El usuario debe tener de 3 a 40 letras o números, sin espacios ni tildes (puede llevar punto, guion o guion bajo).');
        if (users[k]) return L.send(res, 409, { error: 'existe', mensaje: 'Ya existe un usuario con ese nombre. Elige otro.' });
        if (nombre.length < 2) return no('Escribe el nombre de la persona.');
        if (!L.passwordOk(b.clave)) return no(claveMala);
        if (Object.keys(users).length >= 50) return no('Se alcanzó el máximo de 50 usuarios. Desactiva o reutiliza alguno.');
        users[k] = Object.assign({ usuario, nombre, area, rol, activo: true, cambiar: true, sv: 1, creado: Date.now(), por: by }, await L.newHash(b.clave));
        await L.saveUsers(users);
        await R.accion(ses, 'Creó el usuario «' + usuario + '» para ' + nombre + (area ? ' (' + area + ')' : '') + ' con rol ' + ROL[rol]);
      } else {
        const k = L.userKey(b.usuario), u = users[k];
        if (!u) return L.send(res, 404, { error: 'no_existe', mensaje: 'No se encontró ese usuario.' });
        if (b.accion === 'editar') {
          const activo = b.activo !== false, antes = { nombre: u.nombre, area: u.area || '', rol: u.rol, activo: u.activo !== false };
          if (nombre.length < 2) return no('Escribe el nombre de la persona.');
          if (k === ses.k && (rol !== u.rol || !activo)) return no('No puedes quitarte el rol de administrador ni desactivarte. Pídeselo a otro administrador.');
          const cambios = [['Nombre', antes.nombre, nombre], ['Área', antes.area, area], ['Rol', ROL[antes.rol], ROL[rol]], ['Puede ingresar', antes.activo ? 'Sí' : 'No', activo ? 'Sí' : 'No']]
            .filter(x => x[1] !== x[2]).map(x => ({ p: 'Usuario «' + u.usuario + '»', c: 'u:' + k + '/' + x[0], que: x[0], antes: x[1], despues: x[2] }));
          if (cambios.length) {
            Object.assign(u, { nombre, area, rol, activo }); await L.saveUsers(users);
            await R.accion(ses, (activo !== antes.activo ? (activo ? 'Reactivó' : 'Desactivó') + ' al usuario «' : 'Editó el usuario «') + u.usuario + '»', cambios);
          }
        } else if (b.accion === 'clave') {
          if (k === ses.k) return no('Para cambiar tu propia contraseña usa «Cambiar contraseña», arriba a la derecha.');
          if (!L.passwordOk(b.clave)) return no(claveMala);
          await L.setPassword(k, b.clave, true);
          await R.accion(ses, 'Asignó una contraseña temporal a «' + u.usuario + '» (debe cambiarla al entrar)');
        } else return no('Acción no válida.');
      }
      return L.send(res, 200, { ok: true, usuarios: listaUsuarios(await L.getUsers()), yo: ses.k });
    }

    if (a === 'importar') {   /* respaldo descargado o recibido por correo: entra al borrador; el público no ve nada hasta publicar */
      const body = await L.readBody(req);
      const datos = sanitizeDoc(body.datos);
      const d = await ensureDraft(req, by), m = await meta();
      const nd = { rev: d.rev + 1, datos, ts: Date.now(), by }; await L.setJSON('setp:draft', nd);
      await R.accion(ses, 'Cargó en el borrador un respaldo desde un archivo' + (body.nombre ? ' («' + String(body.nombre).slice(0, 80) + '»)' : ''), R.cambiosDoc(d.datos, datos));
      return L.send(res, 200, Object.assign({ datos }, estado(nd, m)));
    }

    if (a === 'publish') {
      const body = await L.readBody(req, 20000);
      const d = await ensureDraft(req, by);
      const doc = sanitizeDoc(d.datos), antes = (await L.getJSON('setp:pub')) || sanitizeDoc(await L.loadSeed(req));
      const m = { rev: d.rev, ts: Date.now(), by, nota: String(body.nota || '').slice(0, 200) };
      const hid = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
      const old = await L.redis(['LRANGE', 'setp:hist', 14, -1]);
      await L.pipeline([['SET', 'setp:pub', JSON.stringify(doc)], ['SET', 'setp:pubmeta', JSON.stringify(m)], ['SET', 'setp:h:' + hid, JSON.stringify(doc)],
        ['LPUSH', 'setp:hist', JSON.stringify({ id: hid, ts: m.ts, by, nota: m.nota, proyectos: doc.proyectos.length, visibles: doc.proyectos.filter(p => p.visible).length })], ['LTRIM', 'setp:hist', 0, 14]]);
      for (const x of (old || [])) { try { await L.redis(['DEL', 'setp:h:' + JSON.parse(x).id]); } catch (e) {} }
      await R.accion(ses, 'Publicó los cambios en el sitio' + (m.nota ? ': «' + m.nota + '»' : ''), R.cambiosDoc(antes, doc));
      return L.send(res, 200, estado(d, m));
    }

    if (a === 'discard') {
      const d = await ensureDraft(req, by), m = await meta();
      const pub = await L.getJSON('setp:pub');
      const datos = sanitizeDoc(pub || await L.loadSeed(req));
      const nd = { rev: d.rev + 1, datos, ts: Date.now(), by };
      await L.setJSON('setp:draft', nd);
      await L.setJSON('setp:pubmeta', Object.assign({}, m, { rev: nd.rev }));
      await R.accion(ses, 'Descartó los cambios sin publicar (el borrador volvió a lo publicado)', R.cambiosDoc(d.datos, datos));
      return L.send(res, 200, Object.assign({ datos }, estado(nd, Object.assign({}, m, { rev: nd.rev }))));
    }

    if (a === 'visibility') {
      const body = await L.readBody(req, 5000);
      const id = String(body.id || ''), vis = body.visible === true;
      const d = await ensureDraft(req, by); let m = await meta();
      const conRev = body.rev !== undefined;   /* el panel manda la versión que tiene; los abiertos antes de este cambio no la mandan */
      if (conRev && Number(body.rev) !== d.rev) return L.send(res, 409, Object.assign({ rev: d.rev }, CONFLICTO));
      const pend = !m || m.rev !== d.rev;
      let pub = await L.getJSON('setp:pub');
      if (!pub) pub = sanitizeDoc(await L.loadSeed(req));
      const pd = d.datos.proyectos.find(p => p.id === id), pp = pub.proyectos.find(p => p.id === id);
      if (!pd) return L.send(res, 404, { error: 'no_existe', mensaje: 'No se encontró ese proyecto.' });
      pd.visible = vis; if (pp) pp.visible = vis;
      pub.actualizado = new Date().toISOString();
      const nd = { rev: d.rev + 1, datos: d.datos, ts: Date.now(), by };
      m = Object.assign({}, m || {}, { rev: pend ? (m ? m.rev : 0) : nd.rev, ts: pend ? (m ? m.ts : Date.now()) : Date.now(), by });
      await L.pipeline([['SET', 'setp:draft', JSON.stringify(nd)], ['SET', 'setp:pub', JSON.stringify(pub)], ['SET', 'setp:pubmeta', JSON.stringify(m)]]);
      await R.accion(ses, (vis ? 'Mostró al público el proyecto «' : 'Ocultó del público el proyecto «') + pd.nombre + '»');
      const out = Object.assign({ ok: true, visible: vis }, estado(nd, m));
      if (!conRev) delete out.rev;   /* panel viejo: sin la versión nueva, su próximo guardado da conflicto y pide recargar en vez de pisar el borrador */
      return L.send(res, 200, out);
    }

    if (a === 'img') {
      const body = await L.readBody(req, 1400000);
      const mime = String(body.mime || ''); if (!/^image\/(jpeg|png|webp)$/.test(mime)) return L.send(res, 400, { error: 'tipo', mensaje: 'Solo se aceptan imágenes JPG, PNG o WEBP.' });
      const buf = Buffer.from(String(body.base64 || ''), 'base64');
      if (!buf.length || buf.length > 800 * 1024) return L.send(res, 400, { error: 'tamano', mensaje: 'La imagen supera 800 KB. Se reduce automáticamente al subirla desde el panel.' });
      const ok = (mime === 'image/jpeg' && buf[0] === 0xFF && buf[1] === 0xD8) || (mime === 'image/png' && buf.slice(0, 4).toString('hex') === '89504e47') || (mime === 'image/webp' && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP');
      if (!ok) return L.send(res, 400, { error: 'contenido', mensaje: 'El archivo no parece una imagen válida.' });
      const id = crypto.randomBytes(9).toString('base64url');
      await L.setJSON('setp:img:' + id, { m: mime, b: buf.toString('base64'), ts: Date.now(), by });
      return L.send(res, 200, { id });
    }

    if (a === 'history') {
      const l = (await L.redis(['LRANGE', 'setp:hist', 0, 14])) || [];
      return L.send(res, 200, { versiones: l.map(x => JSON.parse(x)) });
    }
    if (a === 'restore') {
      const body = await L.readBody(req, 5000); const hid = String(body.id || '');
      if (!/^[a-z0-9]{6,30}$/.test(hid)) return L.send(res, 400, { error: 'id' });
      const doc = await L.getJSON('setp:h:' + hid); if (!doc) return L.send(res, 404, { error: 'no_existe', mensaje: 'Esa versión ya no está disponible.' });
      const d = await ensureDraft(req, by), m = await meta();
      const nd = { rev: d.rev + 1, datos: sanitizeDoc(doc), ts: Date.now(), by }; await L.setJSON('setp:draft', nd);
      const v = ((await L.redis(['LRANGE', 'setp:hist', 0, 14])) || []).map(x => JSON.parse(x)).find(x => x.id === hid);
      await R.accion(ses, 'Cargó en el borrador la versión publicada' + (v ? ' el ' + fechaCO(v.ts) + ' por ' + v.by : ''), R.cambiosDoc(d.datos, nd.datos));
      return L.send(res, 200, Object.assign({ datos: nd.datos }, estado(nd, m)));
    }
    if (a === 'seed') {
      const d = await ensureDraft(req, by), m = await meta();
      const nd = { rev: d.rev + 1, datos: sanitizeDoc(await L.loadSeed(req)), ts: Date.now(), by }; await L.setJSON('setp:draft', nd);
      await R.accion(ses, 'Reemplazó el borrador por el contenido inicial del tablero', R.cambiosDoc(d.datos, nd.datos));
      return L.send(res, 200, Object.assign({ datos: nd.datos }, estado(nd, m)));
    }
    if (a === 'export') {
      const d = await ensureDraft(req, by);
      return L.send(res, 200, JSON.stringify(d.datos, null, 1), { 'Content-Disposition': 'attachment; filename="tablero-setp-respaldo.json"' });
    }
    return L.send(res, 404, { error: 'no_existe' });
  } catch (e) {
    const st = e && e.status ? e.status : 500;
    return L.send(res, st, { error: st === 400 ? 'datos_invalidos' : 'error', mensaje: st === 400 || st === 413 ? e.message : 'Ocurrió un error. Inténtalo de nuevo.' });
  }
};
