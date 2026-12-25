// Stackline — Estado de un registro: la etiqueta de color con su punto pulsante
//
// Es la misma en las columnas «Estado» de las tablas, en los paneles de detalle
// y en el aviso de FEL de la barra superior. Para lo que no es un estado (tipo, método de pago,
// unidad) se usa `badge-m3` sin punto.
import React from 'react';

/** Todas laten a la vez, aunque unas filas aparezcan después que otras (al paginar o filtrar). */
const alMismoCompas = (e) => e.currentTarget.getAnimations?.({ subtree: true }).forEach((a) => { a.startTime = 0; });

/** @param tone variante de `.badge-m3`: success, warning, danger, info, neutral… */
export default function StatusBadge({ tone, className, children, ...rest }) {
  return (
    <span className={['badge-m3', tone, className].filter(Boolean).join(' ')} {...rest}>
      <span className="dot pulsing" aria-hidden="true" onAnimationStart={alMismoCompas} />
      {children}
    </span>
  );
}
