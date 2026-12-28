// Materia prima se practica con los insumos de una panadería de ejemplo: las
// carpetas se mueven, los materiales se crean y los precios se comparan, sin
// tocar el catálogo de la empresa.
import { bodegaDePractica } from './stockPractice.js';

/** Los de una panadería: [nombre, carpeta, costo, precio, mínimo, [en Central, en Norte], proveedores]. */
const dePanaderia = (t) => () => ({
  categorias: [t('tour.rawmaterials.sampleFolder1', 'Ingredientes'), t('tour.rawmaterials.sampleFolder2', 'Empaque')],
  comunes: { itemType: 'raw_material' },
  productos: [
    [t('tour.rawmaterials.sampleFlour', 'Harina'), -1, 4.2, 0, 50, [120, 40], { [-1]: 4.2, [-2]: 4.6 }],
    [t('tour.rawmaterials.sampleSugar', 'Azúcar'), -1, 3.9, 0, 40, [75, 20], { [-1]: 3.9, [-2]: 3.75 }],
    [t('tour.rawmaterials.sampleYeast', 'Levadura'), -1, 28, 0, 5, [8, 3], { [-2]: 28 }],
    [t('tour.rawmaterials.sampleBox', 'Caja de cartón'), -2, 1.8, 0, 100, [240, 90], {}],
  ],
});

export function practicaRawmaterials({ t, logra }) {
  const bodega = bodegaDePractica(t, dePanaderia(t));
  const conProveedores = (id, cambio) => bodega.cambiar(id, { suppliers: cambio(bodega.producto(id).suppliers) });
  /** El preferido es uno solo: marcarlo apaga a los demás. */
  const poner = (lista, nuevo) => [...lista.filter((s) => s.supplierId !== nuevo.supplierId).map((s) => (nuevo.preferred ? { ...s, preferred: false } : s)), nuevo];

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return bodega.lee(path);
    if (method === 'POST' && ruta === '/api/products') {
      const nuevo = bodega.agregar(body);
      logra('creado');
      return nuevo;
    }
    if (method === 'POST' && ruta === '/api/suppliers') return bodega.agregarProveedor(body);
    if (method === 'POST' && ruta === '/api/categories') return bodega.agregarCategoria(body);

    const [, idCategoria] = ruta.match(/^\/api\/categories\/(-\d+)$/) ?? [];
    if (idCategoria && method === 'PUT') return bodega.cambiarCategoria(idCategoria, body);

    const [, id, accion, idProveedor] = ruta.match(/^\/api\/products\/(-\d+)(?:\/(category|suppliers)(?:\/(-\d+))?)?$/) ?? [];
    if (!id || !bodega.producto(id)) return undefined;
    if (method === 'PUT' && accion === 'category') return bodega.cambiar(id, { categoryId: body.categoryId });
    if (method === 'PUT' && !accion) return bodega.cambiar(id, body);
    if (method === 'POST' && accion === 'suppliers' && !idProveedor) return conProveedores(id, (l) => poner(l, body));
    if (method === 'PUT' && idProveedor) return conProveedores(id, (l) => poner(l, { ...body, supplierId: Number(idProveedor) }));
    if (method === 'DELETE' && idProveedor) return conProveedores(id, (l) => l.filter((s) => s.supplierId !== Number(idProveedor)));
    return undefined;
  };
}
