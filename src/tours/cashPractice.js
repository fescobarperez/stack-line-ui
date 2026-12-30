// Un turno de práctica completo, en una caja que no existe: ni ocupa una de
// verdad ni deja un corte. Al abrirlo ya lleva ventas, para tener qué contar.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { fechaISO, hoyISO } from '../lib/fechas.js';
import { centavos, ejemplos, hace } from './practice.js';

const TURNO = -1;
/** Lo vendido en el turno de práctica: [cuántos minutos hace, cómo pagaron, total]. */
const VENTAS = [[12, 'efectivo', 162], [35, 'tarjeta', 258], [70, 'efectivo', 97], [110, 'efectivo', 66], [150, 'tarjeta', 192]];
const suma = (metodo) => VENTAS.reduce((s, [, m, v]) => s + (!metodo || m === metodo ? v : 0), 0);

export function practicaCash({ session, t, logra }) {
  const n = ejemplos(t);
  const caja = { cashPointId: -1, cashPointCode: 'C1', cashPointName: t('tour.sample.registerName', 'Práctica'), branchId: -1, branchName: n.sucursal };
  const ayer = new Date(Date.now() - 86400000);
  let turnos = [{
    id: -2, ...caja, userId: session.user.id, userName: session.user.name, businessDate: fechaISO(ayer),
    openedAt: hace(1440 + 540), closedAt: hace(1440), openingAmount: 500, closingAmount: 1635,
    salesTotal: 1890, salesCash: 1140, salesCard: 750, refunds: 0, difference: -5, status: 'closed',
  }];
  const abierto = () => turnos.find((x) => x.id === TURNO && x.status === 'open');
  const esperado = (x) => centavos(Number(x.openingAmount) + x.salesCash - x.refunds);

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      if (ruta === '/api/cash-registers') return turnos;
      if (ruta === '/api/cash-registers/pending') return [];
      if (ruta === '/api/cash-points') {
        return [{ id: caja.cashPointId, code: caja.cashPointCode, name: caja.cashPointName, branchName: caja.branchName, status: 'active', openSessionId: abierto()?.id ?? null }];
      }
      if (ruta === `/api/cash-registers/${TURNO}/detail` && abierto()) {
        return {
          register: abierto(), ticketCount: VENTAS.length, otherTotal: 0, expectedCash: esperado(abierto()), averageTicket: centavos(suma() / VENTAS.length),
          lastSales: VENTAS.map(([minutos, paymentMethod, total], i) => (
            { id: -1 - i, docNumber: `EJ-${105 - i}`, createdAt: hace(minutos), paymentMethod, total, status: 'paid' })),
        };
      }
    }
    if (method === 'POST' && ruta === '/api/cash-registers/open') {
      if (abierto()) return abierto();   // dos toques seguidos no abren dos
      turnos = [{
        id: TURNO, ...caja, userId: session.user.id, userName: session.user.name, businessDate: hoyISO(),
        openedAt: hace(240), closedAt: null, openingAmount: body.openingAmount, closingAmount: null,
        salesTotal: suma(), salesCash: suma('efectivo'), salesCard: suma('tarjeta'), refunds: 0, difference: null, status: 'open',
      }, ...turnos];
      logra('abierto');
      return turnos[0];
    }
    if (method === 'PUT' && ruta === `/api/cash-registers/${TURNO}/close` && abierto()) {
      const uno = abierto();
      const cerrado = { ...uno, status: 'closed', closedAt: new Date().toISOString(), closingAmount: body.closingAmount, cashCount: body.cashCount ?? null, difference: centavos(body.closingAmount - esperado(uno)) };
      turnos = turnos.map((x) => (x === uno ? cerrado : x));
      logra('cerrado');
      return cerrado;
    }
    return undefined;
  };
}
