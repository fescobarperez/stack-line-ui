// Lo que la pantalla le cuenta al recorrido: qué está pasando en ella y qué se
// puede hacer por la persona. Va en una referencia, no en estado: la pantalla
// la actualiza en cada render y el recorrido la lee cuando la necesita.
import { createContext, useContext, useEffect, useRef } from 'react';

export const TourContext = createContext(null);

/**
 * Publica el estado y las acciones de la pantalla. Fuera de la app (en pruebas) no hace nada.
 *
 * Un diálogo suyo publica lo propio llamándola también: se juntan, y al
 * cerrarse se quita solo lo de él. Cada uno usa nombres distintos.
 *
 * La pantalla tiene que publicar `busy`: hay trabajo a medias que se perdería
 * al empezar un recorrido, que arranca con la pantalla limpia.
 */
export function useTourScreen(parte) {
  const ref = useContext(TourContext);
  const mias = useRef([]);
  useEffect(() => {
    if (!ref) return;
    mias.current = Object.keys(parte);
    ref.current = { ...ref.current, ...parte };
  });
  useEffect(() => () => {
    if (!ref) return;
    ref.current = Object.fromEntries(Object.entries(ref.current ?? {}).filter(([k]) => !mias.current.includes(k)));
  }, [ref]);
}
