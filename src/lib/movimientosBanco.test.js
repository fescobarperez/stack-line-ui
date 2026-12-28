import { describe, expect, it } from 'vitest';
import { enMoneda, opcionesMovimiento, pideTraslado, saldoAl, tipoMovimiento } from './movimientosBanco.js';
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

describe('pasar dinero entre cuentas', () => {
  const cuenta = (currency, glAccountId = null) => ({ currency, glAccountId });

  it('pregunta cuánto llegó si cambia la moneda, y cuánto vale en quetzales solo si hace falta para la partida', () => {
    expect(pideTraslado(cuenta('GTQ', 1), cuenta('GTQ', 2))).toEqual({ recibe: false, equivale: false });
    expect(pideTraslado(cuenta('GTQ'), cuenta('USD'))).toEqual({ recibe: true, equivale: false });
    expect(pideTraslado(cuenta('USD', 1), cuenta('USD', 2))).toEqual({ recibe: false, equivale: true });
    expect(pideTraslado(cuenta('USD', 1), cuenta('USD', 1))).toEqual({ recibe: false, equivale: false });
    expect(pideTraslado(cuenta('USD'), undefined)).toEqual({ recibe: false, equivale: false });
  });

  it('cada monto lleva el símbolo de su moneda', () => {
    expect([enMoneda(1200, 'GTQ'), enMoneda(-35.5, 'USD'), enMoneda(1, 'EUR'), enMoneda(null, undefined)])
      .toEqual(['Q 1,200.00', '$ -35.50', 'EUR 1.00', 'Q 0.00']);
  });
});

it('el saldo de un día no cuenta lo que se registró después', () => {
  const movimientos = [{ movementDate: '2026-12-28', amount: 0.1 }, { movementDate: '2026-12-20', amount: -50 }, { movementDate: '2026-12-29', amount: '0.2' }];
  expect(saldoAl(100.3, movimientos, '2026-12-27')).toBe(100);
  expect(saldoAl(100.3, movimientos, '2026-12-28')).toBe(100.1);
  expect(saldoAl(100.3, movimientos, '2026-12-19')).toBe(150);
});
