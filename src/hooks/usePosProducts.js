// Los productos de la caja. No baja el catálogo: pide de 40 en 40 lo que se ve,
// y busca en el ERP, que encuentra por código de barras, SKU, nombre, marca,
// categoría, descripción o código del proveedor.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listPosProducts } from '../api/pos.js';
import { leerEscalones } from '../lib/precios.js';

const POR_PAGINA = 40;
const MAX_IDS = 100;
/** Lo que se espera mientras se escribe, para no pedir una búsqueda por letra. */
const PAUSA = 200;
/** Con una letra coincidiría casi todo. */
export const MIN_TEXTO = 2;

const mapear = (p) => ({
  id: p.id, sku: p.sku, name: p.name, brand: p.brand ?? '',
  cat: p.categoryId, catName: p.categoryName ?? null,
  // El público, y los que bajan de ahí para el cliente de la venta (ver lib/precios.js).
  price: Number(p.price || 0), tiers: leerEscalones(p.tiers), unit: p.unit,
  /** «Se vende de a»: 1 = solo enteros. */
  step: Number(p.sellStep) || 1,
  /** En qué otras unidades se vende, y de cuál es el código que se buscó (ver lib/unidadesDeVenta.js). */
  units: (p.saleUnits ?? []).map((u) => ({
    id: u.id, name: u.name, factor: Number(u.factor), price: Number(u.price || 0), tiers: leerEscalones(u.tiers),
    step: Number(u.sellStep) || 1, preferred: Boolean(u.preferred),
  })),
  scannedUnitId: p.scannedUnitId ?? null,
  /** Con lotes, sin existencia no se vende nunca. */
  lots: Boolean(p.usesLots),
  tracksStock: p.tracksStock !== false, min: Number(p.minStock || 0),
  stock: Number(p.stock || 0), elsewhere: Number(p.stockElsewhere || 0),
  imageVersion: p.imageVersion ?? null, exact: Boolean(p.exact),
});
const leer = (r) => {
  const items = (Array.isArray(r) ? r : (r?.content ?? [])).map(mapear);
  return { items, total: r?.totalSize ?? items.length };
};

/**
 * @param {string}  p.query       lo que se está escribiendo; con texto busca en todo el catálogo
 * @param {number?} p.categoryId  solo cuenta sin texto
 * @param {number?} p.branchId    de qué sucursal es la existencia
 * @param {number?} p.clientId    a quién se le vende: de él son los precios
 * @param {boolean} p.listo       falso mientras no se sabe la sucursal: así no se pide dos veces
 */
export function usePosProducts({ query = '', categoryId = null, branchId = null, clientId = null, listo = true }) {
  const q = query.trim().length < MIN_TEXTO ? '' : query.trim();
  const categoria = q ? null : categoryId;
  const [estado, setEstado] = useState({ items: [], total: 0, loading: true, loadingMore: false, masFallo: false, error: null });
  const [intento, setIntento] = useState(0);
  const turno = useRef(0);
  const enPantalla = useRef(null);
  const pagina = useRef(0);
  const clave = JSON.stringify([q, categoria, branchId, clientId, intento]);

  useEffect(() => {
    if (!listo) return undefined;
    const mio = ++turno.current;
    // Escanear escribe y borra el campo de golpe: lo que ya se ve no se vuelve a pedir.
    if (enPantalla.current === clave) { setEstado((s) => ({ ...s, loading: false })); return undefined; }
    setEstado((s) => ({ ...s, loading: true }));
    const reloj = setTimeout(() => {
      listPosProducts({ q, categoryId: categoria, branchId, clientId, size: POR_PAGINA })
        .then((r) => {
          if (mio !== turno.current) return;
          enPantalla.current = clave;
          pagina.current = 0;
          setEstado({ ...leer(r), loading: false, loadingMore: false, masFallo: false, error: null });
        })
        .catch((error) => {
          if (mio !== turno.current) return;
          enPantalla.current = null;
          setEstado({ items: [], total: 0, loading: false, loadingMore: false, masFallo: false, error });
        });
    }, q ? PAUSA : 0);
    return () => clearTimeout(reloj);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, listo]);

  const { items, total, loading, loadingMore } = estado;
  const hasMore = items.length < total;
  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const mio = turno.current;
    setEstado((s) => ({ ...s, loadingMore: true, masFallo: false }));
    try {
      const r = leer(await listPosProducts({ q, categoryId: categoria, branchId, clientId, page: pagina.current + 1, size: POR_PAGINA }));
      if (mio !== turno.current) return;
      pagina.current += 1;
      setEstado((s) => {
        const ya = new Set(s.items.map((x) => x.id));
        const nuevos = r.items.filter((x) => !ya.has(x.id));
        // Si no trajo nada nuevo, no hay más que pedir aunque el total diga otra cosa.
        return { ...s, items: [...s.items, ...nuevos], total: nuevos.length ? r.total : s.items.length, loadingMore: false };
      });
    } catch {
      // Ya no se pide sola: se queda el botón para volver a intentar.
      if (mio === turno.current) setEstado((s) => ({ ...s, loadingMore: false, masFallo: true }));
    }
  }, [loading, loadingMore, hasMore, q, categoria, branchId, clientId]);

  /** Lo que coincide con un texto, sin esperar ni tocar lo que se ve: para el lector y para Enter. */
  const buscar = useCallback(async (texto) => leer(await listPosProducts({ q: texto, branchId, clientId, size: 2 })), [branchId, clientId]);

  /** Justo esos productos, con los precios de un cliente: los del carrito al cambiarlo y antes de cobrar. */
  const leerVarios = useCallback(async (ids, deCliente) => {
    const tandas = [];
    for (let i = 0; i < ids.length; i += MAX_IDS) tandas.push(ids.slice(i, i + MAX_IDS));
    const partes = await Promise.all(tandas.map((x) => listPosProducts({ ids: x, branchId, clientId: deCliente, size: MAX_IDS })));
    return partes.flatMap((r) => leer(r).items);
  }, [branchId]);

  /** Vuelve a leer la existencia de estos productos, si están a la vista. */
  const refrescar = useCallback(async (ids) => {
    const visibles = items.filter((x) => ids.includes(x.id)).map((x) => x.id);
    try {
      const nuevo = new Map((await leerVarios(visibles)).map((x) => [x.id, x]));
      setEstado((s) => ({
        ...s, items: s.items.map((x) => (nuevo.has(x.id) ? { ...x, stock: nuevo.get(x.id).stock, elsewhere: nuevo.get(x.id).elsewhere } : x)),
      }));
    } catch { /* la venta ya se hizo; la existencia se verá al volver a buscar */ }
  }, [items, leerVarios]);

  return { ...estado, hasMore, loadMore, buscar, leerVarios, refrescar, reintentar: () => setIntento((n) => n + 1) };
}
