/* Datos que ve el público: la última versión PUBLICADA. Si aún no se ha publicado nada (o no hay almacenamiento), responde 404 y el sitio usa data/seed.json. */
'use strict';
const crypto = require('node:crypto');
const L = require('./_lib');
const { sanitizeDoc } = require('./_schema');

/* Actualización única del 2-dic-2026: si lo publicado sigue siendo la versión de las 9:58 a. m. y en el panel no hay
   cambios sin publicar, publica data/seed.json igual que «Publicar cambios» (queda en Versiones). Después no hace nada. */
const MIG_DESDE = '2026-12-02T14:58:46.420Z';
const sinFecha = o => { const x = sanitizeDoc(o); delete x.actualizado; return JSON.stringify(x); };
async function migrar(req, pub) {
  try {
    if (await L.redis(['SET', 'setp:mig:2026-12-02', String(Date.now()), 'NX', 'EX', 120]) !== 'OK') return null;
    const d = await L.getJSON('setp:draft'), m = await L.getJSON('setp:pubmeta');
    const doc = sanitizeDoc(await L.loadSeed(req));
    if (d && !(m && m.rev === d.rev) && sinFecha(d.datos) !== sinFecha(pub) && sinFecha(d.datos) !== sinFecha(doc)) return null;
    const rev = (d ? d.rev : 0) + 1, by = 'sistema', ts = Date.now();
    const meta = { rev, ts, by, nota: 'Actualización 2-dic: infraestructura complementaria, gestiones, Av. Ferrocarril, Semáforos Fase III y paraderos' };
    const hid = ts.toString(36) + crypto.randomBytes(3).toString('hex');
    const old = await L.redis(['LRANGE', 'setp:hist', 14, -1]);
    await L.pipeline([['SET', 'setp:draft', JSON.stringify({ rev, datos: doc, ts, by })], ['SET', 'setp:pub', JSON.stringify(doc)], ['SET', 'setp:pubmeta', JSON.stringify(meta)],
      ['SET', 'setp:h:' + hid, JSON.stringify(doc)],
      ['LPUSH', 'setp:hist', JSON.stringify({ id: hid, ts, by, nota: meta.nota, proyectos: doc.proyectos.length, visibles: doc.proyectos.filter(p => p.visible).length })], ['LTRIM', 'setp:hist', 0, 14]]);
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
    if (d.actualizado === MIG_DESDE) d = (await migrar(req, d)) || d;
    return L.send(res, 200, d, { 'Cache-Control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=120' });
  } catch (e) { return L.send(res, 502, { error: 'error' }); }
};
