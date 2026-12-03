// Búsqueda de productos para un selector: mientras no se escribe, los que la
// pantalla ya tiene cargados; al escribir, los que coinciden en el servidor
// (la pantalla solo carga la primera página del catálogo). El elegido se
// conserva aunque deje de coincidir. Úsalo con <Autocomplete onQueryChange>.
import { useEffect, useMemo, useState } from 'react';
import { listProducts } from '../api/catalog.js';

export function useProductSearch(loaded = []) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null);
  const [chosen, setChosen] = useState(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setFound(null); return undefined; }
    let vivo = true;
    const timer = setTimeout(() => {
      listProducts({ search: q, size: 20 })
        .then((r) => { if (vivo) setFound(Array.isArray(r) ? r : (r?.content ?? [])); })
        .catch(() => { if (vivo) setFound([]); });
    }, 250);
    return () => { vivo = false; clearTimeout(timer); };
  }, [query]);

  const candidates = useMemo(() => {
    const base = found ?? loaded;
    return chosen && !base.some((p) => String(p.id) === String(chosen.id)) ? [chosen, ...base] : base;
  }, [found, loaded, chosen]);

  /** Recuerda el elegido (o lo olvida con null) y lo devuelve. */
  const remember = (id) => {
    const p = id == null || id === '' ? null : candidates.find((x) => String(x.id) === String(id)) || null;
    setChosen(p);
    return p;
  };

  return { candidates, setQuery, remember, chosen };
}
