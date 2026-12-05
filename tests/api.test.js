/* Pruebas de la API del panel:  node --test tests/    (usa el servidor de desarrollo con Redis simulado) */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { smtp: smtpReal } = require('../api/respaldo');   /* antes de que el servidor de pruebas lo cambie por el buzón simulado */
const { start, store, outbox } = require('../tools/devserver');

let base, server, cookie = '';
const otra = { cookie: '' };   /* sesión de una segunda persona */
const N = require('../data/seed.json').proyectos.length;
const USER = 'UsuarioDePrueba', PASS = 'ClaveDePrueba_Local1';
const ACEPTA = { terminos: true, privacidad: true };

async function call(path, o) {
  o = o || {};
  const h = Object.assign({ 'content-type': 'application/json', 'x-forwarded-for': o.ip || '10.0.0.1' }, o.headers || {});
  if (o.jar) { if (o.jar.cookie) h.cookie = o.jar.cookie; } else if (o.auth !== false && cookie) h.cookie = cookie;
  if (o.csrf !== false && (o.method || 'GET') !== 'GET') h['x-setp'] = '1';
  const r = await fetch(base + path, { method: o.method || 'GET', headers: h, body: o.body === undefined ? undefined : (typeof o.body === 'string' ? o.body : JSON.stringify(o.body)) });
  const sc = r.headers.get('set-cookie'); if (sc) { if (o.jar) o.jar.cookie = sc.split(';')[0]; else cookie = sc.split(';')[0]; }
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, json: j, text: t, headers: r.headers, buf: null };
}
const login = (ip, clave) => call('/api/auth?a=login', { method: 'POST', ip, body: { usuario: USER, clave: clave || PASS, acepta: ACEPTA } });

test.before(async () => { server = await start(0); base = 'http://localhost:' + server.address().port; });
test.after(() => server.close());

test('sin sesión: estado, y todo lo de admin está cerrado', async () => {
  const s = await call('/api/auth?a=session'); assert.equal(s.status, 200); assert.equal(s.json.autenticado, false); assert.equal(s.json.configurado.almacenamiento, true);
  for (const p of ['/api/admin?a=draft', '/api/admin?a=history', '/api/admin?a=export']) assert.equal((await call(p)).status, 401, p);
  assert.equal((await call('/api/admin?a=publish', { method: 'POST', body: {} })).status, 401);
});

test('ingreso: exige las DOS casillas, rechaza claves malas y bloquea por intentos', async () => {
  assert.equal((await call('/api/auth?a=login', { method: 'POST', body: { usuario: USER, clave: PASS, acepta: { terminos: true } } })).status, 400);
  assert.equal((await call('/api/auth?a=login', { method: 'POST', body: { usuario: USER, clave: PASS, acepta: { terminos: false, privacidad: true } } })).status, 400);
  assert.equal((await call('/api/auth?a=login', { method: 'POST', csrf: false, body: { usuario: USER, clave: PASS, acepta: ACEPTA } })).status, 403);
  for (let i = 0; i < 8; i++) assert.equal((await login('10.9.9.9', 'mala' + i)).status, 401);
  const blocked = await login('10.9.9.9'); assert.equal(blocked.status, 429, 'al noveno intento queda bloqueada la IP, incluso con la clave correcta');
});

test('ingreso correcto: cookie HttpOnly + SameSite, y la sesión se reconoce', async () => {
  const r = await login('10.0.0.2'); assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie'); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  const s = await call('/api/auth?a=session'); assert.equal(s.json.autenticado, true); assert.equal(s.json.usuario, USER);
  assert.ok(JSON.parse(store.get('setp:acept:' + USER.toLowerCase())).privacidad, 'queda constancia de la aceptación');
  assert.equal(s.json.rol, 'admin', 'el primer ingreso con las variables de entorno queda como administrador');
});

test('borrador: se crea desde la semilla, exige cabecera anti-CSRF y control de versión', async () => {
  const d = await call('/api/admin?a=draft'); assert.equal(d.status, 200); assert.equal(d.json.datos.proyectos.length, N); assert.equal(d.json.hayCambios, false); assert.equal(d.json.rev, 1);
  const datos = d.json.datos; datos.proyectos[0].nombre = 'Av. Ferrocarril (editado)';
  assert.equal((await call('/api/admin?a=draft', { method: 'PUT', csrf: false, body: { rev: 1, datos } })).status, 403);
  const ok = await call('/api/admin?a=draft', { method: 'PUT', body: { rev: 1, datos } }); assert.equal(ok.status, 200); assert.equal(ok.json.rev, 2); assert.equal(ok.json.hayCambios, true);
  const old = await call('/api/admin?a=draft', { method: 'PUT', body: { rev: 1, datos } }); assert.equal(old.status, 409);
  assert.equal((await call('/api/data', { auth: false })).status, 404, 'lo editado NO es público hasta publicar');
});

test('validación: rechaza datos peligrosos o mal formados y limpia lo demás', async () => {
  const d = (await call('/api/admin?a=draft')).json; const rev = d.rev; const datos = JSON.parse(JSON.stringify(d.datos));
  const bad = JSON.parse(JSON.stringify(datos)); bad.proyectos[0].categoria = 'otra';
  assert.equal((await call('/api/admin?a=draft', { method: 'PUT', body: { rev, datos: bad } })).status, 400);
  const dup = JSON.parse(JSON.stringify(datos)); dup.proyectos[1].id = dup.proyectos[0].id;
  assert.equal((await call('/api/admin?a=draft', { method: 'PUT', body: { rev, datos: dup } })).status, 400);
  const evil = JSON.parse(JSON.stringify(datos)); const p = evil.proyectos.find(x => x.id === 'cra5-fase2');
  p.bloques.push({ tipo: 'documentos', titulo: '<img src=x onerror=alert(1)>', items: [{ nombre: 'malo', url: 'javascript:alert(1)' }, { nombre: 'bueno', url: 'https://secop.gov.co/x' }] });
  p.bloques.push({ tipo: 'mapa', titulo: 'm', capas: [{ nombre: 'c', tipo: 'puntos', elementos: [{ nombre: 'fuera', lat: 999, lon: 0 }, { nombre: 'ok', lat: 4.44, lon: -75.2 }] }] });
  const r = await call('/api/admin?a=draft', { method: 'PUT', body: { rev, datos: evil } }); assert.equal(r.status, 200);
  const g = (await call('/api/admin?a=draft')).json.datos.proyectos.find(x => x.id === 'cra5-fase2');
  const docs = g.bloques.find(b => b.tipo === 'documentos'); assert.equal(docs.items.length, 1); assert.equal(docs.items[0].nombre, 'bueno');
  assert.equal(docs.titulo, '<img src=x onerror=alert(1)>', 'el texto se guarda como texto (la página lo escapa al mostrarlo)');
  assert.equal(g.bloques.filter(b => b.tipo === 'mapa').pop().capas[0].elementos.length, 1, 'coordenadas imposibles se descartan');
  const keys = JSON.parse(JSON.stringify(datos)); keys.proyectos[0]['<script>'] = 1;
  assert.equal((await call('/api/admin?a=draft', { method: 'PUT', body: { rev: (await call('/api/admin?a=draft')).json.rev, datos: keys } })).status, 400, 'campos con nombres raros se rechazan');
});

test('publicar, ocultar y mostrar: el público ve el cambio', async () => {
  const pu = await call('/api/admin?a=publish', { method: 'POST', body: { nota: 'prueba' } }); assert.equal(pu.status, 200); assert.equal(pu.json.hayCambios, false);
  const pub = await call('/api/data', { auth: false }); assert.equal(pub.status, 200); assert.ok(pub.json.proyectos.find(p => p.id === 'cra5-fase2'));
  assert.match(pub.headers.get('cache-control'), /s-maxage/);
  const hide = await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'cra5-fase2', visible: false } }); assert.equal(hide.status, 200); assert.equal(hide.json.visible, false);
  assert.equal((await call('/api/data', { auth: false })).json.proyectos.find(p => p.id === 'cra5-fase2').visible, false, 'ocultar es inmediato para el público');
  assert.equal((await call('/api/admin?a=draft')).json.datos.proyectos.find(p => p.id === 'cra5-fase2').visible, false);
  await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'cra5-fase2', visible: true } });
  const v0 = (await call('/api/admin?a=draft')).json.rev;
  assert.equal((await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'cra5-fase2', visible: false, rev: v0 - 1 } })).status, 409, 'con una versión vieja del borrador no se aplica');
  const vok = await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'cra5-fase2', visible: true, rev: v0 } }); assert.equal(vok.status, 200); assert.equal(vok.json.rev, v0 + 1);
  const vold = await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'cra5-fase2', visible: true } }); assert.equal(vold.status, 200); assert.equal(vold.json.rev, undefined, 'panel viejo: no recibe la versión');
  assert.equal((await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'no-existe', visible: true } })).status, 404);
});

test('comparar: borrador frente a lo público (o a la semilla si aún no se publicó)', async () => {
  const c = await call('/api/admin?a=compare'); assert.equal(c.status, 200); assert.equal(c.json.pub.proyectos.length, N); assert.ok(c.json.draft.proyectos.length >= N);
  assert.equal(c.json.rev, undefined, 'comparar no entrega la versión del borrador');
  assert.equal((await call('/api/admin?a=compare', { auth: false })).status, 401);
});

test('imágenes: se validan por contenido y se sirven en público', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const r = await call('/api/admin?a=img', { method: 'POST', body: { mime: 'image/png', base64: png.toString('base64') } }); assert.equal(r.status, 200); assert.match(r.json.id, /^[A-Za-z0-9_-]{6,40}$/);
  const g = await fetch(base + '/api/img?id=' + r.json.id); assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/png'); assert.equal(Buffer.from(await g.arrayBuffer()).length, png.length);
  assert.equal((await call('/api/admin?a=img', { method: 'POST', body: { mime: 'image/png', base64: Buffer.from('<svg onload=alert(1)>').toString('base64') } })).status, 400);
  assert.equal((await call('/api/admin?a=img', { method: 'POST', body: { mime: 'image/svg+xml', base64: 'PHN2Zz4=' } })).status, 400);
  assert.equal((await fetch(base + '/api/img?id=../../etc')).status, 404);
});

test('historial y restauración', async () => {
  const h = await call('/api/admin?a=history'); assert.ok(h.json.versiones.length >= 1);
  const id = h.json.versiones[0].id; const r = await call('/api/admin?a=restore', { method: 'POST', body: { id } }); assert.equal(r.status, 200); assert.equal(r.json.hayCambios, true);
  assert.equal((await call('/api/admin?a=restore', { method: 'POST', body: { id: 'zzzzzzzz' } })).status, 404);
  const x = await call('/api/admin?a=export'); assert.equal(x.status, 200); assert.match(x.headers.get('content-disposition'), /attachment/);
});

/* ---------- varios usuarios, registro de cambios y respaldo por correo ---------- */
const PLAN = { usuario: 'Planeacion.Prueba', nombre: 'Persona de Planeación', area: 'Dirección de Planeación', rol: 'editor', clave: 'TemporalPlan2026' };
const loginOtra = (clave, usuario) => call('/api/auth?a=login', { method: 'POST', jar: otra, ip: '10.0.0.70', body: { usuario: usuario || PLAN.usuario, clave, acepta: ACEPTA } });
const ultimoReg = async () => (await call('/api/admin?a=registro')).json.registros;

test('usuarios: un administrador crea a alguien de Planeación con contraseña temporal', async () => {
  const l = await call('/api/admin?a=usuarios'); assert.equal(l.status, 200);
  assert.equal(l.json.usuarios.length, 1); assert.equal(l.json.usuarios[0].rol, 'admin'); assert.equal(l.json.usuarios[0].area, 'Dirección Operativa');
  assert.ok(!JSON.stringify(l.json).match(/hash|salt/), 'la lista nunca lleva claves ni hashes');
  const ok = await call('/api/admin?a=usuario', { method: 'POST', body: Object.assign({ accion: 'crear' }, PLAN) }); assert.equal(ok.status, 200); assert.equal(ok.json.usuarios.length, 2);
  assert.equal((await call('/api/admin?a=usuario', { method: 'POST', body: Object.assign({ accion: 'crear' }, PLAN, { usuario: 'planeacion.prueba' }) })).status, 409, 'el usuario no distingue mayúsculas');
  assert.equal((await call('/api/admin?a=usuario', { method: 'POST', body: Object.assign({ accion: 'crear' }, PLAN, { usuario: 'con espacio' }) })).status, 400);
  assert.equal((await call('/api/admin?a=usuario', { method: 'POST', body: Object.assign({ accion: 'crear' }, PLAN, { usuario: 'otro.usuario', clave: 'debil' }) })).status, 400);
  assert.equal((await call('/api/admin?a=usuario', { method: 'POST', body: { accion: 'editar', usuario: USER, nombre: 'Yo', area: 'Dirección Operativa', rol: 'editor' } })).status, 400, 'nadie se quita su propio rol de administrador');
  assert.match((await ultimoReg())[0].texto, /Creó el usuario «Planeacion\.Prueba» para Persona de Planeación \(Dirección de Planeación\)/);
});

test('editor: primero crea su contraseña, no administra usuarios, y sus cambios quedan a su nombre', async () => {
  const l = await loginOtra(PLAN.clave); assert.equal(l.status, 200); assert.equal(l.json.cambiar, true); assert.equal(l.json.rol, 'editor');
  assert.equal((await call('/api/admin?a=draft', { jar: otra })).json.error, 'cambiar_clave');
  assert.equal((await call('/api/auth?a=password', { method: 'POST', jar: otra, body: { actual: PLAN.clave, nueva: 'MiClavePlaneacion1' } })).status, 200);
  const d = await call('/api/admin?a=draft', { jar: otra }); assert.equal(d.status, 200);
  assert.equal((await call('/api/admin?a=usuarios', { jar: otra })).status, 403);
  assert.equal((await call('/api/respaldo?a=estado', { jar: otra })).status, 403);
  assert.equal((await call('/api/admin?a=usuario', { method: 'POST', jar: otra, body: Object.assign({ accion: 'crear' }, PLAN, { usuario: 'colado' }) })).status, 403);

  const datos = d.json.datos, p = datos.proyectos.find(x => x.id === 'cra5-fase2'), orig = p.portada.descripcion;
  let rev = d.json.rev; const guardar = async () => { const r = await call('/api/admin?a=draft', { method: 'PUT', jar: otra, body: { rev, datos } }); assert.equal(r.status, 200); rev = r.json.rev; };
  p.portada.descripcion = 'Primera versión'; p.portada.indicadores[1].valor = 61; await guardar();
  p.portada.descripcion = 'Texto final de Planeación'; await guardar();
  let e = (await ultimoReg()).find(r => r.u === 'planeacion.prueba' && r.cambios);
  assert.equal(e.n, PLAN.nombre); assert.equal(e.a, PLAN.area);
  const c = e.cambios.find(x => /Portada › Descripción$/.test(x.que)); assert.ok(c, 'se ve dónde cambió');
  const corto = t => { t = String(t).replace(/\s+/g, ' ').trim(); return t.length > 300 ? t.slice(0, 299) + '…' : t; };
  assert.equal(c.antes, corto(orig), 'queda el texto original'); assert.equal(c.despues, 'Texto final de Planeación', 'dos guardados del mismo dato quedan en un solo cambio con el valor original y el último');
  assert.ok(e.cambios.some(x => /Círculos de avance › «Físico» › Valor$/.test(x.que) && x.despues === '61'));
  p.portada.descripcion = orig; await guardar();
  e = (await ultimoReg()).find(r => r.u === 'planeacion.prueba' && r.cambios);
  assert.ok(!e.cambios.some(x => /Descripción$/.test(x.que)), 'si el dato vuelve a como estaba, deja de figurar como cambio');
  const nombre = p.nombre; p.nombre = '=HIPERVINCULO("x")'; await guardar();
  const csv = await call('/api/admin?a=registro&formato=csv'); assert.match(csv.headers.get('content-type'), /text\/csv/); assert.ok(csv.text.startsWith('Fecha y hora;Persona;'));
  const bytes = Buffer.from(await (await fetch(base + '/api/admin?a=registro&formato=csv', { headers: { cookie } })).arrayBuffer());
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf', 'UTF-8 con BOM: Excel muestra bien las tildes');
  assert.ok(csv.text.includes('Persona de Planeación') && csv.text.includes("'=HIPERVINCULO"), 'Excel no ejecuta fórmulas escritas en los datos');
  p.nombre = nombre; await guardar();
});

test('desactivar saca a la persona al instante; la contraseña temporal la obliga a cambiarla otra vez', async () => {
  const base = { usuario: PLAN.usuario, nombre: PLAN.nombre, area: PLAN.area, rol: 'editor' };
  assert.equal((await call('/api/admin?a=usuario', { method: 'POST', body: Object.assign({ accion: 'editar', activo: false }, base) })).status, 200);
  assert.equal((await call('/api/admin?a=draft', { jar: otra })).status, 401);
  assert.equal((await loginOtra('MiClavePlaneacion1')).status, 401);
  assert.match((await ultimoReg())[0].texto, /Desactivó al usuario «Planeacion\.Prueba»/);
  await call('/api/admin?a=usuario', { method: 'POST', body: Object.assign({ accion: 'editar', activo: true }, base) });
  assert.equal((await call('/api/admin?a=usuario', { method: 'POST', body: { accion: 'clave', usuario: PLAN.usuario, clave: 'OtraTemporal2026' } })).status, 200);
  assert.equal((await loginOtra('MiClavePlaneacion1')).status, 401);
  const l = await loginOtra('OtraTemporal2026'); assert.equal(l.status, 200); assert.equal(l.json.cambiar, true);
});

test('publicar, ocultar y cargar un respaldo quedan en el registro', async () => {
  const pu = await call('/api/admin?a=publish', { method: 'POST', body: { nota: 'Avance de diciembre' } }); assert.equal(pu.status, 200);
  const r = (await ultimoReg())[0]; assert.match(r.texto, /Publicó los cambios en el sitio: «Avance de diciembre»/); assert.equal(r.u, USER.toLowerCase());
  assert.ok(Array.isArray(r.cambios) && r.cambios.some(x => /Físico/.test(x.que)), 'se ve qué se publicó');
  await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'cra5-fase2', visible: false } });
  assert.match((await ultimoReg())[0].texto, /Ocultó del público el proyecto/);
  await call('/api/admin?a=visibility', { method: 'POST', body: { id: 'cra5-fase2', visible: true } });
  const doc = (await call('/api/admin?a=draft')).json.datos; doc.proyectos[0].fase = 'Fase de prueba';
  assert.equal((await call('/api/admin?a=importar', { method: 'POST', jar: otra, body: { datos: doc } })).status, 403, 'cargar respaldos es solo para administradores');
  const im = await call('/api/admin?a=importar', { method: 'POST', body: { datos: doc, nombre: 'respaldo.json' } }); assert.equal(im.status, 200); assert.equal(im.json.datos.proyectos[0].fase, 'Fase de prueba');
  assert.match((await ultimoReg())[0].texto, /Cargó en el borrador un respaldo/);
  assert.equal((await call('/api/admin?a=importar', { method: 'POST', body: { datos: { nada: 1 } } })).status, 400);
});

const partes = m => m.split(/\r\n--setp-[0-9a-f]+/).slice(1, -1).map(p => { const i = p.indexOf('\r\n\r\n'); return { h: p.slice(0, i), cuerpo: Buffer.from(p.slice(i + 4).replace(/\r\n/g, ''), 'base64').toString('utf8') }; });
test('respaldo por correo: apagado al inicio; la prueba trae resumen, JSON completo y CSV; el semanal sale una sola vez por semana', async () => {
  const st = await call('/api/respaldo?a=estado'); assert.equal(st.status, 200); assert.equal(st.json.smtp, true);
  assert.equal(st.json.config.activo, false); assert.deepEqual(st.json.config.destinatarios, ['diroperativa@transmusical.gov.co']);
  assert.equal((await call('/api/respaldo', { auth: false })).json.omitido, 'envío semanal apagado', 'sin activarlo, el cron no envía nada');
  assert.equal(outbox.length, 0);

  assert.equal((await call('/api/respaldo?a=prueba', { method: 'POST', body: { para: 'no es correo' } })).status, 400);
  const pr = await call('/api/respaldo?a=prueba', { method: 'POST', body: { para: 'Persona@Example.com' } }); assert.equal(pr.status, 200);
  assert.equal(outbox.length, 1); const m = outbox[0]; assert.deepEqual(m.para, ['persona@example.com']);
  assert.match(m.mensaje, /^Subject: =\?UTF-8\?B\?/m);
  const p = partes(m.mensaje), html = p[0].cuerpo, json = JSON.parse(p.find(x => /\.json"/.test(x.h)).cuerpo), csv = p.find(x => /\.csv"/.test(x.h)).cuerpo;
  assert.match(html, /Correo de PRUEBA/); assert.match(html, /Persona de Planeación/); assert.match(html, /Cambios de los últimos 7 días/);
  assert.ok(json.publicado.proyectos.length && json.borrador.proyectos.length && json.versiones.length && json.versiones[0].datos, 'lleva lo publicado, el borrador y las versiones');
  assert.ok(json.usuarios.some(u => u.nombre === PLAN.nombre) && json.registro.length);
  assert.ok(!/"(hash|salt)"/.test(p.find(x => /\.json"/.test(x.h)).cuerpo), 'el respaldo nunca lleva claves');
  assert.ok(csv.includes('Persona de Planeación'));

  assert.equal((await call('/api/respaldo?a=config', { method: 'POST', body: { destinatarios: 'a@example.com, malo', activo: true } })).status, 400);
  assert.equal((await call('/api/respaldo?a=config', { method: 'POST', body: { destinatarios: 'a@example.com; b@example.com', activo: true } })).status, 200);
  process.env.CRON_SECRET = 'secreto-de-prueba';
  assert.equal((await call('/api/respaldo', { auth: false })).status, 401, 'con CRON_SECRET solo Vercel lo dispara');
  const sem = await call('/api/respaldo', { auth: false, headers: { authorization: 'Bearer secreto-de-prueba' } }); assert.equal(sem.status, 200); assert.equal(sem.json.ok, true);
  delete process.env.CRON_SECRET;
  assert.deepEqual(outbox[1].para, ['a@example.com', 'b@example.com']); assert.doesNotMatch(outbox[1].mensaje, /Correo de PRUEBA/);
  assert.equal((await call('/api/respaldo', { auth: false })).json.omitido, 'ya se envió esta semana');
  assert.equal(outbox.length, 2);
  assert.match((await ultimoReg())[0].texto, /Envió el respaldo semanal a a@example\.com, b@example\.com/);
});

test('cliente SMTP: conversación completa con un servidor simulado, y error claro si rechaza la clave', async () => {
  const net = require('node:net');
  const fake = rechazar => new Promise(r => { const got = { lines: [], data: '' }; const srv = net.createServer(s => {
    let buf = '', enData = false; s.write('220 prueba ESMTP\r\n');
    s.on('data', d => { buf += d; let n;
      if (enData) { const f = buf.indexOf('\r\n.\r\n'); if (f < 0) return; got.data = buf.slice(0, f); buf = buf.slice(f + 5); enData = false; s.write('250 2.0.0 OK\r\n'); }
      while ((n = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, n); buf = buf.slice(n + 2); got.lines.push(l);
        if (/^EHLO/.test(l)) s.write('250-prueba\r\n250 AUTH PLAIN LOGIN\r\n'); else if (/^AUTH/.test(l)) s.write(rechazar ? '535-5.7.8 Username and Password not accepted\r\n535 5.7.8 BadCredentials\r\n' : '235 2.7.0 Accepted\r\n');
        else if (/^DATA/.test(l)) { s.write('354 Go ahead\r\n'); enData = true; const f = buf.indexOf('\r\n.\r\n'); if (f >= 0) { got.data = buf.slice(0, f); buf = buf.slice(f + 5); enData = false; s.write('250 2.0.0 OK\r\n'); } }
        else if (/^QUIT/.test(l)) { s.write('221 2.0.0 closing\r\n'); s.end(); } else s.write('250 OK\r\n'); } });
  }).listen(0, () => r({ srv, got, port: srv.address().port })); });
  const f = await fake(false);
  await smtpReal({ plano: true, host: '127.0.0.1', port: f.port, user: 'cuenta@gmail.com', pass: 'abcdabcdabcdabcd', de: 'cuenta@gmail.com', para: ['x@example.com', 'y@example.com'], mensaje: 'Subject: hola\r\n\r\nlinea\r\n.empieza con punto' });
  f.srv.close();
  assert.equal(f.got.lines.find(l => /^AUTH/.test(l)), 'AUTH PLAIN ' + Buffer.from('\0cuenta@gmail.com\0abcdabcdabcdabcd').toString('base64'));
  assert.deepEqual(f.got.lines.filter(l => /^RCPT/.test(l)), ['RCPT TO:<x@example.com>', 'RCPT TO:<y@example.com>']);
  assert.ok(f.got.data.endsWith('linea\r\n..empieza con punto'), 'las líneas que empiezan con punto se duplican (RFC 5321)');
  const g = await fake(true);
  await assert.rejects(smtpReal({ plano: true, host: '127.0.0.1', port: g.port, user: 'a', pass: 'b', de: 'a@b.co', para: ['x@example.com'], mensaje: 'x' }), /^Error: 535 5\.7\.8/);
  g.srv.close();
});

test('cambio de contraseña: política, clave actual y cierre de otras sesiones', async () => {
  assert.equal((await call('/api/auth?a=password', { method: 'POST', body: { actual: 'incorrecta', nueva: 'NuevaClave2026x' } })).status, 400);
  assert.equal((await call('/api/auth?a=password', { method: 'POST', body: { actual: PASS, nueva: 'corta' } })).status, 400);
  assert.equal((await call('/api/auth?a=password', { method: 'POST', body: { actual: PASS, nueva: 'todominusculas123' } })).status, 400);
  const viejaSesion = cookie;
  const ok = await call('/api/auth?a=password', { method: 'POST', body: { actual: PASS, nueva: 'NuevaClave2026x' } }); assert.equal(ok.status, 200);
  const nueva = cookie;
  assert.equal((await call('/api/admin?a=draft', { headers: { cookie: viejaSesion }, auth: false })).status, 401, 'la sesión anterior queda cerrada');
  assert.equal((await call('/api/admin?a=draft', { headers: { cookie: nueva }, auth: false })).status, 200);
  assert.equal((await login('10.0.0.50', PASS)).status, 401, 'la clave inicial ya no sirve');
  assert.equal((await login('10.0.0.51', 'NuevaClave2026x')).status, 200);
});

test('cierre de sesión', async () => {
  assert.equal((await call('/api/auth?a=logout', { method: 'POST' })).status, 200);
  cookie = ''; assert.equal((await call('/api/admin?a=draft')).status, 401);
});

test('paso desde la versión anterior: la clave guardada (setp:cred) crea la lista de usuarios y no se borra', async () => {
  const crypto = require('node:crypto'), salt = crypto.randomBytes(16);
  const vieja = { user: 'IngenieroAnterior', salt: salt.toString('hex'), iter: 2000, hash: crypto.pbkdf2Sync('ClaveAnterior_2026', salt, 2000, 32, 'sha256').toString('hex'), ts: Date.now() };
  store.delete('setp:users'); store.set('setp:cred', JSON.stringify(vieja));
  const r = await call('/api/auth?a=login', { method: 'POST', ip: '10.0.0.70', body: { usuario: 'ingenieroanterior', clave: 'ClaveAnterior_2026', acepta: ACEPTA } });
  assert.equal(r.status, 200); assert.equal(r.json.rol, 'admin'); assert.equal(r.json.usuario, 'IngenieroAnterior');
  assert.ok(JSON.parse(store.get('setp:users')).ingenieroanterior.hash, 'queda como administrador en la lista');
  assert.equal(store.get('setp:cred'), JSON.stringify(vieja), 'la clave anterior sigue intacta por si se vuelve a la versión anterior');
  assert.equal((await login('10.0.0.71')).status, 401, 'las variables de entorno ya no abren el panel');
});
