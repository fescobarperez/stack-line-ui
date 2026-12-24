// Buscador de la barra superior: la lupa se desenrolla hasta ser el campo.
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import { getSearch } from '../api/search.js';
import { GlobalSearch } from './GlobalSearch.jsx';

vi.mock('../api/search.js', () => ({ getSearch: vi.fn() }));

const NAV = [
  { id: 'pos', label: 'Punto de venta', icon: 'pos', section: 'Ventas' },
  { id: 'clients', label: 'Clientes', icon: 'user', section: 'Ventas' },
];

function Barra({ onNavigate = () => {} }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <GlobalSearch open={open} navItems={NAV} onOpen={() => setOpen(true)}
        onClose={() => setOpen(false)} onNavigate={onNavigate} />
      <input aria-label="lector" />
    </>
  );
}

const lupa = () => screen.getByRole('button', { name: /buscar|search/i });
const campo = () => screen.queryByRole('combobox');

describe('GlobalSearch', () => {
  beforeEach(() => { getSearch.mockReset(); getSearch.mockResolvedValue({ products: [], clients: [] }); });

  it('en reposo es solo la lupa; al pulsarla se abre el campo con el foco', () => {
    render(<Barra />);
    expect(campo()).toBeNull();
    expect(lupa()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(lupa());
    expect(campo()).toHaveFocus();
    expect(lupa()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('con Escape se recoge y el foco vuelve a donde estaba', () => {
    render(<Barra />);
    const lector = screen.getByLabelText('lector');
    lector.focus();
    fireEvent.click(lupa());
    expect(campo()).toHaveFocus();
    fireEvent.keyDown(campo(), { key: 'Escape' });
    expect(campo()).toBeNull();
    expect(lector).toHaveFocus();
  });

  it('⌘K dentro del campo cierra y no llega al atajo que abre', () => {
    const global = vi.fn();
    window.addEventListener('keydown', global);
    render(<Barra />);
    fireEvent.click(lupa());
    fireEvent.keyDown(campo(), { key: 'k', metaKey: true });
    window.removeEventListener('keydown', global);
    expect(campo()).toBeNull();
    expect(global).not.toHaveBeenCalled();
  });

  it('se cierra al pulsar fuera, no al pulsar dentro', () => {
    render(<Barra />);
    fireEvent.click(lupa());
    fireEvent.pointerDown(screen.getByRole('listbox'));
    expect(campo()).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(campo()).toBeNull();
  });

  it('busca en el servidor y Enter abre el resultado marcado', async () => {
    getSearch.mockResolvedValue({ products: [{ id: 7, name: 'Lámpara Halo', sku: 'L-7', price: 150 }], clients: [] });
    const ir = vi.fn();
    render(<Barra onNavigate={ir} />);
    fireEvent.click(lupa());
    fireEvent.change(campo(), { target: { value: 'halo' } });
    await screen.findByText('Lámpara Halo');
    expect(getSearch).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(campo(), { key: 'Enter' });
    expect(ir).toHaveBeenCalledWith('inventory');
    expect(campo()).toBeNull();
  });

  it('las flechas mueven la opción marcada sin salirse de la lista', () => {
    render(<Barra />);
    fireEvent.click(lupa());
    fireEvent.change(campo(), { target: { value: 'cliente' } });
    const total = screen.getAllByRole('option').length;
    fireEvent.keyDown(campo(), { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    for (let i = 0; i < total + 2; i++) fireEvent.keyDown(campo(), { key: 'ArrowDown' });
    const ultima = screen.getAllByRole('option')[total - 1];
    expect(ultima).toHaveAttribute('aria-selected', 'true');
    expect(campo()).toHaveAttribute('aria-activedescendant', ultima.id);
  });

  it('al volver a abrir empieza vacío', async () => {
    render(<Barra />);
    fireEvent.click(lupa());
    fireEvent.change(campo(), { target: { value: 'halo' } });
    fireEvent.keyDown(campo(), { key: 'Escape' });
    fireEvent.click(lupa());
    await waitFor(() => expect(campo()).toHaveValue(''));
  });
});
