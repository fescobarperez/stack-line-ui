// Un conteo físico de práctica completo, sobre la bodega de ejemplo: aplicar
// uno de verdad para aprender cambiaría las existencias y su partida.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { fechaISO } from '../lib/fechas.js';
import { pagina } from './practice.js';
import { NORTE, bodegaDePractica } from './stockPractice.js';

const NUEVO = -2;

export function practicaStockcount({ session, t, logra }) {
  const bodega = bodegaDePractica(t);
  /** La foto de lo que debería haber en la sucursal, un renglón por producto. */
  const renglones = (branchId, categoryId = null) => bodega.existencias()
    .filter((e) => e.branchId === Number(branchId))
    .map((e) => ({ ...e, p: bodega.producto(e.productId) }))
    .filter(({ p }) => categoryId == null || p.categoryId === Number(categoryId))
    .map(({ p, quantity }) => ({
      id: p.id, productId: p.id, productName: p.name, sku: p.sku, unit: p.unit, category: bodega.categorias().find((c) => c.id === p.categoryId)?.name,
      unitCost: p.cost, systemQty: quantity, countedQty: null, lineNotes: null,
    }));
  const diferencias = (items) => items.filter((i) => i.countedQty != null && i.countedQty !== i.systemQty);
  const conTotales = (c) => ({
    ...c, discrepancies: diferencias(c.items).length, adjustedQty: diferencias(c.items).reduce((s, i) => s + Math.abs(i.countedQty - i.systemQty), 0),
  });

  // El de la semana pasada, en el historial: faltó una unidad.
  let conteos = [conTotales({
    id: -1, docNumber: 'EJ-CNT-1', branchId: NORTE, branchName: bodega.sucursal(NORTE).name, countDate: fechaISO(new Date(Date.now() - 7 * 86400000)),
    responsible: session.user.name, category: 'all', categoryLabel: null, status: 'completed', notes: '',
    items: renglones(NORTE).map((r, i) => ({ ...r, countedQty: r.systemQty, systemQty: r.systemQty + (i === 0 ? 1 : 0) })),
  })];
  const cambiar = (id, cambio) => {
    conteos = conteos.map((c) => (c.id === id ? conTotales({ ...c, ...cambio(c) }) : c));
    return conteos.find((c) => c.id === id);
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return ruta === '/api/stock-counts' ? pagina(conteos) : bodega.lee(path);
    const uno = conteos.find((c) => c.id === NUEVO);
    if (method === 'POST' && ruta === '/api/stock-counts' && bodega.sucursal(body.branchId)) {
      if (uno) return uno;   // dos toques seguidos no abren dos
      conteos = [conTotales({
        ...body, id: NUEVO, docNumber: 'EJ-CNT-2', branchName: bodega.sucursal(body.branchId).name, status: 'in_progress',
        items: renglones(body.branchId, body.categoryId),
      }), ...conteos];
      logra('creada');
      return conteos[0];
    }
    if (!uno) return undefined;
    if (method === 'PUT' && ruta === `/api/stock-counts/${NUEVO}/counts`) {
      const contado = new Map((body.lines ?? []).map((l) => [l.itemId, l]));
      return cambiar(NUEVO, (c) => ({
        status: body.status ?? c.status,
        items: c.items.map((i) => (contado.has(i.id) ? { ...i, countedQty: contado.get(i.id).countedQty, lineNotes: contado.get(i.id).lineNotes } : i)),
      }));
    }
    if (method === 'POST' && ruta === `/api/stock-counts/${NUEVO}/close`) {
      if (uno.status !== 'completed') diferencias(uno.items).forEach((i) => bodega.mover(i.productId, uno.branchId, i.countedQty - i.systemQty));
      const cerrado = cambiar(NUEVO, () => ({ status: 'completed' }));
      logra('aplicado');
      return cerrado;
    }
    return undefined;
  };
}
