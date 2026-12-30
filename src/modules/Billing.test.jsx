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
  getSaleDocument: vi.fn(), getSaleTicketPdf: vi.fn(), sendSaleTicket: vi.fn(),
}));
vi.mock('../api/fel.js', () => ({
  listFelDocuments: vi.fn(), certifyFel: vi.fn(), retryFel: vi.fn(), getFelPdf: vi.fn(), getFelXml: vi.fn(),
  getFelAnnulmentXml: vi.fn(),
  consultarReceptor: vi.fn(() => Promise.resolve({ estado: 'ENCONTRADO', nit: '77454820', nombre: 'DIGIFACT, S. A.' })),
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
    pos.getSaleDocument.mockResolvedValue({ ticket: TICKET, html: '<!doctype html><html><head></head><body>Madera Viva</body></html>' });
  });

  it('cada venta muestra su flag FEL', async () => {
    montar();
    expect(await screen.findByText('FAC-1')).toBeInTheDocument();
    // «Sin FEL» también es un filtro: una vez en el filtro y otra en la venta sin DTE.
    expect(screen.getAllByText('Sin FEL')).toHaveLength(2);
    expect(screen.getAllByText('FEL').length).toBeGreaterThan(0);
  });

  it('una certificada muestra el número de la SAT y abajo el correlativo', async () => {
    pos.listSales.mockResolvedValue({ content: [{ ...SALES[0], fiscalNumber: '17629DA1-798639410' }, SALES[1]] });
    montar();
    const fila = await screen.findByText('17629DA1-798639410');
    expect(screen.getByText('FAC-1')).toHaveClass('billing-internal');
    fireEvent.click(fila);
    const detalle = await screen.findByRole('dialog', { name: /17629DA1-798639410/ });
    expect(within(detalle).getByText('Correlativo interno').nextSibling).toHaveTextContent('FAC-1');
  });

  it('la forma de pago se escribe igual, venga como venga guardada', async () => {
    const base = { docType: 'FACT', total: 10, tax: 1, status: 'paid', saleDate: '2026-11-28T10:00:00Z' };
    pos.listSales.mockResolvedValue({ content: [
      { ...base, id: 1, docNumber: 'FAC-1', paymentMethod: 'efectivo' }, { ...base, id: 2, docNumber: 'FAC-2', paymentMethod: 'Efectivo' },
      { ...base, id: 3, docNumber: 'FAC-3', paymentMethod: 'credito', credit: true }, { ...base, id: 4, docNumber: 'FAC-4' },
    ] });
    montar();
    await screen.findByText('FAC-1');
    const pagos = [...document.querySelectorAll('.badge-m3')].map((b) => b.textContent);
    expect(pagos.filter((p) => p === 'Efectivo')).toHaveLength(2);
    expect(pagos).toContain('Crédito');
    expect(pagos).not.toContain('efectivo');
    fireEvent.click(screen.getByRole('button', { name: 'Efectivo' }));
    await waitFor(() => expect(screen.queryByText('FAC-3')).not.toBeInTheDocument());
    expect(screen.getByText('FAC-2')).toBeInTheDocument();
  });

  it('el detalle junta la venta, su DTE y las acciones; anular pide motivo', async () => {
    pos.voidSale.mockResolvedValue({});
    montar();
    fireEvent.click(await screen.findByText('FAC-1'));
    const detalle = await screen.findByRole('dialog', { name: /FAC-1/ });
    expect(within(detalle).getByText('abc-uuid')).toBeInTheDocument();
    expect(await within(detalle).findByTitle('Factura')).toHaveAttribute('srcdoc', expect.stringContaining('Madera Viva'));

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

  it('una rechazada dice por qué, se corrige y se reenvía', async () => {
    const rechazada = { id: 11, saleId: 2, status: 'rechazado', mode: 'pruebas', receptorNit: '576937K', receptorName: 'Luis', lastError: 'El NIT del receptor está inactivo.' };
    fel.listFelDocuments.mockResolvedValue({ content: [...FEL, rechazada] });
    fel.retryFel.mockResolvedValueOnce(rechazada).mockResolvedValueOnce({ ...rechazada, status: 'autorizado' });
    const toast = vi.fn();
    render(<MemoryRouter><ConfirmProvider><BillingModule pushToast={toast} /></ConfirmProvider></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'rechazadas: 1' }));
    await waitFor(() => expect(screen.queryByText('FAC-1')).toBeNull());
    fireEvent.click(screen.getByText('FAC-2'));
    const detalle = await screen.findByRole('dialog', { name: /FAC-2/ });
    expect(within(detalle).getByRole('alert')).toHaveTextContent('El NIT del receptor está inactivo.');

    fireEvent.click(within(detalle).getByRole('button', { name: 'Corregir y reenviar' }));
    const nit = within(detalle).getByLabelText('NIT, DPI o CF');
    fireEvent.change(nit, { target: { value: '1234567-1' } });
    expect(within(detalle).getByRole('button', { name: 'Reenviar' })).toBeDisabled();
    fireEvent.change(nit, { target: { value: '77454820' } });
    fireEvent.blur(nit);
    fireEvent.click(await within(detalle).findByRole('button', { name: 'Usar este nombre' }));
    fireEvent.click(within(detalle).getByRole('button', { name: 'Reenviar' }));
    await waitFor(() => expect(fel.retryFel).toHaveBeenCalledWith(11, { receptorNit: '77454820', receptorName: 'DIGIFACT, S. A.' }));
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith('La SAT no la aceptó: El NIT del receptor está inactivo.', 'danger'));

    // Sigue abierto para intentarlo de nuevo.
    fireEvent.click(await within(detalle).findByRole('button', { name: 'Reenviar' }));
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith('DTE certificado', 'success'));
  });

  it('una nota rechazada se reenvía, sin cambiarle el cliente', async () => {
    pos.listSales.mockResolvedValue({ content: [{ ...SALES[1], docType: 'NDEB' }] });
    fel.listFelDocuments.mockResolvedValue({ content: [{ id: 13, saleId: 2, dteType: 'NDEB', status: 'rechazado', mode: 'pruebas', receptorNit: 'CF', lastError: 'El receptor no puede ser CF.' }] });
    render(<MemoryRouter><ConfirmProvider><BillingModule pushToast={vi.fn()} /></ConfirmProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText('FAC-2'));
    const detalle = await screen.findByRole('dialog', { name: /FAC-2/ });
    expect(within(detalle).getByRole('button', { name: 'Reenviar' })).toBeEnabled();
    expect(within(detalle).queryByRole('button', { name: 'Corregir y reenviar' })).toBeNull();
  });

  it('una anulada ofrece también el XML de su anulación, si se guardó', async () => {
    const anulado = (id, saleId, annulmentXml) => ({ ...FEL[0], id, saleId, status: 'anulado', mode: 'pruebas', annulmentXml });
    pos.listSales.mockResolvedValue({ content: SALES.map((s) => ({ ...s, status: 'cancelled' })) });
    fel.listFelDocuments.mockResolvedValue({ content: [anulado(10, 1, true), anulado(12, 2, false)] });
    fel.getFelAnnulmentXml.mockRejectedValue(new Error('Sin conexión.'));
    const toast = vi.fn();
    render(<MemoryRouter><ConfirmProvider><BillingModule pushToast={toast} /></ConfirmProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText('FAC-1'));
    let detalle = await screen.findByRole('dialog', { name: /FAC-1/ });
    fireEvent.click(within(detalle).getByRole('button', { name: 'XML de la anulación' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Sin conexión.', 'danger'));
    expect(fel.getFelAnnulmentXml).toHaveBeenCalledWith(10);
    fireEvent.click(within(detalle).getByRole('button', { name: 'Cerrar' }));

    fireEvent.click(screen.getByText('FAC-2'));
    detalle = await screen.findByRole('dialog', { name: /FAC-2/ });
    expect(within(detalle).getByRole('button', { name: 'XML' })).toBeInTheDocument();
    expect(within(detalle).queryByRole('button', { name: 'XML de la anulación' })).toBeNull();
  });

  it('una pendiente se puede enviar ya, y una certificada de verdad se descarga', async () => {
    fel.listFelDocuments.mockResolvedValue({ content: [{ ...FEL[0], mode: 'pruebas' }, { id: 12, saleId: 2, status: 'pendiente', mode: 'pruebas', lastError: 'Digifact no respondió.' }] });
    fel.retryFel.mockResolvedValue({ id: 12, status: 'pendiente' });
    fel.getFelPdf.mockRejectedValue(new Error('Digifact no respondió.'));
    const toast = vi.fn();
    render(<MemoryRouter><ConfirmProvider><BillingModule pushToast={toast} /></ConfirmProvider></MemoryRouter>);
    fireEvent.click(await screen.findByText('FAC-2'));
    let detalle = await screen.findByRole('dialog', { name: /FAC-2/ });
    expect(within(detalle).queryByRole('button', { name: 'Corregir y reenviar' })).toBeNull();
    fireEvent.click(within(detalle).getByRole('button', { name: 'Enviar ahora' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining('todavía no contesta'), ''));
    fireEvent.click(within(detalle).getByRole('button', { name: 'Cerrar' }));

    fireEvent.click(screen.getByText('FAC-1'));
    detalle = await screen.findByRole('dialog', { name: /FAC-1/ });
    expect(within(detalle).getByText('Pruebas: sin validez fiscal')).toBeInTheDocument();
    fireEvent.click(within(detalle).getByRole('button', { name: 'Factura en PDF' }));
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith('Digifact no respondió.', 'danger'));
    fireEvent.click(within(detalle).getByRole('button', { name: 'Anular venta' }));
    expect(await screen.findByText(/si la SAT no lo permite, no se anula nada/)).toBeInTheDocument();
  });

  it('ya activada, dice con qué datos sale la factura y qué fue simulado', async () => {
    fel.getFelSettings.mockResolvedValue({ provider: 'digifact', providerName: 'Digifact', environment: 'pruebas', mode: 'pruebas',
      issuerNit: '5888492', issuerName: 'Emisor de prueba', establishment: '2 · Tienda', phrases: 'Sujeto a retención definitiva ISR' });
    fel.listFelDocuments.mockResolvedValue({ content: [{ ...FEL[0], mode: 'simulado' }] });
    montar();
    expect(await screen.findByText('FEL simulado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Certificador y emisor' }));
    expect(screen.getByText(/ambiente de pruebas: no tienen validez fiscal/)).toBeInTheDocument();
    expect(screen.queryByText(/modo simulado/)).toBeNull();
    expect(screen.getByText('Emisor de prueba')).toBeInTheDocument();
    expect(screen.queryByText('Serie activa')).toBeNull();
    fel.getFelSettings.mockResolvedValue({ provider: 'digifact', providerName: 'Digifact', environment: 'pruebas' });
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
