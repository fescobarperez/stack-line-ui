import { describe, expect, it } from 'vitest';
import { cantidadPara, conPrecio, escalonCercano, escalonDe, leerEscalones } from './precios.js';
import { fallaDeUnidades, fallaDeVolumen, mensajeDeUnidades, nuevoVolumen, ventaForm, ventaPayload } from './fichaVenta.js';
import { cambiarUnidad, conProductos, sumarAlCarrito } from './unidadesDeVenta.js';

const LISTA = { min: 0, price: 6, source: 'list' };
const DOCE = { min: 12, price: 5.9, source: 'volume' };
const CIEN = { min: 100, price: 5.5, source: 'volume' };

describe('qué precio se cobra', () => {
  it('el público, hasta la cantidad del primer escalón', () => {
    const tiers = [DOCE, CIEN];
    expect([1, 11.999, 12, 99, 100, 5000].map((n) => escalonDe(tiers, n)?.price ?? 6.5)).toEqual([6.5, 6.5, 5.9, 5.9, 5.5, 5.5]);
    expect(conPrecio({ price: 6.5, qty: 12, tiers })).toMatchObject({ publicPrice: 6.5, price: 5.9, tier: DOCE, nextTier: null });
    expect(conPrecio({ price: 6.5, qty: 1, tiers: [LISTA, DOCE] })).toMatchObject({ publicPrice: 6.5, price: 6, tier: LISTA });
  });

  it('un ERP anterior no manda escalones: se cobra el público', () => {
    expect(leerEscalones(undefined)).toEqual([]);
    expect(conPrecio({ price: 6.5, qty: 500 })).toMatchObject({ price: 6.5, tier: null, nextTier: null });
  });

  it('avisa del siguiente precio desde la mitad', () => {
    expect([5, 6, 11, 12, 49, 50].map((n) => escalonCercano([DOCE, CIEN], n)?.min ?? null)).toEqual([null, 12, 12, null, null, 100]);
  });

  it('la cantidad que propone se puede vender', () => {
    expect(cantidadPara(DOCE, 1)).toBe(12);
    expect(cantidadPara(DOCE, 5)).toBe(15);
    expect(cantidadPara({ min: 0.3 }, 0.1)).toBe(0.3);
  });
});

describe('los precios del cliente en el carrito', () => {
  const clavo = { id: 1, name: 'Clavo', price: 6.5, unit: 'Libra', step: 1, tiers: [], units: [{ id: 7, name: 'Quintal', factor: 100, price: 590, step: 0.5, tiers: [] }] };
  const venta = sumarAlCarrito(sumarAlCarrito([], clavo, { ...clavo, id: null, name: 'Libra', factor: 1 }, 3), clavo, clavo.units[0], 1);

  it('cambia el precio sin tocar la cantidad ni la unidad, y al cambiar de unidad sigue siendo el del cliente', () => {
    const delCliente = { ...clavo, tiers: [LISTA], units: [{ ...clavo.units[0], tiers: [{ min: 0, price: 550, source: 'list' }] }] };
    const nuevos = conProductos(venta, [delCliente]).map(conPrecio);
    expect(nuevos.map((i) => [i.key, i.qty, i.publicPrice, i.price])).toEqual([['1:', 3, 6.5, 6], ['1:7', 1, 590, 550]]);
    expect(conPrecio(cambiarUnidad(conProductos(venta, [delCliente]).slice(0, 1), '1:', 7)[0])).toMatchObject({ unit: 'Quintal', price: 550 });
  });

  it('lo que el ERP ya no manda se queda como estaba', () => {
    expect(conProductos(venta, [])).toEqual(venta);
    expect(conProductos(venta, [{ ...clavo, units: [] }])[1]).toEqual(venta[1]);
  });
});

describe('precio por volumen en la ficha', () => {
  const filas = (...xs) => xs.map(([min, price]) => nuevoVolumen({ min, price }));

  it('cada escalón baja del anterior y del público', () => {
    expect(fallaDeVolumen(filas(['100', '5.50'], ['12', '5.90'], ['', '']), '6.5', 'Libra')).toBeNull();
    expect(fallaDeVolumen(filas(['12', '6.50']), 6.5, 'Libra')).toEqual({ key: 'volNotLowerPublic', name: 'Libra', min: '12', price: '6.50' });
    expect(fallaDeVolumen(filas(['100', '5.90'], ['12', '5.90']), 6.5, 'Libra')).toEqual({ key: 'volNotLower', name: 'Libra', min: '100', price: '5.90' });
    expect(fallaDeVolumen(filas(['12', '5.9'], ['12.0', '5']), 6.5, 'Libra').key).toBe('volTwice');
    expect(fallaDeVolumen(filas(['', '5']), 6.5, 'Libra').key).toBe('volMin');
    expect(fallaDeVolumen(filas(['12', '0']), 6.5, 'Libra').key).toBe('volPrice');
  });

  it('en cada unidad se compara con el precio de esa unidad', () => {
    const form = { unit: 'Libra', sku: 'CLA', price: '6.50', volumePrices: [], saleUnits: ventaForm({ saleUnits: [{ id: 7, name: 'Quintal', factor: 100, sellStep: 1, volumePrices: [{ minQuantity: 5, price: 650 }] }] }).saleUnits };
    const falla = fallaDeUnidades(form);
    expect(falla).toEqual({ key: 'volNotLowerPublic', name: 'Quintal', min: '5', price: '650.00' });
    expect(mensajeDeUnidades(falla, (_, d, o) => d.replace(/\{\{(\w+)\}\}/g, (_m, k) => o[k]))).toBe('Desde 5, el precio de Quintal debe ser menor que Q 650.00, que es el de siempre');
  });

  it('ida y vuelta con el ERP; lo que no se vende en la caja no los toca', () => {
    const form = { itemType: 'sellable', ...ventaForm({ volumePrices: [{ minQuantity: 12.0, price: 5.9 }] }) };
    expect(ventaPayload(form).volumePrices).toEqual([{ minQuantity: 12, price: 5.9 }]);
    expect(ventaPayload({ ...form, itemType: 'raw_material' }).volumePrices).toBeNull();
    expect(ventaPayload({ itemType: 'sellable', ...ventaForm(null) }).volumePrices).toEqual([]);
  });
});
