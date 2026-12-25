import { describe, expect, it } from 'vitest';
import { diasDePlazo, ivaIncluido, repartirFactura, sumarDias, totalDeOrden } from './facturaProveedor.js';

describe('factura de proveedor', () => {
  it('saca el IVA que ya viene en el total', () => {
    expect(ivaIncluido(112, 12)).toBe(12);
    expect(ivaIncluido('', 12)).toBe(0);
    expect(ivaIncluido(100, 0)).toBe(0);
  });

  it('propone el total de lo que falta de la orden, con IVA solo si se recupera', () => {
    expect(totalDeOrden(100, 12, true)).toBe(112);
    expect(totalDeOrden(100, 12, false)).toBe(100);
  });

  it('lee los días del plazo y suma sin correrse de día', () => {
    expect(diasDePlazo('Crédito 30 días')).toBe(30);
    expect(diasDePlazo('Contado')).toBeNull();
    expect(sumarDias('2026-12-15', 30)).toBe('2027-01-14');
  });

  it('sin orden todo es gasto', () => {
    expect(repartirFactura({ total: 112, iva: 12, recupera: true })).toEqual({ base: 100, mercaderia: 0, gasto: 100, falta: 0 });
    expect(repartirFactura({ total: 112, iva: 12, recupera: false }).gasto).toBe(112);
  });

  it('reparte contra lo pendiente de la orden', () => {
    const f = (total, extra = {}) => repartirFactura({ total, iva: 0, recupera: true, pendiente: 100, ...extra });
    expect(f(100)).toMatchObject({ mercaderia: 100, gasto: 0, falta: 0 });
    expect(f(115)).toMatchObject({ mercaderia: 100, gasto: 15, falta: 0 });
    expect(f(60)).toMatchObject({ mercaderia: 60, gasto: 0, falta: 40 });
    expect(f(60, { cierra: true })).toMatchObject({ mercaderia: 100, gasto: -40, falta: 40 });
    expect(f(99.97)).toMatchObject({ mercaderia: 100, gasto: -0.03 });
  });
});
