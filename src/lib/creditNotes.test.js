import { describe, expect, it } from 'vitest';
import { calcularNota, errorCantidad, importeLinea, mediosPara, turnoPorDefecto } from './creditNotes.js';

const linea = (extra) => ({ saleItemId: 1, productId: 96, quantity: 2, returned: 0, available: 2, net: 672, ...extra });
const venta = (extra) => ({ remaining: 672, taxRate: 12, moneyLimit: 672, credit: false, paymentMethod: 'efectivo', clientId: 29,
  lines: [linea()], shifts: [], ...extra });

describe('notas de crédito', () => {
  it('devuelve al precio vendido, con el IVA incluido', () => {
    expect(calcularNota(venta(), { tipo: 'devolucion', cantidades: { 1: '1' } }))
      .toEqual({ items: [{ saleItemId: 1, quantity: 1 }], total: 336, iva: 36, ajuste: 0, unidades: 1 });
  });

  it('en varias notas suma al centavo lo que costó el renglón', () => {
    const l = { quantity: 3, net: 100 };
    expect([0, 1, 2].map((returned) => importeLinea({ ...l, returned }, 1))).toEqual([3333, 3334, 3333]);
    // Un renglón pesado: 1.255 kg a 7.90, devuelto en partes.
    const kg = { quantity: 1.255, net: 9.91 };
    expect(importeLinea({ ...kg, returned: 0 }, 0.5) + importeLinea({ ...kg, returned: 0.5 }, 0.755)).toBe(991);
  });

  it('no deja pedir más de lo que queda', () => {
    expect(errorCantidad(linea({ available: 1 }), '7')).toBe('excede');
    expect(errorCantidad(linea(), '-1')).toBe('invalida');
    expect(errorCantidad(linea(), 'x')).toBe('invalida');
    expect(errorCantidad(linea(), '')).toBeNull();
    expect(errorCantidad(linea(), '2')).toBeNull();
    expect(calcularNota(venta(), { tipo: 'devolucion', cantidades: { 1: '7' } }).total).toBe(0);
  });

  it('la anulación total toma todo lo que queda y el descuento, solo el monto', () => {
    const v = venta({ remaining: 436, lines: [linea({ returned: 1, available: 1 }), linea({ saleItemId: 2, productId: null, quantity: 1, available: 1, net: 100 })] });
    expect(calcularNota(v, { tipo: 'anulacion' })).toMatchObject({ total: 436, unidades: 1 });
    expect(calcularNota(v, { tipo: 'descuento', monto: '112' })).toMatchObject({ items: [], total: 112, iva: 12 });
    expect(calcularNota(v, { tipo: 'descuento', monto: '436.01' }).total).toBe(0);
    expect(calcularNota(null, { tipo: 'anulacion' }).total).toBe(0);
  });

  it('si ya hubo un descuento, llega hasta lo que queda por acreditar', () => {
    expect(calcularNota(venta({ remaining: 600 }), { tipo: 'anulacion' })).toMatchObject({ total: 600, ajuste: 72 });
  });

  it('ofrece primero la forma en que se vendió', () => {
    expect(mediosPara(venta({ paymentMethod: 'Tarjeta' }))).toEqual(['tarjeta', 'efectivo', 'transferencia', 'cheque', 'saldo']);
    expect(mediosPara(venta({ paymentMethod: 'mixto', clientId: null }))).toEqual(['efectivo', 'tarjeta', 'transferencia', 'cheque']);
    expect(mediosPara(venta({ credit: true, paymentMethod: 'credito', moneyLimit: 0 }))).toEqual(['saldo']);
    expect(mediosPara(venta({ credit: true, paymentMethod: 'credito', moneyLimit: 50 }))[0]).toBe('saldo');
  });

  it('el efectivo sale del turno propio, o del único abierto', () => {
    expect(turnoPorDefecto(venta({ shifts: [{ id: 3 }, { id: 5, own: true }] }))).toBe(5);
    expect(turnoPorDefecto(venta({ shifts: [{ id: 3 }] }))).toBe(3);
    expect(turnoPorDefecto(venta({ shifts: [{ id: 3 }, { id: 4 }] }))).toBeNull();
  });
});
