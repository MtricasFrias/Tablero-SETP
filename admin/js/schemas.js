/* Definición de secciones: qué es cada una, qué datos pide, de dónde sacarlos y cómo se escriben.
   Con esto el panel arma los formularios y la "lista de compras" para crear proyectos sin malentendidos. */
(function () {
  'use strict';
  var T = function (k, label, o) { return Object.assign({ k: k, t: 'text', label: label }, o || {}); };
  var AREA = function (k, label, o) { return Object.assign({ k: k, t: 'area', label: label }, o || {}); };
  var NUM = function (k, label, o) { return Object.assign({ k: k, t: 'num', label: label }, o || {}); };
  var LISTA = function (k, label, item, fields, o) { return Object.assign({ k: k, t: 'lista', label: label, item: item, fields: fields }, o || {}); };
  var COLOR = { k: 'color', t: 'color', label: 'Color de la tarjeta', ayuda: 'Solo decora; no cambia el significado del dato.' };
  var NOTA = AREA('nota', 'Nota al pie (opcional)', { ayuda: 'Una aclaración corta que se ve debajo de la sección. Ej.: la fuente de la información.', rows: 2 });
  var TITULO = T('titulo', 'Título de la sección', { req: true, max: 160, ayuda: 'Es el encabezado grande de la sección.', ej: 'Recursos financieros' });
  var SUBT = T('subtitulo', 'Subtítulo (opcional)', { max: 220, ayuda: 'Una línea pequeña debajo del título.', ej: 'Inversión · distribución del presupuesto' });

  var ESTADOS = ['Por incluir', 'En planificación', 'En estructuración', 'En etapa precontractual', 'En proceso de licitación', 'En obra', 'Terminado', 'En liquidación', 'Finalizado', 'En funcionamiento'];

  var TIPOS = {
    kpis: { nombre: 'Cifras destacadas', icono: '🔢', corto: 'Tarjetas con un número grande', desc: 'Tarjetas con una cifra grande y una explicación corta. Sirven para cantidades, valores y datos clave.',
      necesitas: ['El nombre de cada dato (ej. Fresado de pavimento)', 'La cifra tal como quieres verla (ej. 78.020)', 'La unidad (m², m, und, %…)', 'Una nota corta opcional'], ejemplo: 'Fresado de pavimento — 78.020 m² — Espesor 15 cm',
      fields: [TITULO, SUBT, LISTA('tarjetas', 'Tarjetas', 'Tarjeta', [T('titulo', 'Nombre del dato', { req: true, max: 120, ej: 'Fresado de pavimento' }), T('valor', 'Cifra', { max: 60, ej: '78.020', ayuda: 'Escríbela como quieres verla, con puntos de miles y coma decimal. Ej.: 8.843 o $35.399,9' }), T('unidad', 'Unidad', { max: 30, ej: 'm²' }), T('nota', 'Nota corta', { max: 400, ej: 'Espesor 15 cm' }), COLOR], { resumen: function (x) { return (x.titulo || 'Tarjeta sin nombre') + (x.valor ? ' · ' + x.valor + ' ' + (x.unidad || '') : ''); }, vacia: { titulo: '', valor: '', unidad: '', nota: '', color: 'marino' }, max: 40 }), NOTA] },
    progreso: { nombre: 'Avance por componentes', icono: '📊', corto: 'Barras de avance', desc: 'Una lista con barras de avance (0 a 100%). También sirve como lista simple si dejas el porcentaje vacío.',
      necesitas: ['El nombre de cada componente (ej. Pavimentación)', 'El porcentaje de avance, de 0 a 100 (opcional)', 'Una palabra de estado (ej. terminado, pendiente)'], ejemplo: 'Pavimentación — 100% — terminado',
      fields: [TITULO, SUBT, LISTA('filas', 'Componentes', 'Componente', [T('nombre', 'Componente', { req: true, max: 200, ej: 'Pavimentación' }), NUM('porcentaje', 'Avance (%)', { min: 0, max: 100, step: 0.1, ayuda: 'De 0 a 100. Déjalo vacío si solo quieres mostrar el nombre.' }), T('texto', 'Estado o nota', { max: 120, ej: 'terminado' })], { resumen: function (x) { return (x.nombre || 'Componente') + (x.porcentaje !== null && x.porcentaje !== undefined && x.porcentaje !== '' ? ' · ' + x.porcentaje + '%' : ''); }, vacia: { nombre: '', porcentaje: null, texto: '' }, max: 60 }), NOTA] },
    datos: { nombre: 'Tabla de datos', icono: '📄', corto: 'Contrato, garantías, forma de pago', desc: 'Una o varias fichas con filas «dato — valor». Ideal para datos del contrato, garantías, presupuesto y forma de pago.',
      necesitas: ['Un título para cada ficha (ej. Datos del contrato)', 'Cada dato y su valor (ej. Contratista — Consorcio XYZ)', 'Los datos están en la minuta, el acta de inicio y el SECOP II'], ejemplo: 'Contratista — Consorcio Vías JCSR · NIT 901.904.020-6',
      fields: [TITULO, SUBT, LISTA('tarjetas', 'Fichas', 'Ficha', [T('titulo', 'Título de la ficha', { max: 120, ej: 'Datos del contrato' }), LISTA('filas', 'Datos de la ficha', 'Dato', [T('etiqueta', 'Dato', { req: true, max: 160, ej: 'Contratista' }), T('valor', 'Valor', { max: 600, ej: 'Consorcio Vías JCSR · NIT 901.904.020-6' })], { resumen: function (x) { return (x.etiqueta || 'Dato') + ': ' + (x.valor || ''); }, vacia: { etiqueta: '', valor: '' }, max: 60, compacta: true }), AREA('nota', 'Nota de la ficha (opcional)', { rows: 2, max: 1500 })], { resumen: function (x) { return (x.titulo || 'Ficha sin título') + ' (' + ((x.filas || []).length) + ' datos)'; }, vacia: { titulo: '', filas: [], nota: '' }, max: 12 }), NOTA] },
    mapa: { nombre: 'Mapa con puntos o tramos', icono: '🗺️', corto: 'Puntos y tramos sobre el mapa', desc: 'Un mapa satelital donde se ven puntos (paraderos, semáforos) o tramos de vía con su estado. Puedes marcarlos haciendo clic o subir un archivo KMZ, KML, GeoJSON o CSV.',
      necesitas: ['Para puntos: el nombre y la ubicación de cada uno (clic en el mapa, o archivo con coordenadas)', 'Para tramos: dibujar la vía sobre el mapa o subir el KMZ del recorrido', 'Coordenadas en grados (WGS84), como las muestra Google Earth'], ejemplo: 'Semáforo N.° 29 · Carrera 4 con Calle 25 → 4.437179, -75.228861',
      fields: [TITULO, SUBT, { k: 'capas', t: 'mapa', label: 'Mapa' }, NOTA] },
    torta: { nombre: 'Gráfico de distribución', icono: '🥧', corto: 'Porcentajes del presupuesto', desc: 'Un gráfico circular que muestra cómo se reparte algo (por ejemplo, el presupuesto) en porcentajes.',
      necesitas: ['Cada parte con su nombre (ej. Pavimentación)', 'Su porcentaje (los porcentajes deberían sumar 100)', 'Sale del Formulario 1 del presupuesto oficial'], ejemplo: 'Suministro de tecnología — 54,3',
      fields: [TITULO, SUBT, LISTA('partes', 'Partes', 'Parte', [T('etiqueta', 'Nombre de la parte', { req: true, max: 120, ej: 'Pavimentación' }), NUM('valor', 'Porcentaje', { min: 0, max: 100, step: 0.1, ej: '64.3', ayuda: 'Número sin el signo %. Ej.: 64,3' })], { resumen: function (x) { return (x.etiqueta || 'Parte') + ' · ' + (x.valor || 0) + '%'; }, vacia: { etiqueta: '', valor: null }, max: 14, suma: true }), NOTA] },
    cronograma: { nombre: 'Cronograma', icono: '📅', corto: 'Línea de tiempo', desc: 'Barras en el tiempo con las fases, plazos y prórrogas del contrato.',
      necesitas: ['Nombre de cada fase o plazo (ej. Plazo inicial)', 'Fecha de inicio y de fin de cada una', 'Su estado: hecho, en curso o pendiente'], ejemplo: 'Plazo inicial — 10/04/2025 a 21/12/2025 — hecho',
      fields: [TITULO, SUBT, LISTA('fases', 'Fases', 'Fase', [T('nombre', 'Nombre de la fase', { req: true, max: 120, ej: 'Plazo inicial' }), T('detalle', 'Detalle', { max: 160, ej: '255 días calendario' }), { k: 'inicio', t: 'fecha', label: 'Inicio', req: true }, { k: 'fin', t: 'fecha', label: 'Fin', req: true }, { k: 'estado', t: 'sel', label: 'Estado', opts: [['hecho', 'Hecho'], ['en curso', 'En curso'], ['pendiente', 'Pendiente']] }], { resumen: function (x) { return (x.nombre || 'Fase') + (x.inicio ? ' · ' + x.inicio + ' → ' + (x.fin || '?') : ''); }, vacia: { nombre: '', detalle: '', inicio: '', fin: '', estado: 'pendiente' }, max: 40 }), NOTA] },
    cifras: { nombre: 'Cifras sociales', icono: '👥', corto: 'Empleo, inclusión, comunidad', desc: 'Tarjetas con un porcentaje o cantidad. El muñequito sale solo según el texto (mano de obra, mujeres, jóvenes o comunidad), igual en todos los proyectos.',
      necesitas: ['La cifra (ej. 10%)', 'Lo que significa (ej. Mano de obra regional)'], ejemplo: '10% — Mano de obra regional (mínimo)',
      fields: [TITULO, SUBT, LISTA('tarjetas', 'Cifras', 'Cifra', [T('valor', 'Cifra', { req: true, max: 40, ej: '10%' }), T('etiqueta', 'Qué significa', { max: 200, ej: 'Mano de obra regional (mín.)' })], { resumen: function (x) { return (x.valor || '—') + ' · ' + (x.etiqueta || ''); }, vacia: { valor: '', etiqueta: '', imagen: null }, max: 24 }), NOTA] },
    texto: { nombre: 'Texto con foto', icono: '📝', corto: 'Contexto o importancia', desc: 'Párrafos de texto, con una foto opcional arriba. Sirve para explicar la importancia del proyecto o su contexto.',
      necesitas: ['El texto (separa los párrafos con una línea en blanco)', 'Una foto opcional, con su autor/fuente y permiso'], ejemplo: 'Importancia del corredor',
      fields: [TITULO, SUBT, AREA('texto', 'Texto', { rows: 9, max: 12000, ayuda: 'Deja una línea en blanco entre párrafos. No uses formato especial: se muestra tal cual.' }), { k: 'imagen', t: 'imagen', label: 'Foto (opcional)' }, NOTA] },
    tarjetas: { nombre: 'Lista de tarjetas', icono: '🗂️', corto: 'Ítems, programas, hitos', desc: 'Una cuadrícula de tarjetas con una etiqueta, un título, un texto y un dato. Útil para ítems especiales, programas o hitos.',
      necesitas: ['Un título por tarjeta', 'Una etiqueta corta opcional (ej. Np.1)', 'Un dato y su nota (ej. 960 ml · $10.029 / ml)'], ejemplo: 'Np.1 — Corte de pavimento flexible — 960 ml',
      fields: [TITULO, SUBT, LISTA('items', 'Tarjetas', 'Tarjeta', [T('etiqueta', 'Etiqueta corta', { max: 40, ej: 'Np.1' }), T('titulo', 'Título', { req: true, max: 160, ej: 'Corte de pavimento flexible' }), AREA('texto', 'Texto', { rows: 2, max: 500 }), T('dato', 'Dato destacado', { max: 60, ej: '960 ml' }), T('dato_nota', 'Nota del dato', { max: 80, ej: '$10.029 / ml' }), { k: 'destacado', t: 'bool', label: 'Resaltar esta tarjeta (borde verde)' }], { resumen: function (x) { return (x.etiqueta ? x.etiqueta + ' · ' : '') + (x.titulo || 'Tarjeta'); }, vacia: { etiqueta: '', titulo: '', texto: '', dato: '', dato_nota: '', destacado: false }, max: 60 }), NOTA] },
    destacado: { nombre: 'Recuadro destacado', icono: '⭐', corto: 'Un logro o innovación', desc: 'Un recuadro grande azul para resaltar algo especial del proyecto: una innovación, un logro, un dato clave.',
      necesitas: ['Un título corto y una frase de contexto', 'Hasta 3 cifras con su explicación', 'Hasta 3 etiquetas cortas y la fuente del dato'], ejemplo: 'Reciclaje de la estructura existente',
      fields: [T('etiqueta', 'Etiqueta superior', { max: 80, ej: 'Innovación ingenieril en Ibagué' }), T('destacado_titulo', 'Título', { req: true, max: 160, ej: 'Reciclaje de la estructura existente' }), AREA('texto', 'Texto', { rows: 4, max: 1500 }), LISTA('cifras', 'Cifras (hasta 3)', 'Cifra', [T('valor', 'Cifra', { req: true, max: 50, ej: '3.638 m³' }), T('texto', 'Qué significa', { max: 160 })], { resumen: function (x) { return (x.valor || 'Cifra') + ' · ' + (x.texto || ''); }, vacia: { valor: '', texto: '' }, max: 3 }), { k: 'etiquetas', t: 'textos', label: 'Etiquetas cortas (hasta 3)', max: 3, ej: 'Menos excavación y escombros' }, T('fuente', 'Fuente', { max: 300, ej: 'Acta No. 2 de aprobación de ítems no previstos, 15 de julio de 2025.' })] },
    galeria: { nombre: 'Galería de fotos', icono: '🖼️', corto: 'Fotos del proyecto', desc: 'Varias fotos en cuadrícula. Cada foto debe tener su autor o fuente y la confirmación de que el SETP puede publicarla.',
      necesitas: ['Las fotos (JPG o PNG; se reducen solas)', 'Quién tomó cada foto o de dónde viene', 'Permiso o licencia de uso'], ejemplo: 'Instalación de paraderos — Foto: Archivo SETP',
      fields: [TITULO, SUBT, LISTA('imagenes', 'Fotos', 'Foto', [{ k: '_', t: 'imagen', label: 'Foto', whole: true }], { resumen: function (x) { return x.alt || x.pie || 'Foto'; }, vacia: { alt: '', pie: '', credito: '', licencia: '', enlace: '', id: '' }, max: 30, imagenes: true }), NOTA] },
    documentos: { nombre: 'Documentos y enlaces', icono: '🔗', corto: 'Actas, contratos, SECOP', desc: 'Una lista de enlaces a documentos públicos (SECOP II, actas, informes). Solo se aceptan enlaces que empiezan por https://',
      necesitas: ['El nombre del documento', 'El enlace (copiado del navegador)', 'Una descripción corta opcional'], ejemplo: 'Contrato 046 de 2025 en SECOP II',
      fields: [TITULO, SUBT, LISTA('items', 'Enlaces', 'Enlace', [T('nombre', 'Nombre del documento', { req: true, max: 160, ej: 'Contrato 046 de 2025 en SECOP II' }), T('url', 'Enlace', { req: true, max: 600, ej: 'https://community.secop.gov.co/…', ayuda: 'Debe empezar por https://' }), T('detalle', 'Descripción corta', { max: 200 })], { resumen: function (x) { return x.nombre || 'Enlace'; }, vacia: { nombre: '', url: '', detalle: '' }, max: 40 })] }
  };

  /* ---- "Lista de compras": cosas que suele tener un proyecto, ya preparadas con los títulos que hemos usado ---- */
  var F = function (a) { return a.map(function (x) { return { etiqueta: x, valor: '' }; }); };
  var PRESETS = [
    { id: 'contrato', tipo: 'datos', nombre: 'Datos del contrato', pregunta: '¿Tienes los datos del contrato (contratista, interventor, fechas)?', necesitas: ['Minuta del contrato y acta de inicio', 'Nombre del contratista y su NIT', 'Nombre del interventor y del supervisor', 'Número del proceso en SECOP II'],
      plantilla: { titulo: 'Datos del contrato', subtitulo: 'Partes · fechas · presupuesto', tarjetas: [{ titulo: 'Datos del contrato', filas: F(['Contratista', 'Representante legal', 'Interventor', 'Supervisor', 'Entidad contratante', 'Fecha del contrato', 'Acta de inicio', 'Proceso SECOP II']), nota: '' }, { titulo: 'Garantías', filas: F(['Cumplimiento', 'Responsabilidad civil extracontractual']), nota: '' }], nota: '' } },
    { id: 'recursos', tipo: 'kpis', nombre: 'Recursos financieros', pregunta: '¿Tienes los valores del contrato y del pago?', necesitas: ['Valor del contrato de obra y de interventoría', 'Lo pagado hasta hoy', 'Fuente: contrato y reporte financiero'],
      plantilla: { titulo: 'Recursos financieros', subtitulo: 'Inversión · ejecución', tarjetas: [{ titulo: 'Presupuesto oficial estimado', valor: '', unidad: 'M', nota: 'Techo del proceso, antes de la oferta', color: 'gris' }, { titulo: 'Contrato de obra', valor: '', unidad: 'M', nota: '', color: 'marino' }, { titulo: 'Contrato de interventoría', valor: '', unidad: 'M', nota: '', color: 'azul' }, { titulo: 'Valor del proyecto', valor: '', unidad: 'M', nota: 'Obra + interventoría', color: 'marino' }, { titulo: 'Ejecución financiera', valor: '', unidad: '%', nota: '', color: 'verde' }], nota: '' } },
    { id: 'alcance', tipo: 'kpis', nombre: 'Alcance técnico (cantidades)', pregunta: '¿Tienes las cantidades de obra o de elementos instalados?', necesitas: ['Cantidades contratadas o ejecutadas', 'Unidad de cada una', 'Fuente: Formulario 1 del presupuesto oficial'],
      plantilla: { titulo: 'Alcance técnico', subtitulo: 'Cantidades principales', tarjetas: [{ titulo: '', valor: '', unidad: '', nota: '', color: 'marino' }, { titulo: '', valor: '', unidad: '', nota: '', color: 'azul' }, { titulo: '', valor: '', unidad: '', nota: '', color: 'ambar' }], nota: '' } },
    { id: 'avance', tipo: 'progreso', nombre: 'Avance por componente', pregunta: '¿Tienes el avance de cada componente de la obra?', necesitas: ['Lista de componentes (ej. pavimentación, andenes)', 'Porcentaje de avance de cada uno', 'Fuente: informe de la interventoría'],
      plantilla: { titulo: 'Avance por componente', subtitulo: '', filas: [{ nombre: '', porcentaje: null, texto: '' }], nota: '' } },
    { id: 'mapa', tipo: 'mapa', nombre: 'Mapa con puntos o tramos', pregunta: '¿Tienes ubicaciones (puntos) o el recorrido (tramos) para ponerlos en un mapa?', necesitas: ['Un archivo KMZ/KML/GeoJSON/CSV con las ubicaciones', 'O poder marcarlas haciendo clic sobre el mapa', 'Coordenadas en grados (como Google Earth)'],
      plantilla: { titulo: 'Localización', subtitulo: '', capas: [{ nombre: 'Ubicaciones', tipo: 'puntos', color: 'verde', elementos: [] }], nota: '' } },
    { id: 'torta', tipo: 'torta', nombre: 'Distribución del presupuesto', pregunta: '¿Tienes cómo se reparte el presupuesto (en porcentajes)?', necesitas: ['Capítulos del presupuesto con su porcentaje', 'Fuente: Formulario 1 del presupuesto oficial'],
      plantilla: { titulo: 'Distribución del presupuesto', subtitulo: '', partes: [{ etiqueta: '', valor: null }, { etiqueta: '', valor: null }], nota: '' } },
    { id: 'cronograma', tipo: 'cronograma', nombre: 'Cronograma', pregunta: '¿Tienes las fechas del contrato (plazos, prórrogas)?', necesitas: ['Fecha de inicio y de terminación de cada fase', 'Prórrogas aprobadas', 'Fuente: acta de inicio y modificaciones'],
      plantilla: { titulo: 'Cronograma', subtitulo: 'Ejecución del contrato', fases: [{ nombre: 'Plazo inicial', detalle: '', inicio: '', fin: '', estado: 'hecho' }], nota: '' } },
    { id: 'social', tipo: 'cifras', nombre: 'Componente social', pregunta: '¿Tienes las cifras sociales (empleo local, mujeres, jóvenes)?', necesitas: ['Porcentajes exigidos por el contrato', 'Fotos con permiso (opcional)'],
      plantilla: { titulo: 'Componente social', subtitulo: 'Empleo local · inclusión · comunidad', tarjetas: [{ valor: '', etiqueta: '', imagen: null }], nota: '' } },
    { id: 'ambiental', tipo: 'kpis', nombre: 'Plan de Manejo Ambiental', pregunta: '¿Tienes el Plan de Manejo Ambiental (programas por componente)?', necesitas: ['Componentes del PMA (A, B, C…)', 'Número de programas de cada uno', 'Fuente: documento PMA del proyecto'],
      plantilla: { titulo: 'Plan de Manejo Ambiental', subtitulo: 'Programas por componente', tarjetas: [{ titulo: 'A · Gestión socioambiental', valor: '', unidad: 'programas', nota: '', color: 'marino' }], nota: '' } },
    { id: 'especial', tipo: 'tarjetas', nombre: 'Ítems o hitos especiales', pregunta: '¿Hay ítems, hitos o actividades especiales para listar?', necesitas: ['Un título por ítem', 'Una cifra y su explicación', 'Fuente: actas'],
      plantilla: { titulo: 'Ítems destacados', subtitulo: '', items: [{ etiqueta: '', titulo: '', texto: '', dato: '', dato_nota: '', destacado: false }], nota: '' } },
    { id: 'destacado', tipo: 'destacado', nombre: 'Recuadro destacado', pregunta: '¿Hay un logro o innovación para resaltar en grande?', necesitas: ['Un título y una frase', 'Hasta 3 cifras', 'La fuente del dato'],
      plantilla: { etiqueta: '', destacado_titulo: '', titulo: '', texto: '', cifras: [], etiquetas: [], fuente: '' } },
    { id: 'texto', tipo: 'texto', nombre: 'Importancia del proyecto', pregunta: '¿Quieres explicar por qué es importante el proyecto?', necesitas: ['Dos o tres párrafos', 'Una foto opcional con permiso'],
      plantilla: { titulo: 'Importancia del proyecto', subtitulo: '', texto: '', imagen: null, nota: '' } },
    { id: 'fotos', tipo: 'galeria', nombre: 'Fotos del proyecto', pregunta: '¿Tienes fotos del proyecto para mostrar?', necesitas: ['Fotos del avance (JPG o PNG)', 'Autor de cada foto y permiso de uso'],
      plantilla: { titulo: 'Registro fotográfico', subtitulo: '', imagenes: [], nota: '' } },
    { id: 'docs', tipo: 'documentos', nombre: 'Documentos y enlaces', pregunta: '¿Tienes enlaces a documentos públicos (SECOP II, actas)?', necesitas: ['Enlaces https:// a los documentos', 'Nombre de cada uno'],
      plantilla: { titulo: 'Documentos del proyecto', subtitulo: '', items: [{ nombre: '', url: '', detalle: '' }] } }
  ];
  /* Estructura estándar de TODOS los proyectos, en este orden (igual que Av. Ambalá y Cra 5 Fase II).
     ORDEN incluye además las secciones opcionales, en su lugar natural. Cada sección guarda su lugar en «plantilla»;
     las antiguas (sin etiqueta) se reconocen por su tipo y su título. */
  var ESTANDAR = ['alcance', 'avance', 'mapa', 'ambiental', 'recursos', 'torta', 'contrato', 'cronograma', 'social', 'texto'];
  var ORDEN = ['alcance', 'avance', 'destacado', 'especial', 'mapa', 'ambiental', 'recursos', 'torta', 'contrato', 'cronograma', 'social', 'fotos', 'docs', 'texto'];
  PRESETS.sort(function (a, b) { return ORDEN.indexOf(a.id) - ORDEN.indexOf(b.id); });
  var plantillaDe = function (b) {
    if (b.plantilla && ORDEN.indexOf(b.plantilla) >= 0) return b.plantilla;
    var t = b.titulo || '';
    switch (b.tipo) {
      case 'mapa': return 'mapa'; case 'torta': return 'torta'; case 'cronograma': return 'cronograma'; case 'cifras': return 'social';
      case 'progreso': return 'avance'; case 'galeria': return 'fotos'; case 'documentos': return 'docs'; case 'destacado': return 'destacado'; case 'tarjetas': return 'especial';
      case 'kpis': return /recursos|financ|inversi/i.test(t) ? 'recursos' : /ambiental|manejo/i.test(t) ? 'ambiental' : /mantenim|garant/i.test(t) ? 'contrato' : 'alcance';
      case 'datos': return /comunidad|social/i.test(t) ? 'social' : /contrat|pago|garant|proceso|presupuest/i.test(t) ? 'contrato' : 'alcance';
    }
    return 'texto';
  };
  var lugar = function (b) { return ORDEN.indexOf(plantillaDe(b)); };
  /* dónde insertar una sección nueva para que quede en su lugar del orden estándar */
  var posicion = function (bloques, b) { var k = lugar(b), i = bloques.length; while (i > 0 && lugar(bloques[i - 1]) > k) i--; return i; };
  /* ordena las secciones como los demás proyectos (estable: las de un mismo lugar conservan su orden) */
  var ordenar = function (bloques) { return bloques.map(function (b, i) { return { b: b, i: i, k: lugar(b) }; }).sort(function (x, y) { return x.k - y.k || x.i - y.i; }).map(function (x) { return x.b; }); };
  /* secciones de la estructura estándar que aún no tiene el proyecto */
  var faltan = function (bloques) { var hay = {}; (bloques || []).forEach(function (b) { hay[plantillaDe(b)] = true; }); return PRESETS.filter(function (ps) { return ESTANDAR.indexOf(ps.id) >= 0 && !hay[ps.id]; }); };
  /* una sección nueva a partir de la lista de compras, ya etiquetada con su lugar */
  var desdePreset = function (ps, nid) { var b = JSON.parse(JSON.stringify(ps.plantilla)); b.id = nid(); b.tipo = ps.tipo; b.plantilla = ps.id; return b; };

  var PROYECTO = [
    T('nombre', 'Nombre del proyecto', { req: true, max: 120, ej: 'Carrera Quinta', ayuda: 'Como quieres que aparezca en el sitio.' }),
    T('fase', 'Fase o etapa', { max: 120, ej: 'Fase II · Cl 10 a Cl 58', ayuda: 'Se ve debajo del nombre en el menú de proyectos.' }),
    { k: 'categoria', t: 'cat', label: 'Tipo de proyecto', req: true, ayuda: 'Define en qué parte de la calle (paradero, semáforo, vía o ciclorruta y andén) aparece.' },
    { k: 'estado', t: 'estado', label: 'Estado', req: true, ayuda: 'Pocas palabras: En proceso de licitación, En obra, Finalizado… Puedes escribir otro.' },
    T('hito', 'Hito reciente (opcional)', { max: 90, ej: 'Elegibilidad obtenida en septiembre de 2026', ayuda: 'Una frase corta que se ve junto al estado, en la calle, en la página del proyecto y en el PDF.' }),
    T('pestana', 'Nombre corto para el menú (opcional)', { max: 40, ej: 'Cra 5 · Fase II', ayuda: 'Si lo dejas vacío se usa el nombre y la fase.' })
  ];
  var PORTADA = [
    T('titulo', 'Título grande de la página', { max: 200, ej: 'Rehabilitación de la Malla Vial de la Carrera Quinta — Fase II' }),
    AREA('descripcion', 'Descripción', { rows: 4, max: 4000, ayuda: 'Qué es el proyecto, en dos o tres frases. Es lo primero que lee el público.' }),
    LISTA('chips', 'Etiquetas de estado (arriba del título)', 'Etiqueta', [T('texto', 'Texto', { req: true, max: 80, ej: 'Contrato de Obra N° 046 · 2025' }), { k: 'tono', t: 'sel', label: 'Color', opts: [['oscuro', 'Azul oscuro (para el contrato)'], ['azul', 'Azul'], ['verde', 'Verde (terminado)'], ['ambar', 'Ámbar (en proceso)'], ['gris', 'Gris']] }], { resumen: function (x) { return x.texto || 'Etiqueta'; }, vacia: { texto: '', tono: 'oscuro' }, max: 5 }),
    LISTA('datos', 'Datos clave (debajo de la descripción)', 'Dato', [T('etiqueta', 'Dato', { req: true, max: 160, ej: 'Acta de inicio' }), T('valor', 'Valor', { max: 600, ej: '10-abr-2025' })], { resumen: function (x) { return (x.etiqueta || 'Dato') + ': ' + (x.valor || ''); }, vacia: { etiqueta: '', valor: '' }, max: 8, ayuda: 'Hasta 8. Ejemplos: Longitud intervenida, Acta de inicio, Fecha de finalización, Ejecución financiera.' }),
    { k: 'valores', t: 'valores', label: 'Valor del proyecto' },
    LISTA('indicadores', 'Círculos de avance (fijos: EyD, Físico, Financiero)', 'Indicador', [T('nombre', 'Nombre', { req: true, max: 40, ej: 'Físico', ayuda: 'No lo cambies: todos los proyectos usan EyD, Físico y Financiero.' }), NUM('valor', 'Avance (%)', { min: 0, max: 100, step: 0.1, ayuda: 'De 0 a 100. Si no lo sabes, déjalo vacío: se muestra «—».' }), T('texto', 'Texto bajo el círculo', { max: 60, ej: 'Completado' })], { resumen: function (x) { return (x.nombre || 'Indicador') + (x.valor !== null && x.valor !== undefined && x.valor !== '' ? ' · ' + x.valor + '%' : ''); }, vacia: { nombre: '', valor: null, texto: '' }, max: 3 })
  ];

  /* Los 3 círculos de avance son fijos en todos los proyectos (mismo orden y nombres): solo cambian los datos */
  var indicadoresStd = function (l) {
    var by = {}; (l || []).forEach(function (i) { if (i && i.nombre) by[i.nombre.toLowerCase()] = i; });
    return ['EyD', 'Físico', 'Financiero'].map(function (n) { var i = by[n.toLowerCase()] || {}; return { nombre: n, valor: i.valor === undefined ? null : i.valor, texto: i.texto || '' }; });
  };
  /* Gestiones del SETP que no son proyectos: se ven en la página de inicio, en grupos con su lista de puntos */
  var GESTIONES = [LISTA('gestiones', 'Grupos de gestiones', 'Grupo', [
    T('titulo', 'Título del grupo', { req: true, max: 120, ej: 'Gestiones institucionales' }),
    { k: 'items', t: 'textos', label: 'Gestiones (una por casilla)', max: 30, largo: 600, area: true, ej: 'Participación en el workshop «Conectando Ruedas» con el Ministerio de Transporte…' }
  ], { resumen: function (x) { return (x.titulo || 'Grupo sin título') + ' (' + (x.items || []).filter(Boolean).length + ')'; }, vacia: { titulo: '', items: [''] }, max: 8 })];

  window.SCHEMAS = { TIPOS: TIPOS, PRESETS: PRESETS, PROYECTO: PROYECTO, PORTADA: PORTADA, ESTADOS: ESTADOS, GESTIONES: GESTIONES, indicadoresStd: indicadoresStd, ESTANDAR: ESTANDAR, ORDEN: ORDEN, plantillaDe: plantillaDe, posicion: posicion, ordenar: ordenar, faltan: faltan, desdePreset: desdePreset,
    CATEGORIAS: [{ id: 'vias', nombre: 'Vías', icono: '🛣️', ayuda: 'Rehabilitación de la malla vial' }, { id: 'semaforos', nombre: 'Semáforos', icono: '🚦', ayuda: 'Modernización de la red semafórica' }, { id: 'paraderos', nombre: 'Paraderos', icono: '🚏', ayuda: 'Suministro e instalación de paraderos' },
      { id: 'complementaria', nombre: 'Infraestructura complementaria', icono: '🚲', ayuda: 'Cicloinfraestructura y adecuación de andenes' },
      { id: 'tecnologia', nombre: 'Tecnología', icono: '📱', ayuda: 'Avances ya hechos (p. ej. información al usuario): se explican con beneficios y paso a paso, sin círculos de avance' }, { id: 'patiotalleres', nombre: 'Patiotalleres', icono: '🚌', ayuda: 'Predios y patios para guardar, mantener y despachar la flota' }] };
})();
