import { describe, expect, it } from 'vitest';
import { alternarMonto, cambiarCaso, formDesde, requestDesde } from './journalTemplateForm.js';

const VENTA = { code: 'pos.venta.contado', amounts: [{ key: 'total' }, { key: 'base' }, { key: 'iva' }], documentAccount: null };
const COBRO = { code: 'cxc.cobro', amounts: [{ key: 'monto' }], documentAccount: 'Caja o banco' };

describe('formulario de plantilla de partida', () => {
  it('una plantilla nueva arranca con el primer caso y una línea a cada lado', () => {
    const f = formDesde(null, [VENTA, COBRO]);
    expect(f.useCase).toBe('pos.venta.contado');
    expect(f.lines.map((l) => l.side)).toEqual(['debit', 'credit']);
    expect(f.active).toBe(true);
  });

  it('carga la plantilla que se edita', () => {
    const f = formDesde({
      useCase: 'cxc.cobro', name: 'Cobro', description: null, active: false,
      lines: [{ side: 'debit', accountId: 7, usesDocumentAccount: true, amounts: ['monto'], description: null, useCostCenter: false }],
    });
    expect(f).toMatchObject({ name: 'Cobro', description: '', active: false });
    expect(f.lines[0]).toMatchObject({ accountId: 7, usesDocumentAccount: true, description: '', useCostCenter: false });
  });

  it('arma el cuerpo para la API: ids numéricos y textos vacíos en null', () => {
    const body = requestDesde({
      useCase: 'pos.venta.contado', name: '  Venta  ', description: ' ', active: true,
      lines: [{ side: 'debit', accountId: '12', usesDocumentAccount: false, amounts: ['total'], description: ' {ref} ', useCostCenter: true },
        { side: 'credit', accountId: '', usesDocumentAccount: false, amounts: [], description: '', useCostCenter: true }],
    });
    expect(body.name).toBe('Venta');
    expect(body.description).toBeNull();
    expect(body.lines[0]).toMatchObject({ accountId: 12, description: '{ref}' });
    expect(body.lines[1]).toMatchObject({ accountId: null, description: null });
  });

  it('al cambiar de caso quita los montos y la cuenta del documento que ya no aplican', () => {
    const f = { ...formDesde(null, [COBRO]), lines: [{ side: 'debit', accountId: 1, usesDocumentAccount: true, amounts: ['monto'], description: '', useCostCenter: true }] };
    const g = cambiarCaso(f, VENTA);
    expect(g.useCase).toBe('pos.venta.contado');
    expect(g.lines[0].amounts).toEqual([]);
    expect(g.lines[0].usesDocumentAccount).toBe(false);
    expect(g.lines[0].accountId).toBe(1);
  });

  it('los montos de una línea se marcan y quedan en el orden del caso', () => {
    let l = { amounts: [] };
    l = alternarMonto(l, 'iva', VENTA);
    l = alternarMonto(l, 'base', VENTA);
    expect(l.amounts).toEqual(['base', 'iva']);
    expect(alternarMonto(l, 'base', VENTA).amounts).toEqual(['iva']);
  });
});
