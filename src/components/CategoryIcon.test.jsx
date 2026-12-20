import React from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import CategoryIcon from './CategoryIcon.jsx';
import { cargarIconosCategoria } from '../lib/categoryIconSet.js';

const pintar = (props) => render(<CategoryIcon {...props} />).container;

describe('CategoryIcon', () => {
  beforeAll(() => cargarIconosCategoria());

  it('un emoji del set se pinta con su dibujo a color, venga o no con FE0F', () => {
    for (const sofa of ['🛋️', '🛋']) {
      const cuadro = pintar({ value: sofa, size: 32 }).firstChild;
      expect(cuadro).toHaveClass('cat-icon');
      const svg = cuadro.querySelector('svg');
      expect(svg).toHaveAttribute('width', '24');
      expect(svg.innerHTML).toContain('fill="#');
    }
  });

  it('con color, el cuadro toma ese fondo', () => {
    const cuadro = pintar({ value: '🚪', color: '#1E88E5' }).firstChild;
    expect(cuadro).toHaveClass('con-color');
    expect(cuadro.style.getPropertyValue('--cat-color')).toBe('#1E88E5');
    expect(pintar({ value: '🚪' }).firstChild).not.toHaveClass('con-color');
  });

  it('un nombre de Material Symbols se pinta con la fuente de íconos', () => {
    const icono = pintar({ value: 'door_front', size: 24 }).querySelector('.msi');
    expect(icono).toHaveTextContent('door_front');
    expect(icono).toHaveStyle({ fontSize: '18px' });
  });

  it('un emoji fuera del set se pinta tal cual', () => {
    const cuadro = pintar({ value: ' 🦄 ' }).firstChild;
    expect(cuadro.querySelector('svg')).toBeNull();
    expect(cuadro.querySelector('.cat-icon-emoji')).toHaveTextContent('🦄');
  });

  it('sin ícono no pinta nada, salvo que haya respaldo', () => {
    expect(pintar({ value: null }).firstChild).toBeNull();
    expect(pintar({ value: '  ', color: '#43A047' }).firstChild).toBeNull();
    expect(pintar({ value: '', fallback: '📦' }).firstChild.querySelector('svg')).not.toBeNull();
  });
});
