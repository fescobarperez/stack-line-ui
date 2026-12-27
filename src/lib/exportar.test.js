import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/exports.js', () => ({ crearPdf: vi.fn(async () => new Blob(['%PDF'])) }));
vi.mock('./saleTicket.js', () => ({ descargarBlob: vi.fn() }));
vi.mock('./encabezado.js', async (original) => ({ ...(await original()), encabezadoDe: vi.fn(async (d) => ({ de: d.titulo })) }));
vi.mock('./xlsx.js', async (original) => ({ ...(await original()), descargaXlsx: vi.fn((_n, b) => b.reduce((s, x) => s + x.filas.length, 0)) }));
import { crearPdf } from '../api/exports.js';
import { descargarBlob } from './saleTicket.js';
import { descargaXlsx } from './xlsx.js';
import { exportar, pedidoPdf } from './exportar.js';

const VENTAS = { titulo: 'Ventas', cabeceras: ['Documento', 'Tickets', 'Costo', 'Total (Q)'], moneda: [2, 3],
  filas: [['FAC-1', 1200, 1500, 80.5], ['FAC-2', null, -0, -56]], totales: ['Total', 1200, 1500, 24.5] };

describe('exportar', () => {
  beforeEach(() => vi.clearAllMocks());

  it('el PDF recibe los números ya escritos: importes con dos decimales, conteos sin ellos', () => {
    const { blocks: [b], ...documento } = pedidoPdf({ titulo: 'Reporte', nota: 'Solo Q', idioma: 'es-GT', bloques: [VENTAS],
      filtros: [['Año', 2026], ['Búsqueda', ''], false, ['Rol', ' Todos ']] });
    // Un filtro sin nada que decir no se manda.
    expect(documento).toEqual({ title: 'Reporte', subtitle: 'Solo Q', lang: 'es', signature: null, filters: [{ label: 'Año', value: '2026' }, { label: 'Rol', value: 'Todos' }] });
    expect(b.columns).toEqual([{ title: 'Documento', right: false }, { title: 'Tickets', right: true }, { title: 'Costo', right: true }, { title: 'Total (Q)', right: true }]);
    // «Total (Q)» ya dice la moneda; «Costo» no, y la lleva en la celda.
    expect(b.rows).toEqual([['FAC-1', '1,200', 'Q 1,500.00', '80.50'], ['FAC-2', '', 'Q 0.00', '-56.00']]);
    expect(b.totals).toEqual(['Total', '1,200', 'Q 1,500.00', '24.50']);
  });

  it('una fila que se llama «… (Q)» es un importe aunque no traiga centavos; un conteo no', () => {
    const [b] = pedidoPdf({ titulo: 'X', bloques: [{ cabeceras: ['Indicador', 'Valor'], filas: [['Ventas (Q)', 11562], ['Tickets', 9]] }] }).blocks;
    expect(b.rows).toEqual([['Ventas (Q)', '11,562.00'], ['Tickets', '9']]);
  });

  it('las filas fuertes llegan marcadas al PDF', () => {
    expect(pedidoPdf({ titulo: 'X', bloques: [{ cabeceras: ['A'], filas: [['1'], ['2']], fuertes: [1] }, VENTAS] }).blocks.map((b) => b.strong)).toEqual([[1], []]);
  });

  it('una columna con textos y números no se alinea como número', () => {
    const [b] = pedidoPdf({ titulo: 'X', bloques: [{ cabeceras: ['A', 'B'], filas: [['1', 5], [2, 'n/d']] }] }).blocks;
    expect(b.columns.map((c) => c.right)).toEqual([false, false]);
    expect(b.totals).toBeNull();
  });

  it('las tablas vacías no van, y sin nada que llevar no se descarga', async () => {
    expect(pedidoPdf({ titulo: 'X', bloques: [VENTAS, { cabeceras: ['A'], filas: [] }] }).blocks).toHaveLength(1);
    expect(await exportar('pdf', { nombre: 'x', titulo: 'X', bloques: [{ cabeceras: ['A'], filas: [] }] })).toBe(0);
    expect(await exportar('excel', { nombre: 'x', titulo: 'X', bloques: [] })).toBe(0);
    expect(crearPdf).not.toHaveBeenCalled();
    expect(descargaXlsx).not.toHaveBeenCalled();
  });

  it('cada formato descarga su archivo, con un nombre válido', async () => {
    const datos = { nombre: 'mayor-Diciembre 2026/x', titulo: 'Mayor', bloques: [VENTAS] };
    expect(await exportar('excel', datos)).toBe(2);
    expect(descargaXlsx).toHaveBeenCalledWith('mayor-Diciembre-2026-x', [VENTAS], { de: 'Mayor' });
    expect(await exportar('pdf', datos)).toBe(2);
    expect(descargarBlob).toHaveBeenCalledWith(expect.any(Blob), 'mayor-Diciembre-2026-x.pdf');
  });
});
