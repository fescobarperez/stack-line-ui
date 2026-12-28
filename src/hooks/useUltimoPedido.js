// Al cambiar rápido de fecha o de filtro salen varios pedidos y no siempre
// contestan en orden: sin esto, el anterior podía quedar en pantalla.
//
//   const vale = nuevoPedido();
//   const r = await api();
//   if (!vale()) return;   // ya se pidió otra cosa
import { useCallback, useRef } from 'react';

export function useUltimoPedido() {
  const ultimo = useRef(0);
  return useCallback(() => {
    const este = ++ultimo.current;
    return () => este === ultimo.current;
  }, []);
}
