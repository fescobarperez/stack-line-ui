// Las listas de precios de la empresa y los precios propios de una.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listOwnPrices, listPriceLists } from '../api/priceLists.js';

/** @param {boolean} activo  falso si el plan no las trae: no se piden */
export function usePriceLists(activo = true) {
  const [estado, setEstado] = useState({ items: [], loading: activo, error: null });
  const reload = useCallback(async () => {
    if (!activo) return;
    try {
      const r = await listPriceLists();
      setEstado({ items: Array.isArray(r) ? r : [], loading: false, error: null });
    } catch (error) {
      setEstado({ items: [], loading: false, error });
    }
  }, [activo]);
  useEffect(() => { reload(); }, [reload]);
  return { ...estado, reload };
}

const POR_PAGINA = 12;

/** Una página de los precios propios de la lista, con lo que pide <DataTable remote={…}>. */
export function useOwnPrices(listId, q) {
  const [estado, setEstado] = useState({ items: [], total: 0, loading: true, error: null });
  const [vista, setVista] = useState({ page: 0, pageSize: POR_PAGINA });
  const [intento, setIntento] = useState(0);
  const turno = useRef(0);
  const texto = q.trim();
  useEffect(() => { setVista((v) => ({ ...v, page: 0 })); }, [texto, listId]);
  useEffect(() => {
    const mio = ++turno.current;
    const reloj = setTimeout(() => {
      listOwnPrices(listId, { q: texto, page: vista.page, size: vista.pageSize })
        .then((r) => { if (mio === turno.current) setEstado({ items: r?.content ?? [], total: r?.totalSize ?? 0, loading: false, error: null }); })
        .catch((error) => { if (mio === turno.current) setEstado({ items: [], total: 0, loading: false, error }); });
    }, texto ? 250 : 0);
    return () => clearTimeout(reloj);
  }, [listId, texto, vista, intento]);
  return {
    ...estado,
    reload: () => setIntento((n) => n + 1),
    remote: { total: estado.total, page: vista.page, pageSize: vista.pageSize, sort: null, onChange: (c) => setVista((v) => ({ page: c.page ?? 0, pageSize: c.pageSize ?? v.pageSize })) },
  };
}
