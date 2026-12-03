import { describe, it, expect } from 'vitest';
import { notificationModule, visibleNotifications } from './notifications.js';

describe('notificationModule', () => {
  it('toma el módulo de la ruta, sin parámetros ni barra inicial', () => {
    expect(notificationModule('inventory?tab=alertas')).toBe('inventory');
    expect(notificationModule('/cxc')).toBe('cxc');
    expect(notificationModule('purchases/12')).toBe('purchases');
  });
  it('sin ruta no hay módulo', () => {
    expect(notificationModule('')).toBeNull();
    expect(notificationModule(null)).toBeNull();
    expect(notificationModule(undefined)).toBeNull();
  });
});

describe('visibleNotifications', () => {
  const avisos = [
    { id: 'inv-expired', route: 'inventory?tab=alertas' },
    { id: 'cxc-1', route: 'cxc' },
    { id: 'po-1', route: 'purchases' },
    { id: 'suelto' },
  ];

  it('deja solo los avisos de pantallas que el usuario puede abrir', () => {
    const cajero = (id) => id === 'cxc';
    expect(visibleNotifications(avisos, cajero).map((n) => n.id)).toEqual(['cxc-1', 'suelto']);
  });
  it('con todos los permisos no quita nada', () => {
    expect(visibleNotifications(avisos, () => true)).toHaveLength(4);
  });
  it('sin regla no filtra, y una respuesta rara da lista vacía', () => {
    expect(visibleNotifications(avisos)).toHaveLength(4);
    expect(visibleNotifications(null, () => true)).toEqual([]);
  });
});
