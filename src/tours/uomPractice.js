// Unidades de medida se practica con un catálogo de ejemplo. Los id van en
// negativo: ninguno puede ser el de un registro de verdad.
import { bodegaDePractica, unidadesDeEjemplo } from './stockPractice.js';

export function practicaUom({ t, logra }) {
  const bodega = bodegaDePractica(t);
  let unidades = unidadesDeEjemplo(t);
  // En la tienda de ejemplo, el agua y el jugo se compran por caja.
  bodega.cambiar(-4, { purchaseUnit: t('tour.uom.sampleBox', 'Caja'), purchaseFactor: 24 });
  bodega.cambiar(-5, { purchaseUnit: t('tour.uom.sampleBox', 'Caja'), purchaseFactor: 12 });

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return ruta === '/api/uom/units' ? unidades : bodega.lee(path);
    if (method === 'POST' && ruta === '/api/uom/units') {
      if (!unidades.some((u) => u.code === body.code)) unidades = [{ ...body, id: -1 - unidades.length }, ...unidades];
      logra('creada');
      return unidades.find((u) => u.code === body.code);
    }
    const [, id] = ruta.match(/^\/api\/uom\/units\/(-\d+)$/) ?? [];
    if (id && method === 'PUT') {
      unidades = unidades.map((u) => (u.id === Number(id) ? { ...u, ...body } : u));
      return unidades.find((u) => u.id === Number(id));
    }
    const [, producto] = ruta.match(/^\/api\/uom\/products\/(-\d+)$/) ?? [];
    if (producto && method === 'PUT' && bodega.producto(producto)) return bodega.cambiar(producto, body);
    return undefined;
  };
}
