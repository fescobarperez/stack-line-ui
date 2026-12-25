import { describe, expect, it } from 'vitest';
import { porMetodoDePago } from './pagos.js';

describe('porMetodoDePago', () => {
  it('junta el mismo método escrito distinto y ordena de mayor a menor', () => {
    expect(porMetodoDePago([{ method: 'efectivo', total: '100.50' }, { method: 'credito', total: 300 }, { method: ' Efectivo', total: 99.5 }]))
      .toEqual([{ method: 'credito', total: 300, pct: 60 }, { method: 'efectivo', total: 200, pct: 40 }]);
  });

  it('un método con más devuelto que vendido va al final, sin porcentaje', () => {
    expect(porMetodoDePago([{ method: 'tarjeta', total: -50 }, { method: 'efectivo', total: 80 }]))
      .toEqual([{ method: 'efectivo', total: 80, pct: 100 }, { method: 'tarjeta', total: -50, pct: 0 }]);
  });

  it('sin datos, una lista vacía', () => {
    expect(porMetodoDePago(undefined)).toEqual([]);
    expect(porMetodoDePago(null)).toEqual([]);
  });
});
