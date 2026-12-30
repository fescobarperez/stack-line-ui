// Las unidades que se ofrecen para un producto: las del catálogo de Unidades
// de Medida y las de siempre. Se guarda el nombre, que es lo que lleva el producto.
import { RAW_UNITS } from './templates.js';

/** Tope de la unidad de un producto y de su unidad de compra en el ERP. */
const LARGO = 20;
const LARGO_COMPRA = 40;
const PARA_COMPRAR = ['Caja', 'Paquete', 'Docena', 'Saco', 'Rollo'];

/** El nombre de una unidad en el idioma de la pantalla; las de la empresa van como las escribió. */
export const nombreDeUnidad = (u, t) => ({
  Unidad: t('inventory.unidad', 'Unidad'), Paquete: t('inventory.paquete', 'Paquete'), Libra: t('inventory.libra', 'Libra'), Litro: t('inventory.litro', 'Litro'),
  Caja: t('uom.box', 'Caja'), Docena: t('uom.dozen', 'Docena'), Saco: t('uom.sack', 'Saco'), Rollo: t('uom.roll', 'Rollo'),
}[u] ?? u);

/** Lo que se cuenta por pieza no necesita decir su unidad: «3» y no «3 Unidad». */
export const esPieza = (unidad) => !unidad || unidad.trim().toLowerCase() === 'unidad';

function opciones(deSiempre, catalogo, actual, largo, t) {
  const vistas = new Map();
  const agregar = (id, name) => { if (id && !vistas.has(id.toLowerCase())) vistas.set(id.toLowerCase(), { id, name }); };
  const activas = (catalogo ?? []).filter((u) => u.active !== false);
  // «Kg» y el «Kilogramo» del catálogo son la misma: se ofrece la del catálogo.
  const cortas = new Set(activas.flatMap((u) => [u.code, u.symbol]).filter(Boolean).map((x) => x.toLowerCase()));
  // La que ya tiene el producto va siempre, aunque nadie más la ofrezca y con sus mismas mayúsculas.
  agregar(actual, nombreDeUnidad(actual, t));
  activas.forEach((u) => {
    // Un nombre que no cabe en el producto se guarda con su código.
    const id = u.name.trim().length <= largo ? u.name.trim() : u.code;
    agregar(id, u.name.trim());
  });
  deSiempre.filter((u) => !cortas.has(u.toLowerCase())).forEach((u) => agregar(u, nombreDeUnidad(u, t)));
  return [...vistas.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** En qué se cuentan las existencias. */
export const unidadesDeProducto = (catalogo, actual, t) => opciones(RAW_UNITS, catalogo, actual, LARGO, t);

/** En qué se compra: la misma en que se guarda no cuenta como otra. */
export const unidadesDeCompra = (catalogo, producto, t) => opciones(PARA_COMPRAR, catalogo, producto.purchaseUnit, LARGO_COMPRA, t)
  .filter((u) => u.id === producto.purchaseUnit || u.id.toLowerCase() !== String(producto.unit ?? '').toLowerCase());
