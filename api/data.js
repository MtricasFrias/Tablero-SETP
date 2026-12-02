/* Datos que ve el público: la última versión PUBLICADA. Si aún no se ha publicado nada (o no hay almacenamiento), responde 404 y el sitio usa data/seed.json. */
'use strict';
const crypto = require('node:crypto');
const L = require('./_lib');
const { sanitizeDoc } = require('./_schema');

/* Actualización única (2-dic-2026, tarde; la segunda del día): pone en lo publicado y en el borrador del panel los proyectos MIG_IDS tal como
   están en data/seed.json (los reemplaza o los agrega; no toca nada más, así se respetan los cambios guardados en el panel,
   que siguen pendientes de publicar si lo estaban). Queda en Versiones como cualquier publicación y corre una sola vez (MIG_KEY). */
const MIG_KEY = 'setp:mig:2026-12-02-tecnologia-avance';
const MIG_IDS = ['rutas-google-maps'];
const MIG_NOTA = 'Tecnología: rutas en Google Maps como avance ya hecho (cómo funciona, beneficios y paso a paso)';
const migPendiente = d => { const r = d.proyectos.find(p => p.id === 'rutas-google-maps'); return !r || !(r.bloques || []).some(b => b.id === 'btec3'); };
function conMig(doc, seed) {
  const x = JSON.parse(JSON.stringify(doc));
  for (const id of MIG_IDS) {
    const np = seed.proyectos.find(p => p.id === id), i = x.proyectos.findIndex(p => p.id === id);
    if (!np) throw new Error('falta ' + id + ' en el seed');
    if (i >= 0) x.proyectos[i] = np; else x.proyectos.push(np);
  }
  return sanitizeDoc(x);
}
async function migrar(req, pub) {
  try {
    if (await L.redis(['GET', MIG_KEY])) return null;
    if (await L.redis(['SET', MIG_KEY + ':candado', String(Date.now()), 'NX', 'EX', 120]) !== 'OK') return null;
    const seed = await L.loadSeed(req), d = await L.getJSON('setp:draft'), m = await L.getJSON('setp:pubmeta');
    const doc = conMig(pub, seed), ts = Date.now(), by = 'sistema', rev = (d ? d.rev : 0) + 1;
    const pend = !!d && !(m && m.rev === d.rev);
    const meta = { rev: pend ? (m ? m.rev : 0) : rev, ts, by, nota: MIG_NOTA };
    const hid = ts.toString(36) + crypto.randomBytes(3).toString('hex');
    const old = await L.redis(['LRANGE', 'setp:hist', 14, -1]);
    await L.pipeline([['SET', 'setp:draft', JSON.stringify({ rev, datos: d ? conMig(d.datos, seed) : doc, ts, by })], ['SET', 'setp:pub', JSON.stringify(doc)],
      ['SET', 'setp:pubmeta', JSON.stringify(meta)], ['SET', 'setp:h:' + hid, JSON.stringify(doc)],
      ['LPUSH', 'setp:hist', JSON.stringify({ id: hid, ts, by, nota: MIG_NOTA, proyectos: doc.proyectos.length, visibles: doc.proyectos.filter(p => p.visible).length })], ['LTRIM', 'setp:hist', 0, 14],
      ['SET', MIG_KEY, String(ts)]]);
    for (const x of (old || [])) { try { await L.redis(['DEL', 'setp:h:' + JSON.parse(x).id]); } catch (e) {} }
    return doc;
  } catch (e) { return null; }
}

module.exports = async function handler(req, res) {
  try {
    if (req.method !== 'GET') return L.send(res, 405, { error: 'metodo' });
    if (!L.hasStorage()) return L.send(res, 404, { error: 'sin_datos' });
    let d = await L.getJSON('setp:pub');
    if (!d) return L.send(res, 404, { error: 'sin_datos' });
    if (migPendiente(d)) d = (await migrar(req, d)) || d;
    return L.send(res, 200, d, { 'Cache-Control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=120' });
  } catch (e) { return L.send(res, 502, { error: 'error' }); }
};
