import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import i18n from 'i18next';
import '../i18n/index.js';
import { abrirXlsx } from './leerXlsx.js';
import { descargarErrores, descargarPlantilla, leerCatalogo } from './cargaCatalogo.js';

const bytesDe = (blob) => new Promise((listo) => {
  const r = new FileReader();
  r.onload = () => listo(new Uint8Array(r.result));
  r.readAsArrayBuffer(blob);
});
const archivo = (bytes) => ({ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
const csv = (texto) => leerCatalogo(archivo(new TextEncoder().encode(texto)));

/** Un .xlsx comprimido, como los de Excel (los de lib/xlsx.js van sin comprimir). */
function comprimido(partes) {
  const trozos = [];
  const indice = [];
  let inicio = 0;
  for (const [nombre, texto] of Object.entries(partes)) {
    const nom = Buffer.from(nombre);
    const crudo = Buffer.from(texto);
    const datos = deflateRawSync(crudo);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(datos.length, 18); local.writeUInt32LE(crudo.length, 22); local.writeUInt16LE(nom.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(datos.length, 20); central.writeUInt32LE(crudo.length, 24); central.writeUInt16LE(nom.length, 28); central.writeUInt32LE(inicio, 42);
    trozos.push(local, nom, datos);
    indice.push(central, nom);
    inicio += 30 + nom.length + datos.length;
  }
  const dir = Buffer.concat(indice);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(Object.keys(partes).length, 10); fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(inicio, 16);
  return new Uint8Array(Buffer.concat([...trozos, dir, fin]));
}

const LIBRO = {
  'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Datos" sheetId="9" state="hidden" r:id="rId9"/><sheet name="Lista &amp; precios" sheetId="1" r:id="rId3"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId9" Target="worksheets/oculta.xml"/><Relationship Target="/xl/worksheets/sheet1.xml" Id="rId3"/></Relationships>',
  'xl/sharedStrings.xml': '<sst><si><t>Código</t></si><si><r><t>Tubo </t></r><r><rPr><b/></rPr><t xml:space="preserve">1/2&quot; &amp; codo</t></r><rPh sb="0"><t>no</t></rPh></si><si/><si><t>Línea_x000D_</t></si></sst>',
  'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="00000"/><numFmt numFmtId="165" formatCode="&quot;Días&quot; #,##0.00"/><numFmt numFmtId="166" formatCode="[$-100A]d\\-mmm"/></numFmts>'
    + '<cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="166"/><xf numFmtId="14"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml': '<x:worksheet><x:cols><x:col min="1"/></x:cols><x:sheetData>'
    + '<x:row r="3" spans="1:9"><x:c r="A3" t="s"><x:v>0</x:v></x:c><x:c r="C3" t="s"><x:v>1</x:v></x:c><x:c r="D3" t="s"><x:v>3</x:v></x:c></x:row><x:row r="4"/>'
    + '<x:row r="7"><x:c r="A7" s="1"><x:v>123</x:v></x:c><x:c r="B7"/><x:c r="C7" s="2"><x:v>0.30000000000000004</x:v></x:c><x:c r="D7" s="3"><x:v>46028</x:v></x:c><x:c r="E7" s="4"><x:v>46028.5</x:v></x:c>'
    + '<x:c r="F7"><x:v>7501234567890</x:v></x:c><x:c r="G7"><x:v>7.5012345678901203E+17</x:v></x:c><x:c r="H7" t="str"><x:f>A1&amp;"x"</x:f><x:v>123x</x:v></x:c><x:c r="AA7" t="inlineStr"><x:is><x:t>lejos</x:t></x:is></x:c></x:row>'
    + '</x:sheetData></x:worksheet>',
};

describe('leer un .xlsx', () => {
  it('entiende lo que escribe Excel', async () => {
    const hojas = await abrirXlsx(comprimido(LIBRO));
    expect(hojas.map((h) => h.nombre)).toEqual(['Lista & precios']);
    const [titulos, datos] = await hojas[0].leer();
    expect(titulos).toEqual({ numero: 3, celdas: ['Código', '', 'Tubo 1/2" & codo', 'Línea\r'] });
    expect(datos.numero).toBe(7);
    // Ceros a la izquierda como se ven, el error de redondeo no, fechas como fecha y un código de 18 cifras ya dañado.
    expect(datos.celdas.slice(0, 8)).toEqual(['00123', '', '0.3', '06/01/2026', '06/01/2026', '7501234567890', '7.50123456789012E+17', '123x']);
    expect(datos.celdas[26]).toBe('lejos');
  });

  it('dice qué hacer con lo que no puede leer', async () => {
    await expect(leerCatalogo(archivo(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0])))).rejects.toThrow('sin contraseña');
    await expect(leerCatalogo(archivo(comprimido({ 'content.xml': '<x/>' })))).rejects.toThrow('.xlsx');
    await expect(leerCatalogo(archivo(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0])))).rejects.toThrow('.xlsx');
  });
});

describe('las columnas del archivo', () => {
  it('reconoce los títulos de otros sistemas y dice cuáles no', async () => {
    const r = await csv('Ferretería El Tornillo;;;;\n\nCÓDIGO;Descripción;Precio Público (Q);Bodega;Existencia\nT-1;"Tubo 1/2"" PVC";12.50;A1;4\n;;;x;\nT-2;Codo 1/2";3;;0\n');
    expect(r.campos).toEqual(['sku', 'name', 'price', 'stock']);
    expect(r.ignoradas).toEqual(['Bodega']);
    expect(r.filas).toEqual([{ row: 4, values: ['T-1', 'Tubo 1/2" PVC', '12.50', '4'] }, { row: 6, values: ['T-2', 'Codo 1/2"', '3', '0'] }]);
  });

  it('«Descripción» es el nombre solo si no hay otra columna para él', async () => {
    const r = await csv('sku,Nombre,Descripción,Línea,Grupo\n1,Clavo,De 2 pulgadas,Clavos,Metal\n');
    expect(r.campos).toEqual(['sku', 'name', 'category']);
    expect(r.ignoradas).toEqual(['Descripción', 'Grupo']);
  });

  it('acepta la codificación vieja de Windows y las tabulaciones', async () => {
    const latin = new Uint8Array(Buffer.from('Código\tNombre\tMarca\nP-1\tCañería\tPedrollo\n', 'latin1'));
    expect((await leerCatalogo(archivo(latin))).filas[0].values).toEqual(['P-1', 'Cañería', 'Pedrollo']);
    const utf16 = new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Código\tNombre\nP-1\tCañería', 'utf16le')]));
    expect((await leerCatalogo(archivo(utf16))).filas[0].values).toEqual(['P-1', 'Cañería']);
  });

  it('no adivina cuando dos columnas dicen lo mismo, falta el código o no hay productos', async () => {
    await expect(csv('Código,Nombre,Precio,Precio de venta\n1,A,2,3')).rejects.toThrow('Precio, Precio de venta');
    await expect(csv('Nombre,Precio\nA,2')).rejects.toThrow('«Código»');
    await expect(csv('Código,Nombre\n,\n')).rejects.toThrow('no tiene productos');
    await expect(csv(`Código,Nombre\n${'1,A\n'.repeat(20001)}`)).rejects.toThrow('20001');
  });
});

describe('la plantilla y el archivo por corregir', () => {
  let bajado;
  beforeAll(() => i18n.changeLanguage('es'));
  beforeEach(() => {
    bajado = null;
    vi.stubGlobal('URL', { createObjectURL: (b) => { bajado = b; return 'blob:x'; }, revokeObjectURL: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await i18n.changeLanguage('es'); });

  const CAMPOS = ['sku', 'barcodes', 'name', 'brand', 'category', 'unit', 'price', 'cost', 'minStock', 'stock', 'sellStep',
    'unit1', 'unit1Factor', 'unit1Price', 'unit1Barcodes', 'unit2', 'unit2Factor', 'unit2Price', 'unit2Barcodes'];

  it.each([['es', 'en'], ['en', 'es']])('la plantilla en %s se reconoce entera con el sistema en %s', async (escrita, leida) => {
    await i18n.changeLanguage(escrita);
    descargarPlantilla();
    const [hoja, ayuda] = await abrirXlsx(await bytesDe(bajado));
    const [titulos] = await hoja.leer();
    expect((await ayuda.leer()).length).toBe(CAMPOS.length + 1);
    await i18n.changeLanguage(leida);
    const r = await csv(`${titulos.celdas.join(',')}\n${CAMPOS.map((_, i) => i).join(',')}`);
    expect(r.campos).toEqual(CAMPOS);
    expect(r.ignoradas).toEqual([]);
  });

  it('una plantilla sin llenar dice que no tiene productos', async () => {
    descargarPlantilla();
    await expect(leerCatalogo(archivo(await bytesDe(bajado)))).rejects.toThrow('no tiene productos');
  });

  it('lo que se baja para corregir se vuelve a subir igual', async () => {
    descargarErrores('mi lista.xlsx', [
      { cells: { sku: '00123', name: 'Tubo\u0002 <1/2">', price: '12,5', cost: '3.25', barcodes: '7501234567890' }, message: 'El precio no es un número' },
      { cells: { sku: 'B', stock: '1500' }, message: 'Falta el nombre' },
    ]);
    const bytes = await bytesDe(bajado);
    const r = await leerCatalogo(archivo(bytes));
    const fila = (n) => Object.fromEntries(r.campos.map((c, i) => [c, r.filas[n].values[i]]).filter(([, v]) => v));
    expect(fila(0)).toEqual({ sku: '00123', name: 'Tubo <1/2">', price: '12,5', cost: '3.25', barcodes: '7501234567890' });
    expect(fila(1)).toEqual({ sku: 'B', stock: '1500' });
    expect(r.ignoradas).toEqual([]);
    const [hoja] = await abrirXlsx(bytes);
    const filas = await hoja.leer();
    expect(filas[0].celdas.at(-1)).toBe('Qué corregir');
    expect(filas[1].celdas.at(-1)).toBe('El precio no es un número');
  });
});
