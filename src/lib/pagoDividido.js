// Pago dividido: varias formas de pago que suman el total de la venta.
// Lo usan el POS y la Caja de la clínica. Con una sola forma, su monto es el
// total; con varias, cada una lleva su monto y deben sumar el total: el vuelto
// no es un pago (el backend lo vuelve a validar, SalePaymentRules).
// Sin React, para probarlo solo.

export const MAX_PAYMENTS = 6;

/** Las formas de pago que acepta el backend (SalePaymentRules.MEDIOS). */
export const PAYMENT_METHODS = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'tarjeta', label: 'Tarjeta' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'cheque', label: 'Cheque' },
];

const n = (v) => {
  if (v === '' || v == null) return null;
  const x = Number(String(v).replace(',', '.'));
  return Number.isFinite(x) ? x : null;
};
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** Una forma de pago vacía. */
export const nuevoPago = (method = 'efectivo') => ({ method, amount: '', reference: '' });

/** Las formas de pago con su monto efectivo (una sola: el total). */
export function pagosEfectivos(pagos = [], total = 0) {
  if (pagos.length <= 1) return pagos.map((p) => ({ ...p, amount: r2(total) }));
  return pagos.map((p) => ({ ...p, amount: r2(n(p.amount) ?? 0) }));
}

/** Total menos lo asignado: positivo falta, negativo sobra. */
export function diferencia(pagos = [], total = 0) {
  return r2(total - pagosEfectivos(pagos, total).reduce((s, p) => s + p.amount, 0));
}

/** Agrega una forma de pago con lo que falta; al pasar de una a dos, la primera conserva el total. */
export function agregarPago(pagos = [], total = 0, method = 'tarjeta') {
  if (pagos.length >= MAX_PAYMENTS) return pagos;
  const base = pagos.length === 1 ? [{ ...pagos[0], amount: String(r2(total)) }] : pagos;
  const falta = Math.max(0, diferencia(base, total));
  return [...base, { method, amount: falta ? String(falta) : '', reference: '' }];
}

/** Quita una forma de pago; si queda una, vuelve a cubrir el total. */
export function quitarPago(pagos = [], i) {
  const resto = pagos.filter((_, j) => j !== i);
  return resto.length === 1 ? [{ ...resto[0], amount: '' }] : resto;
}

/** Lo que se paga en efectivo: contra eso se calcula el vuelto. */
export function efectivoACobrar(pagos = [], total = 0) {
  return r2(pagosEfectivos(pagos, total).filter((p) => p.method === 'efectivo').reduce((s, p) => s + p.amount, 0));
}

/** Lo que impide cobrar por las formas de pago, en claves de traducción con sus datos. */
export function frenosDePago(pagos = [], total = 0) {
  if (!(total > 0) || pagos.length <= 1) return [];
  const out = [];
  if (pagosEfectivos(pagos, total).some((p) => p.amount <= 0)) out.push({ key: 'paymentZero' });
  const diff = diferencia(pagos, total);
  if (diff !== 0) out.push({ key: diff > 0 ? 'paymentsShort' : 'paymentsOver', amount: Math.abs(diff) });
  return out;
}

/** Las formas de pago como las recibe el backend (`payments` de POST /api/sales). */
export function cuerpoDePagos(pagos = [], total = 0) {
  return pagosEfectivos(pagos, total).map((p) => ({ method: p.method, amount: p.amount, reference: p.reference?.trim() || null }));
}

/** Vuelto en efectivo; null si no alcanza o no se indicó lo recibido. */
export function vuelto(efectivo, recibido) {
  const r = n(recibido);
  if (r == null || r < efectivo) return null;
  return r2(r - efectivo);
}

// ── Cobro del POS ──────────────────────────────────────────────────────

/** Como el POS manda la forma de pago cuando es una sola sin referencia (igual que antes de dividir). */
const COMO_ANTES = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia', cheque: 'Cheque' };

/** Lo que se cobra en efectivo y contra lo que se calcula el vuelto. */
export function efectivoDelPos(pagos = [], total = 0) {
  return pagos.length <= 1 ? (pagos[0]?.method === 'efectivo' ? total : 0) : efectivoACobrar(pagos, total);
}

/**
 * Lo que impide cobrar en el POS. Con una sola forma en efectivo hay que
 * indicar lo recibido (como siempre); dividido, lo recibido es opcional
 * (vacío = el monto exacto), pero si se indica tiene que alcanzar.
 */
export function frenosDelPos(pagos = [], total = 0, recibido = '') {
  const out = frenosDePago(pagos, total);
  const efectivo = efectivoDelPos(pagos, total);
  const r = n(recibido);
  const dividido = pagos.length > 1;
  if (efectivo > 0 && ((!dividido && (r == null || r < efectivo)) || (dividido && r != null && r < efectivo))) {
    out.push({ key: 'insufficientCash', amount: efectivo });
  }
  return out;
}

/** Vender al crédito. No es una forma de pago: no entra dinero, así que no se divide ni lleva cambio. */
export const CREDITO = 'credito';

/**
 * La forma de pago de la venta para POST /api/sales: una sola sin referencia
 * va como siempre en `paymentMethod`; dividida o con autorización, en
 * `payments` (se guarda cada forma con su referencia y el ticket la detalla).
 */
export function pagoDeVenta(pagos = [], total = 0) {
  if (pagos[0]?.method === CREDITO) return { credit: true, paymentMethod: CREDITO, payments: null };
  if (pagos.length <= 1 && !pagos[0]?.reference?.trim()) {
    const m = pagos[0]?.method ?? 'efectivo';
    return { paymentMethod: COMO_ANTES[m] || m, payments: null };
  }
  const cuerpo = cuerpoDePagos(pagos, total);
  return { paymentMethod: cuerpo[0]?.method ?? null, payments: cuerpo };
}

/** Con cuánto pagó en efectivo y el vuelto, para el ticket; null si no hubo efectivo. */
export function efectivoDelTicket(pagos = [], total = 0, recibido = '') {
  const efectivo = efectivoDelPos(pagos, total);
  if (!(efectivo > 0)) return null;
  const r = n(recibido) ?? efectivo;
  return { cashGiven: r2(r), change: r2(Math.max(0, r - efectivo)) };
}
