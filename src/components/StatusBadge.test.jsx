// El estado de una tabla siempre lleva su punto pulsante.
import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import StatusBadge from './StatusBadge.jsx';

describe('StatusBadge', () => {
  it('pinta el tono, el punto pulsante y lo que se le pase', () => {
    render(<StatusBadge tone="danger" title="Anulada por el cliente">Anulada</StatusBadge>);
    const etiqueta = screen.getByText('Anulada');
    expect(etiqueta).toHaveClass('badge-m3', 'danger');
    expect(etiqueta).toHaveAttribute('title', 'Anulada por el cliente');
    expect(etiqueta.querySelector('.dot.pulsing')).toHaveAttribute('aria-hidden', 'true');
  });

  it('late al compás de las demás, sin importar cuándo apareció', () => {
    render(<StatusBadge>Pagada</StatusBadge>);
    const punto = screen.getByText('Pagada').querySelector('.dot');
    const animacion = { startTime: 1234 };
    punto.getAnimations = () => [animacion];
    fireEvent.animationStart(punto);
    expect(animacion.startTime).toBe(0);
  });

  it('sin tono queda neutral, sin clases sueltas', () => {
    render(<StatusBadge>Inactiva</StatusBadge>);
    expect(screen.getByText('Inactiva').className).toBe('badge-m3');
  });
});
