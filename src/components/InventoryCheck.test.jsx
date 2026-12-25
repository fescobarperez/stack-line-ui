import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import InventoryCheck from './InventoryCheck.jsx';
import { ConfirmProvider } from './ConfirmDialog.jsx';
import { getInventoryCheck, postInventoryCheck } from '../api/accounting.js';

vi.mock('../api/accounting.js', () => ({ getInventoryCheck: vi.fn(), postInventoryCheck: vi.fn(async () => ({ entryId: 170 })) }));

const INV = { id: 14, code: '110301', name: 'Inventario de mercaderia', allowsEntries: true };
const CUENTAS = [INV,
  { id: 20, code: '510101', name: 'Costo de ventas', allowsEntries: true },
  { id: 103, code: '310201', name: 'Utilidades acumuladas', allowsEntries: true },
  { id: 5, code: '5', name: 'Costos', allowsEntries: false }];
const linea = (a, debit, credit) => ({ code: a.code, name: a.name, debit, credit });
const cuadre = (extra = {}) => ({ ledger: 8065, warehouse: 6934.5, inTransit: 0, difference: -1130.5, withoutCost: 0,
  accounts: [INV], choosable: true, counterpartId: 103, problem: null, last: null,
  lines: [linea(INV, 0, 1130.5), linea(CUENTAS[2], 1130.5, 0)], ...extra });
const IGUAL = cuadre({ ledger: 6934.5, difference: 0, lines: [], last: { entryId: 170, date: '2026-12-24', amount: -1130.5 } });

const pintar = () => {
  const p = { onPosted: vi.fn(), pushToast: vi.fn() };
  render(<ConfirmProvider><InventoryCheck accounts={CUENTAS} {...p} /></ConfirmProvider>);
  return p;
};
const registrar = () => screen.getByRole('button', { name: /Registrar cuadre/ });

beforeEach(() => { vi.clearAllMocks(); getInventoryCheck.mockReset(); getInventoryCheck.mockResolvedValue(cuadre()); });

describe('InventoryCheck', () => {
  it('compara los dos inventarios y enseña la partida', async () => {
    pintar();
    expect(await screen.findByText('La contabilidad tiene Q 1,130.50 más que la bodega.')).toBeInTheDocument();
    expect(screen.getByText('Q 8,065.00')).toBeInTheDocument();
    expect(screen.queryByText('En camino entre sucursales')).toBeNull();
    const fila = within(screen.getByRole('table')).getByText('110301 · Inventario de mercaderia').closest('tr');
    expect(fila).toHaveTextContent('—Q 1,130.50');
  });

  it('al elegir otra cuenta vuelve a pedir la partida con ella', async () => {
    pintar();
    const campo = await screen.findByRole('combobox', { name: 'Contra la cuenta' });
    getInventoryCheck.mockResolvedValue(cuadre({ counterpartId: 20, lines: [linea(INV, 0, 1130.5), linea(CUENTAS[1], 1130.5, 0)] }));
    fireEvent.click(campo); fireEvent.focus(campo);
    // Ni la de inventario ni una de grupo se pueden elegir.
    expect(screen.queryByRole('option', { name: /110301/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /^5 · Costos/ })).toBeNull();
    fireEvent.mouseDown(screen.getByRole('option', { name: /510101/ }));
    await waitFor(() => expect(getInventoryCheck).toHaveBeenLastCalledWith(20));
    expect(await within(screen.getByRole('table')).findByText('510101 · Costo de ventas')).toBeInTheDocument();
  });

  it('pide confirmar, registra la diferencia que se vio y vuelve a comparar', async () => {
    const p = pintar();
    await screen.findByRole('table');
    fireEvent.click(registrar());
    expect(postInventoryCheck).not.toHaveBeenCalled();
    getInventoryCheck.mockResolvedValue(IGUAL);
    const d = await screen.findByRole('alertdialog').catch(() => screen.getByRole('dialog'));
    expect(d).toHaveTextContent('Q 1,130.50');
    fireEvent.click(within(d).getByRole('button', { name: /Registrar cuadre/ }));
    await waitFor(() => expect(postInventoryCheck).toHaveBeenCalledWith({ difference: -1130.5, counterpartId: 103 }));
    expect(await screen.findByText('Los dos inventarios coinciden.')).toBeInTheDocument();
    expect(screen.getByText('Último cuadre: 24/12/2026, partida #170 de Q 1,130.50.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Registrar cuadre/ })).toBeNull();
    expect(p.onPosted).toHaveBeenCalled();
    expect(p.pushToast).toHaveBeenCalledWith(expect.stringContaining('#170'), 'success');
  });

  it('si el ERP lo rechaza lo dice y vuelve a comparar', async () => {
    const p = pintar();
    await screen.findByRole('table');
    postInventoryCheck.mockRejectedValueOnce(new Error('La diferencia cambió'));
    fireEvent.click(registrar());
    const d = await screen.findByRole('alertdialog').catch(() => screen.getByRole('dialog'));
    fireEvent.click(within(d).getByRole('button', { name: /Registrar cuadre/ }));
    await waitFor(() => expect(p.pushToast).toHaveBeenCalledWith('No se pudo registrar el cuadre: La diferencia cambió', 'danger'));
    expect(getInventoryCheck).toHaveBeenCalledTimes(2);
    expect(p.onPosted).not.toHaveBeenCalled();
  });

  it('con un problema no deja registrar y dice cuál', async () => {
    getInventoryCheck.mockResolvedValue(cuadre({ choosable: false, counterpartId: null, lines: [], problem: 'No hay plantilla de partida' }));
    pintar();
    expect(await screen.findByText('No hay plantilla de partida')).toBeInTheDocument();
    expect(registrar()).toBeDisabled();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('cuando a la contabilidad le falta, avisa de lo que va en camino y lo que no tiene costo', async () => {
    getInventoryCheck.mockResolvedValue(cuadre({ ledger: 0, inTransit: 800, withoutCost: 3, difference: 7734.5 }));
    pintar();
    expect(await screen.findByText('A la contabilidad le faltan Q 7,734.50 para igualar a la bodega.')).toBeInTheDocument();
    expect(screen.getByText('En camino entre sucursales').nextSibling).toHaveTextContent('Q 800.00');
    expect(screen.getByText(/pero sin costo: 3/)).toBeInTheDocument();
  });

  it('si no carga, ofrece reintentar', async () => {
    getInventoryCheck.mockRejectedValueOnce(new Error('sin conexión'));
    pintar();
    expect(await screen.findByRole('alert')).toHaveTextContent('sin conexión');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});
