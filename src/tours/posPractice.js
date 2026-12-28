// Quien contesta en lugar del servidor durante la venta de práctica.
//
// Contesta lo que la venta necesita; las demás lecturas (productos, clientes)
// van al ERP y son las de la empresa. Una escritura que no esté aquí la rechaza
// client.js: agregar una llamada nueva al POS nunca puede guardar desde la práctica.
import { api } from '../api/client.js';
import { hoyISO } from '../lib/fechas.js';
import { ejemplos, pagina, sinPdf, ticketDePractica } from './practice.js';

/** Solo para la empresa que todavía no tiene productos: sin ellos no hay qué enseñar. */
function catalogo(t) {
  const n = ejemplos(t);
  const categorias = [{ id: 1, name: n.bebidas, status: 'active' }, { id: 2, name: n.abarrotes, status: 'active' }];
  const productos = [[n.cafe, 2, 65], [n.agua, 1, 6], [n.jugo, 1, 14], [n.arroz, 2, 32], [n.frijol, 2, 11], [n.aceite, 2, 28]]
    .map(([name, categoryId, price], i) => ({
      id: i + 1, sku: `EJ-${i + 1}`, name, categoryId, categoryName: categorias[categoryId - 1].name,
      price, cost: 0, minStock: 0, itemType: 'sellable', tracksStock: false, status: 'active',
    }));
  return { categorias, productos };
}

/**
 * @param {object}   p
 * @param {object}   p.session      la sesión abierta
 * @param {Function} p.t            traductor
 * @param {boolean}  p.conEjemplos  la empresa no tiene productos
 */
export function practicaPos({ session, t, conEjemplos }) {
  const { user } = session;
  const muestra = conEjemplos ? catalogo(t) : null;
  // La práctica no abre ni exige un turno: el cajero nuevo aún no tiene el suyo.
  const turno = {
    id: 0, status: 'open', userId: user.id, branchId: null, businessDate: hoyISO(),
    branchName: t('tour.pos.practiceRegister', 'de práctica'),
  };
  // Nombres de lo que se va viendo, para armar el ticket.
  const nombres = new Map((muestra?.productos ?? []).map((x) => [x.id, x.name]));
  let venta = null;
  let nuevo = null;

  /** A nombre de quién sale: el que se eligió, el que se escribió, o Consumidor final. */
  const cliente = async () => {
    if (venta.clientId == null) return { name: t('pos.clientTypes.cf', 'Consumidor final'), nit: 'CF' };
    if (venta.clientId === nuevo?.id) return nuevo;
    return api.get(`/api/clients/${venta.clientId}`, { silent: true, fueraDePractica: true })
      .catch(() => ({ name: t('tour.pos.practiceClient', 'Cliente de práctica'), nit: 'CF' }));
  };

  const ticket = async () => {
    const { name: clientName, nit: clientNit } = await cliente();
    return ticketDePractica({
      session, clientName, clientNit: clientNit || 'CF', docNumber: t('tour.pos.practiceDoc', 'PRÁCTICA'),
      paymentMethod: venta.paymentMethod ?? venta.payments?.[0]?.method, payments: venta.payments ?? [],
      descuento: venta.discountTotal,
      renglones: venta.items.map((i) => ({
        description: nombres.get(i.productId) ?? `#${i.productId}`, quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount,
      })),
    });
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      if (ruta === '/api/cash-registers') return [turno];
      // La consulta a la SAT la cobra el certificador: practicar no la gasta.
      if (ruta === '/api/fel/receptor') return { estado: 'SIN_CONSULTA' };
      if (ruta === '/api/sales/0/ticket' && venta) return ticket();
      if (ruta === '/api/sales/0/ticket.pdf') return sinPdf(t);
      if (muestra) {
        if (ruta === '/api/products') return pagina(muestra.productos);
        if (ruta === '/api/categories') return muestra.categorias;
        if (ruta === '/api/stock') return [];
      }
      return undefined;
    }
    if (method !== 'POST') return undefined;
    if (ruta === '/api/promotions/apply') {
      // De paso trae los nombres de lo que hay en el carrito.
      (body?.items ?? []).forEach((i) => nombres.set(i.productId, i.name));
      return { promotions: [], lines: [], totalDiscount: 0 };
    }
    if (ruta === '/api/authorizations/evaluate') return { required: false };
    if (ruta === '/api/clients') {
      nuevo = { ...body, id: 0 };
      return nuevo;
    }
    if (ruta === '/api/sales') {
      venta = body;
      return { id: 0, docNumber: t('tour.pos.practiceDoc', 'PRÁCTICA') };
    }
    return undefined;
  };
}
