import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SideMenu from './SideMenu.jsx';

const ITEMS = [
  { id: 'empresa', label: 'Empresa', icon: 'settings' },
  { id: 'fel', label: 'FEL / SAT', icon: 'receipt' },
  { id: 'smtp', label: 'Correo SMTP', icon: 'bell' },
];

function Pantalla({ storageKey = 'prueba' }) {
  const [tab, setTab] = useState('empresa');
  return <SideMenu title="Secciones" storageKey={storageKey} items={ITEMS} active={tab} onSelect={setTab} />;
}

afterEach(() => { try { window.localStorage.clear(); } catch { /* sin almacenamiento */ } });

describe('SideMenu', () => {
  it('marca la opción activa con su icono relleno y cambia al tocar otra', () => {
    render(<Pantalla />);
    const empresa = screen.getByRole('button', { name: /Empresa/ });
    expect(empresa).toHaveAttribute('aria-current', 'page');
    expect(empresa.querySelector('.msi')).toHaveClass('fill');
    fireEvent.click(screen.getByRole('button', { name: /FEL \/ SAT/ }));
    expect(screen.getByRole('button', { name: /FEL \/ SAT/ })).toHaveAttribute('aria-current', 'page');
    expect(empresa).not.toHaveAttribute('aria-current');
  });

  it('se contrae a riel y se vuelve a expandir', () => {
    const { container } = render(<Pantalla />);
    const menu = container.querySelector('.side-menu');
    expect(menu).toHaveAttribute('data-collapsed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Contraer menú' }));
    expect(menu).toHaveAttribute('data-collapsed', 'true');
    // En el riel el nombre de cada opción queda como etiqueta accesible.
    expect(screen.getByRole('button', { name: 'Correo SMTP' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expandir menú' }));
    expect(menu).toHaveAttribute('data-collapsed', 'false');
  });

  it('recuerda si estaba contraído', () => {
    const { container, unmount } = render(<Pantalla />);
    fireEvent.click(screen.getByRole('button', { name: 'Contraer menú' }));
    unmount();
    const otra = render(<Pantalla />);
    expect(otra.container.querySelector('.side-menu')).toHaveAttribute('data-collapsed', 'true');
    expect(container.querySelector('.side-menu')).toBeNull();
  });

  it('en el riel muestra el nombre al pasar el mouse', () => {
    const { container } = render(<Pantalla />);
    fireEvent.click(screen.getByRole('button', { name: 'Contraer menú' }));
    fireEvent.mouseEnter(screen.getByRole('button', { name: 'FEL / SAT' }));
    expect(container.querySelector('.side-menu-tooltip')).toHaveTextContent('FEL / SAT');
    fireEvent.mouseLeave(screen.getByRole('button', { name: 'FEL / SAT' }));
    expect(container.querySelector('.side-menu-tooltip')).toBeNull();
  });
});
