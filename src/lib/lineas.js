// Las líneas de una compra o de un traslado, cuando un producto llega del buscador
// o del lector. Sin React, para probarlo solo.

/**
 * El mismo producto otra vez suma uno, la última línea vacía se llena y lo demás
 * va en una línea nueva. Una línea que viene de una solicitud (`pedido`) no se toca:
 * esa se elige en su propio campo.
 *
 * @param {string}   cantidad  cómo se llama la cantidad en la línea
 * @param {Function} llenar    (linea|null) => la línea con el producto
 */
export function agregarLinea(lineas, producto, cantidad, llenar) {
  const ya = lineas.findIndex((l) => l.productId === producto.id && !l.pedido);
  if (ya >= 0) return lineas.map((l, i) => (i === ya ? { ...l, [cantidad]: (Number(l[cantidad]) || 0) + 1 } : l));
  const ultima = lineas.at(-1);
  if (ultima && !ultima.productId && !ultima.pedido) return [...lineas.slice(0, -1), llenar(ultima)];
  return [...lineas, llenar(null)];
}
