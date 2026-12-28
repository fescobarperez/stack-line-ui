// Lo que comparten las prácticas de los recorridos. Cada una contesta en lugar
// del servidor lo que su pantalla necesita; lo que no conoce lo resuelve
// client.js: una lectura va al ERP y una escritura se rechaza.
import { ApiError } from '../api/client.js';

export const IVA = 12;
export const centavos = (v) => Math.round((Number(v) || 0) * 100) / 100;
/** El IVA que ya va dentro de un precio. */
export const ivaDe = (total) => centavos(total - total / (1 + IVA / 100));
export const pagina = (content) => ({ content, totalSize: content.length, totalPages: 1, pageNumber: 0 });
/** Un instante de hace tantos minutos. */
export const hace = (minutos) => new Date(Date.now() - minutos * 60000).toISOString();

/** Los nombres de ejemplo, en el idioma de quien practica. */
export const ejemplos = (t) => ({
  bebidas: t('tour.sample.drinks', 'Bebidas'),
  abarrotes: t('tour.sample.groceries', 'Abarrotes'),
  cafe: t('tour.sample.coffee', 'Café molido'),
  agua: t('tour.sample.water', 'Agua pura'),
  jugo: t('tour.sample.juice', 'Jugo de naranja'),
  arroz: t('tour.sample.rice', 'Arroz blanco'),
  frijol: t('tour.sample.beans', 'Frijol negro'),
  aceite: t('tour.sample.oil', 'Aceite vegetal'),
  tienda: t('tour.sample.shop', 'Tienda El Sol'),
  comedor: t('tour.sample.diner', 'Comedor La Esquina'),
  sucursal: t('tour.sample.branch', 'Central'),
  sucursal2: t('tour.sample.branch2', 'Norte'),
  proveedor: t('tour.sample.supplier', 'Distribuidora Maya'),
  proveedor2: t('tour.sample.supplier2', 'Mayoreo del Sur'),
  consumidor: t('pos.clientTypes.cf', 'Consumidor final'),
});

/**
 * El ticket de una venta de práctica, con sus totales ya calculados.
 * @param {object[]} p.renglones  [{ description, quantity, unitPrice, discount }]
 * @param {number}   p.descuento  el de toda la venta
 */
export function ticketDePractica({ session, renglones, descuento = 0, ...venta }) {
  const lines = renglones.map((r, i) => ({
    number: i + 1, ...r, discount: r.discount || 0, total: centavos(r.quantity * r.unitPrice - (r.discount || 0)),
  }));
  const subtotal = centavos(renglones.reduce((s, r) => s + r.quantity * r.unitPrice, 0));
  const total = centavos(lines.reduce((s, l) => s + l.total, 0) - (descuento || 0));
  const tax = ivaDe(total);
  return {
    companyName: session.company?.name, docType: 'TICKET', saleDate: new Date().toISOString(), cashier: session.user.name,
    payments: [], status: 'completed', ...venta,
    lines, subtotal, discountTotal: centavos(subtotal - total), total, taxRate: IVA, taxableBase: centavos(total - tax), tax,
  };
}

/** El PDF lo arma el ERP con la venta guardada, y esta no lo está. */
export const sinPdf = (t) => { throw new ApiError(0, t('tour.noPdf', 'la venta es de práctica.')); };
