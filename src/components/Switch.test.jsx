import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Switch from './Switch.jsx';

function Prueba({ onChange = () => {}, ...props }) {
  const [on, setOn] = useState(false);
  return <Switch checked={on} onChange={(v) => { setOn(v); onChange(v); }} {...props}>Producto activo</Switch>;
}

describe('Switch', () => {
  it('se anuncia como interruptor con el nombre de su texto', () => {
    render(<Prueba />);
    expect(screen.getByRole('switch', { name: 'Producto activo' })).not.toBeChecked();
  });

  it('cambia al pulsar el texto o el interruptor y entrega un booleano', async () => {
    const onChange = vi.fn();
    render(<Prueba onChange={onChange} />);
    await userEvent.click(screen.getByText('Producto activo'));
    expect(screen.getByRole('switch')).toBeChecked();
    await userEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('switch')).not.toBeChecked();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('se maneja con el teclado', async () => {
    render(<Prueba />);
    await userEvent.tab();
    expect(screen.getByRole('switch')).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(screen.getByRole('switch')).toBeChecked();
  });

  it('desactivado no cambia', async () => {
    const onChange = vi.fn();
    render(<Prueba disabled onChange={onChange} />);
    await userEvent.click(screen.getByText('Producto activo'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('sin valor se muestra apagado', () => {
    render(<Switch checked={undefined} onChange={() => {}} aria-label="Vacuna" />);
    expect(screen.getByRole('switch', { name: 'Vacuna' })).not.toBeChecked();
  });
});
