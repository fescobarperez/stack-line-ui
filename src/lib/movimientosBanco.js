// Stackline — Lo que comparten Bancos y Conciliación: los tipos de movimiento, los
// montos en la moneda de cada cuenta y el saldo que había un día.
//
// El ERP guarda el tipo como código (`deposito`). Aquí está su texto y su color.
// Uno nuevo no rompe la tabla: se muestra legible.
import { legible } from './pagos.js';

/** código → [color de la etiqueta, [clave i18n, texto]] */
const TIPOS = {
  deposito:      ['success', ['banks.deposito', 'Depósito']],
  retiro:        ['danger',  ['banks.retiro', 'Retiro']],
  transferencia: ['accent',  ['pos.paymentMethods.transfer', 'Transferencia']],
  debito:        ['warning', ['banks.debitoAuto', 'Débito auto.']],
  comision:      ['danger',  ['banks.comision', 'Comisión']],
  interes:       ['info',    ['banks.interes', 'Interés']],
  cargo:         ['danger',  ['banks.cargo', 'Cargo']],
  abono:         ['success', ['banks.abono', 'Abono']],
  impuesto:      ['',        ['common.tax', 'Impuesto']],
};

/** El texto y el color de un tipo de movimiento. */
export function tipoMovimiento(codigo, t) {
  if (!codigo) return { tone: '', label: '—' };
  const [tone, texto] = TIPOS[codigo] ?? [''];
  return { tone, label: texto ? t(...texto) : legible(codigo) };
}

/** Opciones para filtrar por tipo. */
export const opcionesMovimiento = (t) => Object.keys(TIPOS).map((id) => ({ id, name: tipoMovimiento(id, t).label }));

/**
 * Lo que se anota a mano, como lo entiende el ERP (CLASES en BankService). Las que
 * no son comisión ni interés piden la cuenta contable de la contrapartida.
 */
export const CLASES_MOVIMIENTO = {
  comision: { entra: false }, interes: { entra: true },
  cargo: { entra: false, pideContra: true }, abono: { entra: true, pideContra: true },
};

/** La moneda en que se llevan los libros. */
const DE_LOS_LIBROS = 'GTQ';
export const enOtraMoneda = (moneda) => (moneda || DE_LOS_LIBROS) !== DE_LOS_LIBROS;

/** La moneda del banco elegido para un cobro o un pago, solo si no está en quetzales. Entonces hay que decir cuánto se movió en ella. */
export const monedaAparte = (bancos, id) => bancos.find((b) => String(b.id) === String(id))?.currency || null;

const SIMBOLO = { GTQ: 'Q', USD: '$' };

/** Un monto con el símbolo de su moneda: `Q 1,200.00`, `$ 350.00`. */
export const enMoneda = (n, moneda) =>
  `${SIMBOLO[moneda || DE_LOS_LIBROS] ?? moneda} ${Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Qué hay que preguntar para pasar dinero de una cuenta a otra, como lo pide el ERP:
 * cuánto entró si las monedas son distintas, y cuánto vale en quetzales si ninguna
 * de las dos está en quetzales y cada una se lleva en su propia cuenta contable.
 */
export function pideTraslado(origen, destino) {
  if (!origen || !destino) return { recibe: false, equivale: false };
  const recibe = origen.currency !== destino.currency;
  const libro = (c) => c.glAccountId ?? null;
  return { recibe, equivale: origen.currency !== DE_LOS_LIBROS && destino.currency !== DE_LOS_LIBROS && libro(origen) !== libro(destino) };
}

/** Cuánto había en libros al terminar ese día: el saldo de hoy menos lo que se registró con fecha posterior. */
export const saldoAl = (saldo, movimientos, fecha) =>
  Math.round((Number(saldo || 0) - movimientos.filter((m) => m.movementDate > fecha).reduce((s, m) => s + Number(m.amount || 0), 0)) * 100) / 100;
