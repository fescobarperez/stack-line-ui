import React from 'react';
import Icon from './Icon.jsx';
import { claveEmoji, useIconosCategoria } from '../lib/categoryIconSet.js';

// El ícono de una categoría se elige en Mantenimientos. Lo normal es un emoji
// del set a color (se pinta con su dibujo Fluent); también se acepta otro emoji
// o el nombre de un ícono de Material Symbols (home, chair…), que sin esto se
// leería como la palabra «home».
const NOMBRE_ICONO = /^[a-z][a-z0-9_]*$/;

/** Dibujo de un ícono del set (SVG de 32×32 generado por el script, no del usuario). */
export function IconoSvg({ svg, size }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false"
      dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

/**
 * Ícono configurado de una categoría, en un cuadro de `size` px. Con `color`
 * el cuadro toma ese color de fondo (y un ícono de Material Symbols, ese
 * color). Sin ícono no pinta nada, salvo que se pase `fallback`.
 */
export default function CategoryIcon({ value, color, fallback = '', size = 24, className = '' }) {
  const iconos = useIconosCategoria();
  const icono = (value || '').trim() || fallback;
  if (!icono) return null;
  const interior = Math.round(size * 0.75);
  const delSet = iconos?.porEmoji.get(claveEmoji(icono));
  const clases = ['cat-icon', color ? 'con-color' : '', className].filter(Boolean).join(' ');
  const estilo = { '--cat-size': `${size}px`, ...(color ? { '--cat-color': color } : {}) };
  let contenido;
  if (delSet) contenido = <IconoSvg svg={delSet.svg} size={interior} />;
  else if (NOMBRE_ICONO.test(icono)) contenido = <Icon name={icono} size={interior} />;
  else contenido = <span className="cat-icon-emoji">{icono}</span>;
  return <span className={clases} style={estilo} aria-hidden="true">{contenido}</span>;
}
