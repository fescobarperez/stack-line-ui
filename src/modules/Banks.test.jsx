import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n/index.js';

vi.mock('../hooks/useOperations.js', () => {
  const accounts = { items: [{ id: 1, bankName: 'Industrial', alias: 'Principal', accountNumber: '001', currency: 'GTQ', balance: 6000, status: 'active' }], loading: false, reload: vi.fn() };
  return { useBankAccounts: () => accounts };
});
// Lo que registra el ERP: un cobro a un cliente, un pago a un proveedor y un interés.
vi.mock('../api/wave3.js', () => ({
  createBankAccount: vi.fn(), addBankMovement: vi.fn(),
  bankMovements: vi.fn(async () => [
    { id: 1, bankAccountId: 1, movementDate: '2026-12-20', description: 'Cobro REC-000013', reference: 'REC-000013', movementType: 'deposito', amount: 65.5, runningBalance: 65.5 },
    { id: 2, bankAccountId: 1, movementDate: '2026-12-21', description: 'Pago a proveedor', reference: 'CHQ-77', movementType: 'retiro', amount: -50, runningBalance: 15.5 },
    { id: 3, bankAccountId: 1, movementDate: '2026-12-22', description: 'Intereses del mes', reference: 'NCB-1', movementType: 'interes', amount: 35.2, runningBalance: 50.7 },
  ]),
}));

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
