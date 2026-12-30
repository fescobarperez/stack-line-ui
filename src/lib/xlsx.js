// Stackline — Generación de archivos .xlsx
//
// Escribe un libro de Excel real, sin dependencias. Un .xlsx es un ZIP con
// varios XML dentro; aquí se arman esos XML y se empaquetan sin comprimir
// (método "store", que el formato admite). Se hace a mano a propósito: la
// alternativa era meter SheetJS o ExcelJS al bundle, y la versión de SheetJS
// publicada en npm arrastra un CVE de prototype pollution sin parchear ahí.
//
// Los números se escriben como números —<v>1234.5</v>, sin comillas ni
// símbolo— para que las fórmulas de la hoja funcionen sobre ellos. El formato
// de moneda es presentación (numFmt), no contenido: la celda sigue valiendo
// 1234.5 aunque se lea "1,234.50".

import { MARCA_PNG } from './marcaReportes.js';

const ENC = new TextEncoder();

// ── ZIP ──────────────────────────────────────────────────────────────────────

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** Empaqueta [{nombre, texto}] (o `bytes`, para una imagen) en un ZIP sin comprimir. */
function zip(entradas) {
  const partes = [];
  const central = [];
  let offset = 0;

  const u16 = (v) => [v & 0xFF, (v >>> 8) & 0xFF];
  const u32 = (v) => [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF];

  for (const { nombre, texto, bytes } of entradas) {
    const datos = bytes ?? ENC.encode(texto);
    const nom = ENC.encode(nombre);
    const crc = crc32(datos);

    const local = [
      ...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0),
      ...u16(0), ...u16(0),                       // hora y fecha: irrelevantes aquí
      ...u32(crc), ...u32(datos.length), ...u32(datos.length),
      ...u16(nom.length), ...u16(0),
    ];
    partes.push(new Uint8Array(local), nom, datos);

    central.push([
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0),
      ...u16(0), ...u16(0),
      ...u32(crc), ...u32(datos.length), ...u32(datos.length),
      ...u16(nom.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(0), ...u32(offset),
    ]);
    central.push(nom);
    offset += local.length + nom.length + datos.length;
  }

  const dir = [];
  for (const c of central) dir.push(...(c instanceof Uint8Array ? c : c));
  const dirBytes = new Uint8Array(dir);

  const fin = new Uint8Array([
    ...u32(0x06054b50), ...u16(0), ...u16(0),
    ...u16(entradas.length), ...u16(entradas.length),
    ...u32(dirBytes.length), ...u32(offset), ...u16(0),
  ]);

  return new Blob([...partes, dirBytes, fin], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

// ── XML de la hoja ───────────────────────────────────────────────────────────

/** Un carácter de control pegado de otro programa no se ve, y basta uno para que Excel no abra el libro. */
function esc(s) {
  // eslint-disable-next-line no-control-regex
  return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 0 → A, 25 → Z, 26 → AA. */
function columna(i) {
  let s = '';
  for (let n = i; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s;
  return s;
}

const NORMAL = 0, NEGRITA = 1, MONEDA = 2, MONEDA_NEGRITA = 3, EMPRESA = 4, TITULO = 5, GRIS = 6, TEXTO = 7;

/** Ancho de cada columna según lo que lleva, entre 10 y 50 letras. Con las primeras 500 filas basta. */
function anchosDe(bloque) {
  const muestra = [bloque.cabeceras, bloque.totales, ...(bloque.filas || []).slice(0, 500)].filter(Boolean);
  const largo = (v) => (typeof v === 'number' ? v.toFixed(2).length + 2 : String(v ?? '').length);
  return (bloque.cabeceras || bloque.filas?.[0] || [])
    .map((_, i) => Math.min(50, Math.max(10, ...muestra.map((f) => largo(f[i]))) + 2));
}

function celdaXml(valor, fila, col, estilo) {
  const ref = `${columna(col)}${fila}`;
  const s = estilo ? ` s="${estilo}"` : '';
  if (valor == null || valor === '') return `<c r="${ref}"${s}/>`;
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    return `<c r="${ref}"${s}><v>${valor}</v></c>`;
  }
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(valor)}</t></is></c>`;
}

/** En una tabla de «indicador / valor», la fila que se llama «Costo de ventas (Q)» es un importe aunque no traiga centavos. */
export const esFilaDeImporte = (fila) => typeof fila[0] === 'string' && fila[0].endsWith('(Q)');

/**
 * El encabezado del reporte (lib/encabezado.js), arriba de la tabla. Cada dato va
 * en una sola celda y se extiende sobre las vacías de su derecha: así no estira
 * las columnas. La marca tiene su propia fila: hay visores (la vista previa del
 * Mac) que pintan las imágenes siempre en la esquina, y taparía un texto.
 */
function encabezadoXml(e, bloque) {
  const filas = [];
  const agregar = (celda, alto = '') => { filas.push(`<row r="${filas.length + 1}"${alto}>${celda(filas.length + 1)}</row>`); };
  const texto = (valor, estilo) => (n) => celdaXml(valor, n, 0, estilo);
  agregar(texto(' ', NORMAL), ' ht="30" customHeight="1"');
  agregar(texto(e.empresa, EMPRESA), ' ht="24" customHeight="1"');
  if (e.contacto) agregar(texto(e.contacto, GRIS));
  agregar(texto(e.titulo, TITULO), ' ht="22" customHeight="1"');
  if (e.nota) agregar(texto(e.nota, GRIS));
  for (const [nombre, valor] of e.filtros) {
    agregar((n) => `<c r="A${n}" t="inlineStr"><is><r><rPr><b/><sz val="11"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${esc(nombre)}: </t></r>`
      + `<r><rPr><sz val="11"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${esc(valor)}</t></r></is></c>`);
  }
  agregar(texto(e.emitido, GRIS));
  agregar(() => '');
  // El nombre de la tabla, si no es el mismo del reporte: la pestaña lo corta a 31 letras.
  if (bloque.titulo && bloque.titulo !== e.titulo) agregar(texto(bloque.titulo, NEGRITA));
  return filas;
}

/**
 * Una hoja a partir de un bloque.
 * @param {{titulo?:string, cabeceras?:string[], filas:Array<Array>, moneda?:number[], totales?:Array, fuertes?:number[], textos?:number[], paraLlenar?:boolean}} bloque
 *   `totales` es la última fila, en negrita; `fuertes`, las filas de datos que también van así.
 *   `textos` son columnas que Excel no debe convertir (un código 00123 o 7501234567890) y
 *   `paraLlenar` deja fija la cabecera y los números sin formato: es una hoja en la que se escribe
 */
function hojaXml(bloque, encabezado) {
  const moneda = new Set(bloque.moneda || []);
  const fuertes = new Set(bloque.fuertes || []);
  const textos = new Set(bloque.textos || []);
  const filas = encabezado ? encabezadoXml(encabezado, bloque) : [];

  if (bloque.cabeceras) {
    const n = filas.length + 1;
    filas.push(`<row r="${n}">${bloque.cabeceras.map((h, i) => celdaXml(h, n, i, NEGRITA)).join('')}</row>`);
  }
  const agregar = (fila, normal, importe) => {
    const n = filas.length + 1;
    const deImporte = esFilaDeImporte(fila);
    filas.push(`<row r="${n}">${fila.map((v, i) => {
      if (textos.has(i)) return celdaXml(v == null ? '' : String(v), n, i, TEXTO);
      if (bloque.paraLlenar) return celdaXml(v, n, i, normal);
      // Formato de moneda en las columnas declaradas y, ademas, en cualquier
      // numero con decimales: en un bloque de "indicador / valor" conviven un
      // importe y un conteo, y solo el importe debe llevar los dos decimales.
      const esMoneda = typeof v === 'number' && (deImporte || moneda.has(i) || !Number.isInteger(v));
      return celdaXml(v, n, i, esMoneda ? importe : normal);
    }).join('')}</row>`);
  };
  (bloque.filas || []).forEach((fila, i) => (fuertes.has(i) ? agregar(fila, NEGRITA, MONEDA_NEGRITA) : agregar(fila, NORMAL, MONEDA)));
  if (bloque.totales) agregar(bloque.totales, NEGRITA, MONEDA_NEGRITA);

  const anchos = anchosDe(bloque)
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${textos.has(i) ? ` style="${TEXTO}"` : ''}/>`).join('');
  const fija = bloque.paraLlenar
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';

  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + fija
    + (anchos ? `<cols>${anchos}</cols>` : '')
    + `<sheetData>${filas.join('')}</sheetData>${encabezado ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
}

// ── La marca en la hoja ──────────────────────────────────────────────────────

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const RELACION = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const EMU = 9525;   // un pixel, en la unidad de los dibujos de Office

const unaRelacion = (tipo, destino) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
  + `<Relationship Id="rId1" Type="${RELACION}/${tipo}" Target="${destino}"/></Relationships>`;

const DIBUJO = `${XML}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`
  + `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${5 * EMU}</xdr:rowOff></xdr:from>`
  + `<xdr:ext cx="${104 * EMU}" cy="${24 * EMU}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Stackline" descr="Stackline"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>`
  + `<xdr:blipFill><a:blip xmlns:r="${RELACION}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
  + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${104 * EMU}" cy="${24 * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;

const ESTILOS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font>'
  + '<font><b/><sz val="11"/><name val="Calibri"/></font>'
  + '<font><b/><sz val="16"/><name val="Calibri"/></font>'
  + '<font><b/><sz val="13"/><name val="Calibri"/></font>'
  + '<font><sz val="10"/><color rgb="FF726A72"/><name val="Calibri"/></font></fonts>'
  + '<fills count="2"><fill><patternFill patternType="none"/></fill>'
  + '<fill><patternFill patternType="gray125"/></fill></fills>'
  + '<borders count="1"><border/></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="8">'
  + '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '<xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>'
  + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
  + '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
  + '</cellXfs>'
  // Sin <cellStyles> Excel considera el libro incompleto y ofrece repararlo.
  + '<cellStyles count=\'1\'><cellStyle name=\'Normal\' xfId=\'0\' builtinId=\'0\'/></cellStyles>'
  + '</styleSheet>';

/** Excel rechaza estos caracteres en el nombre de una pestaña, y la corta a 31. */
function nombreHoja(titulo, usados) {
  let base = String(titulo || 'Hoja').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Hoja';
  let nombre = base;
  let i = 2;
  while (usados.has(nombre)) {
    const sufijo = ` ${i++}`;
    nombre = base.slice(0, 31 - sufijo.length) + sufijo;
  }
  usados.add(nombre);
  return nombre;
}

/**
 * Arma y descarga un .xlsx con una pestaña por bloque.
 *
 * @param {string} nombre  nombre del archivo, sin extensión
 * @param {Array<{titulo?:string, cabeceras?:string[], filas:Array<Array>, moneda?:number[], totales?:Array, fuertes?:number[], textos?:number[], paraLlenar?:boolean}>} bloques
 * @param {object} [encabezado]  lo que devuelve `encabezadoDe` (lib/encabezado.js); va arriba en cada pestaña
 * @returns {number} cuántas filas de datos se escribieron
 */
export function descargaXlsx(nombre, bloques, encabezado = null) {
  const utiles = (bloques || []).filter((b) => b && (b.filas || []).length);
  if (!utiles.length) return 0;

  const usados = new Set();
  const hojas = utiles.map((b, i) => ({
    nombre: nombreHoja(b.titulo, usados),
    archivo: `xl/worksheets/sheet${i + 1}.xml`,
    xml: hojaXml(b, encabezado),
  }));

  const tipos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + (encabezado ? '<Default Extension="png" ContentType="image/png"/>' : '')
    + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + hojas.map((h) => `<Override PartName="/${h.archivo}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
    + (encabezado ? hojas.map((_, i) => `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('') : '')
    + '</Types>';

  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    + '</Relationships>';

  const libro = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>'
    + hojas.map((h, i) => `<sheet name="${esc(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
    + '</sheets></workbook>';

  const libroRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
    + `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
    + '</Relationships>';

  // Cada pestaña lleva su dibujo; la imagen es una sola para todas.
  const marca = !encabezado ? [] : [
    { nombre: 'xl/media/stackline.png', bytes: Uint8Array.from(atob(MARCA_PNG), (c) => c.charCodeAt(0)) },
    ...hojas.flatMap((_, i) => [
      { nombre: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, texto: unaRelacion('drawing', `../drawings/drawing${i + 1}.xml`) },
      { nombre: `xl/drawings/drawing${i + 1}.xml`, texto: DIBUJO },
      { nombre: `xl/drawings/_rels/drawing${i + 1}.xml.rels`, texto: unaRelacion('image', '../media/stackline.png') },
    ]),
  ];

  const blob = zip([
    { nombre: '[Content_Types].xml', texto: tipos },
    { nombre: '_rels/.rels', texto: rels },
    { nombre: 'xl/workbook.xml', texto: libro },
    { nombre: 'xl/_rels/workbook.xml.rels', texto: libroRels },
    { nombre: 'xl/styles.xml', texto: ESTILOS },
    ...hojas.map((h) => ({ nombre: h.archivo, texto: h.xml })),
    ...marca,
  ]);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${nombre}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);

  return utiles.reduce((s, b) => s + b.filas.length, 0);
}
