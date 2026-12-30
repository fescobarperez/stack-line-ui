// Facturación se practica con ventas de ejemplo: anular una de verdad para
// aprender desharía su factura, su inventario y su partida.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { centavos, ejemplos, hace, ivaDe, pagina, sinPdf, ticketDePractica } from './practice.js';
import { documentoDePractica } from './practiceTicket.js';

const SERIE = 'EJEMPLO';

export function practicaBilling({ session, t, logra }) {
  const n = ejemplos(t);
  const venta = (id, minutos, clientName, clientNit, paymentMethod, renglones, credit = false) => {
    const total = centavos(renglones.reduce((s, [, cant, precio]) => s + cant * precio, 0));
    return {
      id: -id, docNumber: `EJ-${100 + id}`, docType: 'FACT', clientName, clientNit, branchName: n.sucursal, saleDate: hace(minutos),
      paymentMethod, credit, total, tax: ivaDe(total), status: 'paid',
      renglones: renglones.map(([description, quantity, unitPrice]) => ({ description, quantity, unitPrice })),
    };
  };
  // Son del momento, y la primera es la más reciente: así salen en la tabla.
  let ventas = [
    venta(4, 6, n.tienda, '1234567-8', 'efectivo', [[n.cafe, 2, 65], [n.arroz, 1, 32]]),
    venta(3, 21, null, 'CF', 'tarjeta', [[n.jugo, 3, 14], [n.agua, 4, 6]]),
    venta(2, 48, n.comedor, '7654321-0', 'credito', [[n.aceite, 6, 28], [n.frijol, 10, 11]], true),
    venta(1, 75, null, 'CF', 'efectivo', [[n.arroz, 2, 32]]),
  ];
  const certificar = (v) => ({
    id: v.id, saleId: v.id, dteType: v.docType, series: SERIE, number: String(1000 - v.id),
    uuid: `00000000-0000-0000-0000-00000000000${-v.id}`, authorizationNumber: `${SERIE}-${1000 - v.id}`,
    receptorName: v.clientName ?? n.consumidor, receptorNit: v.clientNit,
    total: v.total, tax: v.tax, taxableAmount: centavos(v.total - v.tax), exemptAmount: 0,
    status: 'autorizado', issuedAt: v.saleDate, certifiedAt: v.saleDate, annulledAt: null,
  });
  // Una rechazada, para ver el motivo y corregirla; y la más vieja sin certificar, para ver cómo se nota.
  const rechazar = (v) => ({
    ...certificar(v), status: 'rechazado', uuid: null, authorizationNumber: null, series: null, number: null, certifiedAt: null,
    lastError: t('tour.billing.sampleRejection', 'El NIT del receptor está inactivo.'), attempts: 1,
  });
  let docs = ventas.filter((v) => v.id !== -1).map((v) => (v.id === -2 ? rechazar(v) : certificar(v)));

  const ticket = ({ renglones, ...v }) => ticketDePractica({
    session, renglones, saleId: v.id, docNumber: v.docNumber, docType: v.docType, saleDate: v.saleDate, branchName: v.branchName,
    clientName: v.clientName ?? n.consumidor, clientNit: v.clientNit, paymentMethod: v.paymentMethod, credit: v.credit,
    status: v.status, voidReason: v.voidReason,
  });

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      if (ruta === '/api/sales') return pagina(ventas);
      if (ruta === '/api/fel/documents') return pagina(docs);
      // El NIT de ejemplo no existe: la consulta no sale a la SAT.
      if (ruta === '/api/fel/receptor') return { estado: 'NO_CONFIGURADO', nit: null, nombre: null, mensaje: null };
    }
    const [, id, accion] = ruta.match(/^\/api\/sales\/(-\d+)\/([\w.-]+)$/) ?? [];
    const una = ventas.find((v) => String(v.id) === id);
    if (una && method === 'GET' && accion === 'document') return documentoDePractica(ticket(una), path);
    if (una && method === 'GET' && accion === 'ticket.pdf') return sinPdf(t);
    if (method !== 'POST') return undefined;
    if (una && accion === 'void') {
      const ahora = new Date().toISOString();
      ventas = ventas.map((v) => (v === una ? { ...v, status: 'cancelled', voidedAt: ahora, voidReason: body.reason } : v));
      docs = docs.map((d) => (d.saleId === una.id ? { ...d, status: d.status === 'rechazado' ? 'descartado' : 'anulado', annulledAt: ahora } : d));
      logra('anulada');
      return {};
    }
    if (una && accion === 'deliver') {
      ventas = ventas.map((v) => (v === una ? { ...v, deliveredAt: new Date().toISOString(), deliveredTo: body.deliveredTo } : v));
      return {};
    }
    const [, dte] = ruta.match(/^\/api\/fel\/documents\/(-\d+)\/retry$/) ?? [];
    const rechazado = docs.find((d) => String(d.id) === dte);
    if (rechazado) {
      const bueno = {
        ...certificar(ventas.find((v) => v.id === rechazado.saleId)),
        receptorNit: body?.receptorNit ?? rechazado.receptorNit, receptorName: body?.receptorName ?? rechazado.receptorName,
      };
      docs = docs.map((d) => (d === rechazado ? bueno : d));
      return bueno;
    }
    if (ruta === '/api/fel/certify') {
      const v = ventas.find((x) => x.id === body.saleId);
      docs = [certificar(v), ...docs];
      return docs[0];
    }
    return undefined;
  };
}
