// Mantenimientos se practica con las listas de una empresa de ejemplo. Los id
// van en negativo: ninguno puede ser el de un registro de verdad.
import { ejemplos, pagina } from './practice.js';

export function practicaMaintenance({ t, logra }) {
  const n = ejemplos(t);
  const sucursales = [n.sucursal, n.sucursal2].map((name, i) => ({ id: -1 - i, name, address: null, status: 'active', establishmentName: null }));
  const categorias = [n.bebidas, n.abarrotes].map((name, i) => ({ id: -1 - i, name, icon: null, color: null, parentId: null }));
  const cajas = [{ id: -1, code: 'EJ-CAJA-01', name: t('tour.maintenance.sampleRegister', 'Caja principal'), branchId: -1, branchName: n.sucursal, status: 'active', openSessionId: null }];
  const conceptos = [{ id: -1, code: 'EJ-ENE', name: t('tour.maintenance.sampleExpense', 'Energía eléctrica'), operating: true, sortOrder: 10, status: 'active' }];
  let proveedores = [
    [n.proveedor, '1234567-8', t('tour.maintenance.sampleTerms', '30 días'), 2960],
    [n.proveedor2, '8765432-1', t('tour.maintenance.sampleTerms15', '15 días'), 0],
  ].map(([name, nit, paymentTerms, balance], i) => ({ id: -1 - i, name, nit, contact: null, phone: null, paymentTerms, balance, status: 'active' }));

  const LISTAS = {
    '/api/branches': () => sucursales, '/api/suppliers': () => pagina(proveedores), '/api/categories': () => categorias,
    '/api/cash-points': () => cajas, '/api/quotes/charge-categories': () => conceptos, '/api/product-templates': () => [],
    '/api/establishments': () => [], '/api/settings': () => [], '/api/company': () => ({ name: null, nit: null }),
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') return LISTAS[ruta]?.();
    if (ruta === '/api/suppliers' && method === 'POST') {
      // El mismo otra vez es un segundo toque.
      const ya = proveedores.find((x) => x.name === body.name);
      if (!ya) proveedores = [...proveedores, { ...body, id: -1 - proveedores.length }];
      logra('proveedorCreado');
      return ya ?? proveedores.at(-1);
    }
    const [, id] = ruta.match(/^\/api\/suppliers\/(-\d+)$/) ?? [];
    const uno = id && proveedores.find((x) => x.id === Number(id));
    if (!uno || method !== 'PUT') return undefined;
    // El saldo lo llevan sus facturas, no esta ficha.
    proveedores = proveedores.map((x) => (x === uno ? { ...x, ...body, balance: x.balance } : x));
    return proveedores.find((x) => x.id === uno.id);
  };
}
