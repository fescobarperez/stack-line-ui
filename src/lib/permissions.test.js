import { describe, expect, it } from 'vitest';
import {
  PERM_IDS, PERM_SECTIONS, aplicarPreset, catalogToSections, diferenciasConMenu, idsOf,
  initPerms, matrixToPerms, normalizarMatriz, permsToMatrix, PRESETS,
} from './permissions.js';

// Lo que devuelve GET /api/auth/permission-catalog (PermissionCatalog.SECTIONS).
const catalogo = {
  actions: ['ver', 'crear', 'editar', 'eliminar'],
  sections: [
    { code: 'operacion', label: 'Operación', items: [
      { key: 'dashboard', label: 'Dashboard', exempt: true },
      { key: 'pos', label: 'Punto de venta', exempt: false },
      { key: 'billing', label: 'Facturación' },
    ] },
    { code: 'nueva', label: 'Nueva', items: [{ key: 'kiosko', label: 'Kiosko' }] },
    { code: 'vacia', label: 'Vacía', items: [] },
  ],
};

describe('catálogo de permisos del ERP', () => {
  it('se lee en la forma de PERM_SECTIONS, sin secciones vacías', () => {
    const secciones = catalogToSections(catalogo);
    expect(secciones).toEqual([
      { section: 'Operación', code: 'operacion', items: [
        { id: 'dashboard', label: 'Dashboard', exento: true },
        { id: 'pos', label: 'Punto de venta' },
        { id: 'billing', label: 'Facturación' },
      ] },
      { section: 'Nueva', code: 'nueva', items: [{ id: 'kiosko', label: 'Kiosko' }] },
    ]);
    expect(idsOf(secciones)).toEqual(['pos', 'billing', 'kiosko']);
  });

  it('sin nada usable devuelve null para quedarse con la lista local', () => {
    expect(catalogToSections(null)).toBeNull();
    expect(catalogToSections({ sections: [] })).toBeNull();
    expect(catalogToSections({ sections: [{ code: 'x', items: [{ label: 'sin clave' }] }] })).toBeNull();
  });

  it('avisa qué claves no coinciden con el menú', () => {
    const { soloErp, soloMenu } = diferenciasConMenu(catalogToSections(catalogo));
    expect(soloErp).toEqual(['kiosko']);
    expect(soloMenu).toContain('inventory');
    expect(soloMenu).not.toContain('pos');
    expect(diferenciasConMenu(PERM_SECTIONS)).toEqual({ soloErp: [], soloMenu: [] });
  });
});

describe('matriz con los ids del catálogo', () => {
  const ids = ['pos', 'billing', 'kiosko'];

  it('una clave que solo trae el ERP se lee y se guarda', () => {
    const m = permsToMatrix(['kiosko|ver', 'kiosko|crear', 'pos|ver'], ids);
    expect(Object.keys(m)).toEqual(ids);
    expect(m.kiosko).toEqual({ ver: true, crear: true, editar: false, eliminar: false });
    expect(matrixToPerms(normalizarMatriz(m, ids), ids)).toEqual(['pos|ver', 'kiosko|ver', 'kiosko|crear']);
  });

  it('el comodín marca todo el catálogo y todo marcado vuelve a ser comodín', () => {
    const m = permsToMatrix(['*'], ids);
    expect(ids.every((id) => m[id].eliminar)).toBe(true);
    expect(matrixToPerms(m, ids)).toEqual(['*']);
  });

  it('los formatos viejos se siguen expandiendo', () => {
    const m = permsToMatrix(['Facturación|ver', 'pos'], ids);
    expect(m.billing.ver).toBe(true);
    expect(m.pos).toEqual({ ver: true, crear: true, editar: false, eliminar: false });
  });

  it('los preajustes solo marcan lo que existe en el catálogo', () => {
    const cajero = aplicarPreset(PRESETS.find((p) => p.id === 'cajero'), ids);
    expect(Object.keys(cajero)).toEqual(ids);
    expect(cajero.pos.eliminar).toBe(true);
    expect(cajero.billing).toEqual({ ver: true, crear: false, editar: false, eliminar: false });
  });

  it('sin ids siguen usando los del menú', () => {
    expect(Object.keys(initPerms())).toEqual(PERM_IDS);
  });
});
