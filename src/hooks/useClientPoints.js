// Los puntos del cliente elegido en la venta.
import { useCallback, useEffect, useState } from 'react';
import { createLoyaltyAccount, getLoyaltyProgram, listLoyaltyAccounts } from '../api/wave3.js';
import { screenEnabled } from '../lib/modules.js';

const NADA = { clientId: null, programa: null, cuenta: null };

/**
 * { programa, cuenta, inscribir }: `programa` es null mientras carga, sin
 * cliente o si el plan no trae puntos; `cuenta` es null si no está inscrito.
 * Si falla la consulta se vende igual, sin puntos a la vista.
 */
export function useClientPoints(clientId) {
  const [estado, setEstado] = useState(NADA);
  const activo = clientId != null && screenEnabled('loyalty');

  useEffect(() => {
    if (!activo) { setEstado(NADA); return undefined; }
    let vigente = true;
    setEstado(NADA);
    Promise.all([getLoyaltyProgram(), listLoyaltyAccounts({ clientId })])
      .then(([programa, cuentas]) => { if (vigente) setEstado({ clientId, programa, cuenta: cuentas?.[0] ?? null }); })
      .catch(() => {});
    return () => { vigente = false; };
  }, [clientId, activo]);

  const inscribir = useCallback(async () => {
    const cuenta = await createLoyaltyAccount({ clientId });
    setEstado((e) => (e.clientId === clientId ? { ...e, cuenta } : e));
    return cuenta;
  }, [clientId]);

  // Al cambiar de cliente, el efecto corre después de pintar: lo del anterior no se muestra.
  return { ...(estado.clientId === clientId ? estado : NADA), inscribir };
}
