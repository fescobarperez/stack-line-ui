import { describe, expect, it } from 'vitest';
import { aceptaPartidas, admiteSubcuentas, cuentasFueraDelArbol, nuevaSubcuenta, padresPosibles, problemaDelArbol, siguienteCodigo } from './accountTree.js';

const plan = [
  { id: 1, code: '1', level: 1, parentId: null },
  { id: 2, code: '11', level: 2, parentId: 1 },
  { id: 3, code: '1101', level: 3, parentId: 2 },
  { id: 4, code: '110101', level: 4, parentId: 3 },
  { id: 5, code: '110102', level: 4, parentId: 3 },
  { id: 6, code: '1102', level: 3, parentId: 2 },
];

describe('árbol del plan de cuentas', () => {
  it('una cuenta cuelga solo de las del nivel anterior', () => {
    expect(padresPosibles(plan, 4).map((c) => c.code)).toEqual(['1101', '1102']);
    expect(padresPosibles(plan, 2).map((c) => c.code)).toEqual(['1']);
    expect(padresPosibles(plan, 1)).toEqual([]);
    expect(padresPosibles(plan, '')).toEqual([]);
  });

  it('no existe un nivel 2 sin su nivel 1', () => {
    expect(problemaDelArbol(2, null)).toEqual({ tipo: 'sinPadre', nivel: 2, padreNivel: null });
    expect(problemaDelArbol(2, plan[0])).toBeNull();
    expect(problemaDelArbol(1, null)).toBeNull();
    expect(problemaDelArbol(1, plan[0]).tipo).toBe('raizConPadre');
    expect(problemaDelArbol(4, plan[1])).toEqual({ tipo: 'nivelPadre', nivel: 4, padreNivel: 2 });
    expect(problemaDelArbol('', null).tipo).toBe('nivel');
    expect(problemaDelArbol(10, null).tipo).toBe('nivel');
  });

  it('señala las cuentas que hoy están fuera del árbol', () => {
    const conHuerfanas = [
      ...plan,
      { id: 7, code: '21', level: 2, parentId: null },         // nivel 2 sin su nivel 1
      { id: 8, code: '110201', level: 4, parentId: 2 },         // cuelga de un nivel 2
      { id: 9, code: '9', level: 1, parentId: 1 },              // raíz con padre
      { id: 10, code: '410101', level: 4, parentId: 999 },      // padre que ya no existe
    ];
    expect(cuentasFueraDelArbol(conHuerfanas).map((x) => [x.cuenta.code, x.problema.tipo])).toEqual([
      ['21', 'sinPadre'], ['110201', 'nivelPadre'], ['9', 'raizConPadre'], ['410101', 'sinPadre'],
    ]);
    expect(cuentasFueraDelArbol(plan)).toEqual([]);
    expect(cuentasFueraDelArbol(undefined)).toEqual([]);
  });

  it('sugiere el siguiente código siguiendo a las hermanas', () => {
    expect(siguienteCodigo(plan[2], plan)).toBe('110103');
    expect(siguienteCodigo(plan[5], plan)).toBe('110201');    // sin hermanas: dos dígitos
    expect(siguienteCodigo(plan[1], plan)).toBe('1103');
    expect(siguienteCodigo(plan[0], plan)).toBe('12');        // bajo una clase: un dígito
    expect(siguienteCodigo({ id: 20, code: '2', level: 1 }, plan)).toBe('21');
  });

  it('no sugiere nada si la numeración no es numérica', () => {
    expect(siguienteCodigo({ id: 30, code: '1.1', level: 2 }, plan)).toBe('');
    expect(siguienteCodigo(null, plan)).toBe('');
  });

  it('una subcuenta nace con el nivel, el código y el saldo de su padre', () => {
    const conDatos = plan.map((c) => ({ ...c, normalBalance: 'debit', allowsEntries: c.level === 4 }));
    expect(nuevaSubcuenta(conDatos[2], conDatos)).toEqual({
      code: '110103', parentCode: '1101', name: '', level: '4', normalBalance: 'debit', allowsEntries: true,
    });
    // Agrupadora como sus hermanas; sin hermanas, detalle desde el nivel 4.
    expect(nuevaSubcuenta(conDatos[1], conDatos)).toMatchObject({ code: '1103', level: '3', allowsEntries: false });
    expect(nuevaSubcuenta(conDatos[5], conDatos)).toMatchObject({ code: '110201', level: '4', allowsEntries: true });
    expect(nuevaSubcuenta(conDatos[3], conDatos)).toMatchObject({ code: '11010101', level: '5', allowsEntries: true });
    expect(nuevaSubcuenta({ id: 20, code: '2', level: 1, normalBalance: 'credit' }, conDatos))
      .toMatchObject({ code: '21', level: '2', normalBalance: 'credit', allowsEntries: false });
  });

  it('admiten subcuentas todas menos la del último nivel y la que no tiene nivel', () => {
    expect(plan.every(admiteSubcuentas)).toBe(true);
    expect(admiteSubcuentas({ level: 8 })).toBe(true);
    expect(admiteSubcuentas({ level: 9 })).toBe(false);
    expect(admiteSubcuentas({ level: null })).toBe(false);
    expect(admiteSubcuentas({ level: 3, active: false })).toBe(false);
  });

  it('en una partida solo entran las de detalle y habilitadas', () => {
    expect(aceptaPartidas({ allowsEntries: true, active: true })).toBe(true);
    expect(aceptaPartidas({ allowsEntries: true })).toBe(true);
    expect(aceptaPartidas({ allowsEntries: true, active: false })).toBe(false);
    expect(aceptaPartidas({ allowsEntries: false, active: true })).toBe(false);
  });
});
