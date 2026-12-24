// Marca de la opción activa que viaja hasta la nueva en vez de saltar. Se pone
// dentro de la barra, después de sus botones, y encuentra sola al que tenga la
// clase `active`:
//
//   <div className="tabs"> … <SlideIndicator /></div>       línea de abajo
//   <div className="slide-seg"> … <SlideIndicator /></div>  fondo
//
// Sus dos bordes se mueven a distinto ritmo: sale primero el que va adelante y
// el de atrás lo alcanza (ver `.slide-ind`). Mientras no haya podido medir, la
// opción activa conserva su marca de siempre.
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

export default function SlideIndicator() {
  const ref = useRef(null);
  const lugar = useRef(null);

  const colocar = useCallback((animar) => {
    const el = ref.current;
    const barra = el?.parentElement;
    const opcion = barra?.querySelector(':scope > .active');
    // Sin opción activa o con la barra oculta no hay dónde ponerla.
    if (!opcion || !opcion.offsetWidth) {
      if (el && !opcion) { delete el.dataset.ready; lugar.current = null; }
      return;
    }
    const left = opcion.offsetLeft;
    const right = barra.clientWidth - left - opcion.offsetWidth;
    const top = opcion.offsetTop;
    const alto = opcion.offsetHeight;
    const antes = lugar.current;
    if (antes && antes.left === left && antes.right === right && antes.top === top && antes.alto === alto) return;

    el.dataset.dir = antes && left < antes.left ? 'back' : 'forward';
    const quieto = !antes || !animar;
    if (quieto) el.style.transition = 'none';
    el.style.left = `${left}px`;
    el.style.right = `${right}px`;
    // Solo las usa el selector con fondo, que puede ocupar varias filas.
    el.style.setProperty('--op-top', `${top}px`);
    el.style.setProperty('--op-alto', `${alto}px`);
    if (quieto) { void el.offsetWidth; el.style.transition = ''; }
    el.dataset.ready = '';
    lugar.current = { left, right, top, alto };
  }, []);

  // En cada render de la barra: así también se ajusta si aparece una pestaña o
  // cambia un contador o el idioma.
  useLayoutEffect(() => { colocar(true); });

  // Lo que cambia de tamaño sin pasar por React: la ventana, el menú, la fuente.
  useEffect(() => {
    const barra = ref.current?.parentElement;
    if (!barra || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => colocar(false));
    [barra, ...barra.children].forEach((x) => x !== ref.current && ro.observe(x));
    return () => ro.disconnect();
  }, [colocar]);

  return <span ref={ref} className="slide-ind" aria-hidden="true" />;
}
