// Stackline — Tipos de movimiento bancario
//
// El ERP los guarda como código (`deposito`). Aquí está su texto y su color, para
// Bancos y Conciliación. Un tipo nuevo no rompe la tabla: se muestra legible.
import { legible } from './pagos.js';

/** código → [color de la etiqueta, [clave i18n, texto]] */
const TIPOS = {
  deposito:      ['success', ['banks.deposito', 'Depósito']],
  retiro:        ['danger',  ['banks.retiro', 'Retiro']],
  transferencia: ['accent',  ['pos.paymentMethods.transfer', 'Transferencia']],
  debito:        ['warning', ['banks.debitoAuto', 'Débito auto.']],
  interes:       ['info',    ['banks.interes', 'Interés']],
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
