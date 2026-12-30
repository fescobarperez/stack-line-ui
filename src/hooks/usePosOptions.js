// Cómo vende la caja de la empresa: Configuración → Punto de venta.
import { useCallback, useEffect, useState } from 'react';
import { getPosOptions } from '../api/pos.js';
import { SIN_EXISTENCIA } from '../lib/existencia.js';

/** Lo que vale sin guardar nada, igual que en el ERP (PosOptions). */
const DE_SIEMPRE = { creditEnabled: false, creditRequiresLimit: true, stockPolicy: SIN_EXISTENCIA.AVISAR };

/**
 * Si no se pueden leer, la caja vende como siempre y el ERP decide al registrar.
 * `refrescar` las vuelve a leer al abrir el cobro: pudieron cambiar con la caja abierta.
 */
export function usePosOptions() {
  const [opciones, setOpciones] = useState(DE_SIEMPRE);
  const refrescar = useCallback(
    () => getPosOptions().then((r) => setOpciones({ ...DE_SIEMPRE, ...r })).catch(() => {}), [],
  );
  useEffect(() => { refrescar(); }, [refrescar]);
  return { ...opciones, refrescar };
}
