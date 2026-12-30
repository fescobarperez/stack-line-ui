import { describe, expect, it } from 'vitest';
import { faltantes, pesoDeLoQueFalta } from './existencia.js';

const linea = (id, qty, stock, { price = 350, factor = 1, varias = false, ...otros } = {}) => ({
  key: `${id}:${factor}`, id, name: `P${id}`, qty, factor, stock, tracksStock: true, lots: false,
  options: [{ id: null, name: 'Unidad', price }, ...(varias ? [{ id: 9, name: 'Caja' }] : [])], ...otros,
});

// Los mismos casos de SaleStockPolicyTest en el ERP: si cambia uno, cambia el otro.
describe('faltantes', () => {
  it('cuenta solo lo que falta', () => {
    const f = faltantes([linea(1, 5, 2), linea(2, 3, 3)]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ id: 1, pedido: 5, hay: 2, falta: 3 });
    expect(pesoDeLoQueFalta(f)).toEqual({ amount: 1050, percent: 60 });
  });

  it('varios productos se suman y los decimales se redondean al centavo', () => {
    expect(pesoDeLoQueFalta(faltantes([linea(1, 1, 0), linea(2, 12.375, 10, { price: 3.33 })])))
      .toEqual({ amount: 357.91, percent: 91.488 });
  });

  it('lo que ya estaba en negativo no se cobra otra vez, y sin precio falta todo', () => {
    expect(pesoDeLoQueFalta(faltantes([linea(1, 2, -4, { price: 10 })]))).toEqual({ amount: 20, percent: 100 });
    expect(pesoDeLoQueFalta(faltantes([linea(1, 2, 1, { price: 0 })]))).toEqual({ amount: 0, percent: 100 });
  });

  it('suma todas las unidades del producto', () => {
    const [f] = faltantes([linea(1, 1, 150, { factor: 100, varias: true }), linea(1, 60, 150, { varias: true })]);
    expect(f).toMatchObject({ pedido: 160, hay: 150, falta: 10, varias: true });
    expect(faltantes([linea(1, 1, 150, { factor: 100 }), linea(1, 50, 150)])).toEqual([]);
  });

  it('lo que no lleva existencia nunca falta', () => {
    expect(faltantes([linea(1, 5, 0, { tracksStock: false })])).toEqual([]);
  });
});
