// Stackline — Leer un .xlsx
//
// Un .xlsx es un ZIP con varios XML. Se lee a mano por lo mismo que se escribe a
// mano en lib/xlsx.js: la versión de SheetJS que hay en npm tiene un CVE sin parchear.
// Descomprimir lo hace el navegador.
//
// Devuelve texto, como se ve en la celda y no como lo guarda Excel: un código
// 00123 con formato «00000» sale 00123 y no 123.
import i18n from 'i18next';

const MAX_DESCOMPRIMIDO = 300 * 1024 * 1024;

const noEsExcel = () => new Error(i18n.t('catalogLoad.notExcel', 'Ese archivo no se puede leer. Guárdalo como libro de Excel (.xlsx) o como CSV.'));

/** ¿Empieza como un ZIP? Todos los .xlsx lo son. */
export const esZip = (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
/** Los .xls de antes de 2007 y los .xlsx con contraseña: por dentro son otro formato. */
export const esExcelViejo = (b) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

// ── ZIP ──────────────────────────────────────────────────────────────────────

function abrirZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // El índice está al final; detrás solo puede ir un comentario de hasta 64 KB.
  let fin = bytes.length - 22;
  while (fin >= 0 && fin > bytes.length - 65558 && v.getUint32(fin, true) !== 0x06054b50) fin -= 1;
  if (fin < 0 || v.getUint32(fin, true) !== 0x06054b50) throw noEsExcel();
  const partes = new Map();
  let p = v.getUint32(fin + 16, true);
  for (let i = v.getUint16(fin + 10, true); i > 0; i -= 1) {
    if (p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) throw noEsExcel();
    const largoNombre = v.getUint16(p + 28, true);
    partes.set(new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + largoNombre)).replace(/\\/g, '/'), {
      metodo: v.getUint16(p + 10, true), comprimido: v.getUint32(p + 20, true), largo: v.getUint32(p + 24, true), inicio: v.getUint32(p + 42, true),
    });
    p += 46 + largoNombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (nombre) => {
    const e = partes.get(nombre);
    if (!e) return null;
    if (e.largo > MAX_DESCOMPRIMIDO) throw new Error(i18n.t('catalogLoad.tooBig', 'El archivo es demasiado grande. Divídelo en varios.'));
    const datos = e.inicio + 30 + v.getUint16(e.inicio + 26, true) + v.getUint16(e.inicio + 28, true);
    const cuerpo = bytes.subarray(datos, datos + e.comprimido);
    if (e.metodo === 0) return new TextDecoder().decode(cuerpo);
    if (e.metodo !== 8) throw noEsExcel();
    if (typeof DecompressionStream === 'undefined') {
      throw new Error(i18n.t('catalogLoad.oldBrowser', 'Este navegador no puede abrir archivos de Excel. Actualízalo o guarda el archivo como CSV.'));
    }
    return new Response(new Response(cuerpo).body.pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

// ── XML ──────────────────────────────────────────────────────────────────────
// Con expresiones regulares: son miles de celdas con la misma forma, y un DOM de
// 300,000 nodos tarda y pesa mucho más. Algunos programas ponen prefijo a las
// etiquetas (<x:row>), por eso el (?:\w+:)?.

const ENTIDAD = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const caracter = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
const texto = (s) => s
  .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, nombre) => (nombre ? ENTIDAD[nombre.toLowerCase()] : caracter(parseInt(hex || dec, hex ? 16 : 10))))
  .replace(/_x([0-9A-F]{4})_/g, (_, hex) => caracter(parseInt(hex, 16)));
const atributo = (etiqueta, nombre) => {
  const m = etiqueta.match(new RegExp(`(?:^|\\s)${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return m ? texto(m[1] ?? m[2]) : null;
};
/** Lo escrito en un <si> o un <is>: puede venir en pedazos con distinto formato. Lo que va en <rPh> es la pronunciación. */
const deTextos = (xml) => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)]
  .map((m) => texto(m[1])).join('');

// Los tres datos de cada celda se piden cientos de miles de veces: su expresión no se arma cada vez.
const REFERENCIA = /(?:^|\s)r\s*=\s*["']([A-Z]+)/;
const ESTILO = /(?:^|\s)s\s*=\s*["'](\d+)/;
const TIPO = /(?:^|\s)t\s*=\s*["'](\w+)/;

/** 'BC' → 54 */
function indiceDe(ref) {
  let n = 0;
  for (let i = 0; i < ref.length; i += 1) {
    n = n * 26 + ref.charCodeAt(i) - 64;
  }
  return n - 1;
}

// ── Formatos ─────────────────────────────────────────────────────────────────

const FECHA = { tipo: 'fecha' };
const esFechaDeExcel = (id) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);

/** De cada estilo solo importa si es una fecha o si rellena con ceros. */
function formatos(xml) {
  if (!xml) return [];
  const propios = new Map([...xml.matchAll(/<(?:\w+:)?numFmt\s([^>]*)>/g)].map((m) => [Number(atributo(m[1], 'numFmtId')), atributo(m[1], 'formatCode') || '']));
  const celdas = xml.match(/<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? '';
  return [...celdas.matchAll(/<(?:\w+:)?xf\s([^>]*)>/g)].map((m) => {
    const id = Number(atributo(m[1], 'numFmtId'));
    if (esFechaDeExcel(id)) return FECHA;
    const codigo = propios.get(id);
    if (codigo == null) return null;
    if (/^0{2,}$/.test(codigo)) return { tipo: 'ceros', largo: codigo.length };
    // Lo que va entre comillas, entre corchetes o tras una diagonal es adorno: «"Q"#,##0.00» no es una fecha.
    return /[dmyhs]/i.test(codigo.replace(/"[^"]*"|\[[^\]]*\]|\\.|general/gi, '')) ? FECHA : null;
  });
}

const dos = (n) => String(n).padStart(2, '0');

function deNumero(crudo, formato, desde1904) {
  const n = Number(crudo);
  if (crudo.trim() === '' || !Number.isFinite(n)) return texto(crudo);
  if (formato === FECHA) {
    const d = new Date(Date.UTC(1899, 11, 30) + (n + (desde1904 ? 1462 : 0)) * 86400000);
    return `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  }
  // Excel guarda 15 cifras: de ahí en adelante son ceros inventados. Un código así
  // ya está dañado, y se entrega como lo enseña Excel para que se note.
  if (Math.abs(n) >= 1e15) return n.toExponential().replace('e', 'E');
  // 0.1 + 0.2 lo guarda como 0.30000000000000004.
  const s = String(Number(n.toPrecision(15)));
  return formato?.tipo === 'ceros' ? s.padStart(formato.largo, '0') : s;
}

// ── Hojas ────────────────────────────────────────────────────────────────────

function leerHoja(xml, compartidos, estilos, desde1904) {
  const filas = [];
  let anterior = 0;
  for (const [, etiqueta, cuerpo] of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const numero = Number(atributo(etiqueta, 'r')) || anterior + 1;
    anterior = numero;
    if (!cuerpo) continue;
    const celdas = [];
    let columna = -1;
    for (const [, c, dentro] of cuerpo.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = c.match(REFERENCIA)?.[1];
      columna = ref ? indiceDe(ref) : columna + 1;
      if (!dentro) continue;
      const tipo = c.match(TIPO)?.[1] ?? 'n';
      const valor = dentro.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      if (tipo === 'inlineStr') celdas[columna] = deTextos(dentro);
      else if (valor == null) continue;
      else if (tipo === 's') celdas[columna] = compartidos[Number(valor)] ?? '';
      else if (tipo === 'n') celdas[columna] = deNumero(valor, estilos[c.match(ESTILO)?.[1] ?? 0], desde1904);
      else celdas[columna] = texto(valor);
    }
    if (celdas.some((v) => v && v.trim())) filas.push({ numero, celdas: Array.from(celdas, (v) => v ?? '') });
  }
  return filas;
}

/**
 * Las hojas visibles, en su orden. Se leen de una en una, con `leer()`: casi siempre basta la primera.
 * @param {Uint8Array} bytes
 * @returns {Promise<Array<{nombre: string, leer: () => Promise<Array<{numero: number, celdas: string[]}>>}>>}
 */
export async function abrirXlsx(bytes) {
  const parte = abrirZip(bytes);
  const [libro, relaciones] = await Promise.all([parte('xl/workbook.xml'), parte('xl/_rels/workbook.xml.rels')]);
  if (!libro || !relaciones) throw noEsExcel();
  const destinos = new Map([...relaciones.matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].map((m) => [atributo(m[1], 'Id'), atributo(m[1], 'Target') || '']));
  const [cadenas, estilos] = await Promise.all([parte('xl/sharedStrings.xml'), parte('xl/styles.xml')]);
  const compartidos = cadenas ? [...cadenas.matchAll(/<(?:\w+:)?si\s*(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => deTextos(m[1] || '')) : [];
  const formato = formatos(estilos);
  const desde1904 = /<(?:\w+:)?workbookPr\b[^>]*date1904\s*=\s*["'](?:1|true)/.test(libro);
  return [...libro.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)]
    .filter((m) => !/hidden/i.test(atributo(m[1], 'state') || ''))
    .map((m) => {
      const destino = destinos.get(atributo(m[1], '\\w+:id')) || '';
      const ruta = destino.startsWith('/') ? destino.slice(1) : `xl/${destino.replace(/^\.\//, '')}`;
      return { nombre: atributo(m[1], 'name') || '', leer: async () => leerHoja((await parte(ruta)) || '', compartidos, formato, desde1904) };
    });
}
