// Programa de puntos: reglas, miembros y los movimientos de todos. 100% backend.
import { useCallback, useEffect, useState } from 'react';
import { getLoyaltyProgram, listLoyaltyAccounts, listLoyaltyMovements } from '../api/wave3.js';

const VACIO = { programa: null, miembros: [], movimientos: [], totalMovimientos: 0, loading: true, error: null };

export function useLoyalty() {
  const [state, setState] = useState(VACIO);

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const [programa, miembros, movs] = await Promise.all([getLoyaltyProgram(), listLoyaltyAccounts(), listLoyaltyMovements()]);
      setState({
        programa, miembros: miembros ?? [], movimientos: movs?.content ?? [],
        totalMovimientos: movs?.totalSize ?? 0, loading: false, error: null,
      });
    } catch (err) {
      setState({ ...VACIO, loading: false, error: err });
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  /** Trae la página siguiente de movimientos, más antiguos. */
  const cargarMas = async () => {
    const pagina = await listLoyaltyMovements({ page: Math.floor(state.movimientos.length / 100) });
    setState((s) => {
      // Una venta entre una página y otra corre las filas: no se repite ninguna.
      const vistos = new Set(s.movimientos.map((m) => m.id));
      return {
        ...s, totalMovimientos: pagina?.totalSize ?? s.totalMovimientos,
        movimientos: [...s.movimientos, ...(pagina?.content ?? []).filter((m) => !vistos.has(m.id))],
      };
    });
  };

  return { ...state, reload, cargarMas };
}
