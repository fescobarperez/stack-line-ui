// Historiales que crecen sin fin: partidas, bitácora. Trae los más recientes por
// tramos y dice cuántos hay en total, para que la pantalla avise si faltan
// (ver components/HistorialParcial.jsx).
import { useCallback, useEffect, useRef, useState } from 'react';
import { primeras } from '../api/pages.js';

/** Filas por tramo: cubre a la mayoría de las empresas sin pedir años de historia de una vez. */
export const TRAMO = 1000;

const igual = (x) => x;

/**
 * @param pedir función paginada del API, fija entre renders
 * @param mapa  forma de cada fila para la pantalla, también fija
 */
export function useHistorial(pedir, { mapa = igual, tramo = TRAMO } = {}) {
  const [state, setState] = useState({ items: [], total: 0, loading: true, error: null });
  const [tope, setTope] = useState(tramo);
  const pedido = useRef(0);

  const reload = useCallback(async () => {
    const n = ++pedido.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const { items, total } = await primeras(pedir, tope);
      if (n === pedido.current) setState({ items: items.map(mapa), total, loading: false, error: null });
    } catch (err) {
      if (n === pedido.current) setState({ items: [], total: 0, loading: false, error: err });
    }
  }, [pedir, mapa, tope]);
  useEffect(() => { reload(); }, [reload]);

  const cargarMas = useCallback(() => setTope((n) => n + tramo), [tramo]);
  return { ...state, reload, cargarMas };
}
