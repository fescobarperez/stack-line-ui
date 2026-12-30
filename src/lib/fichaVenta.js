// Lo de la ficha del producto que usa la caja: marca, códigos de barras, «Se
// vende de a», en qué otras unidades se vende y su precio por volumen. Sin React, para probarlo solo.
import { centavos, leerCantidad, mostrarCantidad, redondear } from './cantidades.js';

const MAX_CODIGO = 64;
const MAX_CODIGOS = 20;
export const MAX_UNIDADES = 20;
const MAX_TRAE = 1e6;
const MILLON = 1e6;

/** De cuánto en cuánto se vende lo que se mide en esa unidad, según el catálogo de unidades; 1 si no está. */
export function pasoDeUnidad(unidades, unidad) {
  const cual = String(unidad ?? '').trim().toLowerCase();
  const u = (unidades ?? []).find((x) => x.active !== false && [x.code, x.name, x.symbol].some((v) => String(v ?? '').toLowerCase() === cual));
  return Number(u?.sellStep) || 1;
}

/** El paso escrito; nulo si no es un número mayor que cero con hasta tres decimales. */
export function leerPaso(texto) {
  const n = leerCantidad(texto);
  return n > 0 && redondear(n) === n ? n : null;
}

/** «0.5, 1, 1.5…»: las primeras cantidades que se pueden vender. */
export const ejemploDePaso = (paso) => `${[1, 2, 3].map((n) => mostrarCantidad(redondear(paso * n))).join(', ')}…`;

/**
 * Suma los códigos escritos o escaneados a los que ya tiene, sin repetir. Se
 * separan por comas, punto y coma o espacios: así se pega una lista.
 *
 * @returns {{ codigos: string[], error: 'largo'|'muchos'|null }}
 */
export function sumarCodigos(codigos, texto) {
  const nuevos = String(texto ?? '').split(/[\s,;]+/).filter(Boolean);
  if (nuevos.some((c) => c.length > MAX_CODIGO)) return { codigos, error: 'largo' };
  const vistos = new Set(codigos.map((c) => c.toUpperCase()));
  const todos = [...codigos, ...nuevos.filter((c) => !vistos.has(c.toUpperCase()) && vistos.add(c.toUpperCase()))];
  return todos.length > MAX_CODIGOS ? { codigos, error: 'muchos' } : { codigos: todos, error: null };
}

// ── Unidades de venta ────────────────────────────────────────────────────
// La existencia se lleva en la unidad del producto, la más pequeña que se vende;
// las demás dicen cuántas de esas traen. Las reglas son las de ProductSaleUnits
// en el ERP: aquí se avisa antes de guardar.

let serie = 0;
/**
 * Una fila de «Cómo se vende». Los números van como texto, que es como se escriben.
 * `pasoPropio` falso = «Se vende de a» sigue al de esa unidad en el catálogo de unidades.
 */
export const nuevaUnidad = (datos) => ({
  key: `u${++serie}`, id: null, name: '', factor: '', price: '', sellStep: '1', pasoPropio: false, preferred: false, barcodes: [], volumePrices: [], ...datos,
});

/** Cuántas unidades de la existencia trae; nulo si no es un número mayor que cero con hasta seis decimales. */
export function leerTrae(texto) {
  const n = leerCantidad(texto);
  return n > 0 && n <= MAX_TRAE && Math.abs(n * MILLON - Math.round(n * MILLON)) < 1e-3 ? n : null;
}

/** El precio que tiene una unidad sin precio propio. */
export const precioPorTrae = (precio, trae) => centavos(Number(precio || 0) * (leerTrae(trae) ?? 0));

// ── Precio por volumen ───────────────────────────────────────────────────
// «Desde 12, Q 5.90», en cada unidad. Las reglas son las de VolumePrices en el ERP.

export const MAX_VOLUMEN = 10;
export const nuevoVolumen = (datos) => ({ key: `v${++serie}`, min: '', price: '', ...datos });
const vacio = (v) => String(v.min).trim() === '' && String(v.price).trim() === '';

/** Lo primero que no cuadra en los precios por volumen de una unidad; `publico` es su precio de siempre. */
export function fallaDeVolumen(filas, publico, name) {
  const orden = [];
  for (const v of (filas ?? []).filter((x) => !vacio(x))) {
    const min = leerPaso(v.min);
    if (min == null) return { key: 'volMin', name };
    const price = leerCantidad(v.price);
    if (!(centavos(price) > 0)) return { key: 'volPrice', name, min: mostrarCantidad(min) };
    if (orden.some((x) => x.min === min)) return { key: 'volTwice', name, min: mostrarCantidad(min) };
    orden.push({ min, price: centavos(price) });
  }
  orden.sort((a, b) => a.min - b.min);
  // Se cobra siempre el más bajo: uno que no baja no haría nada.
  for (const [i, v] of orden.entries()) {
    const antes = i ? orden[i - 1].price : centavos(Number(publico || 0));
    if (v.price >= antes) return { key: i ? 'volNotLower' : 'volNotLowerPublic', name, min: mostrarCantidad(v.min), price: antes.toFixed(2) };
  }
  return null;
}

const volumenPayload = (filas) => (filas ?? []).filter((v) => !vacio(v)).map((v) => ({ minQuantity: leerPaso(v.min), price: leerCantidad(v.price) }));
const volumenForm = (precios) => (precios ?? []).map((v) => nuevoVolumen({ min: String(Number(v.minQuantity)), price: String(v.price) }));

const igual = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Lo primero que falta o no cuadra en las unidades, en clave de traducción con sus datos; nulo si todo está bien. */
export function fallaDeUnidades({ unit, sku, price, barcodes = [], saleUnits = [], volumePrices = [] }) {
  const delProducto = fallaDeVolumen(volumePrices, price, unit);
  if (delProducto) return delProducto;
  const codigos = new Set(barcodes.map((c) => c.toUpperCase()));
  for (const [i, u] of saleUnits.entries()) {
    const name = u.name.trim();
    if (!name) return { key: 'unitName' };
    if (igual(name, unit)) return { key: 'unitIsBase', name };
    if (saleUnits.some((x, j) => j < i && igual(x.name, name))) return { key: 'unitTwice', name };
    const trae = leerTrae(u.factor);
    if (trae == null) return { key: 'unitFactor', name };
    const paso = leerPaso(u.sellStep);
    if (paso == null) return { key: 'unitStep', name };
    if (redondear(paso * trae) === 0) return { key: 'unitTooSmall', name };
    if (String(u.price).trim() !== '' && leerCantidad(u.price) == null) return { key: 'unitPrice', name };
    const volumen = fallaDeVolumen(u.volumePrices, String(u.price).trim() === '' ? precioPorTrae(price, u.factor) : leerCantidad(u.price), name);
    if (volumen) return volumen;
    for (const c of u.barcodes) {
      if (codigos.has(c.toUpperCase())) return { key: 'unitCodeTwice', name, code: c };
      if (igual(c, sku)) return { key: 'unitCodeIsSku', name, code: c };
      codigos.add(c.toUpperCase());
    }
  }
  return null;
}

export const mensajeDeUnidades = (falla, t) => ({
  unitName: t('productSale.err.unitName', 'Escribe el nombre de cada unidad de venta'),
  unitIsBase: t('productSale.err.unitIsBase', '{{name}} ya es la unidad de la existencia: no hace falta agregarla', falla),
  unitTwice: t('productSale.err.unitTwice', 'La unidad {{name}} está repetida', falla),
  unitFactor: t('productSale.err.unitFactor', 'Escribe cuánto trae {{name}}: un número mayor que cero', falla),
  unitStep: t('productSale.err.unitStep', 'Revisa de a cuánto se vende {{name}}: un número mayor que cero, con hasta 3 decimales', falla),
  unitTooSmall: t('productSale.err.unitTooSmall', '{{name}} trae muy poco: vender una no descontaría nada. Lleva la existencia en la unidad más pequeña que vendes', falla),
  unitPrice: t('productSale.err.unitPrice', 'Revisa el precio de {{name}}', falla),
  volMin: t('productSale.err.volMin', 'Precio por volumen de {{name}}: escribe desde qué cantidad, un número mayor que cero con hasta 3 decimales', falla),
  volPrice: t('productSale.err.volPrice', 'Escribe el precio de {{name}} desde {{min}}', falla),
  volTwice: t('productSale.err.volTwice', '{{name}} tiene dos precios desde {{min}}: deja uno', falla),
  volNotLowerPublic: t('productSale.err.volNotLowerPublic', 'Desde {{min}}, el precio de {{name}} debe ser menor que Q {{price}}, que es el de siempre', falla),
  volNotLower: t('productSale.err.volNotLower', 'Desde {{min}}, el precio de {{name}} debe ser menor que Q {{price}}, que es el de menos cantidad', falla),
  unitCodeTwice: t('productSale.err.unitCodeTwice', 'El código {{code}} está en dos unidades: déjalo en una', falla),
  unitCodeIsSku: t('productSale.err.unitCodeIsSku', 'El código {{code}} es el SKU del producto: {{name}} necesita otro', falla),
}[falla.key]);

/**
 * Lo que conviene revisar sin impedir guardar: `redondea` si lo que sale de la
 * existencia no cabe en sus tres decimales, `menor` si la unidad es más pequeña
 * que la de la existencia.
 */
export function avisoDeUnidad(u) {
  const trae = leerTrae(u.factor);
  const paso = leerPaso(u.sellStep);
  if (trae == null || paso == null) return null;
  const sale = paso * trae;
  if (redondear(sale) !== 0 && Math.abs(sale - redondear(sale)) > 1e-9) return { key: 'redondea', sale: mostrarSeis(sale), queda: mostrarCantidad(redondear(sale)) };
  return trae < 1 ? { key: 'menor' } : null;
}
/** Lo que trae una unidad, con los decimales que guarda. */
export const mostrarSeis = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 6 });

/** La unidad de compra, si sirve para vender y aún no está: así no se vuelve a escribir. */
export function unidadDeCompraParaVender({ unit, purchaseUnit, purchaseFactor, saleUnits = [] }) {
  const name = String(purchaseUnit ?? '').trim();
  const trae = leerTrae(purchaseFactor);
  if (!name || trae == null || igual(name, unit) || saleUnits.some((u) => igual(u.name, name))) return null;
  return { name, factor: String(trae) };
}

/**
 * De la ficha al ERP. `sellStep` nulo = no se ha tocado: el producto nuevo toma el
 * de su unidad y el que ya existe conserva el suyo. `saleUnits` nulo = no se tocan:
 * lo que no se vende en la caja no las enseña. Igual los precios por volumen.
 */
export const ventaPayload = (form) => ({
  brand: String(form.brand ?? '').trim(),
  barcodes: form.barcodes ?? [],
  sellStep: form.sellStep == null ? null : leerPaso(form.sellStep),
  saleUnits: form.itemType !== 'sellable' ? null : (form.saleUnits ?? []).map((u) => ({
    id: u.id, name: u.name.trim(), factor: leerTrae(u.factor), price: String(u.price).trim() === '' ? null : leerCantidad(u.price),
    sellStep: leerPaso(u.sellStep), preferred: u.preferred, barcodes: u.barcodes, volumePrices: volumenPayload(u.volumePrices),
  })),
  volumePrices: form.itemType !== 'sellable' ? null : volumenPayload(form.volumePrices),
});

const deUnidad = (u) => nuevaUnidad({
  id: u.id, name: u.name, factor: String(Number(u.factor)), price: u.price == null ? '' : String(u.price), sellStep: String(Number(u.sellStep) || 1),
  pasoPropio: true, preferred: Boolean(u.preferred), barcodes: u.barcodes ?? [], volumePrices: volumenForm(u.volumePrices),
});

/** De un producto a la ficha (y sin producto, la ficha vacía). */
export const ventaForm = (p) => ({
  brand: p?.brand ?? '', barcodes: p?.barcodes ?? [], sellStep: p?.sellStep == null ? null : String(p.sellStep),
  volumePrices: volumenForm(p?.volumePrices),
  saleUnits: (p?.saleUnits ?? []).filter((u) => u.active !== false).map(deUnidad),
  // Las que ya no se venden pero salieron en alguna venta: se pueden volver a usar.
  saleUnitsOff: (p?.saleUnits ?? []).filter((u) => u.active === false).map(deUnidad),
});
