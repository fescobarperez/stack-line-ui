// Una tabla de productos sin descargar el catálogo: la página que se ve, su orden
// y sus filtros los resuelve el ERP. Úsalo con <DataTable remote={...}>.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listProducts, productSummary } from '../api/catalog.js';
import { mapProduct } from './useCatalog.js';

/** Lo escrito, cuando se deja de escribir un momento: una letra no es una búsqueda. */
function useAsentado(valor, ms = 250) {
  const [asentado, setAsentado] = useState(valor);
  useEffect(() => {
    if (valor === asentado) return undefined;
    // Al borrar todo no hay nada que esperar.
    const timer = setTimeout(() => setAsentado(valor), valor ? ms : 0);
    return () => clearTimeout(timer);
  }, [valor, asentado, ms]);
  return asentado;
}

const enVacio = { items: [], total: 0, loading: true, error: null };

/** @param {{search?: string, categoryId?: any, stock?: string, itemType?: string}} filtro */
export function useProductPage({ search = '', categoryId = null, stock = '', itemType = '' } = {}, { pageSize: inicial = 12 } = {}) {
  const texto = useAsentado(search.trim());
  const cual = JSON.stringify({ search: texto, categoryId, stock, itemType });
  const [vista, setVista] = useState({ cual, page: 0, pageSize: inicial, sort: null });
  const [state, setState] = useState(enVacio);
  const pedido = useRef(0);
  // Con otro filtro la página que se veía ya no significa nada: se empieza de nuevo.
  const page = vista.cual === cual ? vista.page : 0;
  const { pageSize, sort } = vista;
  const orden = sort ? `${sort.key}${sort.dir === 'desc' ? ',desc' : ''}` : '';

  const reload = useCallback(async () => {
    const id = ++pedido.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const pedir = (n) => listProducts({ ...JSON.parse(cual), sort: orden, page: n, size: pageSize });
      let r = await pedir(page);
      const total = Array.isArray(r) ? r.length : (r?.totalSize ?? r?.content?.length ?? 0);
      // Se borró lo último de la última página: se enseña la que quedó de última.
      const ultima = Math.max(0, Math.ceil(total / pageSize) - 1);
      if (page > ultima) {
        r = await pedir(ultima);
        if (id === pedido.current) setVista((v) => ({ ...v, cual, page: ultima }));
      }
      if (id !== pedido.current) return;
      setState({ items: (Array.isArray(r) ? r : (r?.content ?? [])).map(mapProduct), total, loading: false, error: null });
    } catch (error) {
      if (id === pedido.current) setState({ items: [], total: 0, loading: false, error });
    }
  }, [cual, orden, page, pageSize]);
  useEffect(() => { reload(); }, [reload]);

  return {
    ...state,
    reload,
    remote: { total: state.total, page, pageSize, sort, onChange: (cambio) => setVista((v) => ({ ...v, page, ...cambio, cual })) },
  };
}

const EN_CERO = { products: 0, stock: 0, valueCost: 0, valueAvg: 0, valueSale: 0, withAvgCost: 0, otherPurchaseUnit: 0 };

/**
 * Los totales de esos productos; con `filtro` nulo no se piden. `ver(texto)` da «—»
 * si no se pudieron traer: un cero se leería como que no hay nada.
 */
export function useProductSummary(filtro = {}) {
  const texto = useAsentado(filtro?.search?.trim() ?? '');
  const cual = filtro ? JSON.stringify({ ...filtro, search: texto }) : null;
  const [data, setData] = useState(EN_CERO);
  const [error, setError] = useState(null);
  const pedido = useRef(0);
  const reload = useCallback(async () => {
    const id = ++pedido.current;
    if (!cual) { setData(EN_CERO); setError(null); return; }
    try {
      const r = await productSummary(JSON.parse(cual));
      if (id !== pedido.current) return;
      setData(Object.fromEntries(Object.keys(EN_CERO).map((k) => [k, Number(r?.[k]) || 0])));
      setError(null);
    } catch (e) {
      if (id === pedido.current) { setData(EN_CERO); setError(e); }
    }
  }, [cual]);
  useEffect(() => { reload(); }, [reload]);
  return { ...data, reload, error, ver: (texto) => (error ? '—' : texto) };
}
