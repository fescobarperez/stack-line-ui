// Stackline — Asistente: en qué va la autorización que pidió una tarjeta.
//
// El agente deja la solicitud en la bandeja del ERP y no avisa cuando la
// resuelven: la tarjeta pregunta al ERP cada 20 s mientras siga pendiente, y
// al volver a la pestaña. Resuelta, deja de preguntar.
import { useEffect, useState } from 'react';
import { getAuthorization } from '../api/authorizations.js';

export const CADA_MS = 20000;

/** @param {number|null} id  solicitud a seguir; null si la tarjeta no espera ninguna */
export function useSolicitud(id) {
  const [solicitud, setSolicitud] = useState(null);
  const [error, setError] = useState(false);
  const actual = id != null && String(solicitud?.id) === String(id) ? solicitud : null;
  const resuelta = Boolean(actual && actual.status !== 'pending');

  useEffect(() => {
    if (id == null || resuelta) return undefined;
    let vigente = true;
    const consultar = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const r = await getAuthorization(id);
        if (vigente) { setSolicitud(r); setError(false); }
      } catch {
        // Se vuelve a intentar sola; mientras tanto Registrar queda disponible
        // y el agente responde en qué va.
        if (vigente) setError(true);
      }
    };
    consultar();
    const timer = setInterval(consultar, CADA_MS);
    document.addEventListener('visibilitychange', consultar);
    return () => {
      vigente = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', consultar);
    };
  }, [id, resuelta]);

  return { solicitud: actual, error };
}
