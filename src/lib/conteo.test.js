import { describe, expect, it } from 'vitest';
import { conteoGuardado, conteoParaGuardar, denominacionesDe, leerValores, sumaDelConteo } from './conteo.js';

describe('Conteo de efectivo', () => {
  it('sin configurar cuenta lo que circula en Guatemala', () => {
    expect(denominacionesDe([])).toEqual({ bill: [20000, 10000, 5000, 2000, 1000, 500, 100], coin: [100, 50, 25, 10, 5, 1] });
    expect(denominacionesDe(undefined)).toEqual(denominacionesDe([]));
  });

  it('cada empresa dice qué cuenta: se ordena, no repite y descarta lo que no es un valor', () => {
    const d = denominacionesDe([{ settingKey: 'pos.cash_bills', settingValue: 'Q5, 100; 20 100, x, -3' }, { settingKey: 'pos.cash_coins', settingValue: '0.25, 1' }]);
    expect(d).toEqual({ bill: [10000, 2000, 500], coin: [100, 25] });
    expect(leerValores('nada', '5, 1')).toEqual([500, 100]);
  });

  it('suma al centavo y separa el billete de la moneda de Q 1', () => {
    const d = denominacionesDe([]);
    const cantidades = { 'bill-20000': '3', 'bill-100': '2', 'coin-100': '4', 'coin-10': '3', 'coin-1': '' };
    expect(sumaDelConteo(d, cantidades)).toBe(606.3);
    const guardar = conteoParaGuardar(d, cantidades);
    expect(guardar).toEqual([
      { kind: 'bill', value: 200, quantity: 3 }, { kind: 'bill', value: 1, quantity: 2 },
      { kind: 'coin', value: 1, quantity: 4 }, { kind: 'coin', value: 0.1, quantity: 3 },
    ]);
    const visto = conteoGuardado(guardar);
    expect(visto.denominaciones).toEqual({ bill: [20000, 100], coin: [100, 10] });
    expect(sumaDelConteo(visto.denominaciones, visto.cantidades)).toBe(606.3);
  });
});
