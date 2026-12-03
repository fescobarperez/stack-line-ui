import { describe, expect, it } from 'vitest';
import { stockEnUbicaciones, stockPorSucursal } from './branchStock.js';

describe('stockPorSucursal', () => {
  it('suma los lotes de cada sucursal y muestra las que no tienen existencias', () => {
    const filas = [
      { branchId: 1, branchName: 'Central', quantity: 10, batch: 'L1', expiry: '2026-12-01' },
      { branchId: 1, branchName: 'Central', quantity: 2.5, batch: null },
      { branchId: 3, branchName: 'Bodega vieja', quantity: 4, batch: 'L9' },
    ];
    const r = stockPorSucursal(filas, [{ id: 1, name: 'Central' }, { id: 2, name: 'Zona 10' }]);
    expect(r).toEqual([
      { branchId: 1, branchName: 'Central', quantity: 12.5, lots: [{ batch: 'L1', expiry: '2026-12-01' }] },
      { branchId: 2, branchName: 'Zona 10', quantity: 0, lots: [] },
      { branchId: 3, branchName: 'Bodega vieja', quantity: 4, lots: [{ batch: 'L9', expiry: null }] },
    ]);
  });
});


describe('stockEnUbicaciones', () => {
  it('suma por consultorio dentro de la sucursal y deja fuera la bodega', () => {
    const filas = [
      { branchId: 1, quantity: 10, locationId: null },
      { branchId: 1, quantity: 3, locationId: 7, locationName: 'Consultorio 2' },
      { branchId: 1, quantity: 2, locationId: 7, locationName: 'Consultorio 2' },
      { branchId: 1, quantity: 1, locationId: 5, locationName: 'Consultorio 1' },
      { branchId: 2, quantity: 9, locationId: 8, locationName: 'Otro' },
    ];
    expect(stockEnUbicaciones(filas, 1)).toEqual([
      { locationId: 5, locationName: 'Consultorio 1', quantity: 1 },
      { locationId: 7, locationName: 'Consultorio 2', quantity: 5 },
    ]);
  });
});
