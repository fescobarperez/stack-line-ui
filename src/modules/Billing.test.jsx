import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import BillingModule from './Billing.jsx';
import * as pos from '../api/pos.js';
import * as fel from '../api/fel.js';

vi.mock('../api/pos.js', () => ({
  listSales: vi.fn(), voidSale: vi.fn(), deliverSale: vi.fn(),
  getSaleTicket: vi.fn(), getSaleTicketPdf: vi.fn(), sendSaleTicket: vi.fn(),
}));
vi.mock('../api/fel.js', () => ({
  listFelDocuments: vi.fn(), certifyFel: vi.fn(),
  getFelSettings: vi.fn(() => Promise.resolve({ provider: 'digifact', providerName: 'Digifact', environment: 'pruebas' })),
}));
vi.mock('../api/wave2.js', () => ({ listSettings: vi.fn(() => Promise.resolve([])) }));
vi.mock('../lib/modules.js', () => ({ screenEnabled: () => true }));

const SALES = [
  { id: 1, docNumber: 'FAC-1', docType: 'FACT', clientName: 'Ana', paymentMethod: 'efectivo', total: 112, tax: 12, status: 'paid', saleDate: '2026-11-28T10:00:00Z' },
  { id: 2, docNumber: 'FAC-2', docType: 'FACT', clientName: 'Luis', paymentMethod: 'tarjeta', total: 56, tax: 6, status: 'paid', saleDate: '2026-11-28T11:00:00Z' },
];
const FEL = [{ id: 10, saleId: 1, status: 'autorizado', uuid: 'abc-uuid', number: '111', series: 'A', receptorName: 'Ana', receptorNit: '123' }];
const TICKET = { saleId: 1, docType: 'FACT', docNumber: 'FAC-1', companyName: 'Madera Viva', clientName: 'Ana', clientNit: '123',
  lines: [], subtotal: 112, taxableBase: 100, tax: 12, taxRate: 12, total: 112, paymentMethod: 'efectivo', status: 'paid' };

const montar = () => render(
  <MemoryRouter><ConfirmProvider><BillingModule pushToast={vi.fn()} /></ConfirmProvider></MemoryRouter>,
);

describe('Facturación unificada', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pos.listSales.mockResolvedValue({ content: SALES });
    fel.listFelDocuments.mockResolvedValue({ content: FEL });
    pos.getSaleTicket.mockResolvedValue(TICKET);
  });

  it('cada venta muestra su flag FEL', async () => {
    montar();
    expect(await screen.findByText('FAC-1')).toBeInTheDocument();
    // «Sin FEL» también es un filtro: una vez en el filtro y otra en la venta sin DTE.
    expect(screen.getAllByText('Sin FEL')).toHaveLength(2);
    expect(screen.getAllByText('FEL').length).toBeGreaterThan(0);
  });

  it('el detalle junta la venta, su DTE y las acciones; anular pide motivo', async () => {
    pos.voidSale.mockResolvedValue({});
    montar();
    fireEvent.click(await screen.findByText('FAC-1'));
    const detalle = await screen.findByRole('dialog', { name: /FAC-1/ });
    expect(within(detalle).getByText('abc-uuid')).toBeInTheDocument();
    expect(await within(detalle).findByText('Madera Viva')).toBeInTheDocument();

    fireEvent.click(within(detalle).getByRole('button', { name: 'Anular venta' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Anular venta' });
    expect(within(dialogo).getByText('Se anula su DTE ante la SAT.')).toBeInTheDocument();
    const confirmar = within(dialogo).getByRole('button', { name: 'Anular venta' });
    expect(confirmar).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText(/Motivo de la anulación/), { target: { value: 'Error en el precio' } });
    fireEvent.click(confirmar);
    await waitFor(() => expect(pos.voidSale).toHaveBeenCalledWith(1, 'Error en el precio'));
    await waitFor(() => expect(pos.listSales).toHaveBeenCalledTimes(2));   // recarga después de anular
  });

  it('una venta sin DTE se puede certificar desde su detalle', async () => {
    fel.certifyFel.mockResolvedValue({});
    montar();
    fireEvent.click(await screen.findByText('FAC-2'));
    const detalle = await screen.findByRole('dialog', { name: /FAC-2/ });
    fireEvent.click(within(detalle).getByRole('button', { name: 'Certificar ante la SAT' }));
    await waitFor(() => expect(fel.certifyFel).toHaveBeenCalledWith({ saleId: 2, dteType: 'FACT', series: null }));
  });

  it('dice qué certificador le asignó Stackline, o que no tiene', async () => {
    const fila = (k) => screen.getByText(k).closest('.fel-kv-row').textContent;
    const abrir = async () => fireEvent.click(await screen.findByRole('tab', { name: 'Certificador y emisor' }));
    const { unmount } = montar();
    await abrir();
    expect(fila('Proveedor')).toBe('ProveedorDigifact');
    expect(fila('Ambiente')).toBe('AmbientePruebas (sandbox)');
    unmount();

    fel.getFelSettings.mockResolvedValueOnce({ provider: 'simulado' });
    montar();
    await abrir();
    expect(fila('Proveedor')).toBe('ProveedorSin certificador (simulado)');
    expect(fila('Ambiente')).toBe('Ambiente—');
  });
});
