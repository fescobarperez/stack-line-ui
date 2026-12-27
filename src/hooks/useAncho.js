// Cuánto mide de ancho un elemento en pantalla, siempre al día: cambia al girar
// el teléfono, al abrir el menú o al ajustar la ventana.
//
//   const [ref, ancho] = useAncho(800);
//   <div ref={ref}>…</div>
import { useLayoutEffect, useState } from 'react';

/** @param {number} inicial el ancho que se supone mientras no se ha podido medir */
export function useAncho(inicial) {
  // El elemento va en estado y no en un ref: si React lo reemplaza por otro, se mide el nuevo.
  const [el, ref] = useState(null);
  const [ancho, setAncho] = useState(inicial);
  // Se mide antes de pintar, para que no se vea el salto del ancho supuesto al real.
  useLayoutEffect(() => {
    if (!el) return undefined;
    // Escondido mide 0: se queda con el último ancho que tuvo.
    const medir = () => { if (el.clientWidth) setAncho(el.clientWidth); };
    medir();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, ancho];
}
