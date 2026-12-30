// El crédito del cliente de la venta: cuánto debe, cuánto le queda y cuándo vencería.
import { useCallback, useEffect, useState } from 'react';
import { getPosCredit } from '../api/pos.js';

/**
 * @param {number?} clientId
 * @param {boolean} activo  se lee cada vez que pasa a verdadero (al abrir el cobro):
 *   el cliente pudo pagar, o comprar en otra caja
 * @returns {{ credito: object|null, refrescar: Function }} nulo sin cliente, mientras carga o si no se pudo leer
 */
export function useClientCredit(clientId, activo) {
  const [estado, setEstado] = useState({ clientId: null, credito: null });
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (!activo || clientId == null) return undefined;
    let vigente = true;
    getPosCredit(clientId)
      .then((credito) => { if (vigente) setEstado({ clientId, credito }); })
      .catch(() => {});
    return () => { vigente = false; };
  }, [clientId, activo, vez]);
  // Lo del cliente anterior no se muestra mientras llega lo del nuevo.
  return { credito: estado.clientId === clientId ? estado.credito : null, refrescar: useCallback(() => setVez((n) => n + 1), []) };
}
