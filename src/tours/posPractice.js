// Quien contesta en lugar del servidor durante la venta de práctica.
//
// Contesta lo que la venta necesita; las demás lecturas (productos, clientes)
// van al ERP y son las de la empresa. Una escritura que no esté aquí la rechaza
// client.js: agregar una llamada nueva al POS nunca puede guardar desde la práctica.
import { api } from '../api/client.js';
import { hoyISO } from '../lib/fechas.js';
import { claveDe } from '../lib/unidadesDeVenta.js';
import { ejemplos, pagina, sinPdf, ticketDePractica } from './practice.js';
import { documentoDePractica } from './practiceTicket.js';

/** Solo para la empresa que todavía no tiene productos: sin ellos no hay qué enseñar. */
function catalogo(t) {
  const n = ejemplos(t);
  const categorias = [{ id: 1, name: n.bebidas, status: 'active' }, { id: 2, name: n.abarrotes, status: 'active' }];
  const productos = [[n.cafe, 2, 65], [n.agua, 1, 6], [n.jugo, 1, 14], [n.arroz, 2, 32], [n.frijol, 2, 11], [n.aceite, 2, 28]]
    .map(([name, categoryId, price], i) => ({
      id: i + 1, sku: `EJ-${i + 1}`, name, categoryId, categoryName: categorias[categoryId - 1].name,
      price, unit: 'Unidad', sellStep: 1, minStock: 0, tracksStock: false, saleUnits: [],
    }));
  // El agua también se vende por caja: así se ve cómo se cambia la unidad de un renglón.
  // Y el arroz baja de precio desde 10: la caja lo avisa.
  productos[3].tiers = [{ min: 10, price: 29.5, source: 'volume' }];
  productos[1].saleUnits = [{ id: 1, name: 'Caja', factor: 24, price: 130, sellStep: 1, preferred: false }];
  return { categorias, productos };
}

/** El buscador de la caja sobre los productos de ejemplo: por nombre, código o categoría, o los que se pidan. */
function buscarEnMuestra({ productos }, path) {
  const p = new URLSearchParams(path.split('?')[1] ?? '');
  const palabras = (p.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const categoria = p.get('categoryId');
  const ids = p.getAll('ids');
  const hay = productos.filter((x) => (ids.length ? ids.includes(String(x.id))
    : (!categoria || String(x.categoryId) === categoria)
      && palabras.every((w) => `${x.name} ${x.sku} ${x.categoryName}`.toLowerCase().includes(w))));
  return pagina(hay.map((x) => ({ ...x, exact: palabras.length === 1 && x.sku.toLowerCase() === palabras[0] })));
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

  /** En qué unidad salió cada renglón: la venta solo lleva el id de la unidad. */
  const unidades = async () => {
    const p = new URLSearchParams({ size: '100' });
    new Set(venta.items.map((i) => i.productId)).forEach((id) => p.append('ids', String(id)));
    const productos = muestra?.productos ?? await api.get(`/api/pos/products?${p}`, { silent: true, fueraDePractica: true })
      .then((r) => r?.content ?? []).catch(() => []);
    return new Map(productos.flatMap((x) => [[claveDe(x.id), x.unit], ...(x.saleUnits ?? []).map((u) => [claveDe(x.id, u.id), u.name])]));
  };

  /** Al crédito: cuándo vencería, según el plazo del cliente. */
  const fiado = async () => (venta.credit ? {
    signature: true,
    dueDate: (await api.get(`/api/pos/credit?clientId=${venta.clientId}`, { silent: true, fueraDePractica: true }).catch(() => null))?.dueDate ?? null,
  } : null);

  const ticket = async () => {
    const [{ name: clientName, nit: clientNit }, unidad, onCredit] = await Promise.all([cliente(), unidades(), fiado()]);
    return ticketDePractica({
      session, clientName, clientNit: clientNit || 'CF', docNumber: t('tour.pos.practiceDoc', 'PRÁCTICA'),
      paymentMethod: venta.paymentMethod ?? venta.payments?.[0]?.method, payments: venta.payments ?? [],
      descuento: venta.discountTotal, credit: Boolean(venta.credit), onCredit,
      renglones: venta.items.map((i) => ({
        description: nombres.get(i.productId) ?? `#${i.productId}`, unit: unidad.get(claveDe(i.productId, i.saleUnitId)), quantity: i.quantity, unitPrice: i.unitPrice, discount: i.discount,
      })),
    });
  };

  return ({ path, method, body }) => {
    const ruta = path.split('?')[0];
    if (method === 'GET') {
      if (ruta === '/api/cash-registers') return [turno];
      // Como vende la empresa, menos lo de la existencia: practicar no saca nada
      // de bodega, y sin existencia no se podría terminar la venta.
      if (ruta === '/api/pos/options') {
        return api.get(path, { silent: true, fueraDePractica: true }).catch(() => ({})).then((o) => ({ ...o, stockPolicy: 'avisar' }));
      }
      // La consulta a la SAT la cobra el certificador: practicar no la gasta.
      if (ruta === '/api/fel/receptor') return { estado: 'SIN_CONSULTA' };
      if (ruta === '/api/sales/0/document' && venta) return ticket().then((v) => documentoDePractica(v, path));
      if (ruta === '/api/sales/0/ticket.pdf') return sinPdf(t);
      if (muestra) {
        if (ruta === '/api/pos/products') return buscarEnMuestra(muestra, path);
        if (ruta === '/api/categories') return muestra.categorias;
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
