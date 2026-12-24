import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AccountStatusDialog from './AccountStatusDialog.jsx';
import { deleteAccount, getAccountUsage, suspendAccount } from '../api/accounting.js';

vi.mock('../api/accounting.js', () => ({ deleteAccount: vi.fn(), getAccountUsage: vi.fn(), suspendAccount: vi.fn() }));

const CAJA = { id: 11, code: '110101', name: 'Caja', active: true };
const LIBRE = { canDelete: true, canSuspend: true, items: [] };
const MOVIMIENTOS = { kind: 'movements', count: 4, names: [], blocking: [] };
const PLANTILLAS = { kind: 'templates', count: 2, names: ['Venta de contado', 'Vieja'], blocking: ['Venta de contado'] };
const EN_VENTAS = { canDelete: false, canSuspend: false, items: [MOVIMIENTOS, PLANTILLAS,
  { kind: 'settings', count: 1, names: ['bank_payments'], blocking: ['bank_payments'] }] };

const abrir = (action, account = CAJA) => {
  const p = { onDone: vi.fn(async () => {}), onClose: vi.fn(), pushToast: vi.fn() };
  render(<AccountStatusDialog account={account} action={action} {...p} />);
  return p;
};
const boton = (name) => screen.queryByRole('button', { name });

describe('Eliminar o suspender una cuenta contable', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('elimina la que nadie usa, después de confirmar', async () => {
    getAccountUsage.mockResolvedValue(LIBRE);
    deleteAccount.mockResolvedValue(null);
    const p = abrir('delete');
    expect(boton('Eliminar')).toBeDisabled();
    await screen.findByText(/Nada la usa/);
    expect(deleteAccount).not.toHaveBeenCalled();

    fireEvent.click(boton('Eliminar'));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(deleteAccount).toHaveBeenCalledWith(11);
    expect(p.onDone).toHaveBeenCalled();
    expect(p.pushToast).toHaveBeenCalledWith('Cuenta 110101 eliminada', 'success');
  });

  it('si está en uso no deja eliminarla y dice dónde', async () => {
    getAccountUsage.mockResolvedValue(EN_VENTAS);
    abrir('delete');
    expect(await screen.findByText('No se puede eliminar 110101 · Caja')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Movimientos en partidas: 4', 'Plantillas de partidas: Venta de contado, Vieja', 'Configurada para: cobros por banco',
    ]);
    expect(boton('Eliminar')).toBeNull();
    // Tampoco se puede suspender: detendría las ventas.
    expect(boton('Suspender')).toBeNull();
    expect(boton('Cerrar')).toBeInTheDocument();
  });

  it('si solo tiene historia, ofrece suspenderla en su lugar', async () => {
    getAccountUsage.mockResolvedValue({ canDelete: false, canSuspend: true, items: [MOVIMIENTOS] });
    suspendAccount.mockResolvedValue({});
    const p = abrir('delete');
    await screen.findByText(/Puedes suspenderla/);
    fireEvent.click(boton('Suspender'));
    await waitFor(() => expect(p.onClose).toHaveBeenCalled());
    expect(suspendAccount).toHaveBeenCalledWith(11);
    expect(deleteAccount).not.toHaveBeenCalled();
    expect(p.pushToast).toHaveBeenCalledWith('Cuenta 110101 suspendida', 'success');
  });

  it('no lo ofrece si ya está suspendida', async () => {
    getAccountUsage.mockResolvedValue({ canDelete: false, canSuspend: true, items: [MOVIMIENTOS] });
    abrir('delete', { ...CAJA, active: false });
    await screen.findByText('No se puede eliminar 110101 · Caja');
    expect(boton('Suspender')).toBeNull();
  });

  it('al suspender solo muestra lo que lo impide', async () => {
    getAccountUsage.mockResolvedValue(EN_VENTAS);
    abrir('suspend');
    await screen.findByText('No se puede suspender 110101 · Caja');
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Plantillas de partidas: Venta de contado', 'Configurada para: cobros por banco',
    ]);
    expect(boton('Suspender')).toBeNull();
  });

  it('entiende la respuesta aunque el ERP omita las listas vacías', async () => {
    getAccountUsage.mockResolvedValue({ canDelete: false, canSuspend: true, items: [{ kind: 'movements', count: 1 }] });
    abrir('delete');
    expect(await screen.findByText('Movimientos en partidas: 1')).toBeInTheDocument();
    expect(boton('Suspender')).toBeInTheDocument();
  });

  it('si el ERP lo rechaza, muestra por qué y vuelve a revisar', async () => {
    getAccountUsage.mockResolvedValue(LIBRE);
    deleteAccount.mockRejectedValue(new Error('La cuenta 110101 está en uso'));
    const p = abrir('delete');
    await screen.findByText(/Nada la usa/);
    fireEvent.click(boton('Eliminar'));
    await waitFor(() => expect(getAccountUsage).toHaveBeenCalledTimes(2));
    expect(p.pushToast).toHaveBeenCalledWith('No se pudo eliminar la cuenta: La cuenta 110101 está en uso', 'danger');
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it('si no se pudo revisar, deja reintentar y no deja eliminar', async () => {
    getAccountUsage.mockRejectedValueOnce(new Error('Sin conexión')).mockResolvedValue(LIBRE);
    abrir('delete');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    expect(boton('Eliminar')).toBeNull();
    fireEvent.click(boton('Reintentar'));
    expect(await screen.findByText(/Nada la usa/)).toBeInTheDocument();
  });
});
