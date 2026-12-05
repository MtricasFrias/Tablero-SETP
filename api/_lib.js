/* Librería común del servidor (Vercel Functions, Node 18+). Sin dependencias.
   Almacenamiento: Upstash Redis por REST (se conecta desde el panel de Vercel: Storage → Upstash → Connect Project).
   Usuarios: lista en Redis (setp:users), cada clave guardada solo como hash PBKDF2. El primer ingreso con las variables de entorno
   ADMIN_USER y ADMIN_PASSWORD (nunca en el repositorio, que es público) crea la lista con esa persona como administradora; desde ahí
   las variables dejan de usarse y los demás usuarios se crean en el panel (pestaña Usuarios).
   La clave anterior (setp:cred) no se borra: si se vuelve a la versión anterior del panel, sigue sirviendo.
   Si ningún administrador puede entrar: borrar la llave setp:users en Upstash (Data Browser) y entrar con la clave anterior
   (o, si también se borra setp:cred, con las variables); hay que volver a crear los demás usuarios (el registro de cambios se conserva). */
'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const pbkdf2 = promisify(crypto.pbkdf2);

const env = k => String(process.env[k] || '').trim();
const redisUrl = () => (env('UPSTASH_REDIS_REST_URL') || env('KV_REST_API_URL')).replace(/\/$/, '');
const redisToken = () => env('UPSTASH_REDIS_REST_TOKEN') || env('KV_REST_API_TOKEN');
const hasStorage = () => !!(redisUrl() && redisToken());
const ITER = () => parseInt(env('SETP_PBKDF2_ITER'), 10) || 600000;
const SESSION_HOURS = 8;

/* ---------------- Redis (REST) ---------------- */
async function post(path, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(redisUrl() + path, { method: 'POST', headers: { Authorization: 'Bearer ' + redisToken(), 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json();
    if (!r.ok || (j && j.error)) throw new Error('redis: ' + ((j && j.error) || r.status));
    return j;
  } finally { clearTimeout(t); }
}
const redis = async cmd => (await post('', cmd)).result;
const pipeline = async cmds => (await post('/pipeline', cmds)).map(x => { if (x.error) throw new Error('redis: ' + x.error); return x.result; });
const getJSON = async k => { const v = await redis(['GET', k]); return v ? JSON.parse(v) : null; };
const setJSON = (k, o) => redis(['SET', k, JSON.stringify(o)]);

/* ---------------- utilidades HTTP ---------------- */
function send(res, status, body, headers) {
  res.statusCode = status;
  const h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, headers || {});
  Object.keys(h).forEach(k => res.setHeader(k, h[k]));
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const query = req => { try { return Object.fromEntries(new URL(req.url, 'http://x').searchParams); } catch (e) { return {}; } };
async function readBody(req, max) {
  max = max || 6 * 1024 * 1024;
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8') || '{}');
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    return req.body;
  }
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error('grande'), { status: 413 }); chunks.push(c); }
  const s = Buffer.concat(chunks).toString('utf8');
  return s ? JSON.parse(s) : {};
}
const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'desconocida';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- seguridad ---------------- */
const b64u = b => Buffer.from(b).toString('base64url');
const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const safeEqStr = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
function parseCookies(req) {
  const o = {}; String(req.headers.cookie || '').split(/;\s*/).forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); });
  return o;
}
const cookie = (name, val, maxAge) => `${name}=${encodeURIComponent(val)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

let _secret = null;
async function secret() {
  if (env('SESSION_SECRET')) return env('SESSION_SECRET');
  if (_secret) return _secret;
  let s = await redis(['GET', 'setp:secret']);
  if (!s) { await redis(['SET', 'setp:secret', crypto.randomBytes(32).toString('hex'), 'NX']); s = await redis(['GET', 'setp:secret']); }
  return (_secret = s);
}
/* la sesión lleva el usuario y su versión (sv): cambiar o reasignar la clave sube sv y cierra sus otras sesiones; desactivar a alguien lo saca al instante */
async function signSession(k, sv) {
  const p = { u: k, sv, exp: Date.now() + SESSION_HOURS * 3600e3, n: crypto.randomBytes(6).toString('hex') };
  const b = b64u(JSON.stringify(p));
  return b + '.' + hmac(await secret(), b);
}
async function readSession(req) {
  try {
    const c = parseCookies(req).setp_admin; if (!c) return null;
    const [b, sig] = c.split('.'); if (!b || !sig) return null;
    if (!safeEqStr(sig, hmac(await secret(), b))) return null;
    const p = JSON.parse(Buffer.from(b, 'base64url').toString('utf8'));
    if (!p || p.exp < Date.now()) return null;
    const users = await getUsers(), r = users && users[p.u];
    if (!r || r.activo === false || r.sv !== p.sv) return null;
    return Object.assign({ k: p.u }, perfil(r));
  } catch (e) { return null; }
}
/* Las operaciones que modifican datos exigen cabecera propia (un sitio externo no puede enviarla) y, si hay Origin, que sea el mismo sitio */
function csrfOk(req) {
  if (req.headers['x-setp'] !== '1') return false;
  const o = req.headers.origin; if (!o) return true;
  try { const h = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase(); return new URL(o).host.toLowerCase() === h; } catch (e) { return false; }
}
/* soloAdmin: crear usuarios, configurar el respaldo y cargar respaldos. Quien tiene una contraseña temporal debe cambiarla antes de seguir. */
async function requireAdmin(req, res, soloAdmin) {
  if (!hasStorage()) { send(res, 503, { error: 'sin_almacenamiento', mensaje: 'Falta conectar el almacenamiento (Upstash Redis) en Vercel.' }); return null; }
  const s = await readSession(req);
  if (!s) { send(res, 401, { error: 'no_autenticado', mensaje: 'Tu sesión terminó. Ingresa de nuevo.' }); return null; }
  if (req.method !== 'GET' && !csrfOk(req)) { send(res, 403, { error: 'origen_invalido', mensaje: 'Solicitud no permitida.' }); return null; }
  if (s.cambiar) { send(res, 403, { error: 'cambiar_clave', mensaje: 'Antes de seguir, crea tu propia contraseña.' }); return null; }
  if (soloAdmin && s.rol !== 'admin') { send(res, 403, { error: 'solo_admin', mensaje: 'Solo un administrador puede hacer esto.' }); return null; }
  return s;
}

/* ---------------- usuarios ----------------
   setp:users = { "<usuario en minúsculas>": { usuario, nombre, area, rol: 'admin'|'editor', activo, cambiar, sv, salt, hash, iter, creado, por, ultimo } } */
const ROLES = ['admin', 'editor'];
const userKey = u => String(u || '').trim().toLowerCase();
const getUsers = () => getJSON('setp:users');
const saveUsers = u => setJSON('setp:users', u);
const perfil = r => ({ usuario: r.usuario, nombre: r.nombre, area: r.area || '', rol: r.rol, cambiar: !!r.cambiar });
const firma = s => s.nombre + (s.area && s.area !== s.nombre ? ' · ' + s.area : '');   /* «Nombre · Área», para versiones y registro */
const hashOf = async (pass, salt, iter) => (await pbkdf2(String(pass), Buffer.from(salt, 'hex'), iter, 32, 'sha256')).toString('hex');
async function newHash(pass) { const salt = crypto.randomBytes(16).toString('hex'), iter = ITER(); return { salt, iter, hash: await hashOf(pass, salt, iter) }; }

/* devuelve { k, ...usuario } si usuario y clave son correctos y está activo; si no, null */
async function checkCredentials(user, pass) {
  user = String(user || '').trim(); pass = String(pass || '');
  const users = await getUsers(), k = userKey(user);
  if (users) {
    const r = users[k], h = await hashOf(pass, r ? r.salt : '00', r ? r.iter : ITER());   /* sin usuario igual se calcula: no delata cuáles existen */
    return r && r.activo !== false && safeEqStr(h, r.hash) ? Object.assign({ k }, r) : null;
  }
  /* primera vez: clave guardada por la versión anterior del panel (setp:cred) o variables de entorno */
  const st = await getJSON('setp:cred'); let cred = null, original;
  if (st) {
    const a = safeEqStr(k, userKey(st.user)), b = safeEqStr(await hashOf(pass, st.salt, st.iter), st.hash);
    if (a && b) { cred = { salt: st.salt, iter: st.iter, hash: st.hash }; original = st.user; }
  } else {
    const U = env('ADMIN_USER'), P = env('ADMIN_PASSWORD');
    const a = !!U && safeEqStr(k, userKey(U)), b = !!P && safeEqStr(pass, P);
    if (a && b) { cred = await newHash(pass); original = U; }
  }
  if (!cred) return null;
  const r = Object.assign({ usuario: original, nombre: original, area: 'Dirección Operativa', rol: 'admin', activo: true, cambiar: false, sv: 1, creado: Date.now(), por: 'Instalación' }, cred);
  await saveUsers({ [k]: r });
  return Object.assign({ k }, r);
}
async function hasCredentials() { return !!(await getUsers()) || !!(env('ADMIN_USER') && env('ADMIN_PASSWORD')) || !!(await getJSON('setp:cred')); }
/* nueva clave para k; temporal = la asignó un administrador y la persona debe cambiarla al entrar. Cierra sus sesiones abiertas. */
async function setPassword(k, pass, temporal) {
  const users = await getUsers(), r = users && users[k]; if (!r) return null;
  Object.assign(r, await newHash(pass), { cambiar: !!temporal, sv: (r.sv || 0) + 1 });
  await saveUsers(users);
  return r;
}
const passwordOk = p => typeof p === 'string' && p.length >= 10 && p.length <= 100 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);

/* límite de intentos de ingreso: 8 fallos por IP cada 15 minutos */
async function failHit(ip) { const k = 'setp:rl:' + ip; const n = await redis(['INCR', k]); if (n === 1) await redis(['EXPIRE', k, 900]); return n; }
async function failCount(ip) { return parseInt(await redis(['GET', 'setp:rl:' + ip]), 10) || 0; }
const failClear = ip => redis(['DEL', 'setp:rl:' + ip]);

/* semilla: contenido inicial incluido en el despliegue (data/seed.json, ver includeFiles en vercel.json); se lee del disco, no de la red */
async function loadSeed() {
  return JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'data', 'seed.json'), 'utf8'));
}

module.exports = { env, hasStorage, redis, pipeline, getJSON, setJSON, send, query, readBody, clientIp, sleep, cookie, parseCookies, signSession, readSession, requireAdmin, csrfOk,
  checkCredentials, hasCredentials, setPassword, newHash, passwordOk, getUsers, saveUsers, userKey, perfil, firma, ROLES, failHit, failCount, failClear, loadSeed, SESSION_HOURS };
