import { describe, expect, it } from 'vitest';
import {
  BODEGA, fechaCorta, filterAlerts, filterLots, locationOptions, lotState, needsAttention, placeLabel,
  suggestedRefill, thresholdsFrom,
} from './lots.js';

const t = { critical: 30, warning: 90 };

describe('lotState', () => {
  it('lo vencido, en cuarentena o retirado gana al semáforo', () => {
    expect(lotState({ expired: true, daysLeft: -3 }, t).key).toBe('expired');
    expect(lotState({ status: 'cuarentena', daysLeft: 200 }, t).key).toBe('quarantine');
    expect(lotState({ status: 'retirado', daysLeft: 200 }, t).key).toBe('retired');
  });

  it('el semáforo usa los días configurados, con el límite incluido', () => {
    expect(lotState({ daysLeft: 30 }, t).key).toBe('critical');
    expect(lotState({ daysLeft: 31 }, t).key).toBe('warning');
    expect(lotState({ daysLeft: 90 }, t).key).toBe('warning');
    expect(lotState({ daysLeft: 91 }, t).key).toBe('ok');
    expect(lotState({ daysLeft: 10 }, { critical: 5, warning: 15 }).key).toBe('warning');
  });

  it('sin vencimiento no entra al semáforo', () => {
    expect(lotState({ daysLeft: null }, t).key).toBe('noExpiry');
  });
});

describe('thresholdsFrom', () => {
  it('lee los días de la configuración y cae a los de siempre', () => {
    expect(thresholdsFrom([])).toEqual({ critical: 30, warning: 90 });
    expect(thresholdsFrom([
      { settingKey: 'inventory.expiry_critical_days', settingValue: '15' },
      { settingKey: 'inventory.expiry_warning_days', settingValue: '60' },
    ])).toEqual({ critical: 15, warning: 60 });
  });

  it('la atención nunca queda por debajo de lo crítico', () => {
    expect(thresholdsFrom([
      { settingKey: 'inventory.expiry_critical_days', settingValue: '45' },
      { settingKey: 'inventory.expiry_warning_days', settingValue: '20' },
    ])).toEqual({ critical: 45, warning: 45 });
  });
});

describe('filterLots y needsAttention', () => {
  const rows = [
    { code: 'A1', productName: 'Vacuna', sku: 'V1', branchId: 1, daysLeft: -2, expired: true, quantity: 3 },
    { code: 'B2', productName: 'Jeringa', sku: 'J1', branchId: 2, daysLeft: 20, expired: false, quantity: 5 },
    { code: 'C3', productName: 'Gasas', sku: 'G1', branchId: 1, daysLeft: 200, expired: false, quantity: 0 },
  ];

  it('filtra por rango, sucursal y texto', () => {
    expect(filterLots(rows, { range: 'expired' }).map((r) => r.code)).toEqual(['A1']);
    expect(filterLots(rows, { range: 30 }).map((r) => r.code)).toEqual(['A1', 'B2']);
    expect(filterLots(rows, { branchId: 1 }).map((r) => r.code)).toEqual(['A1', 'C3']);
    expect(filterLots(rows, { q: 'jer' }).map((r) => r.code)).toEqual(['B2']);
  });

  it('pide atención lo vencido o crítico con existencia', () => {
    expect(rows.map((r) => needsAttention(r, t))).toEqual([true, true, false]);
  });

  it('formatea la fecha corta', () => {
    expect(fechaCorta('2026-12-15')).toBe('15/12/2026');
    expect(fechaCorta(null)).toBe('—');
  });
});


describe('ubicaciones y alertas', () => {
  const locs = [
    { id: 7, branchId: 1, name: 'Consultorio 1', active: true },
    { id: 8, branchId: 1, name: 'Consultorio 2', active: false },
    { id: 9, branchId: 2, name: 'Consultorio A', active: true },
  ];

  it('ofrece la bodega y los consultorios activos de la sucursal', () => {
    expect(locationOptions(locs, 1).map((o) => o.id)).toEqual([BODEGA, '7']);
    expect(locationOptions(locs, 2).map((o) => o.name)).toEqual(['Bodega de la sucursal', 'Consultorio A']);
  });

  it('nombra el lugar de una fila', () => {
    expect(placeLabel({ branchId: 1, branchName: 'Zona 10', locationName: 'Consultorio 1' })).toBe('Zona 10 · Consultorio 1');
    expect(placeLabel({ branchId: 1, branchName: 'Zona 10' })).toBe('Zona 10');
    expect(placeLabel({ branchId: null })).toBe('Todas las sucursales');
  });

  it('sugiere reponer hasta el punto de reorden o el mínimo', () => {
    expect(suggestedRefill({ quantity: 4, minQty: 8, reorderQty: 12 })).toBe(8);
    expect(suggestedRefill({ quantity: 4, minQty: 8 })).toBe(4);
    expect(suggestedRefill({ quantity: 20, minQty: 8, reorderQty: 12 })).toBe(0);
  });

  it('filtra por tipo y sucursal; el mínimo general sale en todas', () => {
    const items = [
      { type: 'expired', branchId: 1 }, { type: 'below_min', branchId: 2 }, { type: 'below_min', branchId: null },
    ];
    expect(filterAlerts(items, { type: 'below_min' })).toHaveLength(2);
    expect(filterAlerts(items, { branchId: 1 })).toHaveLength(2);
  });
});
