import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';

vi.mock('../hooks/useOperations.js', () => {
  const cuenta = (id, alias, cambios) => ({ id, bankName: 'Industrial', alias, accountCode: `00${id}`, accountNumber: `00${id}`, accountType: 'monetaria', currency: 'GTQ', balance: 6000,
    status: 'active', openedDate: null, glAccountId: null, lastStatementDate: null, lastStatementBalance: null, lastDifference: null, ...cambios });
  const accounts = { items: [cuenta(1, 'Principal', { glAccountId: 7, receivesCard: true, lastStatementDate: '2026-12-22', lastStatementBalance: 5990, lastDifference: -10 }),
    cuenta(2, 'Dólares', { currency: 'USD', balance: 500 }), cuenta(3, 'Vieja', { status: 'inactive' }), cuenta(4, 'Ahorro', { balance: 0 })], loading: false, reload: vi.fn() };
  return { useBankAccounts: () => accounts };
});
// Lo que registra el ERP: un cobro a un cliente, un pago a un proveedor y un interés.
vi.mock('../api/wave3.js', () => ({
  addBankMovement: vi.fn(), createBankAccount: vi.fn(), updateBankAccount: vi.fn(), transferBetweenBanks: vi.fn(),
  bankMovements: vi.fn(async (cuenta) => (cuenta === 2 ? [
    { id: 9, bankAccountId: 2, movementDate: '2026-12-01', description: 'Traslado a medias', reference: 'TRF-VIEJA', movementType: 'transferencia', amount: -100, runningBalance: 500 },
  ] : cuenta > 2 ? [] : [
    { id: 1, bankAccountId: 1, movementDate: '2026-12-20', description: 'Cobro REC-000013', reference: 'REC-000013', movementType: 'deposito', amount: 65.5, runningBalance: 65.5 },
    { id: 2, bankAccountId: 1, movementDate: '2026-12-21', description: 'Pago a proveedor', reference: 'CHQ-77', movementType: 'retiro', amount: -50, runningBalance: 15.5 },
    { id: 3, bankAccountId: 1, movementDate: '2026-12-22', description: 'Intereses del mes', reference: 'NCB-1', movementType: 'interes', amount: 35.2, runningBalance: 50.7 },
  ])),
}));
vi.mock('../api/accounting.js', async (original) => ({ ...(await original()), listAccounts: vi.fn(async () => [
  { id: 7, code: '110103', name: 'Banco Industrial', allowsEntries: true, status: 'active' }, { id: 8, code: '110104', name: 'Banrural', allowsEntries: true, status: 'active' },
  { id: 9, code: '1101', name: 'Efectivo', allowsEntries: false, status: 'active' }]) }));

import { addBankMovement, createBankAccount, transferBetweenBanks, updateBankAccount } from '../api/wave3.js';
import { hoyISO } from '../lib/fechas.js';
import Banks from './Banks.jsx';

describe('movimientos de Bancos', () => {
  it('el filtro «Depósito» encuentra el cobro a un cliente, y solo eso', async () => {
    const user = userEvent.setup();
    render(<Banks pushToast={() => {}} />);
    await user.click(screen.getByText(/^Movimientos/, { selector: '.tab' }));
    expect(await screen.findByText('Cobro REC-000013')).toBeInTheDocument();
    expect(screen.getByText('Pago a proveedor')).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Tipo' }));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Depósito' }));

    await waitFor(() => expect(screen.queryByText('Pago a proveedor')).toBeNull());
    expect(screen.queryByText('Intereses del mes')).toBeNull();
    expect(screen.getByText('Cobro REC-000013')).toBeInTheDocument();
  });
});

describe('Bancos: cuentas y traslados', () => {
  const abrir = () => { const pushToast = vi.fn(); render(<Banks pushToast={pushToast} />); return pushToast; };
  const pulsar = (name, dentro = screen) => fireEvent.click(dentro.getByRole('button', { name }));
  const modal = () => within(document.querySelector('.modal'));
  const elegir = async (campo, opcion) => {
    fireEvent.focus(modal().getByRole('combobox', { name: campo }));
    fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
  };
  const escribir = (campo, value) => fireEvent.change(modal().getByLabelText(campo), { target: { value } });
  beforeEach(() => { for (const f of [addBankMovement, createBankAccount, updateBankAccount, transferBetweenBanks]) f.mockReset().mockResolvedValue({}); });

  it('la cuenta nueva nace activa y con su cuenta contable', async () => {
    const pushToast = abrir();
    pulsar('Nueva cuenta');
    escribir('Alias / Nombre', 'Planilla');
    escribir('Banco', 'G&T');
    escribir(/N\.° de cuenta/, '123-456');
    escribir('Saldo inicial', '250.5');
    await elegir('Cuenta contable', '110104 · Banrural');
    pulsar('Crear cuenta');
    await waitFor(() => expect(createBankAccount).toHaveBeenCalledWith({ accountCode: '123-456', bankName: 'G&T', accountType: 'monetaria', currency: 'GTQ',
      accountNumber: '123-456', alias: 'Planilla', balance: 250.5, receivesCard: false, receivesTransfer: false, status: 'active', openedDate: null, glAccountId: 8,
      postOpening: true, openingDate: hoyISO(), openingBaseAmount: null }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Cuenta creada correctamente', 'success'));
  });

  it('el saldo inicial en dólares pide su valor, y sin partida no pide nada', async () => {
    abrir();
    pulsar('Nueva cuenta');
    escribir('Alias / Nombre', 'Ahorro USD');
    escribir('Banco', 'G&T');
    escribir(/N\.° de cuenta/, '9');
    await elegir('Moneda', 'USD — Dólar');
    expect(modal().queryByRole('checkbox')).toBeNull();   // sin saldo no hay partida
    escribir('Saldo inicial', '100');
    const crear = modal().getByRole('button', { name: 'Crear cuenta' });
    expect(crear).toBeDisabled();
    escribir('Vale en quetzales', '780');
    expect(crear).toBeEnabled();
    createBankAccount.mockRejectedValueOnce(new Error('sin plantilla'));
    fireEvent.click(crear);
    await waitFor(() => expect(createBankAccount).toHaveBeenLastCalledWith(expect.objectContaining({ currency: 'USD', balance: 100, postOpening: true, openingBaseAmount: 780 })));
    await waitFor(() => expect(crear).toBeEnabled());
    fireEvent.click(modal().getByRole('checkbox', { name: /su partida/ }));
    expect(modal().queryByLabelText('Vale en quetzales')).toBeNull();
    fireEvent.click(crear);
    await waitFor(() => expect(createBankAccount).toHaveBeenCalledTimes(2));
    expect(createBankAccount.mock.calls[1][0]).not.toHaveProperty('postOpening');
  });

  it('una comisión se anota sola, y otro cargo pide contra qué cuenta', async () => {
    const pushToast = abrir();
    pulsar('Comisión o interés');
    const registrar = modal().getByRole('button', { name: 'Registrar' });
    await elegir('Cuenta del movimiento', 'Principal (GTQ)');
    escribir('Monto', '35');
    expect(registrar).toBeEnabled();
    fireEvent.click(registrar);
    await waitFor(() => expect(addBankMovement).toHaveBeenCalledWith(1, { kind: 'comision', amount: 35, baseAmount: null, contraAccountId: null,
      movementDate: hoyISO(), description: null, reference: null }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Movimiento registrado', 'success'));
    expect(document.querySelector('.modal')).toBeNull();

    // Desde el panel de la cuenta ya viene elegida.
    fireEvent.click(screen.getAllByText('Principal')[0]);
    pulsar('Comisión o interés', within(document.querySelector('.drawer')));
    expect(modal().getByRole('combobox', { name: 'Cuenta del movimiento' })).toHaveValue('Principal (GTQ)');
    await elegir('¿Qué fue?', 'Otro cargo');
    escribir('Monto', '10');
    const otro = modal().getByRole('button', { name: 'Registrar' });
    expect(otro).toBeDisabled();
    fireEvent.focus(modal().getByRole('combobox', { name: 'Contra la cuenta contable' }));
    // Ni la del propio banco ni las que agrupan a otras.
    await waitFor(() => expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['110104 · Banrural']));
    fireEvent.mouseDown(screen.getByRole('option', { name: '110104 · Banrural' }));
    escribir(/^Concepto/, 'Chequera');
    addBankMovement.mockRejectedValueOnce(new Error('El período está cerrado'));
    fireEvent.click(otro);
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo registrar el movimiento: El período está cerrado', 'danger'));
    expect(addBankMovement).toHaveBeenLastCalledWith(1, expect.objectContaining({ kind: 'cargo', contraAccountId: 8, description: 'Chequera' }));
    expect(document.querySelector('.modal')).not.toBeNull();
  });

  it('en una cuenta en dólares la comisión pide cuánto vale en quetzales', async () => {
    abrir();
    pulsar('Comisión o interés');
    await elegir('Cuenta del movimiento', 'Dólares (USD)');
    escribir('Monto (USD)', '5');
    const registrar = modal().getByRole('button', { name: 'Registrar' });
    expect(registrar).toBeDisabled();
    escribir('Vale en quetzales', '39');
    fireEvent.click(registrar);
    await waitFor(() => expect(addBankMovement).toHaveBeenCalledWith(2, expect.objectContaining({ amount: 5, baseAmount: 39 })));
  });

  it('al corregir una no se le toca el saldo, y con movimientos tampoco la moneda', async () => {
    abrir();
    fireEvent.click(screen.getAllByText('Principal')[0]);
    pulsar('Editar', within(document.querySelector('.drawer')));
    await waitFor(() => expect(modal().getByRole('combobox', { name: 'Moneda' })).toBeDisabled());
    await waitFor(() => expect(modal().getByRole('combobox', { name: 'Cuenta contable' })).toHaveValue('110103 · Banco Industrial'));
    expect(modal().queryByLabelText('Saldo inicial')).toBeNull();
    await elegir('Cuenta contable', '110104 · Banrural');
    expect(modal().getByText(/Cuenta de aquí en adelante/)).toBeTruthy();
    pulsar('Guardar', modal());
    await waitFor(() => expect(updateBankAccount).toHaveBeenCalledWith(1, expect.objectContaining({ balance: null, status: 'active', glAccountId: 8 })));
  });

  it('solo una cuenta activa en quetzales puede recibir la tarjeta o las transferencias', async () => {
    abrir();
    expect(screen.getByText('Recibe: Tarjeta')).toBeInTheDocument();
    pulsar(/Nueva cuenta/);
    const tarjeta = () => modal().queryByRole('checkbox', { name: /cobrado con tarjeta/ });
    fireEvent.click(tarjeta());
    expect(modal().getByText('Hoy la recibe Principal: pasará a esta.')).toBeInTheDocument();
    escribir('Alias / Nombre', 'Ventas'); escribir('Banco', 'BI'); escribir('N.° de cuenta', '55');
    await elegir('Moneda', 'USD — Dólar');
    expect(tarjeta()).toBeNull();
    await elegir('Moneda', 'GTQ — Quetzal');
    expect(tarjeta()).toBeChecked();
    pulsar(/Crear cuenta/, modal());
    await waitFor(() => expect(createBankAccount).toHaveBeenCalledWith(expect.objectContaining({ receivesCard: true, receivesTransfer: false })));
  });

  it('el traslado va en un solo pedido, y si falla el diálogo sigue abierto', async () => {
    const pushToast = abrir();
    pulsar('Transferencia');
    await elegir('Cuenta origen', 'Principal (GTQ)');
    // Solo entre cuentas activas y distintas.
    fireEvent.focus(modal().getByRole('combobox', { name: 'Cuenta destino' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Dólares (USD)', 'Ahorro (GTQ)']);
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Ahorro (GTQ)' }));
    escribir('Monto', '100');
    escribir('Concepto', 'Reserva');
    transferBetweenBanks.mockRejectedValueOnce(new Error('El período está cerrado'));
    pulsar('Registrar');
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo registrar la transferencia: El período está cerrado', 'danger'));
    pulsar('Registrar');
    await waitFor(() => expect(document.querySelector('.modal')).toBeNull());
    expect(transferBetweenBanks).toHaveBeenLastCalledWith(expect.objectContaining({ fromAccountId: 1, toAccountId: 4, amount: 100, receivedAmount: null, baseAmount: null,
      description: 'Reserva', allowNegative: false }));
  });

  it('a dólares pregunta cuánto llegó, y sin saldo pide confirmarlo', async () => {
    abrir();
    pulsar('Transferencia');
    await elegir('Cuenta origen', 'Principal (GTQ)');
    await elegir('Cuenta destino', 'Dólares (USD)');
    escribir('Sale (GTQ)', '7800');
    escribir('Concepto', 'Compra de dólares');
    const registrar = modal().getByRole('button', { name: 'Registrar' });
    expect(registrar).toBeDisabled();
    escribir('Entra (USD)', '1000');
    expect(registrar).toBeDisabled();   // solo hay 6,000
    fireEvent.click(modal().getByRole('checkbox', { name: /Principal solo tiene Q 6,000\.00/ }));
    fireEvent.click(registrar);
    await waitFor(() => expect(transferBetweenBanks).toHaveBeenCalledWith(expect.objectContaining({ amount: 7800, receivedAmount: 1000, allowNegative: true })));
  });

  it('dice cuántas no cuadran con el banco, cuáles faltan y qué traslado quedó a medias', async () => {
    abrir();
    const tarjeta = screen.getByText('Diferencias con el banco').closest('.kpi');
    expect(tarjeta.querySelector('.kpi-val')).toHaveTextContent(/^1$/);
    expect(tarjeta).toHaveTextContent('En su última conciliación');
    fireEvent.click(screen.getByText(/^Transferencias/, { selector: '.tab' }));
    expect((await screen.findByText('Traslado a medias')).closest('tr')).toHaveTextContent('Incompleta');
  });
});
