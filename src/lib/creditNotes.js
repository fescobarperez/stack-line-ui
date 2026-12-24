// Notas de crédito: cuánto vale lo que se va a devolver.
//
// Es la misma cuenta que hace el ERP (CreditNoteRules), para enseñar el total
// antes de emitir; el que vale es el del ERP. Va en centavos y milésimas
// enteras: con decimales, un 0.005 cae para un lado aquí y para otro allá.

const centavos = (v) => Math.round(Number(v || 0) * 100);
const milesimas = (v) => Math.round(Number(v || 0) * 1000);
const redondea = (x) => Math.sign(x) * Math.round(Math.abs(x));

/** Formas de devolver, en el orden en que se ofrecen. */
export const MEDIOS = ['efectivo', 'tarjeta', 'transferencia', 'cheque'];
export const SALDO = 'saldo';

/** Lo que vale devolver `cantidad` unidades más de un renglón, en centavos. */
export function importeLinea(linea, cantidad) {
  const vendida = milesimas(linea.quantity);
  if (!vendida) return 0;
  const antes = milesimas(linea.returned);
  const neto = centavos(linea.net);
  return redondea((neto * (antes + milesimas(cantidad))) / vendida) - redondea((neto * antes) / vendida);
}

/** Qué le falta a la cantidad de un renglón: null si está bien o vacía. */
export function errorCantidad(linea, texto) {
  if (texto === '' || texto == null) return null;
  const n = Number(texto);
  if (!Number.isFinite(n) || n < 0) return 'invalida';
  if (milesimas(n) > milesimas(linea.available)) return 'excede';
  return null;
}

/**
 * La nota que saldría con lo elegido. Montos en quetzales.
 * @param venta      lo que responde GET /api/credit-notes/sales/{id}
 * @param cantidades { saleItemId: texto } de una devolución
 */
export function calcularNota(venta, { tipo, cantidades = {}, monto = '' }) {
  const vacia = { items: [], total: 0, iva: 0, ajuste: 0, unidades: 0 };
  if (!venta) return vacia;
  const queda = centavos(venta.remaining);
  let items = [];
  let bruto = 0;
  if (tipo === 'descuento') {
    bruto = centavos(monto);
    if (bruto <= 0 || bruto > queda) return vacia;
  } else {
    items = venta.lines
      .map((l) => ({ linea: l, cantidad: tipo === 'anulacion' ? Number(l.available) : Number(cantidades[l.saleItemId] || 0) }))
      .filter((x) => x.cantidad > 0);
    if (items.some((x) => errorCantidad(x.linea, x.cantidad))) return vacia;
    bruto = items.reduce((a, x) => a + importeLinea(x.linea, x.cantidad), 0);
  }
  const ajuste = Math.max(bruto - queda, 0);
  const total = bruto - ajuste;
  const tasa = Number(venta.taxRate || 0);
  return {
    items: items.map((x) => ({ saleItemId: x.linea.saleItemId, quantity: x.cantidad })),
    total: total / 100,
    iva: redondea((total * tasa) / (100 + tasa)) / 100,
    ajuste: ajuste / 100,
    unidades: items.reduce((a, x) => a + (x.linea.productId ? x.cantidad : 0), 0),
  };
}

/**
 * Cómo se puede devolver una venta. Al crédito, primero a la cuenta del
 * cliente, y en dinero solo lo que ya pagó. De contado, primero como se pagó.
 */
export function mediosPara(venta) {
  if (!venta) return [];
  const dinero = Number(venta.moneyLimit) > 0 ? MEDIOS : [];
  if (venta.credit) return [SALDO, ...dinero];
  const propio = MEDIOS.find((m) => String(venta.paymentMethod || '').toLowerCase().includes(m)) || 'efectivo';
  return [propio, ...dinero.filter((m) => m !== propio), ...(venta.clientId ? [SALDO] : [])];
}

/** El turno del que sale el efectivo si no se elige otro: el propio, o el único que hay. */
export const turnoPorDefecto = (venta) => {
  const turnos = venta?.shifts || [];
  return (turnos.find((s) => s.own) || (turnos.length === 1 ? turnos[0] : null))?.id ?? null;
};
