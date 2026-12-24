import { describe, expect, it } from 'vitest';
import { categoriasEnArbol } from './categorias.js';

describe('categoriasEnArbol', () => {
  it('pone cada subcategoría bajo la suya, con su ruta', () => {
    const r = categoriasEnArbol([
      { id: 4, parentId: 3, name: 'Cocinas' }, { id: 1, parentId: null, name: 'Muros' },
      { id: 3, name: 'Hogar' }, { id: 5, parentId: 3, name: 'Closets' },
    ]);
    expect(r.map((c) => c.ruta)).toEqual(['Hogar', 'Hogar › Closets', 'Hogar › Cocinas', 'Muros']);
    expect(r[1]).toEqual({ id: 5, name: 'Closets', ruta: 'Hogar › Closets' });
  });

  it('no pierde la que apunta a una categoría que ya no existe', () => {
    expect(categoriasEnArbol([{ id: 9, parentId: 77, name: 'Suelta' }])).toHaveLength(1);
  });
});
