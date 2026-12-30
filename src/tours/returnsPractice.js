// La nota de crédito de práctica sale de una venta de ejemplo: una de verdad
// aparecería devuelta en la práctica y no en sus saldos.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { calcularNota } from '../lib/creditNotes.js';
import { hoyISO } from '../lib/fechas.js';
import { IVA, ejemplos, hace, ivaDe, pagina } from './practice.js';

const VENTA = -1;

export function practicaReturns({ session, t, logra }) {
  const n = ejemplos(t);
  const cliente = { clientId: -1, clientName: n.tienda, clientNit: '1234567-8' };
  const venta = {
    saleId: VENTA, docNumber: 'EJ-104', docType: 'FACT', saleDate: hace(180), ...cliente, branchName: n.sucursal,
    credit: false, paymentMethod: 'efectivo', total: 162, taxRate: IVA, credited: 0, remaining: 162, moneyLimit: 162,
    lines: [
      { saleItemId: 1, productId: 1, name: n.cafe, unit: 'Unidad', quantity: 2, returned: 0, available: 2, net: 130 },
      { saleItemId: 2, productId: 4, name: n.arroz, unit: 'Unidad', quantity: 1, returned: 0, available: 1, net: 32 },
    ],
    shifts: [{ id: -1, name: t('tour.sample.register', 'Caja de práctica'), cashier: session.user.name, own: true, expectedCash: 900 }],
  };
  const nota = (mas) => ({
    id: -1, docNumber: 'EJ-NC-1', documentId: -1, clientName: n.comedor, clientNit: '7654321-0', cashier: session.user.name, branchName: n.sucursal,
    returnDate: hoyISO(), status: 'issued', felStatus: 'autorizada', adjustment: 0, ...mas,
  });
  let notas = [nota({
    ticketRef: 'EJ-98', noteType: 'devolucion', reason: t('tour.returns.sampleReason', 'El producto llegó dañado'), refundMethod: 'efectivo',
    total: 28, tax: ivaDe(28), items: [{ id: 1, productName: n.aceite, unit: 'Unidad', quantity: 1, unitPrice: 28, lineTotal: 28 }],
  })];

  const emitir = (body) => {
    const cantidades = Object.fromEntries((body.items ?? []).map((i) => [i.saleItemId, i.quantity]));
    const { items, total, iva } = calcularNota(venta, { tipo: body.noteType, cantidades, monto: body.amount });
    const nueva = nota({
      id: -notas.length - 1, docNumber: `EJ-NC-${notas.length + 1}`, documentId: -notas.length - 1, ...cliente,
      ticketRef: venta.docNumber, noteType: body.noteType, reason: body.reason, refundMethod: body.refundMethod, total, tax: iva,
      items: items.map((i) => {
        const l = venta.lines.find((x) => x.saleItemId === i.saleItemId);
        const unitPrice = l.net / l.quantity;
        return { id: l.saleItemId, productName: l.name, unit: l.unit, quantity: i.quantity, unitPrice, lineTotal: unitPrice * i.quantity };
      }),
    });
    notas = [nueva, ...notas];
    logra('emitida');
    return nueva;
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      if (ruta === '/api/credit-notes') return pagina(notas);
      if (ruta === '/api/credit-notes/sales') return [venta];
      if (ruta === `/api/credit-notes/sales/${VENTA}`) return venta;
    }
    if (method === 'POST' && ruta === '/api/credit-notes') return emitir(body);
    return undefined;
  };
}
