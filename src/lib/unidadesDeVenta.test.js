import { describe, expect, it } from 'vitest';
import {
  avisoDeUnidad, fallaDeUnidades, leerTrae, nuevaUnidad, precioPorTrae, unidadDeCompraParaVender, ventaForm, ventaPayload,
} from './fichaVenta.js';
import { cambiarUnidad, claveDe, enElCarrito, existenciaDe, opcionesDe, sumarAlCarrito, unidadInicial } from './unidadesDeVenta.js';

const QUINTAL = { id: 7, name: 'Quintal', factor: 100, price: 590, step: 0.5, preferred: false };
const clavo = { id: 1, sku: 'CLA', name: 'Clavo', price: 6.5, unit: 'Libra', step: 1, units: [QUINTAL], scannedUnitId: null };
const [LIBRA] = opcionesDe(clavo);

describe('en qué unidad entra a la caja', () => {
  it('la del código escaneado; si no se escaneó, la que propone la ficha', () => {
    expect(unidadInicial(clavo).name).toBe('Libra');
    const conQuintal = { ...clavo, units: [{ ...QUINTAL, preferred: true }] };
    expect(unidadInicial(conQuintal).name).toBe('Quintal');
    expect(unidadInicial({ ...conQuintal, scannedUnitId: 0 }).name).toBe('Libra');
    expect(unidadInicial({ ...clavo, scannedUnitId: 7 }).name).toBe('Quintal');
    // Un ERP anterior no dice nada de unidades.
    expect(unidadInicial({ id: 2, unit: 'Unidad', price: 1, step: 1 })).toMatchObject({ id: null, factor: 1 });
  });
});

describe('los renglones', () => {
  const venta = sumarAlCarrito(sumarAlCarrito([], clavo, QUINTAL, 1), clavo, LIBRA, 15);

  it('uno por unidad; la misma unidad suma', () => {
    expect(venta.map((i) => [i.key, i.unit, i.qty, i.price])).toEqual([['1:7', 'Quintal', 1, 590], ['1:', 'Libra', 15, 6.5]]);
    expect(sumarAlCarrito(venta, clavo, QUINTAL, 2).map((i) => i.qty)).toEqual([3, 15]);
    expect(enElCarrito(venta, 1, LIBRA)).toBe(115);
    expect(enElCarrito(venta, 1, QUINTAL)).toBe(1.15);
    expect(enElCarrito(venta, 2, LIBRA)).toBe(0);
  });

  it('al cambiar la unidad cambia el precio y conserva la cantidad, o los junta si ya estaba', () => {
    const uno = sumarAlCarrito([], clavo, LIBRA, 2);
    expect(cambiarUnidad(uno, '1:', 7)[0]).toMatchObject({ key: '1:7', unitId: 7, unit: 'Quintal', price: 590, factor: 100, qty: 2 });
    expect(cambiarUnidad(venta, claveDe(1, 7), null)).toHaveLength(1);
    expect(cambiarUnidad(venta, claveDe(1, 7), null)[0]).toMatchObject({ key: '1:', qty: 16 });
    expect(cambiarUnidad(venta, '1:', null)).toBe(venta);
  });

  it('medio quintal no pasa a media libra', () => {
    expect(cambiarUnidad(sumarAlCarrito([], clavo, QUINTAL, 0.5), '1:7', null)[0].qty).toBe(1);
  });

  it('la existencia dice de qué, solo si hay más de una unidad', () => {
    const t = (clave, texto, v) => texto.replace('{{n}}', v?.n);
    expect(existenciaDe(40, 'Libra', true, t)).toBe('40 Libra');
    expect(existenciaDe(40, 'Libra', false, t)).toBe('40');
    expect(existenciaDe(150, 'unidad', true, t)).toBe('150 unidades');
    expect(existenciaDe(-10, 'unidad', true, t)).toBe('0');
  });
});

describe('la ficha', () => {
  const u = (datos) => nuevaUnidad({ name: 'Quintal', factor: '100', ...datos });
  const falla = (...saleUnits) => fallaDeUnidades({ unit: 'Libra', sku: 'CLA', barcodes: ['740'], saleUnits })?.key;

  it('lo que falta se dice antes de guardar', () => {
    expect(falla(u())).toBeUndefined();
    expect(falla(u({ name: ' ' }))).toBe('unitName');
    expect(falla(u({ name: 'libra ' }))).toBe('unitIsBase');
    expect(falla(u(), u({ name: 'QUINTAL' }))).toBe('unitTwice');
    expect(falla(u({ factor: '' }))).toBe('unitFactor');
    expect(falla(u({ factor: '0' }))).toBe('unitFactor');
    expect(falla(u({ sellStep: '0.0001' }))).toBe('unitStep');
    expect(falla(u({ factor: '0.0001' }))).toBe('unitTooSmall');
    expect(falla(u({ price: 'mucho' }))).toBe('unitPrice');
    expect(falla(u({ barcodes: ['740'] }))).toBe('unitCodeTwice');
    expect(falla(u({ barcodes: ['cla'] }))).toBe('unitCodeIsSku');
  });

  it('avisa cuando la existencia no puede llevar la cuenta exacta', () => {
    expect(avisoDeUnidad(u())).toBeNull();
    expect(avisoDeUnidad(u({ factor: '0.0254' }))).toMatchObject({ key: 'redondea', sale: '0.0254', queda: '0.025' });
    expect(avisoDeUnidad(u({ factor: '0.5' }))).toEqual({ key: 'menor' });
    expect(avisoDeUnidad(u({ factor: '' }))).toBeNull();
  });

  it('lo que trae admite seis decimales, y sin precio es el de la base por eso', () => {
    expect([leerTrae('0.453592'), leerTrae('1,000'), leerTrae('0.1234567'), leerTrae('-2'), leerTrae('1000001')]).toEqual([0.453592, 1000, null, null, null]);
    expect(precioPorTrae('6.50', '100')).toBe(650);
    expect(precioPorTrae('6.50', '')).toBe(0);
  });

  it('la unidad de compra se ofrece si sirve y no está', () => {
    const compra = { unit: 'Libra', purchaseUnit: 'Quintal', purchaseFactor: '100', saleUnits: [] };
    expect(unidadDeCompraParaVender(compra)).toEqual({ name: 'Quintal', factor: '100' });
    expect(unidadDeCompraParaVender({ ...compra, saleUnits: [u()] })).toBeNull();
    expect(unidadDeCompraParaVender({ ...compra, purchaseUnit: 'libra' })).toBeNull();
    expect(unidadDeCompraParaVender({ ...compra, purchaseUnit: '' })).toBeNull();
    expect(unidadDeCompraParaVender({ ...compra, purchaseFactor: '' })).toBeNull();
  });

  it('ida y vuelta con el ERP; las que ya no se venden van aparte', () => {
    const p = { saleUnits: [
      { id: 7, name: 'Quintal', factor: 100, price: null, sellStep: 0.5, preferred: true, active: true, barcodes: ['741'] },
      { id: 8, name: 'Saco', factor: 50, price: 300, sellStep: 1, preferred: false, active: false, barcodes: [] },
    ] };
    const form = { itemType: 'sellable', ...ventaForm(p) };
    expect(form.saleUnitsOff.map((x) => x.name)).toEqual(['Saco']);
    expect(ventaPayload(form).saleUnits).toEqual([{ id: 7, name: 'Quintal', factor: 100, price: null, sellStep: 0.5, preferred: true, barcodes: ['741'], volumePrices: [] }]);
    // Lo que no se vende en la caja no las toca.
    expect(ventaPayload({ ...form, itemType: 'raw_material' }).saleUnits).toBeNull();
  });
});
