// Stackline — El archivo de la carga del catálogo
//
// La plantilla que se descarga, cómo se reconocen las columnas del archivo que se
// sube (la plantilla o uno de otro sistema) y el que se baja con lo que hay que
// corregir. Aquí no se decide nada de cada fila: eso lo hace el ERP al revisarlo.
import i18n from 'i18next';
import { leerFilasCsv } from './catalogImportCsv.js';
import { abrirXlsx, esExcelViejo, esZip } from './leerXlsx.js';
import { descargaXlsx } from './xlsx.js';

/** Las que revisa el ERP de una vez. */
export const MAX_FILAS = 20000;
/** Lo que recibe el ERP en un envío, con margen. */
const MAX_LETRAS = 8_000_000;
/** Hasta qué fila se busca la cabecera: arriba suele ir el nombre de la empresa o la fecha. */
const FILAS_DE_CABECERA = 10;

/**
 * Cada columna: su campo en el ERP, su título, cómo le llaman otros sistemas y qué se
 * explica en la plantilla. `debil` solo cuenta si no hay otra mejor, y de varias gana la
 * primera: «Descripción» es el nombre en muchos sistemas, pero no si hay una columna «Nombre».
 */
const COLUMNAS = [
  { campo: 'sku', texto: true, titulo: ['catalogLoad.col.sku', 'Código'], ejemplo: 'TOR-14-1',
    alias: ['sku', 'code', 'cod', 'codigo interno', 'codigo producto', 'codigo del producto', 'codigo articulo', 'codigo de articulo', 'item code', 'product code'], debil: ['clave', 'referencia', 'item'],
    ayuda: ['catalogLoad.help.sku', 'Obligatorio. El que tú le pones. Si ya existe se actualiza ese producto; si no, se crea.'] },
  { campo: 'barcodes', texto: true, titulo: ['catalogLoad.col.barcodes', 'Código de barras'], ejemplo: '7501234567890',
    alias: ['codigos de barras', 'codigo barras', 'cod barras', 'cod de barras', 'barras', 'barcode', 'barcodes', 'bar code', 'ean', 'ean13', 'upc', 'gtin'],
    ayuda: ['catalogLoad.help.barcodes', 'El del fabricante. Si tiene varios, sepáralos con coma.'] },
  { campo: 'name', titulo: ['catalogLoad.col.name', 'Nombre'], ejemplo: ['catalogLoad.example.name', 'Tornillo hexagonal 1/4 x 1'],
    alias: ['name', 'nombre del producto', 'nombre producto', 'nombre del articulo', 'product name'], debil: ['producto', 'articulo', 'product', 'descripcion', 'description', 'detalle'],
    ayuda: ['catalogLoad.help.name', 'Obligatorio si el producto es nuevo.'] },
  { campo: 'brand', titulo: ['catalogLoad.col.brand', 'Marca'], ejemplo: 'Truper', alias: ['brand'], debil: ['fabricante'],
    ayuda: ['catalogLoad.help.brand', 'Sirve para encontrarlo y para las promociones.'] },
  { campo: 'category', titulo: ['catalogLoad.col.category', 'Categoría'], ejemplo: ['catalogLoad.example.category', 'Tornillería'],
    alias: ['category'], debil: ['familia', 'linea', 'grupo', 'departamento', 'rubro'],
    ayuda: ['catalogLoad.help.category', 'Si no existe, se crea.'] },
  { campo: 'unit', titulo: ['catalogLoad.col.unit', 'Unidad'], ejemplo: ['catalogLoad.example.unit', 'Unidad'],
    alias: ['unit', 'unidad de medida', 'unidad medida', 'um', 'u m', 'uom', 'unit of measure'], debil: ['medida'],
    ayuda: ['catalogLoad.help.unit', 'En la que llevas la existencia: unidad, libra, metro… Precio, costo, mínimo y existencia son de esta unidad.'] },
  { campo: 'price', numero: true, titulo: ['catalogLoad.col.price', 'Precio'], ejemplo: 1.5,
    alias: ['price', 'precio de venta', 'precio venta', 'precio publico', 'precio al publico', 'pvp', 'sale price', 'selling price'], debil: ['precio unitario', 'precio 1'],
    ayuda: ['catalogLoad.help.price', 'A cómo lo vendes. Solo el número, como 1250.50.'] },
  { campo: 'cost', numero: true, titulo: ['catalogLoad.col.cost', 'Costo'], ejemplo: 0.85,
    alias: ['cost', 'costo unitario', 'precio de costo', 'precio costo', 'precio de compra', 'precio compra', 'unit cost'], debil: ['ultimo costo', 'costo promedio'],
    ayuda: ['catalogLoad.help.cost', 'A cómo lo compras. Con él se valora la existencia.'] },
  { campo: 'minStock', numero: true, titulo: ['catalogLoad.col.minStock', 'Mínimo'], ejemplo: 200,
    alias: ['minimum', 'stock minimo', 'minimo stock', 'existencia minima', 'cantidad minima', 'min stock', 'minimum stock'], debil: ['min', 'punto de reorden', 'reorder point'],
    ayuda: ['catalogLoad.help.minStock', 'Cuando queda menos que esto, el sistema avisa.'] },
  { campo: 'stock', numero: true, titulo: ['catalogLoad.col.stock', 'Existencia inicial'], ejemplo: 1500,
    alias: ['existencia', 'existencias', 'stock', 'stock inicial', 'inventario inicial', 'opening stock', 'initial stock'], debil: ['cantidad', 'inventario', 'saldo', 'quantity', 'qty', 'on hand'],
    ayuda: ['catalogLoad.help.stock', 'Cuánto hay hoy en la sucursal que elijas. Solo entra si el producto todavía no tiene movimientos ahí.'] },
  { campo: 'sellStep', numero: true, titulo: ['catalogLoad.col.sellStep', 'Se vende de a'], ejemplo: 1,
    alias: ['sold in steps of', 'de a cuanto se vende', 'sell step'],
    ayuda: ['catalogLoad.help.sellStep', '1 = solo enteros; 0.5 = medios; 0.25 = cuartos.'] },
  ...[1, 2].flatMap((n) => [
    { campo: `unit${n}`, titulo: ['catalogLoad.col.extraUnit', 'Unidad adicional {{n}}', { n }], ejemplo: n === 1 ? ['catalogLoad.example.box', 'Caja'] : '',
      alias: [`unidad adicional ${n}`, `extra unit ${n}`, `unidad de venta ${n}`],
      ayuda: ['catalogLoad.help.extraUnit', 'Otra forma de venderlo: caja, ciento, quintal…'] },
    { campo: `unit${n}Factor`, numero: true, titulo: ['catalogLoad.col.extraFactor', 'Cuánto trae la unidad {{n}}', { n }], ejemplo: n === 1 ? 100 : '',
      alias: [`cuanto trae la unidad ${n}`, `contents of unit ${n}`],
      ayuda: ['catalogLoad.help.extraFactor', 'Cuántas de la unidad del producto trae. Una caja de 100 = 100.'] },
    { campo: `unit${n}Price`, numero: true, titulo: ['catalogLoad.col.extraPrice', 'Precio de la unidad {{n}}', { n }], ejemplo: n === 1 ? 135 : '',
      alias: [`precio de la unidad ${n}`, `price of unit ${n}`],
      ayuda: ['catalogLoad.help.extraPrice', 'Si lo dejas vacío, es el precio del producto por lo que trae.'] },
    { campo: `unit${n}Barcodes`, texto: true, titulo: ['catalogLoad.col.extraBarcodes', 'Código de barras de la unidad {{n}}', { n }], ejemplo: '',
      alias: [`codigo de barras de la unidad ${n}`, `barcode of unit ${n}`],
      ayuda: ['catalogLoad.help.extraBarcodes', 'El de la caja, si tiene uno distinto.'] },
  ]),
];

const decir = (v) => (Array.isArray(v) ? i18n.t(...v) : v);
export const tituloDe = (campo) => decir(COLUMNAS.find((c) => c.campo === campo)?.titulo ?? campo);
const queCorregir = () => i18n.t('catalogLoad.col.toFix', 'Qué corregir');

/** «Precio Público (Q)» y «precio publico» son la misma columna. */
const llana = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  .replace(/ (q|gtq|quetzales)$/, '');

// ── Leer ─────────────────────────────────────────────────────────────────────

const nombresDe = (c) => new Set([...c.alias, llana(decir(c.titulo)), llana(c.titulo[2] ? c.titulo[1].replace('{{n}}', c.titulo[2].n) : c.titulo[1])]);

/** Qué campo es cada columna de una fila de títulos, o null si esa fila no lo es. */
function reconocer(celdas) {
  const titulos = celdas.map(llana);
  const campos = new Array(celdas.length).fill(null);
  for (const c of COLUMNAS) {
    const nombres = nombresDe(c);
    let cuales = titulos.flatMap((titulo, i) => (nombres.has(titulo) ? [i] : []));
    if (!cuales.length && c.debil) cuales = titulos.flatMap((titulo, i) => (c.debil.includes(titulo) ? [i] : [])).slice(0, 1);
    if (cuales.length > 1) {
      return { repetidas: cuales.map((i) => celdas[i].trim()) };
    }
    if (cuales.length) campos[cuales[0]] = c.campo;
  }
  // Con solo el código podría ser una frase suelta, y además no habría nada que cargar.
  return campos.includes('sku') && campos.filter(Boolean).length > 1 ? { campos } : null;
}

/** El CSV de un Excel en español viene con punto y coma, y a veces en la codificación vieja de Windows. */
function deCsv(bytes) {
  let texto;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) texto = new TextDecoder('utf-16le').decode(bytes);
  else {
    try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { texto = new TextDecoder('windows-1252').decode(bytes); }
  }
  texto = texto.replace(/^\uFEFF/, '');
  const muestra = texto.split(/\r\n?|\n/, FILAS_DE_CABECERA).join('\n').replace(/"[^"]*"/g, '');
  const separador = [',', ';', '\t'].map((s) => [s, muestra.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  return leerFilasCsv(texto, separador);
}

/**
 * Lee el archivo y lo deja como lo pide el ERP.
 * @param {Blob} archivo  .xlsx o .csv
 * @returns {Promise<{campos: string[], filas: Array<{row: number, values: string[]}>, ignoradas: string[]}>}
 *   `ignoradas` son los títulos que no se reconocieron: esas columnas no se cargan
 */
export async function leerCatalogo(archivo) {
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (esExcelViejo(bytes)) {
    throw new Error(i18n.t('catalogLoad.oldExcel', 'Es un Excel antiguo (.xls) o tiene contraseña. Ábrelo y guárdalo como libro de Excel (.xlsx), sin contraseña.'));
  }
  const hojas = esZip(bytes) ? await abrirXlsx(bytes) : [{ leer: async () => deCsv(bytes) }];
  for (const hoja of hojas) {
    // eslint-disable-next-line no-await-in-loop
    const filas = await hoja.leer();
    for (let i = 0; i < Math.min(FILAS_DE_CABECERA, filas.length); i += 1) {
      const cabecera = reconocer(filas[i].celdas);
      if (cabecera?.repetidas) {
        throw new Error(i18n.t('catalogLoad.repeatedColumn', 'Hay varias columnas que dicen lo mismo: {{columns}}. Deja solo una.', { columns: cabecera.repetidas.join(', ') }));
      }
      if (cabecera) return armar(filas[i].celdas, cabecera.campos, filas.slice(i + 1));
    }
  }
  throw new Error(i18n.t('catalogLoad.noHeader', 'No encontré la columna «{{column}}» junto a otra conocida. Usa la plantilla o ponle ese título a la tuya.', { column: tituloDe('sku') }));
}

function armar(titulos, campos, filas) {
  const usadas = campos.flatMap((c, i) => (c ? [i] : []));
  const utiles = filas.map((f) => ({ row: f.numero, values: usadas.map((i) => (f.celdas[i] ?? '').trim()) })).filter((f) => f.values.some(Boolean));
  if (!utiles.length) throw new Error(i18n.t('catalogLoad.noRows', 'El archivo no tiene productos: debajo de los títulos no hay nada escrito.'));
  if (utiles.length > MAX_FILAS) {
    throw new Error(i18n.t('catalogLoad.tooManyRows', 'El archivo trae {{count}} productos y se cargan hasta {{max}} a la vez. Divídelo en varios.', { count: utiles.length, max: MAX_FILAS }));
  }
  if (utiles.reduce((n, f) => n + f.values.reduce((m, v) => m + v.length + 3, 12), 0) > MAX_LETRAS) {
    throw new Error(i18n.t('catalogLoad.tooBig', 'El archivo es demasiado grande. Divídelo en varios.'));
  }
  const nuestra = llana(queCorregir());
  return {
    campos: usadas.map((i) => campos[i]), filas: utiles,
    ignoradas: titulos.map((s) => s.trim()).filter((s, i) => s && !campos[i] && ![nuestra, 'que corregir', 'what to fix'].includes(llana(s))),
  };
}

// ── Escribir ─────────────────────────────────────────────────────────────────

const deTexto = COLUMNAS.flatMap((c, i) => (c.texto ? [i] : []));
const titulos = () => COLUMNAS.map((c) => decir(c.titulo));

/** Un Excel con los títulos puestos y, en la segunda hoja, qué va en cada columna. */
export function descargarPlantilla() {
  descargaXlsx(i18n.t('catalogLoad.templateFile', 'Plantilla del catálogo'), [
    { titulo: i18n.t('catalogLoad.templateSheet', 'Productos'), cabeceras: titulos(), filas: [[]], textos: deTexto, paraLlenar: true },
    {
      titulo: i18n.t('catalogLoad.helpSheet', 'Cómo llenarla'), paraLlenar: true,
      cabeceras: [i18n.t('catalogLoad.helpColumn', 'Columna'), i18n.t('catalogLoad.helpWhat', 'Qué va'), i18n.t('catalogLoad.helpExample', 'Ejemplo')],
      filas: COLUMNAS.map((c) => [decir(c.titulo), decir(c.ayuda), decir(c.ejemplo)]),
    },
  ]);
}

/** Las filas con error, como venían y con qué corregir en cada una. Este mismo archivo se vuelve a subir. */
export function descargarErrores(nombre, filas) {
  descargaXlsx(`${nombre.replace(/\.(xlsx|csv|txt)$/i, '')} - ${i18n.t('catalogLoad.errorsFile', 'por corregir')}`, [{
    titulo: i18n.t('catalogLoad.templateSheet', 'Productos'), textos: deTexto, paraLlenar: true,
    cabeceras: [...titulos(), queCorregir()],
    filas: filas.map((f) => [...COLUMNAS.map((c) => {
      const v = f.cells?.[c.campo] ?? '';
      return c.numero && /^\d{1,12}(\.\d{1,6})?$/.test(v) ? Number(v) : v;
    }), f.message ?? '']),
  }]);
}
