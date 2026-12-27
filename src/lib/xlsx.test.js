import { afterEach, describe, expect, it, vi } from 'vitest';
import { descargaXlsx } from './xlsx.js';

// El .xlsx va sin comprimir: el XML de las hojas se lee tal cual en los bytes.
async function contenido(bloques, encabezado) {
  let blob;
  URL.createObjectURL = vi.fn((b) => { blob = b; return 'blob:x'; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const filas = descargaXlsx('prueba', bloques, encabezado);
  const texto = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsText(blob); });
  return { filas, texto };
}

describe('descargaXlsx', () => {
  afterEach(() => vi.restoreAllMocks());

  it('los totales van en la última fila, en negrita y como números', async () => {
    const { filas, texto } = await contenido([{ titulo: 'Ventas', cabeceras: ['Doc', 'Total'], moneda: [1], filas: [['A', 1500], ['B', 2.5]], totales: ['Total', 1502.5] }]);
    expect(filas).toBe(2);   // los totales no son un dato más
    expect(texto).toContain('<c r="B2" s="2"><v>1500</v></c>');
    expect(texto).toContain('<c r="A4" s="1" t="inlineStr"><is><t xml:space="preserve">Total</t></is></c><c r="B4" s="3"><v>1502.5</v></c>');
    expect(texto).toContain('<cellXfs count="7">');
  });

  it('el encabezado va arriba de cada pestaña, con la marca, y la tabla empieza debajo', async () => {
    const e = { empresa: 'Hijos & Cía', contacto: 'NIT 1-9', titulo: 'Reporte', nota: '', filtros: [['Período', 'Hoy'], ['Rol', 'Todos']], emitido: 'Generado el 25/12/2026 00:35 por Ana' };
    const { texto } = await contenido([{ titulo: 'Reporte', cabeceras: ['Doc', 'Total'], filas: [['A', 1.5]] }, { titulo: 'Detalle', cabeceras: ['Doc'], filas: [['B']] }], e);
    const [una, otra] = texto.match(/<sheetData>.*?<\/sheetData>/g);
    const celdas = (hoja) => [...hoja.matchAll(/<c r="([A-Z]+\d+)"[^>]*>(.*?)<\/c>/g)].map(([, r, x]) => `${r} ${x.replace(/<[^>]+>/g, '')}`);
    expect(celdas(una)).toEqual(['A1  ', 'A2 Hijos &amp; Cía', 'A3 NIT 1-9', 'A4 Reporte', 'A5 Período: Hoy', 'A6 Rol: Todos', 'A7 Generado el 25/12/2026 00:35 por Ana', 'A9 Doc', 'B9 Total', 'A10 A', 'B10 1.5']);
    // La segunda tabla se llama distinto que el reporte, y lo dice.
    expect(celdas(otra).slice(7)).toEqual(['A9 Detalle', 'A10 Doc', 'A11 B']);
    expect(texto.match(/<drawing r:id="rId1"\/>/g)).toHaveLength(2);
    expect(texto).toContain('xl/drawings/drawing2.xml');
    expect(texto.match(/<Default Extension="png"/g)).toHaveLength(1);
  });

  it('sin encabezado no lleva dibujo, y las filas fuertes van en negrita', async () => {
    const { texto } = await contenido([{ cabeceras: ['A', 'B'], moneda: [1], filas: [['x', 1], ['Subtotal', 2]], fuertes: [1] }]);
    expect(texto).not.toContain('drawing');
    expect(texto).toContain('<c r="B2" s="2"><v>1</v></c>');
    expect(texto).toContain('<c r="B3" s="3"><v>2</v></c>');
  });

  it('una fila que se llama «… (Q)» lleva dos decimales aunque el importe sea entero; un conteo no', async () => {
    const { texto } = await contenido([{ cabeceras: ['Indicador', 'Valor'], filas: [['Ventas (Q)', 11562], ['Tickets', 9]] }]);
    expect(texto).toContain('<c r="B2" s="2"><v>11562</v></c>');
    expect(texto).toMatch(/<c r="B3"(?! s="2")[^>]*><v>9<\/v>/);
  });

  it('cada columna toma el ancho de lo que lleva, con tope', async () => {
    const { texto } = await contenido([{ cabeceras: ['Id', 'Descripción'], filas: [['1', 'x'.repeat(200)]] }]);
    expect(texto).toContain('<col min="1" max="1" width="12" customWidth="1"/><col min="2" max="2" width="50" customWidth="1"/>');
  });
});
