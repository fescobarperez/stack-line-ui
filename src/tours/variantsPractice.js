// Variantes se practica con productos de ejemplo. Los id van en negativo:
// ninguno puede ser el de un registro de verdad.
import { bodegaDePractica } from './stockPractice.js';

const CAFE = -1;
const AGUA = -4;

export function practicaVariants({ t, logra }) {
  const bodega = bodegaDePractica(t);
  const variante = (id, productId, attributeType, attributeValue, price, cost, stock, minStock) => ({
    id, productId, productName: bodega.producto(productId).name, categoryName: bodega.producto(productId).categoryName, attributeType, attributeValue,
    sku: `EJ-${-productId}-${-id}`, price, cost, stock, minStock, active: true,
  });
  let variantes = [
    variante(-1, CAFE, 'peso', '250 g', 38, 24, 30, 10), variante(-2, CAFE, 'peso', '500 g', 65, 42, 6, 10), variante(-3, CAFE, 'peso', '1 kg', 120, 80, 14, 5),
    variante(-4, AGUA, 'tamaño', '600 ml', 6, 3.5, 60, 24), variante(-5, AGUA, 'tamaño', '1.5 L', 11, 7, 0, 12),
  ];

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return ruta === '/api/product-variants' ? variantes : bodega.lee(path);
    if (method === 'POST' && ruta === '/api/product-variants' && bodega.producto(body.productId)) {
      const ya = variantes.find((v) => v.sku === body.sku);   // dos toques no la repiten
      if (ya) return ya;
      const nueva = { ...body, id: -1 - variantes.length, productName: bodega.producto(body.productId).name, categoryName: bodega.producto(body.productId).categoryName };
      variantes = [nueva, ...variantes];
      logra('agregada');
      return nueva;
    }
    const [, id] = ruta.match(/^\/api\/product-variants\/(-\d+)$/) ?? [];
    if (id && method === 'PUT') {
      variantes = variantes.map((v) => (v.id === Number(id) ? { ...v, ...body } : v));
      return variantes.find((v) => v.id === Number(id));
    }
    return undefined;
  };
}
