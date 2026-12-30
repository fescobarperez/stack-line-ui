import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Returns from './Returns.jsx';
import { hoyISO } from '../lib/fechas.js';
import * as api from '../api/wave2.js';

vi.mock('../api/wave2.js', () => ({
  listCreditNotes: vi.fn(), createCreditNote: vi.fn(), retryCreditNoteFel: vi.fn(),
  searchReturnableSales: vi.fn(), getReturnableSale: vi.fn(),
}));

const NOTAS = [
  { id: 1, docNumber: 'NCR-1', documentId: 90, ticketRef: 'FAC-1', clientName: 'Ana', returnDate: hoyISO(), noteType: 'devolucion',
    refundMethod: 'efectivo', total: 336, tax: 36, status: 'issued', felStatus: 'autorizada', cashier: 'Luis', branchName: 'Central',
    items: [{ id: 1, productName: 'Silla', quantity: 1, unitPrice: 336, lineTotal: 336 }] },
  { id: 2, docNumber: 'NCR-2', documentId: 91, returnDate: hoyISO(), total: 500, tax: 53.57, status: 'cancelled', felStatus: 'autorizada', items: [] },
  { id: 3, docNumber: 'NC-3', documentId: null, returnDate: hoyISO(), total: 112, tax: null, status: 'issued', felStatus: 'autorizada', items: [] },
];
const VENTA = {
  saleId: 54, docNumber: 'FAC-1', docType: 'FACT', saleDate: '2026-12-20T10:00:00Z', clientId: 29, clientName: 'Ana', branchName: 'Central',
  credit: false, paymentMethod: 'efectivo', total: 672, taxRate: 12, credited: 0, remaining: 672, moneyLimit: 672,
  lines: [{ saleItemId: 7, productId: 96, name: 'Silla', quantity: 2, returned: 0, available: 2, net: 672 }],
  shifts: [{ id: 5, name: 'Caja 1', cashier: 'Luis', own: true, expectedCash: 900 }],
};

const abrir = async (venta = VENTA) => {
  api.getReturnableSale.mockResolvedValue(venta);
  const pushToast = vi.fn();
  render(<Returns pushToast={pushToast} />);
  fireEvent.click(await screen.findByRole('button', { name: /Nueva nota de crédito/ }));
  const dialogo = await screen.findByRole('dialog', { name: 'Nueva nota de crédito' });
  fireEvent.focus(within(dialogo).getByRole('combobox', { name: 'Venta que se devuelve' }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: /FAC-1/ }));
  await within(dialogo).findByText('Queda por acreditar');
  return { dialogo, pushToast, emitir: within(dialogo).getByRole('button', { name: 'Emitir y enviar a FEL' }) };
};
const motivo = (d, v = 'Llegó golpeada') => fireEvent.change(within(d).getByLabelText(/Motivo de la devolución/), { target: { value: v } });

describe('Devoluciones', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listCreditNotes.mockResolvedValue({ content: NOTAS });
    api.searchReturnableSales.mockResolvedValue([{ saleId: 54, docNumber: 'FAC-1', clientName: 'Ana', total: 672, credit: false }]);
    api.createCreditNote.mockResolvedValue({ docNumber: 'NCR-9', total: 336 });
  });

  it('los montos del mes no cuentan anuladas ni registros anteriores', async () => {
    render(<Returns pushToast={vi.fn()} />);
    await screen.findByText('NCR-1');
    expect(screen.getAllByText((_, el) => el.textContent === '−Q 336.00').length).toBeGreaterThan(1);
    expect(screen.getByText(/IVA débito que baja/).textContent).toContain('36.00');
    expect(screen.getByText('Registro anterior')).toBeInTheDocument();
    expect(screen.getByText('Anulada')).toBeInTheDocument();
  });

  it('al reenviar una rechazada dice cómo quedó, no que ya está autorizada', async () => {
    api.listCreditNotes.mockResolvedValue({ content: [{ ...NOTAS[0], felStatus: 'rechazada', felError: 'NIT inactivo.' }] });
    api.retryCreditNoteFel.mockResolvedValueOnce({ felStatus: 'rechazada', felError: 'NIT inactivo.' })
      .mockResolvedValueOnce({ felStatus: 'pendiente' }).mockResolvedValueOnce({ felStatus: 'autorizada' });
    const toast = vi.fn();
    render(<Returns pushToast={toast} />);
    const reenviar = async () => fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    await reenviar();
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith('La SAT no la aceptó: NIT inactivo.', 'danger'));
    await reenviar();
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith(expect.stringContaining('todavía no contesta')));
    await reenviar();
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith(expect.stringContaining('autorizada'), 'success'));
  });

  it('devuelve unidades de la venta, al precio vendido y del turno propio', async () => {
    const { dialogo, emitir, pushToast } = await abrir();
    expect(emitir).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText('Devolver Silla'), { target: { value: '1' } });
    motivo(dialogo);
    expect(within(dialogo).getByRole('status').textContent).toContain('336.00');
    expect(within(dialogo).getByRole('status').textContent).toContain('36.00');
    fireEvent.click(emitir);
    await waitFor(() => expect(api.createCreditNote).toHaveBeenCalledWith({
      saleId: 54, noteType: 'devolucion', reason: 'Llegó golpeada', refundMethod: 'efectivo', cashRegisterId: 5,
      items: [{ saleItemId: 7, quantity: 1 }], amount: null,
    }));
    expect(pushToast).toHaveBeenCalledWith(expect.stringContaining('NCR-9'), 'success');
  });

  it('el mismo producto en dos unidades son dos renglones, y dice qué regresa', async () => {
    const { dialogo, emitir } = await abrir({
      ...VENTA, total: 687.5, remaining: 687.5, moneyLimit: 687.5,
      lines: [
        { saleItemId: 7, productId: 96, name: 'Clavo', unit: 'Quintal', quantity: 1, returned: 0, available: 1, net: 590 },
        { saleItemId: 8, productId: 96, name: 'Clavo', unit: 'Libra', quantity: 15, returned: 0, available: 15, net: 97.5 },
      ],
    });
    fireEvent.change(within(dialogo).getByLabelText('Devolver Clavo Quintal'), { target: { value: '1' } });
    fireEvent.change(within(dialogo).getByLabelText('Devolver Clavo Libra'), { target: { value: '5' } });
    motivo(dialogo);
    expect(within(dialogo).getByRole('status').textContent).toContain('Regresa a bodega: 1 Quintal, 5 Libra');
    fireEvent.click(emitir);
    await waitFor(() => expect(api.createCreditNote).toHaveBeenCalledWith(expect.objectContaining({
      items: [{ saleItemId: 7, quantity: 1 }, { saleItemId: 8, quantity: 5 }],
    })));
  });

  it('no deja devolver más de lo que queda', async () => {
    const { dialogo, emitir } = await abrir();
    fireEvent.change(within(dialogo).getByLabelText('Devolver Silla'), { target: { value: '3' } });
    motivo(dialogo);
    expect(within(dialogo).getByText('Solo quedan 2')).toBeInTheDocument();
    expect(emitir).toBeDisabled();
  });

  it('sin turno abierto no se devuelve efectivo', async () => {
    const { dialogo, emitir } = await abrir({ ...VENTA, shifts: [] });
    fireEvent.click(within(dialogo).getByRole('radio', { name: 'Anulación total' }));
    motivo(dialogo);
    expect(within(dialogo).getByText(/No hay un turno de caja abierto/)).toBeInTheDocument();
    expect(emitir).toBeDisabled();
  });

  it('avisa si la caja no tiene suficiente efectivo, sin impedirlo', async () => {
    const { dialogo, emitir } = await abrir({ ...VENTA, shifts: [{ ...VENTA.shifts[0], expectedCash: 100 }] });
    fireEvent.click(within(dialogo).getByRole('radio', { name: 'Anulación total' }));
    motivo(dialogo);
    expect(within(dialogo).getByText(/no alcanza para devolver/)).toBeInTheDocument();
    expect(emitir).toBeEnabled();
  });

  it('una venta al crédito sin pagos solo va a la cuenta del cliente', async () => {
    const { dialogo, emitir } = await abrir({ ...VENTA, credit: true, paymentMethod: 'credito', moneyLimit: 0 });
    fireEvent.click(within(dialogo).getByRole('radio', { name: 'Descuento' }));
    fireEvent.change(within(dialogo).getByLabelText(/Monto del descuento/), { target: { value: '112' } });
    motivo(dialogo);
    fireEvent.click(emitir);
    await waitFor(() => expect(api.createCreditNote).toHaveBeenCalledWith(expect.objectContaining({
      noteType: 'descuento', refundMethod: 'saldo', cashRegisterId: null, items: null, amount: 112,
    })));
  });

  it('el detalle avisa que un registro anterior no movió nada', async () => {
    render(<Returns pushToast={vi.fn()} />);
    fireEvent.click(await screen.findByText('NC-3'));
    expect(screen.getByText(/no generó partida/)).toBeInTheDocument();
  });
});
