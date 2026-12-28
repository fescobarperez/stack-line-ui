// La conciliación compara con lo que había en libros el día del estado de cuenta, y
// lo que se ve es siempre de la cuenta elegida.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/wave3.js', async (original) => ({ ...(await original()), listBankAccounts: vi.fn(), bankMovements: vi.fn(), bankReconciliations: vi.fn(), reconcileBank: vi.fn(), addBankMovement: vi.fn() }));
vi.mock('../api/accounting.js', async (original) => ({ ...(await original()), listAccounts: vi.fn(async () => []) }));
vi.mock('../api/auth.js', () => ({ sessionUser: vi.fn() }));
import { sessionUser } from '../api/auth.js';
import { addBankMovement, bankMovements, bankReconciliations, listBankAccounts, reconcileBank } from '../api/wave3.js';
import { hoyISO } from '../lib/fechas.js';
import BankReconciliation from './BankReconciliation.jsx';

const ayer = () => { const d = new Date(`${hoyISO()}T12:00:00`); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); };
const CUENTAS = [{ id: 1, bankName: 'Industrial', accountNumber: '001', currency: 'GTQ', balance: 1500, bookBalance: 1000 },
  { id: 2, bankName: 'Citi', accountNumber: '002', currency: 'USD', balance: 300, bookBalance: 300 }];
const mov = (id, cuenta, movementDate, amount, reconciled = false) => ({ id, bankAccountId: cuenta, movementDate, description: `Mov ${id}`, movementType: 'deposito', amount, runningBalance: 0, reconciled });

const valor = (tarjeta) => screen.getByText(tarjeta).closest('.kpi').querySelector('.kpi-val').textContent;
const cambiarA = async (opcion) => {
  fireEvent.focus(screen.getByRole('combobox', { name: 'Cuenta' }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};

describe('Conciliación bancaria', () => {
  let marcados;
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    marcados = false;
    sessionUser.mockReturnValue({ perms: ['*'] });
    listBankAccounts.mockResolvedValue(CUENTAS);
    bankMovements.mockImplementation(async (id) => (id === 1 ? [mov(12, 1, hoyISO(), 200), mov(11, 1, ayer(), 300, marcados)] : [mov(21, 2, ayer(), 50)]));
    bankReconciliations.mockImplementation(async (id) => (id === 1 && marcados ? [{ id: 5, statementDate: ayer(), bookBalance: 1300, bankBalance: 1300, difference: 0, status: 'reconciled' }] : []));
  });

  it('el saldo en libros incluye los movimientos, y al conciliar es el de ese día', async () => {
    const pushToast = vi.fn();
    render(<BankReconciliation pushToast={pushToast} />);
    expect(await screen.findByText('Mov 12')).toBeTruthy();
    expect(valor('Saldo en libros')).toBe('Q 1,500.00');
    expect(valor('Movimientos conciliados')).toBe('0 / 2');

    fireEvent.click(screen.getByRole('button', { name: 'Conciliar' }));
    const modal = document.querySelector('.modal');
    expect(modal).toHaveTextContent('Saldo en libros a esa fecha: Q 1,500.00');
    fireEvent.click(screen.getByLabelText('Fecha del estado'));
    const fecha = screen.getByLabelText('Escribir fecha');
    fireEvent.change(fecha, { target: { value: ayer().split('-').reverse().join('/') } });
    fireEvent.keyDown(fecha, { key: 'Enter' });
    expect(modal).toHaveTextContent('Saldo en libros a esa fecha: Q 1,300.00');

    fireEvent.change(modal.querySelector('input[type=number]'), { target: { value: '1300' } });
    reconcileBank.mockImplementation(async () => { marcados = true; return { status: 'reconciled' }; });
    fireEvent.click(modal.querySelector('[data-tour="rec-save"]'));
    await waitFor(() => expect(reconcileBank).toHaveBeenCalledWith(1, { statementDate: ayer(), bankBalance: 1300, notes: null }));
    await waitFor(() => expect(valor('Movimientos conciliados')).toBe('1 / 2'));
    expect(valor('Saldo según el banco')).toBe('Q 1,300.00');
    expect(pushToast).toHaveBeenCalledWith('Conciliación registrada', 'success');
  });

  it('si no cuadra, no lo da por conciliado', async () => {
    const pushToast = vi.fn();
    render(<BankReconciliation pushToast={pushToast} />);
    await screen.findByText('Mov 12');
    fireEvent.click(screen.getByRole('button', { name: 'Conciliar' }));
    fireEvent.change(document.querySelector('.modal input[type=number]'), { target: { value: '1' } });
    reconcileBank.mockResolvedValue({ status: 'open' });
    fireEvent.click(document.querySelector('[data-tour="rec-save"]'));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Quedó registrada con diferencia', ''));
  });

  it('lo que falta se anota sin salir de la conciliación, y ya cuadra', async () => {
    const pushToast = vi.fn();
    render(<BankReconciliation pushToast={pushToast} />);
    await screen.findByText('Mov 12');
    fireEvent.click(screen.getByRole('button', { name: 'Conciliar' }));
    const saldo = () => document.querySelector('.modal input[type=number]');
    fireEvent.change(saldo(), { target: { value: '1504.10' } });
    expect(document.querySelector('.modal')).toHaveTextContent('El banco tiene Q 4.10 más que tus libros');
    expect(screen.getByRole('button', { name: 'Anotar interés' })).toBeTruthy();
    fireEvent.change(saldo(), { target: { value: '1465' } });
    expect(document.querySelector('.modal')).toHaveTextContent('El banco tiene Q 35.00 menos que tus libros');
    fireEvent.click(screen.getByRole('button', { name: 'Anotar comisión' }));

    // Viene lleno: la cuenta, que no se cambia, lo que falta y el día del estado de cuenta.
    expect(screen.getByRole('combobox', { name: 'Cuenta del movimiento' })).toBeDisabled();
    expect(saldo()).toHaveValue(35);
    addBankMovement.mockImplementation(async () => {
      listBankAccounts.mockResolvedValue([{ ...CUENTAS[0], balance: 1465 }, CUENTAS[1]]);
      bankMovements.mockResolvedValue([mov(13, 1, hoyISO(), -35), mov(12, 1, hoyISO(), 200), mov(11, 1, ayer(), 300)]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(addBankMovement).toHaveBeenCalledWith(1, expect.objectContaining({ kind: 'comision', amount: 35, movementDate: hoyISO() })));
    await waitFor(() => expect(document.querySelector('.modal')).toHaveTextContent('Cuadra con tus libros.'));
    expect(saldo()).toHaveValue(1465);
    expect(pushToast).toHaveBeenCalledWith('Movimiento registrado', 'success');
  });

  it('quien no puede registrar en Bancos ve la diferencia, sin el botón', async () => {
    sessionUser.mockReturnValue({ perms: ['bankrec|ver', 'bankrec|crear'] });
    render(<BankReconciliation pushToast={vi.fn()} />);
    await screen.findByText('Mov 12');
    fireEvent.click(screen.getByRole('button', { name: 'Conciliar' }));
    fireEvent.change(document.querySelector('.modal input[type=number]'), { target: { value: '1465' } });
    expect(document.querySelector('.modal')).toHaveTextContent('menos que tus libros');
    expect(screen.queryByRole('button', { name: 'Anotar comisión' })).toBeNull();
  });

  it('al cambiar rápido de cuenta, la respuesta tardía de la anterior no se queda', async () => {
    let soltar;
    const lenta = new Promise((r) => { soltar = r; });
    const normal = bankMovements.getMockImplementation();
    bankMovements.mockImplementation(async (id) => { if (id === 1) await lenta; return normal(id); });
    render(<BankReconciliation pushToast={vi.fn()} />);
    await waitFor(() => expect(bankMovements).toHaveBeenCalledWith(1));
    await cambiarA('Citi · 002');
    expect(await screen.findByText('Mov 21')).toBeTruthy();
    expect(valor('Saldo en libros')).toBe('$ 300.00');
    soltar();
    await lenta;
    await new Promise((r) => { setTimeout(r, 20); });
    expect(screen.queryByText('Mov 12')).toBeNull();
    expect(screen.getByText('Mov 21')).toBeTruthy();
  });
});
