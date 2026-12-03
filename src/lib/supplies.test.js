import { describe, it, expect } from 'vitest';
import {
  addKitRow, isShort, kitErrors, kitPayload, kitRows, lotSummary, shortages, showSupplies, supplyPerms, supplyPlace,
} from './supplies.js';

describe('showSupplies', () => {
  it('se ve con la cita atendida o por atender', () => {
    expect(showSupplies({ status: 'en_sala', suppliesStatus: 'pendiente' })).toBe(true);
    expect(showSupplies({ status: 'completada', suppliesStatus: 'pendiente' })).toBe(true);
  });
  it('no en una cita futura sin nada, ni cancelada', () => {
    expect(showSupplies({ status: 'confirmada', suppliesStatus: 'pendiente' })).toBe(false);
    expect(showSupplies({ status: 'cancelada', suppliesStatus: 'registrados' })).toBe(false);
    expect(showSupplies(null)).toBe(false);
  });
  it('sí si la lista ya se cerró', () => {
    expect(showSupplies({ status: 'confirmada', suppliesStatus: 'sin_insumos' })).toBe(true);
  });
});

describe('supplyPerms', () => {
  it('quien cobra ve, pero no registra', () => {
    expect(supplyPerms(['salud_billing|ver'])).toEqual({ ver: true, crear: false, editar: false });
  });
  it('el médico registra y reabre', () => {
    expect(supplyPerms(['salud_supplies|ver', 'salud_supplies|crear', 'salud_supplies|editar']))
      .toEqual({ ver: true, crear: true, editar: true });
  });
  it('el administrador todo', () => {
    expect(supplyPerms(['*'])).toEqual({ ver: true, crear: true, editar: true });
  });
});

describe('supplyPlace', () => {
  it('sucursal y consultorio, o la bodega', () => {
    expect(supplyPlace({ branchName: 'Central', locationName: 'Consultorio 2' })).toBe('Central · Consultorio 2');
    expect(supplyPlace({ branchName: 'Central' })).toBe('Central · Bodega');
  });
});

describe('isShort / shortages', () => {
  it('marca lo que no alcanza solo si se sabe lo disponible', () => {
    expect(isShort({ quantity: 3, available: 2 })).toBe(true);
    expect(isShort({ quantity: 2, available: 2 })).toBe(false);
    expect(isShort({ quantity: 2 })).toBe(false);
    expect(shortages({ items: [{ quantity: 3, available: 1 }, { quantity: 1, available: 5 }] })).toBe(1);
    expect(shortages(null)).toBe(0);
  });
});

describe('lotSummary', () => {
  it('con la lista cerrada, los lotes de los que salió', () => {
    expect(lotSummary({ usesLots: true, used: [{ code: 'A1', quantity: 2 }, { code: 'B2', quantity: 1 }] }))
      .toBe('Lote A1 · 2 / Lote B2 · 1');
  });
  it('abierta: el lote elegido o automático', () => {
    expect(lotSummary({ usesLots: true, lotCode: 'A1', used: [] })).toBe('Lote A1');
    expect(lotSummary({ usesLots: true, used: [] })).toBe('Lote automático: el que vence primero');
  });
  it('sin lotes no dice nada', () => {
    expect(lotSummary({ usesLots: false, used: [] })).toBe('');
  });
});

describe('kit por tipo de cita', () => {
  const jeringa = { id: 5, name: 'Jeringa 3 ml', sku: 'JER-3', unit: 'u' };

  it('convierte el kit del servidor en filas editables', () => {
    expect(kitRows([{ productId: 5, productName: 'Jeringa 3 ml', sku: 'JER-3', unit: 'u', quantity: 2.0, usable: true }]))
      .toEqual([{ productId: 5, name: 'Jeringa 3 ml', sku: 'JER-3', unit: 'u', quantity: '2', usable: true }]);
  });
  it('agrega un insumo sin repetirlo', () => {
    const una = addKitRow([], jeringa, '2');
    expect(una).toEqual([{ productId: 5, name: 'Jeringa 3 ml', sku: 'JER-3', unit: 'u', quantity: '2', usable: true }]);
    expect(addKitRow(una, jeringa, '1')).toBe(una);
  });
  it('manda producto y cantidad, y marca las cantidades que no sirven', () => {
    const rows = [{ productId: 5, quantity: '1,5' }, { productId: 6, quantity: '0' }, { productId: 7, quantity: '' }];
    expect(kitPayload(rows.slice(0, 1))).toEqual([{ productId: 5, quantity: 1.5 }]);
    expect(kitErrors(rows)).toEqual([6, 7]);
  });
});
