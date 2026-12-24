import { describe, expect, it } from 'vitest';
import { cuentasPara } from './presupuestos.js';

const c = (code, normalBalance) => ({ code, normalBalance });
const PLAN = [c('110101', 'debit'), c('2101', 'credit'), c('3', 'credit'), c('4101', 'credit'), c('5101', 'debit'), c('6', 'debit'), c('7', 'credit')];

describe('cuentas para presupuestar', () => {
  it('ofrece las de resultados según sea ingreso o gasto', () => {
    expect(cuentasPara(PLAN, true).map((x) => x.code)).toEqual(['4101', '7']);
    expect(cuentasPara(PLAN, false).map((x) => x.code)).toEqual(['5101', '6']);
  });

  it('si el plan usa otra numeración las ofrece todas', () => {
    const otro = [c('A1', 'credit'), c('100', 'debit')];
    expect(cuentasPara(otro, false)).toEqual(otro);
  });
});
