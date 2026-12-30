import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ActionMenu from './ActionMenu.jsx';

const boton = () => screen.getByRole('button', { name: 'Más opciones' });

describe('ActionMenu', () => {
  it('muestra solo las acciones que aplican, ejecuta la elegida y se cierra', () => {
    const correo = vi.fn();
    const fondo = vi.fn();
    render(<div onClick={fondo}><ActionMenu title="Más opciones" iconOnly icon="dots" items={[
      { icon: 'bell', label: 'Reenviar correo', onClick: correo },
      false && { icon: 'send', label: 'Reenviar por WhatsApp', onClick: vi.fn() },
      { icon: 'x', label: 'Rechazar', onClick: vi.fn(), danger: true },
    ]} /></div>);
    fireEvent.click(boton());
    fondo.mockClear();
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
    expect(screen.getByRole('menuitem', { name: 'Rechazar' })).toHaveClass('danger');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reenviar correo' }));
    expect(correo).toHaveBeenCalledTimes(1);
    expect(fondo).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(boton()).toHaveFocus();
  });

  it('con el teclado se salta las que no se pueden usar', () => {
    render(<ActionMenu title="Más opciones" iconOnly icon="dots" items={[
      { icon: 'bell', label: 'Uno', onClick: vi.fn(), disabled: true },
      { icon: 'bell', label: 'Dos', onClick: vi.fn() },
      { icon: 'bell', label: 'Tres', onClick: vi.fn() },
    ]} />);
    fireEvent.click(boton());
    const dos = screen.getByRole('menuitem', { name: 'Dos' });
    expect(dos).toHaveFocus();
    fireEvent.keyDown(dos, { key: 'ArrowUp' });
    expect(screen.getByRole('menuitem', { name: 'Tres' })).toHaveFocus();
  });

  it('sin acciones no se pinta', () => {
    const { container } = render(<ActionMenu title="Más opciones" items={[false, null]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
