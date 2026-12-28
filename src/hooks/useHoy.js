// El día de hoy (YYYY-MM-DD), que avanza solo: una pantalla que se queda abierta
// de un día para otro no puede seguir contando los vencimientos desde ayer.
import { useEffect, useState } from 'react';
import { hoyISO } from '../lib/fechas.js';

export function useHoy() {
  const [hoy, setHoy] = useState(hoyISO);
  useEffect(() => {
    const revisar = () => setHoy(hoyISO());
    const id = setInterval(revisar, 60_000);
    // Con la pestaña oculta el navegador frena los relojes: se revisa al volver.
    document.addEventListener('visibilitychange', revisar);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', revisar); };
  }, []);
  return hoy;
}
