// Productos y stock se practica con la bodega de ejemplo: el producto que se
// crea, el ajuste y su línea en el kárdex se ven, pero no llegan al ERP.
import { fechaISO } from '../lib/fechas.js';
import { hace, pagina } from './practice.js';
import { CENTRAL, NORTE, bodegaDePractica } from './stockPractice.js';

const DIA = 1440;
/** Lo que ya pasó en la bodega: [hace cuántos minutos, tipo, producto, sucursal, cantidad, referencia]. */
const ANTES = [
  [25, 'sale', -1, CENTRAL, -2, 'EJ-104'], [90, 'sale', -5, CENTRAL, -3, 'EJ-103'], [DIA, 'reception', -2, CENTRAL, 40, 'EJ-OC-1'],
  [DIA + 200, 'transfer', -4, CENTRAL, -48, 'EJ-TR-1'], [DIA + 200, 'transfer', -4, NORTE, 48, 'EJ-TR-1'], [2 * DIA, 'adjustment', -3, NORTE, -1, null],
];

export function practicaInventory({ session, t, logra }) {
  const bodega = bodegaDePractica(t);
  const { user } = session;
  const movimiento = (id, minutos, movementType, productId, branchId, quantity, refId) => ({
    id, productId, sku: bodega.producto(productId).sku, productName: bodega.producto(productId).name, branchId, branchName: bodega.sucursal(branchId).name,
    movementType, quantity, refId, userId: user.id, userName: user.name, createdAt: hace(minutos), lotCode: null, locationId: null,
  });
  let movimientos = ANTES.map((m, i) => movimiento(-1 - i, ...m));

  // Un lote del jugo está por vencer, para ver cómo avisa.
  const porVencer = () => {
    const { id: productId, sku, name: productName, unit } = bodega.producto(-5);
    const { id: branchId, name: branchName } = bodega.sucursal(NORTE);
    return {
      lotId: -1, code: 'L-0512', lotCode: 'L-0512', productId, sku, productName, unit, branchId, branchName, locationId: null, locationName: null,
      quantity: bodega.enSucursal(productId, branchId), expiry: fechaISO(new Date(Date.now() + 12 * DIA * 60000)), daysLeft: 12, status: 'activo', expired: false,
    };
  };
  const alertas = () => {
    const bajos = bodega.productos().filter((p) => p.tracksStock && Number(p.minStock) > 0 && bodega.total(p.id) < Number(p.minStock)).map((p) => ({
      key: `min-${p.id}`, type: 'below_min', severity: 'danger', productId: p.id, sku: p.sku, productName: p.name, unit: p.unit,
      branchId: null, locationId: null, quantity: bodega.total(p.id), minQty: p.minStock, reorderQty: null,
    }));
    const items = [{ ...porVencer(), key: 'lote-1', type: 'expiring', severity: 'danger', minQty: null, reorderQty: null }, ...bajos];
    return { summary: { expired: 0, expiring: 1, below_min: bajos.length, reorder: 0, attention: 0 }, actionable: items.length, items };
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      if (ruta === '/api/stock/movements') return pagina(movimientos);
      if (ruta === '/api/stock/lots') return [porVencer()];
      if (ruta === '/api/stock/alerts') return alertas();
      if (ruta === '/api/stock/levels') return [];
      if (ruta === '/api/product-loads') return [];
      return bodega.lee(path);
    }
    if (method !== 'POST') return undefined;
    if (ruta === '/api/products') {
      const nuevo = bodega.agregar(body);
      logra('creado');
      return nuevo;
    }
    if (ruta === '/api/stock/adjustments' && bodega.producto(body.productId)) {
      bodega.mover(body.productId, body.branchId, body.quantity);
      movimientos = [movimiento(-1 - movimientos.length, 0, 'adjustment', Number(body.productId), body.branchId, body.quantity, null), ...movimientos];
      return movimientos[0];
    }
    return undefined;
  };
}
