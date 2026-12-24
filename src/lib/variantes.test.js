import { describe, expect, it } from 'vitest';
import { atributoMasUsado, coberturaVariantes } from './variantes.js';

const v = (stock, min, active = true) => ({ stock, min, active });
const g = (attrType, ...variants) => ({ attrType, variants });

describe('coberturaVariantes', () => {
  it('sin variantes no hay cobertura (no NaN)', () => {
    expect(coberturaVariantes([])).toBeNull();
    expect(coberturaVariantes([g('color')])).toBeNull();
  });

  it('cuenta las que no están agotadas ni bajo su mínimo', () => {
    expect(coberturaVariantes([g('color', v(10, 5), v(5, 5)), g('peso', v(2, 5), v(0, 0))])).toBe(50);
  });

  it('las inactivas no cuentan', () => {
    expect(coberturaVariantes([g('color', v(10, 5), v(0, 5, false))])).toBe(100);
    expect(coberturaVariantes([g('color', v(10, 5, false))])).toBeNull();
  });
});

describe('atributoMasUsado', () => {
  it('sin grupos no hay ninguno', () => {
    expect(atributoMasUsado([])).toBeNull();
  });

  it('devuelve el que tiene más grupos', () => {
    expect(atributoMasUsado([g('peso'), g('color'), g('color')])).toEqual({ tipo: 'color', grupos: 2 });
  });
});
