// Una lista de precios de ejemplo y otra que se crea. Ningún cliente cambia de
// precio: no se guarda nada.
import { centavos, ejemplos, pagina } from './practice.js';

export function practicaPriceLists({ t, logra }) {
  const n = ejemplos(t);
  const productos = [[n.cafe, 65], [n.agua, 6], [n.jugo, 14], [n.arroz, 32], [n.frijol, 11], [n.aceite, 28]]
    .map(([name, price], i) => ({ id: -1 - i, name, sku: `EJ-0${i + 1}`, price, unit: 'Unidad', itemType: 'sellable', saleUnits: [] }));
  let listas = [{ id: -1, name: t('tour.pricelists.sampleWholesale', 'Mayorista'), percentOff: 10, active: true, clients: 4 }];
  let propios = [{ id: -1, listId: -1, productId: -1, price: 55 }];

  const lista = (l) => ({ ...l, ownPrices: propios.filter((x) => x.listId === l.id).length });
  const propio = (x) => {
    const p = productos.find((y) => y.id === x.productId);
    const { percentOff } = listas.find((l) => l.id === x.listId);
    return { ...x, sku: p.sku, productName: p.name, unit: p.unit, saleUnitId: null, publicPrice: p.price, percentPrice: centavos(p.price * (1 - percentOff / 100)) };
  };
  const contiene = (texto, consulta, clave) => texto.toLowerCase().includes((new URLSearchParams(consulta).get(clave) ?? '').toLowerCase());

  return ({ path, method, body }) => {
    const [ruta, consulta] = path.split('?');
    if (method === 'GET' && ruta === '/api/products') return pagina(productos.filter((p) => contiene(`${p.name} ${p.sku}`, consulta, 'search')));
    if (ruta === '/api/price-lists') {
      if (method === 'GET') return listas.map(lista);
      if (method !== 'POST') return undefined;
      const nueva = listas.find((l) => l.name === body.name) ?? { id: -1 - listas.length, name: body.name, percentOff: body.percentOff ?? 0, active: true, clients: 0 };
      // La nueva va primero: es la que se abre en el paso siguiente.
      listas = [nueva, ...listas.filter((l) => l !== nueva)];
      logra('listaCreada');
      return lista(nueva);
    }
    const [, id, precios, precioId] = ruta.match(/^\/api\/price-lists\/(-?\d+)(\/prices)?(?:\/(-?\d+))?$/) ?? [];
    const una = listas.find((l) => l.id === Number(id));
    if (!una) return undefined;
    if (!precios) {
      if (method === 'PUT') { Object.assign(una, body); return lista(una); }
      if (method === 'DELETE') { listas = listas.filter((l) => l !== una); return null; }
      return undefined;
    }
    if (precioId) {
      if (method !== 'DELETE') return undefined;
      propios = propios.filter((x) => x.id !== Number(precioId));
      return null;
    }
    if (method === 'GET') return pagina(propios.filter((x) => x.listId === una.id).map(propio).filter((x) => contiene(x.productName, consulta, 'q')));
    if (method !== 'PUT') return undefined;
    const ya = propios.find((x) => x.listId === una.id && x.productId === body.productId);
    const x = ya ?? { id: -1 - propios.length, listId: una.id, productId: body.productId };
    x.price = body.price;
    if (!ya) propios = [x, ...propios];
    logra('propioPuesto');
    return propio(x);
  };
}
