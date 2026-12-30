import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SaleReceiptDialog, { SaleTicketPaper } from './SaleTicket.jsx';
import * as api from '../api/pos.js';

vi.mock('../api/pos.js', () => ({
  getSaleTicket: vi.fn(),
  getSaleTicketPdf: vi.fn(),
  sendSaleTicket: vi.fn(),
}));

const TICKET = {
  saleId: 7, docType: 'FACT', docNumber: 'FAC-000123', saleDate: '2026-11-28T05:22:00Z',
  companyName: 'Madera Viva', legalName: 'Madera Viva, S.A.', companyNit: '1234567-8',
  companyAddress: 'Km 15 Carretera', companyPhone: '+502 3050 8989', companyEmail: 'ventas@maderaviva.gt',
  branchName: 'Central', cashier: 'Ana López', clientName: 'Juan Pérez', clientNit: 'CF', clientEmail: 'juan@correo.com',
  lines: [{ description: 'Pérgola', quantity: 2, unit: 'm2', unitPrice: 560, discount: 20, total: 1100 }],
  subtotal: 1120, discountTotal: 20, taxableBase: 982.14, tax: 117.86, taxRate: 12, total: 1100,
  paymentMethod: 'efectivo', credit: false, fel: null,
};

describe('SaleTicketPaper', () => {
  it('pinta los datos reales de la venta, sin los de ejemplo', () => {
    render(<SaleTicketPaper ticket={TICKET} extras={{ cashGiven: 1200, change: 100 }} />);
    expect(screen.getByText('Madera Viva')).toBeInTheDocument();
    expect(screen.getByText('Ana López')).toBeInTheDocument();
    expect(screen.getByText('Juan Pérez')).toBeInTheDocument();
    expect(screen.getByText(/NIT 1234567-8 · Tel \+502 3050 8989/)).toBeInTheDocument();
    expect(screen.getByText('Q 1,200.00')).toBeInTheDocument();          // con cuánto pagó
    expect(screen.getByText('Q 100.00')).toBeInTheDocument();            // cambio
    expect(screen.getByText('Documento sin certificación FEL')).toBeInTheDocument();
    expect(screen.queryByText(/Stackline · TIENDA/)).toBeNull();
    expect(screen.queryByText(/Carlos M\./)).toBeNull();
    expect(screen.queryByText(/ventas@maderaviva\.gt/)).toBeNull();      // el correo no va impreso
  });

  it('al crédito dice CRÉDITO y con DTE muestra su autorización', () => {
    render(<SaleTicketPaper ticket={{ ...TICKET, credit: true,
      fel: { dteType: 'FACT', series: 'A', number: '00123', authorization: 'ABC123', resolution: null } }} />);
    expect(screen.getByText(/CRÉDITO/)).toBeInTheDocument();
    expect(screen.getByText(/ABC123/)).toBeInTheDocument();
  });

  it('lo fiado dice cuándo vence y lleva dónde firmar, salvo que esté anulado', () => {
    const fiado = { ...TICKET, credit: true, paymentMethod: 'credito', onCredit: { dueDate: '2027-01-28', signature: true } };
    const { rerender } = render(<SaleTicketPaper ticket={fiado} />);
    expect(screen.getByText('Al crédito, vence el 28/01/2027')).toBeInTheDocument();
    expect(screen.getByText('Recibí conforme: Juan Pérez')).toHaveClass('ticket-sign');
    rerender(<SaleTicketPaper ticket={{ ...fiado, status: 'cancelled' }} />);
    expect(screen.queryByText(/Recibí conforme/)).toBeNull();
    rerender(<SaleTicketPaper ticket={{ ...fiado, onCredit: { dueDate: '2027-01-28', signature: false } }} />);
    expect(screen.getByText(/vence el 28/)).toBeInTheDocument();
    expect(screen.queryByText(/Recibí conforme/)).toBeNull();
  });

  it('separa el descuento del canje de puntos y dice cuántos le quedan', () => {
    render(<SaleTicketPaper ticket={{ ...TICKET, discountTotal: 25, loyalty: { earned: 11, redeemed: 50, discount: 5, balance: 61 } }} />);
    const fila = (texto) => screen.getByText(texto).parentElement;
    expect(fila('Descuento')).toHaveTextContent('-Q 20.00');
    expect(fila('Canje de 50 puntos')).toHaveTextContent('-Q 5.00');
    expect(fila('Puntos ganados')).toHaveTextContent('11');
    expect(fila('Puntos disponibles')).toHaveTextContent('61');
  });

  it('una nota de crédito dice qué factura modifica y no da las gracias', () => {
    render(<SaleTicketPaper ticket={{ ...TICKET, docType: 'NCRE', docNumber: 'NCR-000004', credit: true, paymentMethod: 'credito',
      relatedDocNumber: 'FAC-000044', reason: 'Llegó golpeada' }} />);
    expect(screen.getByText('FAC-000044')).toBeInTheDocument();
    expect(screen.getByText(/Llegó golpeada/)).toBeInTheDocument();
    expect(screen.getByText(/Devuelto en: SU CUENTA/)).toBeInTheDocument();
    expect(screen.queryByText(/GRACIAS/)).toBeNull();
  });
});

const FEL = { dteType: 'FACT', status: 'autorizado', mode: 'pruebas', series: '1A2B3C4D', number: '123', authorization: '1a2b3c4d-uuid',
  phrases: 'Sujeto a retención definitiva ISR', certifierName: 'DIGIFACT', certifierNit: '77454820', certifiedAt: '2026-12-29T18:00:00Z' };

describe('SaleTicketPaper con factura de la SAT', () => {
  it('lleva la autorización, las frases y quién la certificó, y dice si es de prueba', () => {
    const { container } = render(<SaleTicketPaper ticket={{ ...TICKET, fel: FEL }} />);
    ['1a2b3c4d-uuid', 'Sujeto a retención definitiva ISR', 'DIGIFACT · NIT 77454820', 'SIN VALIDEZ FISCAL']
      .forEach((x) => expect(container.textContent).toContain(x));
  });

  it('sin autorizar le dice al cliente con qué número pedirla', () => {
    for (const status of ['pendiente', 'rechazado']) {
      const { container, unmount } = render(<SaleTicketPaper ticket={{ ...TICKET, fel: { dteType: 'FACT', status, mode: 'produccion', error: 'NIT inactivo' } }} />);
      expect(container.textContent).toContain('Factura en proceso de certificación.');
      expect(container.textContent).toContain('FAC-000123.');
      expect(container.textContent, 'el motivo es asunto de la tienda').not.toContain('NIT inactivo');
      expect(container.textContent).not.toContain('SIN VALIDEZ');
      unmount();
    }
  });
});

describe('SaleReceiptDialog', () => {
  const abrir = vi.fn();
  let toast;
  beforeEach(() => {
    vi.clearAllMocks();
    toast = vi.fn();
    api.getSaleTicket.mockResolvedValue(TICKET);
    window.open = abrir;
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:ticket');
    globalThis.URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => { delete window.open; });

  const montar = () => render(<SaleReceiptDialog saleId={7} extras={{ cashGiven: 1200, change: 100 }}
    pushToast={toast} onClose={vi.fn()} />);

  it('carga el ticket real de la venta y habilita las acciones', async () => {
    montar();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled();
    expect(await screen.findByText('Madera Viva')).toBeInTheDocument();
    expect(api.getSaleTicket).toHaveBeenCalledWith(7);
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
  });

  it('espera la autorización de la SAT para imprimir con ella', async () => {
    vi.useFakeTimers();
    try {
      api.getSaleTicket.mockResolvedValue({ ...TICKET, fel: { ...FEL, status: 'pendiente', authorization: null } });
      montar();
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole('button', { name: 'Certificando…' })).toBeDisabled();
      api.getSaleTicket.mockResolvedValue({ ...TICKET, fel: FEL });
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(screen.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
      expect(screen.getByText(/1a2b3c4d-uuid/)).toBeInTheDocument();
      const llamadas = api.getSaleTicket.mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(api.getSaleTicket).toHaveBeenCalledTimes(llamadas);
    } finally { vi.useRealTimers(); }
  });

  it('si la SAT no contesta deja de esperar, y la rechazada se le dice al cajero', async () => {
    vi.useFakeTimers();
    try {
      const pendiente = { ...TICKET, fel: { ...FEL, status: 'pendiente', authorization: null } };
      api.getSaleTicket.mockResolvedValue(pendiente);
      const { unmount } = montar();
      await act(() => vi.advanceTimersByTimeAsync(0));
      await act(() => vi.advanceTimersByTimeAsync(9000));
      expect(screen.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
      expect(screen.getByText(/La SAT no ha contestado/)).toBeInTheDocument();
      expect(api.getSaleTicket.mock.calls.length).toBeLessThanOrEqual(10);
      unmount();

      api.getSaleTicket.mockResolvedValue({ ...TICKET, fel: { ...FEL, status: 'rechazado', error: 'El NIT está inactivo.' } });
      montar();
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole('alert')).toHaveTextContent('El NIT está inactivo. La venta quedó guardada; corrígela en Facturación.');
      expect(screen.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
    } finally { vi.useRealTimers(); }
  });

  it('imprime en una ventana aparte solo el ticket', async () => {
    const escrito = [];
    abrir.mockReturnValue({ document: { open: vi.fn(), write: (h) => escrito.push(h), close: vi.fn() } });
    montar();
    await screen.findByText('Madera Viva');
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(abrir).toHaveBeenCalled();
    expect(escrito.join('')).toContain('Madera Viva');
    expect(escrito.join('')).toContain('window.print()');
  });

  it('avisa si el navegador bloquea la ventana de impresión', async () => {
    abrir.mockReturnValue(null);
    montar();
    await screen.findByText('Madera Viva');
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('ventanas emergentes'), 'danger');
  });

  it('descarga el PDF con el número del documento', async () => {
    api.getSaleTicketPdf.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    montar();
    await screen.findByText('Madera Viva');
    fireEvent.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(api.getSaleTicketPdf).toHaveBeenCalledWith(7);
    expect(click.mock.contexts[0].download).toBe('Ticket-FAC-000123.pdf');
    click.mockRestore();
  });

  it('envía por correo al del cliente, y si el SMTP falla lo dice', async () => {
    api.sendSaleTicket.mockResolvedValueOnce({ ok: true, message: 'ok' })
      .mockResolvedValueOnce({ ok: false, message: 'El correo saliente está desactivado en la configuración.' });
    montar();
    await screen.findByText('Madera Viva');

    fireEvent.click(screen.getByRole('button', { name: 'Enviar por correo' }));
    const campo = screen.getByLabelText('Correo del cliente');
    expect(campo).toHaveValue('juan@correo.com');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(api.sendSaleTicket).toHaveBeenCalledWith(7, 'juan@correo.com'));
    // Sin instancia de i18n el texto no interpola el correo: basta con que avise éxito.
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.any(String), 'success'));

    fireEvent.click(screen.getByRole('button', { name: 'Enviar por correo' }));
    fireEvent.change(screen.getByLabelText('Correo del cliente'), { target: { value: 'otra@correo.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('El correo saliente está desactivado en la configuración.', 'danger'));
  });

  it('cancelar el correo no lo envía', async () => {
    montar();
    await screen.findByText('Madera Viva');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar por correo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(api.sendSaleTicket).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Enviar por correo' })).toBeInTheDocument();
  });
});

describe('Reimprimir desde una lista', () => {
  it('abre la ventana en el mismo clic y la llena cuando llega el ticket', async () => {
    const { printSaleTicketById } = await import('./SaleTicket.jsx');
    const escrito = [];
    const ventana = { document: { open: vi.fn(), write: (h) => escrito.push(h), close: vi.fn() }, close: vi.fn() };
    window.open = vi.fn(() => ventana);
    api.getSaleTicket.mockResolvedValue(TICKET);
    const pendiente = printSaleTicketById(7, { pushToast: vi.fn() });
    expect(window.open).toHaveBeenCalled();            // antes de esperar al servidor
    await pendiente;
    expect(escrito.join('')).toContain('Madera Viva');
    expect(escrito.join('')).toContain('window.print()');
  });

  it('si no carga el ticket cierra la ventana y lo dice', async () => {
    const { printSaleTicketById } = await import('./SaleTicket.jsx');
    const ventana = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, close: vi.fn() };
    window.open = vi.fn(() => ventana);
    api.getSaleTicket.mockRejectedValue(new Error('sin conexión'));
    const toast = vi.fn();
    await printSaleTicketById(7, { pushToast: toast });
    expect(ventana.close).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('sin conexión'), 'danger');
  });
});
