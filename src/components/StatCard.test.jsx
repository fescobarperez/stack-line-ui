import React from 'react';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import StatCard from './StatCard.jsx';

const contenedor = (ui) => render(ui).container.querySelector('.kpi-ic');

describe('StatCard', () => {
  it('pinta el icono con el color de lo que representa', () => {
    expect(contenedor(<StatCard icon="cash" tone="err" label="Monto devuelto" value="Q 0.00" />))
      .toHaveClass('kpi-ic', 'c-green');
    expect(contenedor(<StatCard icon="clock" tone="sec" label="Pendientes FEL" value="0" />))
      .toHaveClass('c-amber');
  });

  it('sin color propio usa el tone; color lo fuerza', () => {
    expect(contenedor(<StatCard icon="settings" tone="ter" label="x" value="1" />)).toHaveClass('ter');
    expect(contenedor(<StatCard icon="cash" color="orange" label="x" value="1" />)).toHaveClass('c-orange');
  });

  it('sin icono no hay contenedor', () => {
    expect(contenedor(<StatCard label="x" value="1" />)).toBeNull();
  });
});
