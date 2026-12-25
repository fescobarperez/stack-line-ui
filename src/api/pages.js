// Listas completas de los endpoints paginados.
//
// El ERP entrega como máximo 100 filas por página. Las pantallas que suman o
// filtran en el navegador pedían solo la primera y sus totales quedaban cortos
// sin avisar. Usa `completa` para lo que crece despacio (clientes, productos,
// órdenes) y `primeras` para los historiales, que crecen sin fin (ventas,
// partidas, bitácora).
const POR_PAGINA = 100;
const A_LA_VEZ = 5;

const filas = (p) => (Array.isArray(p) ? p : (p?.content ?? []));

/** Si entra una fila nueva mientras se piden las páginas, la última de una vuelve a salir en la siguiente. */
function sinRepetir(todas) {
  const vistos = new Set();
  return todas.filter((f) => f?.id == null || (!vistos.has(f.id) && vistos.add(f.id)));
}

/** Las primeras `tope` filas de `pedir({ page, size, ...opts })`, en su orden, y cuántas hay en total. */
export async function primeras(pedir, tope, opts = {}) {
  const primera = await pedir({ ...opts, page: 0, size: POR_PAGINA });
  const todas = filas(primera);
  const total = Array.isArray(primera) ? todas.length : (primera?.totalSize ?? todas.length);
  // Algunos filtros (los cobros de un cliente) responden todo de una vez.
  const paginas = todas.length >= total ? 1 : Math.ceil(Math.min(total, tope) / POR_PAGINA);
  for (let i = 1; i < paginas; i += A_LA_VEZ) {
    const tanda = Array.from({ length: Math.min(A_LA_VEZ, paginas - i) }, (_, j) => pedir({ ...opts, page: i + j, size: POR_PAGINA }));
    (await Promise.all(tanda)).forEach((p) => todas.push(...filas(p)));
  }
  return { items: sinRepetir(todas), total };
}

/** Todas las filas. */
export async function todasLasPaginas(pedir, opts = {}) {
  return (await primeras(pedir, Infinity, opts)).items;
}

export const completa = (pedir) => (opts) => todasLasPaginas(pedir, opts);
