// Bancos se practica con cuentas de ejemplo: se abre una y se pasa dinero entre
// dos sin tocar los saldos de la empresa.
import { ApiError } from '../api/client.js';
import { hoyISO } from '../lib/fechas.js';
import { pideTraslado } from '../lib/movimientosBanco.js';
import { bancosDeEjemplo } from './bancosPractice.js';
import { planDeEjemplo } from './contaPractice.js';

export function practicaBanks({ t, logra }) {
  const bancos = bancosDeEjemplo(t);
  const plan = planDeEjemplo(t);
  let ultimo = null;   // el último traslado, y lo que se mandó
  let hechos = 1;      // la de la planilla ya está

  /** La tarjeta y las transferencias de las ventas entran a una sola cuenta cada una. */
  const soloUna = (cuenta, datos) => ['receivesCard', 'receivesTransfer'].forEach((k) => {
    if (datos[k]) bancos.cuentas.forEach((c) => { if (c !== cuenta) c[k] = false; });
  });

  const trasladar = (body) => {
    const [de, a] = [bancos.cuenta(body.fromAccountId), bancos.cuenta(body.toAccountId)];
    if (!de || !a) return undefined;
    const pedido = JSON.stringify(body);
    if (ultimo?.pedido !== pedido) {   // dos toques seguidos no lo registran dos veces
      const falta = pideTraslado(de, a);
      const noVale = de === a || !(body.amount > 0) || (falta.recibe && !(body.receivedAmount > 0)) || (falta.equivale && !(body.baseAmount > 0));
      if (noVale || (de.balance < body.amount && !body.allowNegative)) throw new ApiError(409, t('tour.banks.cannotMove', 'Revisa las cuentas y los montos de la transferencia.'));
      hechos += 1;
      const reference = `EJ-TRF-${hechos}`;
      const parte = (cuenta, amount) => bancos.mover(cuenta.id, { amount, movementType: 'transferencia', description: body.description, reference, movementDate: body.transferDate });
      ultimo = { pedido, hecho: { reference, transferDate: body.transferDate || hoyISO(), journalEntryId: null, movements: [parte(de, -body.amount), parte(a, body.receivedAmount ?? body.amount)] } };
    }
    logra('trasladada');
    return ultimo.hecho;
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    const [, id, que = ''] = ruta.match(/^\/api\/bank-accounts\/(-\d+)(?:\/(movements))?$/) ?? [];
    const cuenta = id && bancos.cuenta(id);
    if (method === 'GET') {
      if (ruta === '/api/bank-accounts') return bancos.cuentas.map((c) => ({ ...c }));
      if (ruta === '/api/accounts') return plan;
      return cuenta && que ? bancos.movimientos(id) : undefined;
    }
    if (method === 'PUT' && cuenta && !que) {
      const { balance: _, ...datos } = body;   // el saldo lo llevan sus movimientos
      soloUna(cuenta, datos);
      return { ...Object.assign(cuenta, datos) };
    }
    if (method !== 'POST') return undefined;
    if (cuenta && que) return bancos.anotar(id, body);
    if (ruta === '/api/bank-accounts/transfers') return trasladar(body);
    if (ruta !== '/api/bank-accounts') return undefined;
    let nueva = bancos.cuentas.find((c) => c.accountCode === body.accountCode);
    if (!nueva) {
      const { postOpening: _, openingDate: _dia, openingBaseAmount: _vale, ...datos } = body;   // solo son para su partida
      const balance = Number(body.balance) || 0;
      nueva = { ...datos, id: -1 - bancos.cuentas.length, balance, bookBalance: balance, lastMovementDate: null, lastStatementDate: null, lastStatementBalance: null, lastDifference: null };
      soloUna(nueva, nueva);
      bancos.cuentas.push(nueva);
    }
    logra('cuentaCreada');
    return { ...nueva };
  };
}
