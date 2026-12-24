// Categorías en orden de árbol, para elegir una en una lista.

/**
 * Cada categoría con su `ruta` («Hogar › Cocinas») para distinguir las que se
 * llaman igual; las subcategorías van justo después de la suya.
 */
export function categoriasEnArbol(categorias) {
  const ids = new Set(categorias.map((c) => c.id));
  const porPadre = new Map();
  categorias.forEach((c) => {
    const padre = ids.has(c.parentId) ? c.parentId : null;
    porPadre.set(padre, [...(porPadre.get(padre) || []), c]);
  });
  const salida = [];
  const recorre = (padre, prefijo) => {
    [...(porPadre.get(padre) || [])].sort((a, b) => a.name.localeCompare(b.name, 'es')).forEach((c) => {
      const ruta = prefijo ? `${prefijo} › ${c.name}` : c.name;
      salida.push({ id: c.id, name: c.name, ruta });
      recorre(c.id, ruta);
    });
  };
  recorre(null, '');
  return salida;
}
