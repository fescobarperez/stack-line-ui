import { describe, expect, it } from 'vitest';
import { opcionesMovimiento, tipoMovimiento } from './movimientosBanco.js';
import es from '../i18n/locales/es/translation.json';
import en from '../i18n/locales/en/translation.json';

const traduce = (idioma) => (clave) => clave.split('.').reduce((o, p) => o?.[p], idioma);

describe('tipoMovimiento', () => {
  it('traduce lo que registra el ERP y se puede filtrar por ello', () => {
    // BankMovement.DEPOSITO y RETIRO: el cobro a un cliente y el pago a un proveedor.
    expect(tipoMovimiento('deposito', traduce(es))).toEqual({ tone: 'success', label: 'Depósito' });
    expect(tipoMovimiento('retiro', traduce(es))).toEqual({ tone: 'danger', label: 'Retiro' });
    const filtros = opcionesMovimiento(traduce(es)).map((o) => o.id);
    expect(filtros).toEqual(expect.arrayContaining(['deposito', 'retiro', 'transferencia']));
  });

  it('todos tienen texto en los dos idiomas', () => {
    for (const t of [traduce(es), traduce(en)]) {
      for (const { id, name } of opcionesMovimiento(t)) expect(name, id).toBeTruthy();
    }
  });

  it('un tipo nuevo se muestra legible y sin tipo no rompe', () => {
    expect(tipoMovimiento('nota_debito', traduce(es))).toEqual({ tone: '', label: 'Nota debito' });
    expect(tipoMovimiento(null, traduce(es))).toEqual({ tone: '', label: '—' });
  });
});
