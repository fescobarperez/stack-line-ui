// Caja de la clínica (fase 2b de insumos clínicos): cobrar una o varias citas
// con una sola factura. La consulta es el único renglón automático; los
// insumos llegan cerrados desde la cita; los servicios extra se agregan aquí.
// El saldo a favor del paciente (anticipo) paga parte o todo: se factura solo
// el resto (fase 5, mejora 2).
// Sin React, para probarlo solo. El backend vuelve a validar y calcular todo.
import {
  MAX_PAYMENTS, agregarPago, cuerpoDePagos, diferencia, efectivoACobrar, frenosDePago, pagosEfectivos, vuelto,
} from './pagoDividido.js';

const n = (v) => {
  if (v === '' || v == null) return null;
  const x = Number(String(v).replace(',', '.'));
  return Number.isFinite(x) ? x : null;
};
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** Clave de una opción de «facturar a»: el id del cliente, o «cf». */
export const billToKey = (b) => (b?.kind === 'cf' || b?.clientId == null ? 'cf' : String(b.clientId));

/** El formulario inicial: el paquete sugerido ya elegido (como hacía la agenda al completar la cita). */
export function initialForm(account) {
  const lines = {};
  for (const a of account?.appointments ?? []) {
    lines[a.appointmentId] = { packageId: a.packages?.[0]?.id ? String(a.packages[0].id) : '', price: '', discount: '', extras: [] };
  }
  return {
    lines, billTo: billToKey(account?.billTo), other: null,
    payments: [{ method: 'efectivo', amount: '', reference: '' }], received: '', notes: '',
    // Saldo a favor: la empresa decide si se propone aplicarlo. Sin monto, lo más que se pueda.
    useCredit: Boolean(account?.applyCreditDefault) && creditAvailable(account) > 0, creditAmount: '',
  };
}

// ── Saldo a favor (fase 5, mejora 2) ─────────────────────────────────
// El saldo de cada paciente paga solo sus propias citas.

/** Lo que tienen a favor los pacientes de la cuenta. */
export function creditAvailable(account) {
  return r2((account?.credits ?? []).reduce((s, c) => s + (Number(c.balance) || 0), 0));
}

/** Lo más que se puede aplicar: de cada paciente, hasta lo que suman sus citas. */
export function creditApplicable(account, form) {
  const deuda = new Map();
  for (const a of account?.appointments ?? []) {
    deuda.set(a.patientId, (deuda.get(a.patientId) ?? 0) + lineTotals(a, form?.lines?.[a.appointmentId]).total);
  }
  return r2((account?.credits ?? []).reduce((s, c) => s + Math.min(Math.max(0, Number(c.balance) || 0), deuda.get(c.patientId) ?? 0), 0));
}

/** Lo que se aplica: sin monto escrito, todo lo aplicable. */
export function creditApplied(account, form) {
  if (!form?.useCredit) return 0;
  const escrito = n(form.creditAmount);
  return escrito == null ? creditApplicable(account, form) : r2(escrito);
}

/** Lo que queda por facturar: el total menos el saldo a favor. */
export function amountDue(account, form) {
  return Math.max(0, r2(grandTotal(account, form) - creditApplied(account, form)));
}

// ── Pago dividido (fase 2c) ──────────────────────────────────────────
// La lógica es la de lib/pagoDividido.js (también la usa el POS); aquí se
// aplica a `form.payments`.

export { MAX_PAYMENTS };

/** Las formas de pago con su monto efectivo (una sola: el total). */
export const effectivePayments = (form, total) => pagosEfectivos(form?.payments ?? [], total);

/** Total menos lo asignado: positivo falta, negativo sobra. */
export const paymentsDiff = (form, total) => diferencia(form?.payments ?? [], total);

/** Agrega una forma de pago con lo que falta; al pasar de una a dos, la primera conserva el total. */
export function addPayment(form, total) {
  const pagos = form?.payments ?? [];
  if (pagos.length >= MAX_PAYMENTS) return form;
  return { ...form, payments: agregarPago(pagos, total) };
}

/** Lo que se paga en efectivo: contra eso se calcula el vuelto. */
export const cashDue = (form, total) => efectivoACobrar(form?.payments ?? [], total);

/** Lo de una cita: consulta (o paquete), insumos y extras. */
export function lineTotals(appt, line = {}) {
  const precio = line.price !== '' && line.price != null ? n(line.price) : appt?.price ?? null;
  const descuento = n(line.discount) ?? 0;
  const service = line.packageId ? 0 : Math.max(0, r2((precio ?? 0) - descuento));
  const supplies = r2(appt?.suppliesTotal ?? 0);
  const extras = r2((line.extras ?? []).reduce((s, e) => s + (n(e.quantity) ?? 0) * (n(e.unitPrice) ?? 0), 0));
  return { price: precio, service, supplies, extras, total: r2(service + supplies + extras) };
}

export function grandTotal(account, form) {
  return r2((account?.appointments ?? []).reduce((s, a) => s + lineTotals(a, form?.lines?.[a.appointmentId]).total, 0));
}

/**
 * Lo que impide facturar, en claves de traducción con sus datos:
 * insumos sin cerrar, consulta sin precio, descuento mayor al precio,
 * turno cerrado (si hay algo que cobrar) o falta elegir el cliente.
 */
export function blockers(account, form) {
  const out = [];
  for (const a of account?.appointments ?? []) {
    const line = form?.lines?.[a.appointmentId] ?? {};
    if (!a.suppliesReady) out.push({ key: 'suppliesPending', patient: a.patientName });
    const t = lineTotals(a, line);
    if (!line.packageId && t.price == null) out.push({ key: 'noPrice', type: a.typeName });
    if (!line.packageId && (n(line.discount) ?? 0) > (t.price ?? 0)) out.push({ key: 'discountTooHigh', patient: a.patientName });
  }
  if (form?.billTo === 'otro' && !form?.other?.id) out.push({ key: 'chooseClient' });
  if (form?.useCredit) {
    const aplicado = creditApplied(account, form);
    const maximo = creditApplicable(account, form);
    if (aplicado < 0) out.push({ key: 'creditNegative' });
    else if (aplicado > maximo) out.push({ key: 'creditTooHigh', amount: maximo });
  }
  const total = amountDue(account, form);
  out.push(...frenosDePago(form?.payments ?? [], total));
  if (total > 0 && !account?.cashRegisterOpen) out.push({ key: 'cashClosed' });
  return out;
}

/**
 * El cuerpo para POST /api/salud/caja/charge. Solo manda el precio si se
 * cambió. Las formas de pago suman lo que se factura (total − saldo a favor).
 */
export function payload(account, form) {
  const total = amountDue(account, form);
  const credito = creditApplied(account, form);
  const pagos = total > 0 ? cuerpoDePagos(form.payments ?? [], total) : [];
  return {
    appointments: (account?.appointments ?? []).map((a) => {
      const line = form.lines[a.appointmentId] ?? {};
      const precio = line.price === '' || line.price == null ? null : n(line.price);
      return {
        appointmentId: a.appointmentId,
        price: line.packageId ? null : precio,
        discount: line.packageId ? null : (n(line.discount) || null),
        patientPackageId: line.packageId ? Number(line.packageId) : null,
        extras: (line.extras ?? []).filter((e) => e.productId && n(e.quantity) > 0).map((e) => ({
          productId: Number(e.productId), quantity: n(e.quantity), unitPrice: e.priceEdited ? n(e.unitPrice) : null,
        })),
      };
    }),
    billToClientId: form.billTo === 'cf' ? null : form.billTo === 'otro' ? form.other?.id ?? null : Number(form.billTo),
    finalConsumer: form.billTo === 'cf',
    paymentMethod: pagos[0]?.method ?? null,
    payments: pagos.length ? pagos : null,
    notes: form.notes?.trim() || null,
    creditAmount: credito > 0 ? credito : null,
  };
}

/** Vuelto en efectivo; null si no alcanza o no se indicó lo recibido. */
export const change = (total, received) => vuelto(total, received);

/** Las citas de la cola del mismo paciente o del mismo responsable de pago que las elegidas. */
export function sameFamily(queue = [], selectedIds = []) {
  const elegidas = queue.filter((q) => selectedIds.includes(q.appointmentId));
  const pacientes = new Set(elegidas.map((q) => q.patientId));
  const pagadores = new Set(elegidas.map((q) => q.payerClientId).filter((x) => x != null));
  return queue
    .filter((q) => !selectedIds.includes(q.appointmentId))
    .filter((q) => pacientes.has(q.patientId) || (q.payerClientId != null && pagadores.has(q.payerClientId)))
    .map((q) => q.appointmentId);
}
