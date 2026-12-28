// El pago al proveedor dice de dónde sale el dinero.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/wave2.js', () => ({ createSupplierPayment: vi.fn(), listSupplierPaymentAccounts: vi.fn() }));

import { createSupplierPayment, listSupplierPaymentAccounts } from '../api/wave2.js';
import SupplierPaymentDialog from './SupplierPaymentDialog.jsx';

const FACTURA = { id: 'F-1', apiId: 4, supplierId: 2, supplierName: 'Maderas', balance: 150 };
const CUENTAS = { banks: [{ id: 1, name: 'Industrial' }, { id: 2, name: 'Banrural' }], cash: [{ id: 11, code: '110101', name: 'Caja' }] };
const montar = async () => {
  const p = { pushToast: vi.fn(), onDone: vi.fn(), onClose: vi.fn() };
  render(<SupplierPaymentDialog factura={FACTURA} {...p} />);
  await waitFor(() => expect(listSupplierPaymentAccounts).toHaveBeenCalled());
  return p;
};
const elegir = async (campo, opcion) => {
  fireEvent.focus(screen.getByLabelText(campo));
  fireEvent.click(screen.getByLabelText(campo));
  const op = await screen.findByText(opcion);
  fireEvent.mouseDown(op); fireEvent.click(op);
};
const boton = () => screen.getByRole('button', { name: 'Registrar pago' });

describe('SupplierPaymentDialog', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    listSupplierPaymentAccounts.mockResolvedValue(CUENTAS);
    createSupplierPayment.mockResolvedValue({ id: 9 });
  });

  it('en efectivo sale de la caja propuesta', async () => {
    const { onDone } = await montar();
    await screen.findByText('Cuenta de caja');
    fireEvent.click(boton());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(createSupplierPayment).toHaveBeenCalledWith(expect.objectContaining({ supplierId: 2, purchaseInvoiceId: 4, amount: 150, method: 'efectivo', cashAccountId: 11, bankAccountId: null }));
  });

  it('propone la primera caja, que es la de la plantilla', async () => {
    listSupplierPaymentAccounts.mockResolvedValue({ banks: [], cash: [{ id: 30, code: '110105', name: 'Caja chica' }, ...CUENTAS.cash] });
    await montar();
    expect(await screen.findByDisplayValue('110105 · Caja chica')).toBeTruthy();
  });

  it('por transferencia exige elegir el banco', async () => {
    const { pushToast, onDone } = await montar();
    await elegir('Método de pago', 'Transferencia');
    fireEvent.click(boton());
    expect(pushToast).toHaveBeenCalledWith('Elige la cuenta bancaria de la que salió el dinero', 'danger');
    expect(createSupplierPayment).not.toHaveBeenCalled();
    await elegir('Cuenta bancaria', 'Banrural');
    fireEvent.click(boton());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(createSupplierPayment).toHaveBeenCalledWith(expect.objectContaining({ method: 'transferencia', bankAccountId: 2, cashAccountId: null }));
  });

  it('de una cuenta en dólares pide cuántos salieron, y al cambiar de cuenta ya no', async () => {
    listSupplierPaymentAccounts.mockResolvedValue({ ...CUENTAS, banks: [...CUENTAS.banks, { id: 3, name: 'Citi (USD)', currency: 'USD' }] });
    const { pushToast, onDone } = await montar();
    await elegir('Método de pago', 'Transferencia');
    await elegir('Cuenta bancaria', 'Citi (USD)');
    fireEvent.click(boton());
    expect(pushToast).toHaveBeenCalledWith('Escribe cuánto salió de la cuenta, en USD', 'danger');
    fireEvent.change(screen.getByLabelText('Salió del banco (USD) *'), { target: { value: '20' } });
    expect(screen.getByText('A un cambio de Q 7.50 por USD.')).toBeTruthy();
    await elegir('Cuenta bancaria', 'Banrural');
    expect(screen.queryByLabelText('Salió del banco (USD) *')).toBeNull();
    await elegir('Cuenta bancaria', 'Citi (USD)');
    fireEvent.click(boton());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(createSupplierPayment).toHaveBeenCalledWith(expect.objectContaining({ amount: 150, bankAccountId: 3, bankAmount: 20 }));
  });

  it('no deja pagar más de lo que se debe', async () => {
    await montar();
    fireEvent.change(screen.getByLabelText('Monto a pagar (Q)'), { target: { value: '150.01' } });
    expect(boton().disabled).toBe(true);
  });
});
