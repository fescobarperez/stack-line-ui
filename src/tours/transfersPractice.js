// Un traslado de práctica completo entre las dos sucursales de ejemplo: sale de
// una al despacharlo y entra a la otra al recibirlo.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { fechaISO } from '../lib/fechas.js';
import { pagina } from './practice.js';
import { CENTRAL, NORTE, bodegaDePractica } from './stockPractice.js';

export function practicaTransfers({ t, logra }) {
  const bodega = bodegaDePractica(t);
  const traslado = (id, { items, ...datos }) => ({
    ...datos, id, docNumber: `EJ-TR-${-id}`, fromBranchName: bodega.sucursal(datos.fromBranchId).name, toBranchName: bodega.sucursal(datos.toBranchId).name,
    items: items.map((i, k) => ({ qtyReceived: 0, ...i, id: id * 100 - k, productName: bodega.producto(i.productId).name })),
  });
  let traslados = [traslado(-1, {
    fromBranchId: CENTRAL, toBranchId: NORTE, transporter: t('tour.transfers.sampleDriver', 'Luis'), transferDate: fechaISO(new Date(Date.now() - 86400000)),
    status: 'completed', items: [{ productId: -4, quantity: 48, qtyReceived: 48 }],
  })];
  /** Pasa al estado que sigue y mueve lo que lleva; repetir el toque no lo mueve dos veces. */
  const pasar = (uno, status, hecho, mover) => {
    if (uno.status === status) return uno;
    uno.items.forEach(mover);
    const nuevo = { ...uno, status, items: status === 'completed' ? uno.items.map((i) => ({ ...i, qtyReceived: i.quantity })) : uno.items };
    traslados = traslados.map((x) => (x === uno ? nuevo : x));
    logra(hecho);
    return nuevo;
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return ruta === '/api/transfers' ? pagina(traslados) : bodega.lee(path);
    if (method !== 'POST') return undefined;
    if (ruta === '/api/transfers' && bodega.sucursal(body.fromBranchId)) {
      if (traslados[0].status === 'draft') return traslados[0];   // dos toques seguidos no crean dos
      traslados = [traslado(-1 - traslados.length, { ...body, status: 'draft' }), ...traslados];
      logra('creado');
      return traslados[0];
    }
    const [, id, accion] = ruta.match(/^\/api\/transfers\/(-\d+)\/(dispatch|receive)$/) ?? [];
    const uno = traslados.find((x) => String(x.id) === id);
    if (!uno) return undefined;
    return accion === 'dispatch'
      ? pasar(uno, 'in_transit', 'despachado', (i) => bodega.mover(i.productId, uno.fromBranchId, -i.quantity))
      : pasar(uno, 'completed', 'recibido', (i) => bodega.mover(i.productId, uno.toBranchId, i.quantity));
  };
}
