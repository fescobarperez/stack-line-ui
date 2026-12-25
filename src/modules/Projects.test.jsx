// El cobro de un proyecto usa las mismas cuentas que Cuentas por Cobrar.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5, name: 'Ana', perms: ['*'] }), sessionCompany: () => null }));

import { api } from '../api/client.js';
import { PaymentModal } from './Projects.jsx';

const PROYECTO = { id: 3, clientId: 7, pendingToCollect: 500 };
const CUENTAS = { banks: [{ id: 4, name: 'GyT · 9 (GTQ)' }], cash: [{ id: 8, code: '110101', name: 'Caja' }, { id: 9, code: '110105', name: 'Caja chica' }] };

const montar = () => {
  const p = { pushToast: vi.fn(), onDone: vi.fn(), onClose: vi.fn() };
  render(<PaymentModal project={PROYECTO} {...p} />);
  return p;
};
const elegir = async (campo, opcion) => {
  fireEvent.focus(screen.getByRole('combobox', { name: campo }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};
const registrar = () => {
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '100' } });
  fireEvent.submit(screen.getByRole('spinbutton').closest('form'));
};

describe('Cobro de un proyecto', () => {
  let cuentas;
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    cuentas = CUENTAS;
    api.get.mockImplementation(async (url) => (url.startsWith('/api/payments/accounts') ? cuentas : []));
    api.post.mockImplementation(async (_u, d) => ({ id: 99, ...d }));
  });

  it('ofrece solo las cajas que da el ERP y propone la primera', async () => {
    const { onDone } = montar();
    expect(await screen.findByDisplayValue('110101 · Caja')).toBeTruthy();
    await elegir('Cuenta de caja', /Caja chica/);
    registrar();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.post.mock.calls[0]).toEqual(['/api/payments', expect.objectContaining({
      projectId: 3, clientId: 7, amount: 100, method: 'efectivo', cashAccountId: 9, bankAccountId: null,
    })]);
  });

  it('al volver a efectivo no manda el banco que quedó elegido', async () => {
    const { onDone } = montar();
    await screen.findByDisplayValue('110101 · Caja');
    await elegir('Método de pago', 'Transferencia');
    await elegir('Cuenta bancaria', /GyT/);
    await elegir('Método de pago', 'Efectivo');
    registrar();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).toMatchObject({ method: 'efectivo', cashAccountId: 8, bankAccountId: null });
  });

  it('sin cajas habilitadas lo dice', async () => {
    cuentas = { banks: [], cash: [] };
    montar();
    expect(await screen.findByText(/No hay cuentas de caja habilitadas/)).toBeTruthy();
  });
});
