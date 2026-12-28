// Órdenes de compra: lo que se manda al ERP y cómo nace una de una solicitud
// de cotización a proveedor (RFQ). Sin React, para probarlo solo.
import { hoyISO } from './fechas.js';

const igual = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const soloNit = (v) => String(v || '').replace(/[^0-9a-z]/gi, '').toUpperCase();

/** Formulario de la orden → cuerpo de POST /api/purchase-orders. */
export function payloadOrden({ supplierId, branchId, projectId, notes, items }) {
  return {
    supplierId: supplierId ? Number(supplierId) : null,
    branchId: Number(branchId),
    projectId: projectId ? Number(projectId) : null,
    orderDate: hoyISO(),
    notes,
    items: items.map((item) => ({
      productId: Number(item.productId),
      qtyOrdered: Number(item.qtyOrdered),
      unitCost: Number(item.unitCost),
    })),
  };
}

/**
 * La orden se pide y se cobra en la unidad de compra («Caja» de 24) y al recibir
 * el ERP la pasa a existencias. El costo de la ficha es por unidad de
 * existencia: el que se sugiere para la orden es por lo que se compra.
 */
export function comoSeCompra(p) {
  const factor = Number(p?.purchaseFactor) || 1;
  return {
    costo: Math.round(Number(p?.cost || 0) * factor * 100) / 100,
    presentacion: factor === 1 ? null : { compra: p.purchaseUnit || '', factor, unit: p.unit || '' },
  };
}

/**
 * Lo que una solicitud aporta a su orden. El proveedor se busca por NIT y, si
 * no, por nombre; cada artículo, por su nombre en el catálogo. La solicitud se
 * escribe a mano, así que lo que no aparece queda por elegir (`pedido` dice qué era).
 */
export function ordenDesdeSolicitud(rfq, proveedores = [], productos = []) {
  const nit = soloNit(rfq.supplier?.nit);
  const nombre = igual(rfq.supplier?.name);
  const proveedor = (nit && nit !== 'CF' && proveedores.find((p) => soloNit(p.nit) === nit))
    || (nombre && proveedores.find((p) => igual(p.name) === nombre)) || null;
  return {
    supplierId: proveedor ? String(proveedor.id) : '',
    proveedorSinRegistrar: proveedor ? '' : (rfq.supplier?.name || ''),
    projectId: rfq.projectId ? String(rfq.projectId) : '',
    notes: `Solicitud ${rfq.id}`,
    items: (rfq.items || []).map((i) => {
      const p = productos.find((x) => x.id === i.productId)
        || productos.find((x) => igual(x.name) === igual(i.name)) || null;
      const cotizado = Math.round(i.unitPrice * (1 - (i.discount || 0) / 100) * 100) / 100;
      const { costo: deFicha, presentacion } = comoSeCompra(p);
      const costo = cotizado > 0 ? cotizado : deFicha;
      return {
        pedido: i.name, productId: p?.id ?? null, sku: p?.sku || '', name: p?.name || '',
        qtyOrdered: i.qty, unitCost: costo > 0 ? String(costo) : '', presentacion,
      };
    }),
  };
}
