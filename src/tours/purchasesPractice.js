// Una compra de práctica completa: se pide, llega y entra a la bodega de
// ejemplo. No queda debiéndosele a nadie ni toca el costo de ningún producto.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { fechaISO } from '../lib/fechas.js';
import { centavos, pagina } from './practice.js';
import { CENTRAL, bodegaDePractica } from './stockPractice.js';

export function practicaPurchases({ t, logra }) {
  const bodega = bodegaDePractica(t);
  const orden = (id, { supplierId, branchId, items, ...datos }) => ({
    ...datos, id, docNumber: `EJ-OC-${-id}`, supplierId, supplierName: bodega.proveedor(supplierId)?.name ?? null,
    branchId, branchName: bodega.sucursal(branchId).name,
    total: centavos(items.reduce((s, i) => s + i.qtyOrdered * i.unitCost, 0)),
    items: items.map((i, k) => ({ qtyReceived: 0, lotControl: 'none', ...i, id: id * 100 - k, sku: bodega.producto(i.productId).sku, productName: bodega.producto(i.productId).name })),
  });
  let ordenes = [orden(-1, {
    supplierId: -2, branchId: CENTRAL, orderDate: fechaISO(new Date(Date.now() - 6 * 86400000)), notes: '', status: 'received',
    items: [{ productId: -3, qtyOrdered: 24, qtyReceived: 24, unitCost: 19 }, { productId: -5, qtyOrdered: 30, qtyReceived: 30, unitCost: 8 }],
  })];
  const cambiar = (una, cambio) => {
    const nueva = { ...una, ...cambio };
    ordenes = ordenes.map((o) => (o === una ? nueva : o));
    return nueva;
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      if (ruta === '/api/purchase-orders') return pagina(ordenes);
      if (ruta === '/api/projects') return [];
      return bodega.lee(path);
    }
    if (method !== 'POST') return undefined;
    if (ruta === '/api/purchase-orders' && bodega.sucursal(body.branchId)) {
      if (ordenes[0].status === 'pending') return ordenes[0];   // dos toques seguidos no crean dos
      ordenes = [orden(-1 - ordenes.length, { ...body, status: 'pending' }), ...ordenes];
      logra('creada');
      return ordenes[0];
    }
    const [, id, accion] = ruta.match(/^\/api\/purchase-orders\/(-\d+)\/(receive|cancel)$/) ?? [];
    const una = ordenes.find((o) => String(o.id) === id);
    if (!una) return undefined;
    if (accion === 'cancel') return cambiar(una, { status: 'cancelled' });
    const llego = new Map((body?.items ?? []).map((i) => [i.itemId, Number(i.quantity)]));
    const items = una.items.map((i) => {
      // Como en el ERP: sin cantidades se recibe todo, y nunca más de lo pedido.
      const cuanto = Math.min(llego.size ? llego.get(i.id) ?? 0 : Infinity, i.qtyOrdered - i.qtyReceived);
      if (cuanto > 0) bodega.mover(i.productId, una.branchId, cuanto);
      return { ...i, qtyReceived: i.qtyReceived + Math.max(0, cuanto) };
    });
    const recibida = cambiar(una, { items, status: items.every((i) => i.qtyReceived >= i.qtyOrdered) ? 'received' : 'partial' });
    logra('recibida');
    return recibida;
  };
}
