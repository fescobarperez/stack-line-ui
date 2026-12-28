// Unas facturas de proveedor de ejemplo. Se registra una y se paga otra: no
// sale dinero de ninguna cuenta ni queda nada en la contabilidad.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { ApiError } from '../api/client.js';
import { hoyISO } from '../lib/fechas.js';
import { cuentasDeEjemplo, haceDias } from './carteraPractice.js';
import { IVA, centavos, ejemplos, ivaDe, pagina } from './practice.js';

export function practicaCxp({ t, logra }) {
  const n = ejemplos(t);
  const proveedores = [[n.proveedor, '3456789-0', '30'], [n.proveedor2, '4567890-1', '15']]
    .map(([name, nit, paymentTerms], i) => ({ id: -1 - i, name, nit, paymentTerms, status: 'active' }));
  const conProveedor = (x) => ({ ...x, supplierName: proveedores.find((p) => p.id === x.supplierId)?.name ?? null });
  /** [número, proveedor, hace cuánto la dieron, hace cuánto venció, total, pagado], las más recientes primero. */
  let facturas = [['EJ-F-1042', -1, 12, -18, 3360, 0], ['EJ-F-877', -2, 35, 20, 1792, 800], ['EJ-F-990', -1, 50, 20, 1120, 1120], ['EJ-F-861', -2, 90, 75, 2240, 0]]
    .map(([docNumber, supplierId, dada, vencida, amount, paidAmount], i) => ({
      id: -1 - i, docNumber, supplierId, purchaseOrderId: null, projectId: null, invoiceDate: haceDias(dada), dueDate: haceDias(vencida), amount, paidAmount, taxAmount: ivaDe(amount),
    }));
  let pagos = [[-3, 1120, 'cheque', '0148', 19], [-2, 800, 'transferencia', 'TRF-49102', 25]].map(([purchaseInvoiceId, amount, method, reference, dias], i) => ({
    id: i - 2, supplierId: facturas.find((f) => f.id === purchaseInvoiceId).supplierId, purchaseInvoiceId, amount, method, reference, paymentDate: haceDias(dias), notes: null,
  }));
  let ultimo = null;   // el pago que se acaba de hacer
  let ordenes = [{ id: -1, docNumber: 'EJ-OC-1', supplierId: -1, supplierName: n.proveedor, projectId: null, orderDate: haceDias(8), pending: 1500 }];

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      return {
        '/api/purchase-invoices': pagina(facturas.map(conProveedor)),
        '/api/purchase-invoices/form': {
          taxRate: IVA, recoversTax: true, orders: ordenes,
          expenseAccounts: [{ id: -1, code: 'EJ-6', name: t('tour.cxp.sampleFreight', 'Fletes') }, { id: -2, code: 'EJ-7', name: t('tour.cxp.sampleServices', 'Servicios') }],
        },
        '/api/supplier-payments': pagina(pagos.map(conProveedor)),
        '/api/supplier-payments/accounts': cuentasDeEjemplo(t),
        '/api/suppliers': pagina(proveedores),
      }[ruta];
    }
    if (method !== 'POST' || !proveedores.some((p) => p.id === body?.supplierId)) return undefined;
    if (ruta === '/api/purchase-invoices') {
      const ya = facturas.find((f) => f.docNumber === body.docNumber && f.supplierId === body.supplierId);
      if (!ya) {
        const purchaseOrderNumber = ordenes.find((o) => o.id === body.purchaseOrderId)?.docNumber ?? null;
        facturas = [{ projectId: null, ...body, purchaseOrderNumber, id: -1 - facturas.length, dueDate: body.dueDate ?? body.invoiceDate, paidAmount: 0 }, ...facturas];
        ordenes = ordenes.filter((o) => o.id !== body.purchaseOrderId);
      }
      logra('registrada');
      return conProveedor(ya ?? facturas[0]);
    }
    const factura = ruta === '/api/supplier-payments' && facturas.find((f) => f.id === body.purchaseInvoiceId);
    if (!factura) return undefined;
    // Dos toques seguidos no pagan dos veces.
    if (ultimo?.purchaseInvoiceId === factura.id && ultimo.amount === body.amount) return conProveedor(ultimo);
    const debe = centavos(factura.amount - factura.paidAmount);
    if (body.amount > debe) throw new ApiError(409, t('tour.cxp.tooMuch', 'De esa factura solo se deben Q {{debe}}.', { debe: debe.toFixed(2) }));
    factura.paidAmount = centavos(factura.paidAmount + body.amount);
    ultimo = { ...body, id: Math.min(...pagos.map((p) => p.id)) - 1, paymentDate: body.paymentDate ?? hoyISO() };
    pagos = [ultimo, ...pagos];
    logra('pagada');
    return conProveedor(ultimo);
  };
}
