// La bodega de ejemplo que comparten las prácticas de Inventario: dos
// sucursales, dos proveedores y unos cuantos productos con existencias. Lo que
// se registra en la práctica se mueve aquí, como lo haría el ERP.
//
// Los id van en negativo: ninguno puede ser el de un registro de verdad.
import { ApiError } from '../api/client.js';
import { ejemplos, pagina } from './practice.js';

export const CENTRAL = -1;
export const NORTE = -2;

const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const conId = (nombres) => nombres.map((name, i) => ({ id: -1 - i, name }));

/** Lo que vende una tienda: [nombre, categoría, costo, precio, mínimo, [en Central, en Norte], proveedores]. */
const deTienda = (n) => ({
  categorias: [n.abarrotes, n.bebidas],
  productos: [
    [n.cafe, -1, 42, 65, 10, [24, 12], { [-1]: 42 }],
    [n.arroz, -1, 21, 32, 20, [40, 25], { [-1]: 21, [-2]: 22.5 }],
    [n.aceite, -1, 19, 28, 15, [4, 5], { [-2]: 19 }],
    [n.agua, -2, 3.5, 6, 30, [60, 48], { [-1]: 3.5 }],
    [n.jugo, -2, 8, 14, 12, [18, 10], { [-2]: 8 }],
  ],
});

/** Un catálogo de unidades de medida. */
export const unidadesDeEjemplo = (t) => [
  ['UND', t('tour.uom.sampleUnit', 'Unidad'), 'und', 'count', true], ['LB', t('tour.uom.samplePound', 'Libra'), 'lb', 'weight'], ['KG', t('tour.uom.sampleKilo', 'Kilogramo'), 'kg', 'weight'],
  ['LT', t('tour.uom.sampleLiter', 'Litro'), 'L', 'volume'], ['CJ', t('tour.uom.sampleBox', 'Caja'), 'cj', 'pack'],
].map(([code, name, symbol, uomType, isBase = false], i) => ({ id: -1 - i, code, name, symbol, uomType, isBase, active: true, sellStep: uomType === 'weight' ? 0.25 : 1 }));

const sinUnidades = ({ saleUnits, ...datos }) => datos;

/** @param {Function} armar  (nombres) => { categorias, productos }, si no es la tienda */
export function bodegaDePractica(t, armar = deTienda) {
  const n = ejemplos(t);
  const muestra = armar(n);
  const sucursales = conId([n.sucursal, n.sucursal2]).map((s) => ({ ...s, status: 'active' }));
  let proveedores = conId([n.proveedor, n.proveedor2]).map((s) => ({ ...s, status: 'active' }));
  let categorias = conId(muestra.categorias).map((c) => ({ ...c, parentId: null }));
  /** `${producto}/${sucursal}` → cuánto hay. */
  const hay = new Map();

  const conNombres = (p) => ({
    ...p,
    categoryName: categorias.find((c) => c.id === p.categoryId)?.name ?? null,
    suppliers: p.suppliers.map((s) => ({ ...s, supplierName: proveedores.find((x) => x.id === s.supplierId)?.name })),
    stock: total(p),
  });
  let productos = muestra.productos.map(([name, categoryId, cost, price, minStock, existencias, costos], i) => {
    const id = -1 - i;
    existencias.forEach((q, s) => hay.set(`${id}/${sucursales[s].id}`, q));
    return {
      id, sku: `EJ-${i + 1}`, name, categoryId, cost, avgCost: cost, price, minStock, unit: 'Unidad', purchaseFactor: 1,
      brand: '', barcodes: [], sellStep: 1, itemType: 'sellable', tracksStock: true, status: 'ACTIVE', lotControl: 'none', ...muestra.comunes,
      suppliers: Object.entries(costos).map(([s, unitCost], k) => ({ supplierId: Number(s), unitCost, preferred: k === 0 })),
    };
  });

  const nuevoId = (filas) => Math.min(0, ...filas.map((f) => f.id)) - 1;
  const producto = (id) => productos.find((p) => p.id === Number(id));
  const sucursal = (id) => sucursales.find((s) => s.id === Number(id));
  const enSucursal = (p, s) => hay.get(`${p}/${s}`) ?? 0;
  /** Lo que hay entre todas; de un producto o de su id. */
  const total = (p) => sucursales.reduce((suma, s) => suma + enSucursal(p?.id ?? p, s.id), 0);
  const existencias = () => productos.flatMap((p) => sucursales
    .filter((s) => hay.has(`${p.id}/${s.id}`))
    .map((s, i) => ({
      id: p.id * 10 - i, productId: p.id, sku: p.sku, productName: p.name, branchId: s.id, branchName: s.name,
      quantity: enSucursal(p.id, s.id), available: enSucursal(p.id, s.id), batch: '', expiry: null, lotId: null, expired: false, locationId: null,
    })));

  /** Los que cumplen lo que pide la pantalla, como los daría el ERP. */
  const buscar = (q) => {
    // En el ERP lo que propuso el asistente va aparte; aquí no hay nada por revisar.
    if (q.get('review')) return [];
    const palabras = sinTildes(q.get('search')).split(/\s+/).filter(Boolean);
    const lista = productos.map(conNombres).filter((p) => {
      const texto = sinTildes([p.name, p.sku, p.brand, p.categoryName, ...(p.barcodes ?? [])].join(' '));
      const nivel = !p.tracksStock ? 'ok' : p.stock <= 0 ? 'out' : p.stock < Number(p.minStock || 0) ? 'low' : 'ok';
      return (!q.get('itemType') || p.itemType === q.get('itemType')) && (!q.get('categoryId') || String(p.categoryId) === q.get('categoryId'))
        && (!q.get('stock') || q.get('stock') === nivel) && palabras.every((x) => texto.includes(x));
    });
    const [por, sentido] = (q.get('sort') ?? '').split(',');
    if (!por) return lista;
    const valor = (p) => ({ category: p.categoryName, margin: p.price ? (p.price - p.cost) / p.price : null }[por] ?? p[por] ?? '');
    const signo = sentido === 'desc' ? -1 : 1;
    return lista.sort((a, b) => signo * (typeof valor(a) === 'number' ? valor(a) - valor(b) : String(valor(a)).localeCompare(String(valor(b)), 'es')));
  };
  /** Una página de esa lista, con el total de todas. */
  const porPagina = (filas, q) => {
    const size = Number(q.get('size')) || filas.length;
    const desde = (Number(q.get('page')) || 0) * size;
    return { ...pagina(filas.slice(desde, desde + size)), totalSize: filas.length };
  };
  const totales = (filas) => {
    const suma = (de) => filas.reduce((s, p) => s + de(p), 0);
    return {
      products: filas.length, stock: suma((p) => p.stock), valueCost: suma((p) => p.stock * p.cost), valueAvg: suma((p) => p.stock * (p.avgCost || p.cost)),
      valueSale: suma((p) => p.stock * p.price), withAvgCost: filas.filter((p) => p.avgCost).length,
      otherPurchaseUnit: filas.filter((p) => p.purchaseUnit || p.purchaseFactor !== 1).length,
    };
  };

  return {
    sucursales,
    producto,
    sucursal,
    proveedor: (id) => proveedores.find((x) => x.id === Number(id)),
    productos: () => productos,
    categorias: () => categorias,
    enSucursal,
    total,
    existencias,

    /** Entra (o sale, en negativo) de una sucursal. */
    mover(idProducto, idSucursal, cantidad) {
      const queda = enSucursal(Number(idProducto), Number(idSucursal)) + Number(cantidad);
      if (queda < 0) {
        throw new ApiError(409, t('tour.notEnough', 'No hay tantas existencias de {{producto}} en {{sucursal}}.', {
          producto: producto(idProducto).name, sucursal: sucursal(idSucursal).name,
        }));
      }
      hay.set(`${Number(idProducto)}/${Number(idSucursal)}`, queda);
    },

    /** Da de alta un producto (ProductRequest). Va primero, para verlo sin buscarlo; dos toques no lo repiten. */
    agregar({ categoryId, supplierId, supplierCost, ...datos }) {
      const ya = productos.find((p) => p.sku === datos.sku);
      if (ya) return ya;
      const nuevo = conNombres({
        // El ERP las devuelve con su id; aquí se les pone uno.
        saleUnits: conId((datos.saleUnits ?? []).map((u) => u.name)).map((u, i) => ({ ...datos.saleUnits[i], id: u.id, active: true })),
        purchaseFactor: 1, tracksStock: datos.itemType !== 'service', ...sinUnidades(datos), sellStep: datos.sellStep ?? 1,
        id: nuevoId(productos), avgCost: null, categoryId: categoryId == null ? null : Number(categoryId),
        suppliers: supplierId ? [{ supplierId, unitCost: supplierCost, preferred: true }] : [],
      });
      productos = [nuevo, ...productos];
      return nuevo;
    },
    /** `cambio`: lo que cambia del producto. */
    cambiar(id, cambio) {
      productos = productos.map((p) => (p.id === Number(id) ? conNombres({ ...p, ...cambio }) : p));
      return producto(id);
    },
    agregarProveedor(datos) {
      proveedores = [...proveedores, { ...datos, id: nuevoId(proveedores) }];
      return proveedores.at(-1);
    },
    agregarCategoria(datos) {
      categorias = [...categorias, { ...datos, id: nuevoId(categorias) }];
      return categorias.at(-1);
    },
    cambiarCategoria(id, datos) {
      categorias = categorias.map((c) => (c.id === Number(id) ? { ...c, ...datos } : c));
      return categorias.find((c) => c.id === Number(id));
    },

    /** Las lecturas que hacen casi todas las pantallas de Inventario; `undefined` si no es una de ellas. */
    lee(path) {
      const [ruta, consulta] = path.split('?');
      const q = new URLSearchParams(consulta);
      if (ruta === '/api/products') return porPagina(buscar(q), q);
      if (ruta === '/api/products/summary') return totales(buscar(q));
      if (ruta === '/api/products/review-count') return { pending: 0 };
      if (ruta === '/api/categories') return categorias;
      if (ruta === '/api/branches') return sucursales;
      if (ruta === '/api/suppliers') return pagina(proveedores);
      if (ruta === '/api/uom/units') return unidadesDeEjemplo(t);
      if (ruta === '/api/stock/locations') return [];
      if (ruta === '/api/stock') return existencias().filter((r) => !q.get('productId') || r.productId === Number(q.get('productId')));
      return undefined;
    },
  };
}
