// En qué unidad entra un producto a la caja y qué pasa al cambiarla. Un producto
// ocupa un renglón por unidad: 3 cajas y 5 piezas son dos. Sin React, para probarlo solo.
import { cantidadInicial, frenoDeCantidad, mostrarCantidad, redondear } from './cantidades.js';
import { esPieza, nombreDeUnidad } from './unidades.js';

/** El renglón de un producto en una unidad; sin unidad, la de su existencia. */
export const claveDe = (productId, unitId) => `${productId}:${unitId ?? ''}`;

/** Todas las formas de venderlo; la primera es la unidad de la existencia. */
export const opcionesDe = (p) => [{ id: null, name: p.unit, factor: 1, price: p.price, step: p.step, tiers: p.tiers ?? [] }, ...(p.units ?? [])];

/**
 * La unidad en que entra: la del código escaneado (`scannedUnitId`: 0 = la de la
 * existencia, nulo = no se encontró por su código) o, si no, la que propone la ficha.
 */
export function unidadInicial(p) {
  const todas = opcionesDe(p);
  if (p.scannedUnitId === 0) return todas[0];
  return (p.scannedUnitId != null && todas.find((u) => u.id === p.scannedUnitId)) || todas.find((u) => u.preferred) || todas[0];
}

/** Cómo se llama en un aviso: «Clavo» o, por quintal, «Clavo (Quintal)». */
export const nombreConUnidad = (name, u) => (u.id == null ? name : `${name} (${u.name})`);

/** Suma al renglón que ya está en esa unidad, o agrega otro. */
export function sumarAlCarrito(cart, p, u, cantidad) {
  const key = claveDe(p.id, u.id);
  if (cart.some((i) => i.key === key)) return cart.map((i) => (i.key === key ? { ...i, ...enBodega(p), qty: redondear(i.qty + cantidad) } : i));
  return [...cart, { key, id: p.id, sku: p.sku, name: p.name, cat: p.cat, catName: p.catName, options: opcionesDe(p), ...enBodega(p), ...enUnidad(u), qty: cantidad }];
}

// Lo que hay en la sucursal, en la unidad de la existencia (lib/existencia.js).
const enBodega = (p) => ({ stock: p.stock, tracksStock: p.tracksStock, lots: p.lots });

// El precio público y sus escalones: el que se cobra depende de la cantidad (lib/precios.js).
const enUnidad = (u) => ({ unitId: u.id, unit: u.name, factor: u.factor, price: u.price, step: u.step, tiers: u.tiers ?? [] });

/**
 * El carrito con los precios y la existencia que acaba de mandar el ERP: al cambiar
 * de cliente o antes de cobrar. Un renglón cuya unidad ya no se vende se queda como estaba; al
 * cobrarlo, el ERP dice por qué no se puede.
 */
export function conProductos(cart, productos) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  return cart.map((i) => {
    const p = porId.get(i.id);
    if (!p) return i;
    const options = opcionesDe(p);
    const u = options.find((x) => x.id === i.unitId);
    return u ? { ...i, options, ...enBodega(p), price: u.price, tiers: u.tiers ?? [] } : i;
  });
}

/**
 * Cambia la unidad de un renglón. Conserva la cantidad si se puede vender así, y
 * si ya había un renglón en esa unidad, los junta.
 */
export function cambiarUnidad(cart, key, unitId) {
  const linea = cart.find((i) => i.key === key);
  const u = linea?.options.find((x) => x.id === unitId);
  if (!u || u.id === linea.unitId) return cart;
  const nueva = claveDe(linea.id, u.id);
  const qty = frenoDeCantidad(linea.qty, u.step) ? cantidadInicial(u.step) : linea.qty;
  if (cart.some((i) => i.key === nueva)) {
    return cart.filter((i) => i.key !== key).map((i) => (i.key === nueva ? { ...i, qty: redondear(i.qty + qty) } : i));
  }
  return cart.map((i) => (i.key === key ? { ...i, ...enUnidad(u), key: nueva, qty } : i));
}

/** Cuánto lleva la venta de un producto entre todas sus unidades, contado en `u`. */
export const enElCarrito = (cart, productId, u) => redondear(
  cart.filter((i) => i.id === productId).reduce((s, i) => s + i.qty * i.factor, 0) / u.factor,
);

/**
 * «40»; si se vende en varias unidades, «40 unidades» o «40 Libra»: ahí el número solo no dice de qué.
 * En negativo es que no hay: «-10» no le dice nada a quien vende. Y cero es cero en cualquier unidad.
 */
export const existenciaDe = (cantidad, unidad, variasUnidades, t) => {
  const n = Math.max(0, cantidad);
  if (!variasUnidades || n === 0) return mostrarCantidad(n);
  return esPieza(unidad) ? t('pos.pieces', '{{n}} unidades', { n: mostrarCantidad(n), count: n }) : `${mostrarCantidad(n)} ${nombreDeUnidad(unidad, t)}`;
};
