// Las cuentas de banco de ejemplo que comparten Bancos y Conciliación. El saldo
// en libros de una cuenta es el inicial más sus movimientos, como en el ERP.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { ApiError } from '../api/client.js';
import { hoyISO } from '../lib/fechas.js';
import { CLASES_MOVIMIENTO, enOtraMoneda, tipoMovimiento } from '../lib/movimientosBanco.js';
import { haceDias } from './carteraPractice.js';
import { centavos, ejemplos } from './practice.js';

export function bancosDeEjemplo(t) {
  const n = ejemplos(t);
  const banco = t('tour.cxc.sampleBank', 'Banco de práctica');
  const abiertas = haceDias(400);
  const cuentas = [
    ['EJ-0101', t('tour.banks.sampleMain', 'Cuenta principal'), 'monetaria', 'GTQ', 25000],
    ['EJ-0102', t('tour.banks.samplePayroll', 'Cuenta de planilla'), 'ahorro', 'GTQ', 8000],
    ['EJ-0103', t('tour.banks.sampleDollars', 'Cuenta en dólares'), 'monetaria', 'USD', 1500],
  ].map(([accountNumber, alias, accountType, currency, balance], i) => ({
    id: -1 - i, accountCode: accountNumber, accountNumber, bankName: banco, alias, accountType, currency, balance, bookBalance: balance,
    status: 'active', openedDate: abiertas, lastMovementDate: null, glAccountId: null,
    receivesCard: i === 0, receivesTransfer: i === 0,
    lastStatementDate: null, lastStatementBalance: null, lastDifference: null,
  }));
  /** Los más recientes primero. */
  let movimientos = [];

  const mover = (bankAccountId, { amount, movementType, description, reference = null, movementDate }) => {
    const cuenta = cuentas.find((c) => c.id === bankAccountId);
    cuenta.balance = centavos(cuenta.balance + amount);
    cuenta.bookBalance = cuenta.balance;
    const dia = movementDate || hoyISO();
    if (!(cuenta.lastMovementDate > dia)) cuenta.lastMovementDate = dia;
    const m = { id: -1 - movimientos.length, bankAccountId, movementDate: dia, description, reference, movementType, amount, reconciled: false };
    movimientos = [m, ...movimientos];
    return m;
  };
  /** [hace cuántos días, cuenta, monto, tipo, descripción, referencia] */
  [
    [24, -1, 11200, 'deposito', t('tour.banks.sampleCollection', 'Cobro a {{name}}', { name: n.comedor }), 'EJ-REC-7'],
    [18, -1, -3920, 'retiro', t('tour.banks.samplePayment', 'Pago a {{name}}', { name: n.proveedor }), 'EJ-F-990'],
    [15, -1, -6000, 'transferencia', t('tour.banks.samplePayrollTransfer', 'Para la planilla'), 'EJ-TRF-1'],
    [15, -2, 6000, 'transferencia', t('tour.banks.samplePayrollTransfer', 'Para la planilla'), 'EJ-TRF-1'],
    [9, -3, 350, 'deposito', t('tour.banks.sampleCollection', 'Cobro a {{name}}', { name: n.tienda }), 'EJ-REC-8'],
    [6, -1, 4480, 'deposito', t('tour.banks.sampleCollection', 'Cobro a {{name}}', { name: n.tienda }), 'EJ-REC-9'],
    [2, -1, -1792, 'retiro', t('tour.banks.samplePayment', 'Pago a {{name}}', { name: n.proveedor2 }), 'EJ-F-877'],
  ].forEach(([dias, cuenta, amount, movementType, description, reference]) => mover(cuenta, { amount, movementType, description, reference, movementDate: haceDias(dias) }));

  let anotado = null;   // lo último que se anotó a mano, y lo que se mandó
  /** Una comisión, un interés u otro movimiento del banco. */
  const anotar = (id, body) => {
    const pedido = JSON.stringify([id, body]);
    if (anotado?.pedido === pedido) return anotado.hecho;   // dos toques seguidos no lo anotan dos veces
    const clase = CLASES_MOVIMIENTO[body.kind];
    const cuenta = cuentas.find((c) => c.id === Number(id));
    if (!clase || !(body.amount > 0) || (clase.pideContra && !body.contraAccountId) || (enOtraMoneda(cuenta.currency) && !(body.baseAmount > 0))) {
      throw new ApiError(409, t('tour.banks.cannotNote', 'Revisa el monto y la cuenta de ese movimiento.'));
    }
    const hecho = mover(cuenta.id, { amount: clase.entra ? body.amount : -body.amount, movementType: body.kind, reference: body.reference,
      description: body.description || tipoMovimiento(body.kind, t).label, movementDate: body.movementDate });
    anotado = { pedido, hecho };
    return hecho;
  };

  return {
    cuentas, mover, anotar,
    cuenta: (id) => cuentas.find((c) => c.id === Number(id)),
    /** Como los da el ERP: el más reciente primero, con el saldo que iba quedando. */
    movimientos: (id) => {
      let saldo = cuentas.find((c) => c.id === Number(id)).balance;
      return movimientos.filter((m) => m.bankAccountId === Number(id)).sort((a, b) => b.movementDate.localeCompare(a.movementDate)).map((m) => {
        const fila = { ...m, runningBalance: saldo };
        saldo = centavos(saldo - m.amount);
        return fila;
      });
    },
    /** Todo lo de la cuenta hasta ese día queda conciliado. */
    marcar: (id, hasta) => { movimientos = movimientos.map((m) => (m.bankAccountId === Number(id) && m.movementDate <= hasta ? { ...m, reconciled: true } : m)); },
  };
}
