import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';

vi.mock('../lib/exportar.js', () => ({ exportar: vi.fn(async () => 3) }));
import { exportar } from '../lib/exportar.js';
import ExportMenu from './ExportMenu.jsx';

const pushToast = vi.fn();
const bloques = vi.fn(() => [{ cabeceras: ['A'], filas: [['1'], ['2'], ['3']] }]);
const montar = (props) => render(<ExportMenu nombre="usuarios" titulo="Usuarios" bloques={bloques} pushToast={pushToast} {...props} />);
const boton = () => screen.getByRole('button', { name: 'Exportar' });

describe('ExportMenu', () => {
  beforeEach(() => vi.clearAllMocks());

  it('ofrece Excel y PDF, y arma las tablas solo al elegir', async () => {
    montar({ filtros: [['Estado', 'Activo']], nota: 'Sin los borrados' });
    expect(boton()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(boton());
    expect(screen.getAllByRole('menuitem').map((b) => b.textContent)).toEqual([expect.stringContaining('Excel (.xlsx)'), expect.stringContaining('PDF (.pdf)')]);
    expect(bloques).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(boton()).toBeDisabled();   // un segundo clic no pide otro
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('3 filas exportadas', 'success'));
    expect(exportar).toHaveBeenCalledWith('pdf', { nombre: 'usuarios', titulo: 'Usuarios', nota: 'Sin los borrados', filtros: [['Estado', 'Activo']], firma: null, idioma: 'es', bloques: bloques.mock.results[0].value });
    expect(boton()).toBeEnabled();
  });

  it('dice si no había nada o si falló', async () => {
    montar();
    exportar.mockResolvedValueOnce(0);
    fireEvent.click(boton());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No hay datos que exportar', ''));

    exportar.mockRejectedValueOnce(new Error('Son 6,000 filas'));
    fireEvent.click(boton());
    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo exportar: Son 6,000 filas', 'danger'));
  });

  it('se maneja con el teclado y se cierra al tocar fuera o desplazar', () => {
    montar();
    fireEvent.click(boton());
    const [excel, pdf] = screen.getAllByRole('menuitem');
    expect(excel).toHaveFocus();
    fireEvent.keyDown(excel, { key: 'ArrowDown' });
    expect(pdf).toHaveFocus();
    fireEvent.keyDown(pdf, { key: 'ArrowDown' });
    expect(excel).toHaveFocus();
    fireEvent.keyDown(excel, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(boton()).toHaveFocus();

    fireEvent.click(boton());
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(boton());
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('dentro de un diálogo, elegir no toca el fondo', () => {
    const fondo = vi.fn();
    render(<div onClick={fondo}><div onClick={(e) => e.stopPropagation()}><ExportMenu nombre="x" titulo="X" bloques={bloques} /></div></div>);
    fireEvent.click(boton());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(fondo).not.toHaveBeenCalled();
  });
});
