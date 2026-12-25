// La factura del proveedor: propone montos desde la orden y manda lo que el ERP
// necesita para la partida.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../hooks/useMasters.js', () => ({ useSuppliers: () => ({ items: [{ id: 2, name: 'Maderas', paymentTerms: '30' }, { id: 3, name: 'Otro' }] }) }));
vi.mock('../api/wave2.js', () => ({ createPurchaseInvoice: vi.fn(), getSupplierInvoiceForm: vi.fn() }));

import { createPurchaseInvoice, getSupplierInvoiceForm } from '../api/wave2.js';
import SupplierInvoiceDialog from './SupplierInvoiceDialog.jsx';

const ORDEN = { id: 7, docNumber: 'OC-7', supplierId: 2 };
const FORM = { taxRate: 12, recoversTax: true, orders: [{ id: 7, docNumber: 'OC-7', supplierId: 2, pending: 100 }],
  expenseAccounts: [{ id: 20, code: '510101', name: 'Costo de ventas' }] };
const montar = async (props = {}) => {
  const p = { pushToast: vi.fn(), onDone: vi.fn(), onClose: vi.fn() };
  render(<SupplierInvoiceDialog {...p} {...props} />);
  await waitFor(() => expect(getSupplierInvoiceForm).toHaveBeenCalled());
  return p;
};
const escribir = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const guardar = () => screen.getByRole('button', { name: 'Registrar factura' });

describe('SupplierInvoiceDialog', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    getSupplierInvoiceForm.mockResolvedValue(FORM);
    createPurchaseInvoice.mockResolvedValue({ id: 1, docNumber: 'A-1' });
  });

  it('desde una orden propone el total y el IVA, y los manda', async () => {
    const { onDone } = await montar({ orden: ORDEN });
    await waitFor(() => expect(screen.getByLabelText(/Total de la factura/).value).toBe('112.00'));
    expect(screen.getByLabelText(/IVA incluido/).value).toBe('12.00');
    expect(guardar().disabled).toBe(true);   // falta el número
    escribir(/Número de factura/, ' A-1 ');
    expect(screen.queryByText('Cuenta de gasto')).toBeNull();
    fireEvent.click(guardar());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const envio = createPurchaseInvoice.mock.calls[0][0];
    expect(envio).toMatchObject({ docNumber: 'A-1', supplierId: 2, purchaseOrderId: 7, amount: 112, taxAmount: 12, expenseAccountId: null, closesOrder: false });
    expect(Math.round((new Date(envio.dueDate) - new Date(envio.invoiceDate)) / 86400000)).toBe(30);
  });

  it('si trae menos deja decir que ya no vendrá otra, y si trae más pide la cuenta', async () => {
    await montar({ orden: ORDEN });
    await waitFor(() => expect(screen.getByLabelText(/Total de la factura/).value).toBe('112.00'));
    escribir(/Número de factura/, 'A-1');
    escribir(/Total de la factura/, '56');
    expect(screen.getByLabelText(/IVA incluido/).value).toBe('6.00');
    expect(screen.getByRole('status').textContent).toContain('Quedan Q 50.00');
    fireEvent.click(screen.getByLabelText('Ya no vendrá otra factura de esta orden'));
    fireEvent.click(guardar());
    await waitFor(() => expect(createPurchaseInvoice).toHaveBeenCalledWith(expect.objectContaining({ amount: 56, taxAmount: 6, closesOrder: true })));
  });

  it('si trae más, lo que sobra va a gasto', async () => {
    await montar({ orden: ORDEN });
    await waitFor(() => expect(screen.getByLabelText(/Total de la factura/).value).toBe('112.00'));
    escribir(/Total de la factura/, '134.40');
    expect(screen.getByRole('status').textContent).toContain('Q 20.00 van a la cuenta de gasto');
    expect(screen.getByText('Cuenta de gasto')).toBeTruthy();
    expect(screen.queryByLabelText('Ya no vendrá otra factura de esta orden')).toBeNull();
  });

  it('el IVA escrito a mano se respeta y no puede pasar del total', async () => {
    await montar({ orden: ORDEN });
    await waitFor(() => expect(screen.getByLabelText(/Total de la factura/).value).toBe('112.00'));
    escribir(/Número de factura/, 'A-1');
    escribir(/IVA incluido/, '0');
    escribir(/Total de la factura/, '100');
    expect(screen.getByLabelText(/IVA incluido/).value).toBe('0');
    escribir(/IVA incluido/, '100');
    expect(screen.getByRole('alert').textContent).toContain('menor que el total');
    expect(guardar().disabled).toBe(true);
  });

  it('sin proveedor no se puede guardar y, si falla la carga, lo dice', async () => {
    getSupplierInvoiceForm.mockRejectedValue(new Error('sin red'));
    await montar();
    expect((await screen.findByRole('alert')).textContent).toContain('sin red');
    expect(guardar().disabled).toBe(true);
  });

  it('si el ERP la rechaza muestra el motivo y sigue abierta', async () => {
    createPurchaseInvoice.mockRejectedValue(new Error('ya está registrada'));
    const { pushToast, onDone } = await montar({ orden: ORDEN });
    await waitFor(() => expect(screen.getByLabelText(/Total de la factura/).value).toBe('112.00'));
    escribir(/Número de factura/, 'A-1');
    fireEvent.click(guardar());
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith(expect.stringContaining('ya está registrada'), 'danger'));
    expect(onDone).not.toHaveBeenCalled();
    expect(guardar().disabled).toBe(false);
  });
});
