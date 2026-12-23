// Stackline — Autorizaciones ya resueltas, por páginas
//
// A diferencia de la bandeja de pendientes, el historial no deja de crecer: se
// pide por tramos y `cargarMas` agrega el siguiente. `total` es el del
// servidor, no el de lo cargado.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listAuthorizationHistory } from '../api/authorizations.js';

const TRAMO = 50;

export function useAuthorizationHistory(status) {
  const [estado, setEstado] = useState({ items: [], total: null, page: 0, loading: true, error: null });
  // Un refresco a mitad de un «cargar más» deja vieja la respuesta que falta.
  const vigente = useRef(0);

  const pedir = useCallback(async (page) => {
    const turno = ++vigente.current;
    setEstado((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await listAuthorizationHistory({ status, page, size: TRAMO });
      if (turno !== vigente.current) return;
      setEstado((s) => {
        const nuevas = r?.content ?? [];
        const ya = page === 0 ? [] : s.items;
        const vistas = new Set(ya.map((x) => x.id));
        const items = [...ya, ...nuevas.filter((x) => !vistas.has(x.id))];
        return { items, total: r?.totalSize ?? items.length, page, loading: false, error: null };
      });
    } catch (error) {
      if (turno === vigente.current) setEstado((s) => ({ ...s, loading: false, error }));
    }
  }, [status]);

  const reload = useCallback(() => pedir(0), [pedir]);
  useEffect(() => { reload(); }, [reload]);

  return {
    ...estado,
    reload,
    cargarMas: () => pedir(estado.page + 1),
    hayMas: estado.total != null && estado.items.length < estado.total,
  };
}

export default useAuthorizationHistory;
