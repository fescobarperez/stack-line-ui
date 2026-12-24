// Interruptor elástico para un sí/no que enciende o apaga algo. Para elegir
// varias cosas de una lista (filas, permisos, categorías) sigue la casilla.
//
// Por dentro es un checkbox nativo: el teclado, el foco, `disabled` y el
// <label> funcionan solos. La bolita se estira al pasar de un lado al otro
// porque sus dos bordes viajan a distinto ritmo (ver `.switch-thumb`).
import React from 'react';

export default function Switch({ checked, onChange, children, className = '', ...resto }) {
  return (
    <label className={`switch${className ? ` ${className}` : ''}`}>
      <input {...resto} type="checkbox" role="switch" className="switch-input"
        checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
      {children && <span className="switch-text">{children}</span>}
    </label>
  );
}
