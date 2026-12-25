// Cuentas de la captura de una factura de proveedor. El ERP hace el reparto
// definitivo (SupplierInvoiceRules); esto propone montos y explica qué pasará.

const dos = (v) => Math.round((Number(v) || 0) * 100) / 100;
/** Diferencias de redondeo que no cuentan, como en el ERP. */
const TOLERANCIA = 0.05;

/** El IVA que ya viene dentro de un total: con 12 %, 12/112. */
export const ivaIncluido = (total, tasa) => dos((Number(total) || 0) * (Number(tasa) || 0) / (100 + (Number(tasa) || 0)));

/** El total de una factura que cobre lo que falta de la orden. */
export const totalDeOrden = (pendiente, tasa, recupera) => dos((Number(pendiente) || 0) * (recupera ? 1 + (Number(tasa) || 0) / 100 : 1));

/** Los días de crédito que dice el plazo del proveedor («Crédito 30 días») → 30; sin número, null. */
export const diasDePlazo = (plazo) => {
  const n = /\d+/.exec(String(plazo ?? ''));
  return n ? Number(n[0]) : null;
};

/** Suma días a una fecha ISO sin pasar por UTC. */
export function sumarDias(iso, dias) {
  const [a, m, d] = String(iso).split('-').map(Number);
  const f = new Date(a, m - 1, d + dias);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

/**
 * Qué parte de la factura es mercadería de la orden, qué parte gasto y cuánto
 * de la orden quedaría sin facturar.
 */
export function repartirFactura({ total, iva, recupera, pendiente = 0, cierra = false }) {
  const base = dos((Number(total) || 0) - (recupera ? Number(iva) || 0 : 0));
  const pend = dos(pendiente);
  if (!(pend > 0)) return { base, mercaderia: 0, gasto: base, falta: 0 };
  const falta = dos(pend - base);
  if (falta <= TOLERANCIA || cierra) return { base, mercaderia: pend, gasto: dos(base - pend), falta: Math.max(0, falta) };
  return { base, mercaderia: base, gasto: 0, falta };
}
