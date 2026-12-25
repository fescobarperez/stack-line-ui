import { afterEach, describe, expect, it, vi } from 'vitest';
import { descargaXlsx } from './xlsx.js';

// El .xlsx va sin comprimir: el XML de las hojas se lee tal cual en los bytes.
async function contenido(bloques) {
  let blob;
  URL.createObjectURL = vi.fn((b) => { blob = b; return 'blob:x'; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const filas = descargaXlsx('prueba', bloques);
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
    expect(texto).toContain('<cellXfs count="4">');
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
