// Cantidades de venta: leer lo que se escribe, revisar que el producto se venda
// así y redondear igual que el ERP. Los casos de cantidades.test.js son los
// mismos de SellStepTest en el ERP: si cambia uno, cambia el otro.
// Sin React, para probarlo solo.

/** Los decimales que guardan las existencias y los renglones de venta. */
const DECIMALES = 3;
const MIL = 10 ** DECIMALES;

/** Quita el ruido de sumar decimales en el navegador: 0.1 + 0.2 = 0.3. */
export const redondear = (v) => Math.round((Number(v) || 0) * MIL) / MIL;

/** «12.5», «12,5» o «1,250.75». Nulo si no es un número. */
export function leerCantidad(texto) {
  let x = String(texto ?? '').trim();
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(x)) x = x.replaceAll(',', '');
  x = x.replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(x) ? Number(x) : null;
}

export const mostrarCantidad = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: DECIMALES });

/** Por qué no se puede vender esa cantidad, en clave de traducción con sus datos; nulo si se puede. */
export function frenoDeCantidad(cantidad, paso = 1) {
  if (!(cantidad > 0)) return { key: 'qtyZero' };
  const milesimas = cantidad * MIL;
  // Relativo: con cantidades grandes, el error de la multiplicación también crece.
  if (Math.abs(milesimas - Math.round(milesimas)) > Math.max(1, milesimas) * 1e-9) return { key: 'qtyDecimals' };
  const p = paso > 0 ? Number(paso) : 1;
  if (Math.round(milesimas) % Math.round(p * MIL) === 0) return null;
  return p === 1 ? { key: 'qtyWhole' } : { key: 'qtyStep', step: mostrarCantidad(p) };
}

export const mensajeDeCantidad = (freno, name, t) => ({
  qtyZero: t('quantity.zero', 'La cantidad de {{name}} debe ser mayor que cero', { name }),
  qtyDecimals: t('quantity.decimals', 'La cantidad de {{name}} admite hasta 3 decimales', { name }),
  qtyWhole: t('quantity.whole', '{{name}} se vende por unidad entera', { name }),
  qtyStep: t('quantity.step', '{{name}} se vende de {{step}} en {{step}}', { name, step: freno.step }),
}[freno.key]);

/** Lo que entra al tocar un producto: uno; o lo menos que se vende, si no se vende de a uno. */
export const cantidadInicial = (paso = 1) => (frenoDeCantidad(1, paso) ? Number(paso) : 1);

/** Precio × cantidad al centavo, medio centavo hacia arriba, como lo registra el ERP. */
export function importe(precio, cantidad) {
  // En enteros: 3.33 × 12.5 da 41.625 exacto, y no 41.62499999.
  const diezmilesimas = Math.round(Number(precio || 0) * 100) * Math.round(Number(cantidad || 0) * MIL);
  return Math.floor((diezmilesimas + MIL / 2) / MIL) / 100;
}

export const centavos = (v) => Math.round((Number(v) || 0) * 100 + 1e-7) / 100;

// ── «100 ×» en el buscador de la caja ────────────────────────────────────

const N = '(\\d{1,6}(?:\\.\\d{1,3})?)';
const CON_ASTERISCO = new RegExp(`^\\s*${N}\\s*[*×]\\s*(.*)$`);
const CON_X = new RegExp(`^\\s*${N}\\s*x\\s+(\\S.*)$`, 'i');
const CON_X_Y_CODIGO = new RegExp(`^\\s*${N}\\s*x\\s*(\\d{8,14})$`, 'i');
const CON_X_PEGADA = new RegExp(`^\\s*${N}\\s*x\\s*(\\S.*)$`, 'i');

/**
 * Separa la cantidad que se escribe antes del producto: `100*`, `100x tornillo`,
 * `100x7401234567890`. En ferretería «2x4» es una medida, así que la `x` solo
 * es cantidad si después viene un nombre o un código completo; `*` lo es siempre.
 *
 * @returns {{ veces: number|null, texto: string }} `veces` nulo = no hay cantidad
 */
export function leerVeces(texto) {
  const x = texto.match(CON_X);
  const m = texto.match(CON_ASTERISCO) ?? texto.match(CON_X_Y_CODIGO) ?? (x && !/^\d/.test(x[2]) ? x : null);
  if (!m) return { veces: null, texto };
  return { veces: Number(m[1]), texto: m[2] };
}

/** `100xFER-01` no se distingue de una medida mientras se escribe; se prueba así solo si como medida no hubo nada. */
export function leerVecesPegadas(texto) {
  const m = texto.match(CON_X_PEGADA);
  return m ? { veces: Number(m[1]), texto: m[2] } : null;
}
