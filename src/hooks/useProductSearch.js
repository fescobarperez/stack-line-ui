// Búsqueda de productos para un selector: mientras no se escribe, los que la
// pantalla ya tiene cargados; al escribir, los que coinciden en el servidor
// (ninguna pantalla carga el catálogo). El elegido se conserva aunque deje de
// coincidir. Úsalo con <Autocomplete onQueryChange> o con components/ProductPicker.jsx.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { listProducts } from '../api/catalog.js';

const filas = (r) => (Array.isArray(r) ? r : (r?.content ?? []));

/** Los que tienen justo ese código de barras o ese SKU. */
const conCodigo = (lista, texto) => {
  const codigo = texto.trim().toUpperCase();
  return lista.filter((p) => [p.sku, ...(p.barcodes ?? [])].some((c) => String(c ?? '').toUpperCase() === codigo));
};

/** El que dice un texto escrito o escaneado: el de ese código o, si no, el único que coincide. */
export async function productoDe(texto, opts = {}) {
  const lista = filas(await listProducts({ search: texto.trim(), size: 20, ...opts }));
  const exactos = conCodigo(lista, texto);
  if (exactos.length === 1) return exactos[0];
  return lista.length === 1 ? lista[0] : null;
}

/**
 * @param {object[]} loaded       los que se ofrecen antes de escribir
 * @param {boolean} opts.sugerir  sin `loaded`, pide unos cuantos para no abrir una lista vacía
 * @param {string}  opts.itemType solo los de ese tipo; sin él, todos
 */
export function useProductSearch(loaded = [], { sugerir = false, itemType } = {}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [sugeridos, setSugeridos] = useState([]);

  useEffect(() => {
    if (!sugerir) return undefined;
    let vivo = true;
    listProducts({ size: 20, itemType }).then((r) => { if (vivo) setSugeridos(filas(r)); }).catch(() => {});
    return () => { vivo = false; };
  }, [sugerir, itemType]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setFound(null); return undefined; }
    let vivo = true;
    const timer = setTimeout(() => {
      listProducts({ search: q, size: 20, itemType })
        .then((r) => { if (vivo) setFound(filas(r)); })
        .catch(() => { if (vivo) setFound([]); });
    }, 250);
    return () => { vivo = false; clearTimeout(timer); };
  }, [query, itemType]);

  const candidates = useMemo(() => {
    const base = found ?? (loaded.length ? loaded : sugeridos);
    return chosen && !base.some((p) => String(p.id) === String(chosen.id)) ? [chosen, ...base] : base;
  }, [found, loaded, sugeridos, chosen]);

  /** Recuerda el elegido (o lo olvida con null) y lo devuelve. */
  const remember = useCallback((id) => {
    const p = id == null || id === '' ? null : candidates.find((x) => String(x.id) === String(id)) || null;
    setChosen(p);
    return p;
  }, [candidates]);

  return { candidates, found, setQuery, remember, chosen };
}
