import { describe, expect, it } from 'vitest';
import { parseDays, parseTypes, permissionOptions, toggleDay, toggleType } from './inventoryAlerts.js';

describe('avisos de inventario por WhatsApp', () => {
  it('días: por defecto lunes a sábado y sin repetir', () => {
    expect(parseDays('')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parseDays('5, 1,1,9')).toEqual([1, 5]);
  });
  it('marcar y quitar días sin dejar la lista vacía', () => {
    expect(toggleDay('1,2', 7)).toBe('1,2,7');
    expect(toggleDay('1,2', 2)).toBe('1');
    expect(toggleDay('3', 3)).toBe('3');
  });
  it('tipos: los válidos en su orden, sin vaciar', () => {
    expect(parseTypes('reorder,xx,expired')).toEqual(['reorder', 'expired']);
    expect(toggleType('expired', 'below_min')).toBe('expired,below_min');
    expect(toggleType('below_min,expired', 'attention')).toBe('expired,attention,below_min');
    expect(toggleType('expired', 'expired')).toBe('expired');
  });
  it('el permiso es ver el módulo', () => {
    expect(permissionOptions([{ id: 'inventory', label: 'Inventario' }])).toEqual([{ id: 'inventory|ver', name: 'Inventario' }]);
  });
});
