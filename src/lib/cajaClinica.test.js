import { describe, it, expect } from 'vitest';
import {
  addPayment, amountDue, billToKey, blockers, cashDue, change, creditApplicable, creditApplied, creditAvailable, effectivePayments,
  grandTotal, initialForm, lineTotals, payload, paymentsDiff, sameFamily,
} from './cajaClinica.js';

const cita = (over = {}) => ({
  appointmentId: 1, patientName: 'Ana', typeName: 'Consulta', price: 250, packages: [], suppliesReady: true,
  suppliesTotal: 30, ...over,
});
const cuenta = (over = {}) => ({
  appointments: [cita()], billTo: { clientId: 9, kind: 'responsable' }, cashRegisterOpen: true, ...over,
});

describe('initialForm', () => {
  it('elige el paquete sugerido y factura a quien sugiere la cuenta', () => {
    const f = initialForm(cuenta({ appointments: [cita({ packages: [{ id: 7 }, { id: 8 }] })] }));
    expect(f.lines[1].packageId).toBe('7');
    expect(f.billTo).toBe('9');
  });
  it('consumidor final se guarda como «cf»', () => {
    expect(billToKey({ clientId: null, kind: 'cf' })).toBe('cf');
  });
});

describe('lineTotals / grandTotal', () => {
  it('consulta al precio de lista más insumos y extras', () => {
    const t = lineTotals(cita(), { extras: [{ quantity: '2', unitPrice: '15' }] });
    expect(t).toEqual({ price: 250, service: 250, supplies: 30, extras: 30, total: 310 });
  });
  it('con paquete la consulta no se cobra, los insumos sí', () => {
    expect(lineTotals(cita(), { packageId: '7' }).total).toBe(30);
  });
  it('precio cambiado y descuento', () => {
    expect(lineTotals(cita(), { price: '200', discount: '20' }).service).toBe(180);
  });
  it('suma las citas', () => {
    const c = cuenta({ appointments: [cita(), cita({ appointmentId: 2, suppliesTotal: 0 })] });
    expect(grandTotal(c, initialForm(c))).toBe(530);
  });
});

describe('blockers', () => {
  it('insumos sin cerrar, consulta sin precio y turno cerrado', () => {
    const c = cuenta({ cashRegisterOpen: false, appointments: [cita({ suppliesReady: false, price: null })] });
    expect(blockers(c, initialForm(c)).map((b) => b.key)).toEqual(['suppliesPending', 'noPrice', 'cashClosed']);
  });
  it('sin nada que cobrar no exige turno', () => {
    const c = cuenta({ cashRegisterOpen: false, appointments: [cita({ suppliesTotal: 0, packages: [{ id: 7 }] })] });
    expect(blockers(c, initialForm(c))).toEqual([]);
  });
  it('otro cliente sin elegir', () => {
    const c = cuenta();
    expect(blockers(c, { ...initialForm(c), billTo: 'otro' }).map((b) => b.key)).toEqual(['chooseClient']);
  });
});

describe('payload', () => {
  it('manda el precio solo si se cambió y los extras con su precio solo si se editó', () => {
    const c = cuenta();
    const f = initialForm(c);
    f.lines[1].extras = [{ productId: 5, quantity: '1', unitPrice: '15' }, { productId: 6, quantity: '2', unitPrice: '9', priceEdited: true }];
    const p = payload(c, f);
    expect(p.appointments[0]).toEqual({
      appointmentId: 1, price: null, discount: null, patientPackageId: null,
      extras: [{ productId: 5, quantity: 1, unitPrice: null }, { productId: 6, quantity: 2, unitPrice: 9 }],
    });
    expect(p.billToClientId).toBe(9);
    expect(p.finalConsumer).toBe(false);
    expect(p.payments).toEqual([{ method: 'efectivo', amount: 313, reference: null }]); // 250 + 30 + 15 + 2 × 9
  });
  it('consumidor final y otro cliente', () => {
    const c = cuenta();
    expect(payload(c, { ...initialForm(c), billTo: 'cf' })).toMatchObject({ billToClientId: null, finalConsumer: true });
    expect(payload(c, { ...initialForm(c), billTo: 'otro', other: { id: 44 } })).toMatchObject({ billToClientId: 44, finalConsumer: false });
  });
});

describe('change', () => {
  it('vuelto solo si alcanza', () => {
    expect(change(185, '200')).toBe(15);
    expect(change(185, '100')).toBeNull();
    expect(change(185, '')).toBeNull();
  });
});

describe('sameFamily', () => {
  it('sugiere las del mismo paciente o del mismo responsable', () => {
    const q = [
      { appointmentId: 1, patientId: 10, payerClientId: 99 },
      { appointmentId: 2, patientId: 11, payerClientId: 99 },
      { appointmentId: 3, patientId: 10, payerClientId: null },
      { appointmentId: 4, patientId: 12, payerClientId: null },
    ];
    expect(sameFamily(q, [1])).toEqual([2, 3]);
    expect(sameFamily(q, [4])).toEqual([]);
  });
});

describe('pago dividido', () => {
  const c = cuenta();
  const total = 280; // 250 + 30

  it('una sola forma paga el total', () => {
    const f = initialForm(c);
    expect(effectivePayments(f, total)).toEqual([{ method: 'efectivo', amount: 280, reference: '' }]);
    expect(paymentsDiff(f, total)).toBe(0);
    expect(cashDue(f, total)).toBe(280);
  });
  it('al dividir, la primera conserva el total y la nueva arranca vacía', () => {
    const f = addPayment(initialForm(c), total);
    expect(f.payments.map((p) => p.amount)).toEqual(['280', '']);
    expect(f.payments[1].method).toBe('tarjeta');
  });
  it('100 en efectivo y 180 con tarjeta cuadran; el vuelto es sobre el efectivo', () => {
    const f = { ...initialForm(c), payments: [{ method: 'efectivo', amount: '100' }, { method: 'tarjeta', amount: '180', reference: ' 4455 ' }] };
    expect(blockers(c, f)).toEqual([]);
    expect(cashDue(f, total)).toBe(100);
    expect(change(cashDue(f, total), '200')).toBe(100);
    expect(payload(c, f).payments).toEqual([
      { method: 'efectivo', amount: 100, reference: null }, { method: 'tarjeta', amount: 180, reference: '4455' }]);
  });
  it('si no cuadra, dice cuánto falta o sobra', () => {
    const corto = { ...initialForm(c), payments: [{ method: 'efectivo', amount: '100' }, { method: 'tarjeta', amount: '80' }] };
    expect(blockers(c, corto)).toEqual([{ key: 'paymentsShort', amount: 100 }]);
    const sobra = { ...initialForm(c), payments: [{ method: 'efectivo', amount: '200' }, { method: 'tarjeta', amount: '180' }] };
    expect(blockers(c, sobra)).toEqual([{ key: 'paymentsOver', amount: 100 }]);
  });
  it('sin nada que cobrar no manda pagos', () => {
    const c0 = cuenta({ appointments: [cita({ suppliesTotal: 0, packages: [{ id: 7 }] })] });
    expect(payload(c0, initialForm(c0)).payments).toBeNull();
  });
});

describe('saldo a favor', () => {
  // Ana (paciente 1) tiene Q300 a favor; Beto (paciente 2), Q50. Ana: 250 + 30; Beto: 250 + 0.
  const c = cuenta({
    applyCreditDefault: true,
    appointments: [cita({ patientId: 1 }), cita({ appointmentId: 2, patientId: 2, patientName: 'Beto', suppliesTotal: 0 })],
    credits: [{ patientId: 1, patientName: 'Ana', balance: 300 }, { patientId: 2, patientName: 'Beto', balance: 50 }],
  });

  it('se propone si la empresa lo quiere y hay saldo', () => {
    expect(creditAvailable(c)).toBe(350);
    expect(initialForm(c).useCredit).toBe(true);
    expect(initialForm({ ...c, applyCreditDefault: false }).useCredit).toBe(false);
    expect(initialForm({ ...c, credits: [] }).useCredit).toBe(false);
  });
  it('el saldo de cada paciente paga solo sus citas', () => {
    const f = initialForm(c);
    expect(creditApplicable(c, f)).toBe(330); // Ana 280 de sus 300, Beto 50
    expect(creditApplied(c, f)).toBe(330);
    expect(amountDue(c, f)).toBe(200);
    expect(payload(c, f)).toMatchObject({ creditAmount: 330, payments: [{ method: 'efectivo', amount: 200, reference: null }] });
  });
  it('un monto escrito se respeta y no puede pasar de lo aplicable', () => {
    const f = { ...initialForm(c), creditAmount: '100' };
    expect(amountDue(c, f)).toBe(430);
    expect(blockers(c, f)).toEqual([]);
    expect(blockers(c, { ...f, creditAmount: '331' })).toEqual([{ key: 'creditTooHigh', amount: 330 }]);
  });
  it('sin aplicarlo no manda saldo', () => {
    const f = { ...initialForm(c), useCredit: false };
    expect(amountDue(c, f)).toBe(530);
    expect(payload(c, f).creditAmount).toBeNull();
  });
  it('si el saldo lo cubre todo no hay pagos ni hace falta turno', () => {
    const c1 = cuenta({ cashRegisterOpen: false, applyCreditDefault: true,
      appointments: [cita({ patientId: 1 })], credits: [{ patientId: 1, balance: 900 }] });
    const f = initialForm(c1);
    expect(amountDue(c1, f)).toBe(0);
    expect(blockers(c1, f)).toEqual([]);
    expect(payload(c1, f)).toMatchObject({ creditAmount: 280, payments: null });
  });
});
