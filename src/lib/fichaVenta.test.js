import { describe, expect, it } from 'vitest';
import { ejemploDePaso, leerPaso, pasoDeUnidad, sumarCodigos, ventaForm, ventaPayload } from './fichaVenta.js';

describe('ficha de venta', () => {
  it('el paso de una unidad, por su nombre, código o símbolo', () => {
    const unidades = [{ code: 'MT', name: 'Metro', symbol: 'm', sellStep: 0.5 }, { code: 'LB', name: 'Libra', symbol: 'lb', sellStep: 0.25, active: false }];
    expect(['metro', 'MT', ' m ', 'Libra', 'Unidad', null].map((u) => pasoDeUnidad(unidades, u))).toEqual([0.5, 0.5, 0.5, 1, 1, 1]);
  });

  it('lee el paso escrito, y rechaza lo que no se puede guardar', () => {
    expect(['0.5', '0,25', '12', '0.001'].map(leerPaso)).toEqual([0.5, 0.25, 12, 0.001]);
    expect(['', '0', '-1', 'medio', '0.0005'].map(leerPaso)).toEqual([null, null, null, null, null]);
    expect(ejemploDePaso(0.1)).toBe('0.1, 0.2, 0.3…');
  });

  it('suma códigos sin repetir, también una lista pegada', () => {
    expect(sumarCodigos(['ABC'], 'abc 750, 751;750')).toEqual({ codigos: ['ABC', '750', '751'], error: null });
    expect(sumarCodigos(['ABC'], 'x'.repeat(65))).toEqual({ codigos: ['ABC'], error: 'largo' });
    expect(sumarCodigos([], Array.from({ length: 21 }, (_, i) => `C${i}`).join(' ')).error).toBe('muchos');
  });

  it('de la ficha al ERP: sin tocar el paso va nulo', () => {
    expect(ventaPayload(ventaForm(null))).toMatchObject({ brand: '', barcodes: [], sellStep: null, saleUnits: null });
    expect(ventaPayload(ventaForm({ brand: 'Truper', barcodes: ['1'], sellStep: 0.5 }))).toMatchObject({ brand: 'Truper', barcodes: ['1'], sellStep: 0.5 });
  });
});
