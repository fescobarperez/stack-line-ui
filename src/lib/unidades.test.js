import { describe, expect, it } from 'vitest';
import { nombreDeUnidad, unidadesDeCompra, unidadesDeProducto } from './unidades.js';

const t = (_, texto) => texto;
const ids = (l) => l.map((u) => u.id);
const CATALOGO = [
  { code: 'KG', name: 'Kilogramo', symbol: 'kg' }, { code: 'QQ', name: 'Quintal', symbol: 'qq' }, { code: 'VJ', name: 'Vieja', symbol: 'v', active: false },
  { code: 'CUB5', name: 'Cubeta de cinco galones', symbol: 'cub' },
];

describe('unidades de un producto', () => {
  it('ofrece las del catálogo y las de siempre, sin repetir ni las inactivas', () => {
    const u = ids(unidadesDeProducto(CATALOGO, 'Unidad', t));
    expect(u).toEqual(expect.arrayContaining(['Quintal', 'Kilogramo', 'Unidad', 'm²']));
    expect(u).not.toContain('Vieja');
    expect(u).not.toContain('Kg');   // es el Kilogramo del catálogo
    expect(new Set(u.map((x) => x.toLowerCase())).size).toBe(u.length);
  });
  it('un nombre que no cabe en el producto se guarda con su código', () => {
    expect(unidadesDeProducto(CATALOGO, 'Unidad', t).find((u) => u.name === 'Cubeta de cinco galones').id).toBe('CUB5');
    expect(ids(unidadesDeCompra(CATALOGO, { unit: 'Unidad' }, t))).toContain('Cubeta de cinco galones');
  });
  it('la que ya tiene el producto no se pierde ni cambia de mayúsculas', () => {
    expect(ids(unidadesDeProducto([], 'unidad', t)).filter((u) => /^unidad$/i.test(u))).toEqual(['unidad']);
    expect(ids(unidadesDeCompra([], { unit: 'Unidad', purchaseUnit: 'Fardo' }, t))).toContain('Fardo');
  });
  it('la unidad se nombra igual en la lista y fuera de ella', () => {
    const ingles = (clave, texto) => (clave === 'uom.box' ? 'Box' : texto);
    expect(unidadesDeCompra([], { unit: 'Unidad' }, ingles).find((u) => u.id === 'Caja').name).toBe('Box');
    expect(nombreDeUnidad('Caja', ingles)).toBe('Box');
    expect(nombreDeUnidad('Fardo', ingles)).toBe('Fardo');
  });

  it('no se compra en la misma unidad en que se guarda', () => {
    expect(ids(unidadesDeCompra([], { unit: 'caja' }, t))).not.toContain('Caja');
  });
});
