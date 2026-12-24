import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AccountingPeriods from './AccountingPeriods.jsx';
import { closePeriod, createPeriod, getPeriodClosing, reopenPeriod, setResultAccount } from '../api/accounting.js';

vi.mock('../api/accounting.js', () => ({
  closePeriod: vi.fn(async () => ({})),
  createPeriod: vi.fn(async (d) => d),
  getPeriodClosing: vi.fn(),
  reopenPeriod: vi.fn(async () => ({})),
  setResultAccount: vi.fn(async () => null),
}));

const DIC = { id: 13, name: 'Diciembre 2026', startDate: '2026-12-01', endDate: '2026-12-31', status: 'open', entries: 72, canClose: true, closesYear: true };
const NOV = { id: 12, name: 'Noviembre 2026', startDate: '2026-11-01', endDate: '2026-11-30', status: 'closed', entries: 14, canReopen: true, closedAt: '2026-12-02T18:00:00Z', closedBy: 'Ana' };
const OCT = { ...NOV, id: 11, name: 'Octubre 2026', startDate: '2026-10-01', endDate: '2026-10-31', canReopen: false, closedAt: null };
const CUENTAS = [
  { id: 1, code: '3', name: 'Patrimonio', allowsEntries: false },
  { id: 2, code: '310201', name: 'Utilidades acumuladas', allowsEntries: true },
  { id: 3, code: '310101', name: 'Capital viejo', allowsEntries: true, active: false },
  { id: 4, code: '410101', name: 'Ventas', allowsEntries: true },
];
const revision = (extra = {}) => ({ periodId: 13, name: 'Diciembre 2026', blocked: false, needsConfirmation: false,
  income: 1000, expenses: 300, result: 700, checks: [{ code: 'not_ended', level: 'ok', count: 0 }], ...extra });

const pintar = (props = {}) => {
  const p = { onChanged: vi.fn(), onCreateEnd: vi.fn(), pushToast: vi.fn(), ...props };
  render(<AccountingPeriods periods={[DIC, NOV, OCT]} accounts={CUENTAS} {...p} />);
  return p;
};
const fila = (nombre) => screen.getByText(nombre).closest('tr');

beforeEach(() => { vi.clearAllMocks(); getPeriodClosing.mockResolvedValue(revision()); });

describe('AccountingPeriods', () => {
  it('cada fila ofrece solo lo que el ERP deja hacer y dice quién cerró', () => {
    pintar();
    expect(within(fila('Diciembre 2026')).getByRole('button')).toHaveTextContent('Cerrar período');
    expect(within(fila('Noviembre 2026')).getByRole('button')).toHaveTextContent('Reabrir');
    expect(fila('Noviembre 2026')).toHaveTextContent('El 02/12/2026 por Ana');
    expect(within(fila('Octubre 2026')).queryByRole('button')).toBeNull();
    expect(fila('Diciembre 2026')).toHaveTextContent('72');
  });

  it('cierra cuando no hay pendientes', async () => {
    const p = pintar();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar período/ }));
    const d = await screen.findByRole('dialog', { name: 'Cerrar Diciembre 2026' });
    expect(await within(d).findByText('El período ya terminó')).toBeInTheDocument();
    expect(within(d).getByText('Utilidad del período').nextSibling).toHaveTextContent('Q 700.00');
    fireEvent.click(within(d).getByRole('button', { name: /Cerrar período/ }));
    await waitFor(() => expect(closePeriod).toHaveBeenCalledWith(13, false));
    await waitFor(() => expect(p.onChanged).toHaveBeenCalled());
    expect(p.pushToast).toHaveBeenCalledWith('Diciembre 2026 quedó cerrado', 'success');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lo que bloquea no deja cerrar y va primero', async () => {
    getPeriodClosing.mockResolvedValue(revision({ blocked: true, needsConfirmation: true, checks: [
      { code: 'broken_entries', level: 'ok', count: 0 },
      { code: 'open_shifts', level: 'warning', count: 1, items: ['CAJA-01 (28/11/2026)'] },
      { code: 'not_ended', level: 'blocking', count: 1, items: ['31/12/2026'] }] }));
    pintar();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar período/ }));
    const d = await screen.findByRole('dialog');
    const lista = await within(d).findAllByRole('listitem');
    expect(lista[0]).toHaveTextContent('El período termina el 31/12/2026');
    expect(lista[1]).toHaveTextContent('Turnos de caja abiertos: CAJA-01 (28/11/2026)');
    expect(within(d).queryByRole('button', { name: /Cerrar período/ })).toBeNull();
    expect(within(d).queryByRole('checkbox')).toBeNull();
  });

  it('con pendientes hay que confirmarlo', async () => {
    getPeriodClosing.mockResolvedValue(revision({ needsConfirmation: true,
      checks: [{ code: 'fel_pending', level: 'warning', count: 2, items: ['F1', 'F2'] }] }));
    pintar();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar período/ }));
    const d = await screen.findByRole('dialog');
    const boton = await within(d).findByRole('button', { name: /Cerrar período/ });
    expect(boton).toBeDisabled();
    fireEvent.click(within(d).getByRole('checkbox'));
    fireEvent.click(boton);
    await waitFor(() => expect(closePeriod).toHaveBeenCalledWith(13, true));
  });

  it('al cerrar el año pide la cuenta de capital y vuelve a revisar al elegirla', async () => {
    const sin = revision({ blocked: true, checks: [{ code: 'result_account', level: 'blocking', count: 1, items: ['-250.00'] }],
      yearClose: { year: 2026, result: -250 } });
    getPeriodClosing.mockResolvedValueOnce(sin)
      .mockResolvedValue(revision({ yearClose: { year: 2026, result: -250, accountId: 2, accountCode: '310201' } }));
    pintar();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar período/ }));
    const d = await screen.findByRole('dialog');
    expect(await within(d).findByText(/cargará la pérdida de Q 250.00/)).toBeInTheDocument();
    fireEvent.focus(within(d).getByLabelText('Cuenta que recibe el resultado'));
    // Ni agrupadoras, ni suspendidas, ni de otra clase.
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['310201 · Utilidades acumuladas']);
    fireEvent.mouseDown(screen.getByRole('option'));
    await waitFor(() => expect(setResultAccount).toHaveBeenCalledWith(2));
    expect(await within(d).findByRole('button', { name: /Cerrar período/ })).toBeEnabled();
  });

  it('si el ERP lo rechaza lo dice, sigue abierto y revisa otra vez', async () => {
    closePeriod.mockRejectedValueOnce(new Error('antes hay que cerrar Octubre'));
    const p = pintar();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar período/ }));
    const d = await screen.findByRole('dialog');
    fireEvent.click(await within(d).findByRole('button', { name: /Cerrar período/ }));
    await waitFor(() => expect(p.pushToast).toHaveBeenCalledWith(expect.stringContaining('antes hay que cerrar Octubre'), 'danger'));
    expect(getPeriodClosing).toHaveBeenCalledTimes(2);
    expect(p.onChanged).not.toHaveBeenCalled();
  });

  it('reabrir exige el motivo', async () => {
    const p = pintar();
    fireEvent.click(screen.getByRole('button', { name: /Reabrir/ }));
    const d = await screen.findByRole('dialog', { name: '¿Reabrir Noviembre 2026?' });
    const boton = within(d).getByRole('button', { name: /Reabrir/ });
    expect(boton).toBeDisabled();
    fireEvent.change(within(d).getByLabelText('Motivo *'), { target: { value: '  Faltó una compra ' } });
    fireEvent.click(boton);
    await waitFor(() => expect(reopenPeriod).toHaveBeenCalledWith(12, 'Faltó una compra'));
    await waitFor(() => expect(p.onChanged).toHaveBeenCalled());
  });

  it('abrir propone el mes que sigue', async () => {
    const p = pintar({ creating: true });
    const d = screen.getByRole('dialog', { name: 'Abrir período contable' });
    expect(within(d).getByLabelText('Nombre *')).toHaveValue('Enero 2027');
    fireEvent.click(within(d).getByRole('button', { name: /Abrir período/ }));
    await waitFor(() => expect(createPeriod).toHaveBeenCalledWith({ name: 'Enero 2027', startDate: '2027-01-01', endDate: '2027-01-31' }));
    await waitFor(() => expect(p.onCreateEnd).toHaveBeenCalled());
  });
});
