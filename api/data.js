/* Datos que ve el público: la última versión PUBLICADA. Si aún no se ha publicado nada (o no hay almacenamiento), responde 404 y el sitio usa data/seed.json. */
'use strict';
const crypto = require('node:crypto');
const L = require('./_lib');
const { sanitizeDoc } = require('./_schema');

/* Actualización única (2-dic-2026, la cuarta del día): en Rutas en Google Maps cambia el beneficio que afirmaba, sin un dato que lo respalde,
   que «más gente se anima a usar el transporte público». Cambia solo esa frase, en lo publicado y en el borrador del panel; lo demás, incluidos
   los cambios guardados sin publicar, queda igual. Queda en Versiones como cualquier publicación y corre una sola vez (MIG_KEY).
   (La anterior, 'setp:mig:2026-12-02-patiotalleres-flota', ya corrió en producción.) */
const MIG_KEY = 'setp:mig:2026-12-02-rutas-beneficio';
const MIG_NOTA = 'Rutas en Google Maps: beneficio «Más confianza al viajar» sin afirmar un efecto';
const MIG_ID = 'rutas-google-maps';
const CAMBIOS = [['Más gente se anima a usar el transporte público.', 'Te mueves por la ciudad con la información a la mano.']];
const cambiar = t => CAMBIOS.reduce((x, [a, b]) => x.split(a).join(b), t);
const migPendiente = d => { const p = (d.proyectos || []).find(x => x.id === MIG_ID); return !!p && CAMBIOS.some(([a]) => JSON.stringify(p).includes(a)); };
function conMig(doc) {
  const x = JSON.parse(JSON.stringify(doc)), p = x.proyectos.find(q => q.id === MIG_ID);
  if (p) {
    if (p.portada && typeof p.portada.descripcion === 'string') p.portada.descripcion = cambiar(p.portada.descripcion);
    for (const b of p.bloques || []) {
      if (typeof b.texto === 'string') b.texto = cambiar(b.texto);
      for (const c of b.items || []) if (c && typeof c.texto === 'string') c.texto = cambiar(c.texto);
    }
  }
  return sanitizeDoc(x);
}
async function migrar(pub) {
  try {
    if (await L.redis(['GET', MIG_KEY])) return null;
    if (await L.redis(['SET', MIG_KEY + ':candado', String(Date.now()), 'NX', 'EX', 120]) !== 'OK') return null;
    const d = await L.getJSON('setp:draft'), m = await L.getJSON('setp:pubmeta');
    const doc = conMig(pub), ts = Date.now(), by = 'sistema', rev = (d ? d.rev : 0) + 1;
    const pend = !!d && !(m && m.rev === d.rev);
    const meta = { rev: pend ? (m ? m.rev : 0) : rev, ts, by, nota: MIG_NOTA };
    const hid = ts.toString(36) + crypto.randomBytes(3).toString('hex');
    const old = await L.redis(['LRANGE', 'setp:hist', 14, -1]);
    await L.pipeline([['SET', 'setp:draft', JSON.stringify({ rev, datos: d ? conMig(d.datos) : doc, ts, by })], ['SET', 'setp:pub', JSON.stringify(doc)],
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
    if (migPendiente(d)) d = (await migrar(d)) || d;
    return L.send(res, 200, d, { 'Cache-Control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=120' });
  } catch (e) { return L.send(res, 502, { error: 'error' }); }
};
