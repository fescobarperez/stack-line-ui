// Stackline — Botón que abre un menú de acciones
//
//   <ActionMenu title="Más opciones" iconOnly icon="dots" items={[
//     { icon: 'bell', label: 'Reenviar correo', onClick: reenviar },
//     puedeRechazar && { icon: 'x', label: 'Rechazar', onClick: rechazar, danger: true },
//   ]} />
//
// Para las acciones que se usan poco: a la vista quedan la principal y una o dos
// más. Las que no se pueden deshacer van al final, con `danger`, y piden
// confirmación. Lo demás son las propiedades de Button. Sin acciones no se pinta.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Button from './Button.jsx';
import Icon from './Icon.jsx';

const ALTO_OPCION = 44;
const MARGEN = 18;   // el relleno y el borde del panel

export default function ActionMenu({ items, width = 240, className = '', children, ...boton }) {
  const [caja, setCaja] = useState(null);     // dónde se pinta el menú; null = cerrado
  const raiz = useRef(null);
  const panel = useRef(null);
  const abierto = caja != null;
  const opciones = items.filter(Boolean);

  const alternar = () => {
    if (abierto) { setCaja(null); return; }
    const r = raiz.current.getBoundingClientRect();
    const alto = opciones.length * ALTO_OPCION + MARGEN;
    // Cuelga del botón, sin salirse de la pantalla; si abajo no cabe, abre hacia arriba.
    const cabe = window.innerHeight - r.bottom > alto + 8;
    const izquierda = r.left + width <= window.innerWidth - 8 ? r.left : r.right - width;
    setCaja({
      left: Math.max(8, Math.min(izquierda, window.innerWidth - width - 8)),
      top: cabe ? r.bottom + 4 : r.top - alto - 4,
      width,
    });
  };
  const enfocarBoton = () => raiz.current?.querySelector('button')?.focus();

  useEffect(() => {
    if (!abierto) return undefined;
    panel.current?.querySelector('button:not(:disabled)')?.focus();
    const cerrar = () => setCaja(null);
    const fuera = (e) => { if (!raiz.current?.contains(e.target) && !panel.current?.contains(e.target)) cerrar(); };
    document.addEventListener('pointerdown', fuera);
    // Va fijo en la pantalla: si lo de atrás se mueve, quedaría suelto.
    window.addEventListener('scroll', cerrar, true);
    window.addEventListener('resize', cerrar);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      window.removeEventListener('scroll', cerrar, true);
      window.removeEventListener('resize', cerrar);
    };
  }, [abierto]);

  const alTeclear = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); setCaja(null); enfocarBoton(); return; }
    if (e.key === 'Tab') { setCaja(null); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const botones = [...panel.current.querySelectorAll('button:not(:disabled)')];
    const paso = e.key === 'ArrowDown' ? 1 : -1;
    botones[(botones.indexOf(document.activeElement) + paso + botones.length) % botones.length]?.focus();
  };

  const elegir = (accion) => {
    setCaja(null);
    enfocarBoton();
    accion();
  };

  if (!opciones.length) return null;
  const nombre = boton['aria-label'] || boton.title || (typeof children === 'string' ? children : undefined);
  return (
    <span className={['action-menu', className].filter(Boolean).join(' ')} ref={raiz}>
      <Button {...boton} aria-label={nombre} aria-haspopup="menu" aria-expanded={abierto} onClick={alternar}>{children}</Button>
      {abierto && createPortal(
        <div ref={panel} className="action-menu-panel" role="menu" aria-label={nombre}
          style={caja} onKeyDown={alTeclear}
          // El portal sigue dentro del árbol de React: sin esto, el clic llegaría a la fila o al fondo del diálogo.
          onClick={(e) => e.stopPropagation()}>
          {opciones.map((o) => (
            <button key={o.label} type="button" role="menuitem" className={`action-menu-item${o.danger ? ' danger' : ''}`}
              disabled={o.disabled} onClick={() => elegir(o.onClick)}>
              <Icon name={o.icon} size={20} />{o.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </span>
  );
}
