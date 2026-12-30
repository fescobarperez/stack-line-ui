import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SaleReceiptDialog from './SaleTicket.jsx';
import * as api from '../api/pos.js';

vi.mock('../api/pos.js', () => ({
  getSaleDocument: vi.fn(),
  getSaleTicketPdf: vi.fn(),
  sendSaleTicket: vi.fn(),
}));

const TICKET = { saleId: 7, docType: 'FACT', docNumber: 'FAC-000123', clientEmail: 'juan@correo.com', fel: null };
/** Lo que contesta el ERP: los datos y la página ya dibujada. */
const factura = (fel = null, texto = 'Madera Viva') => ({
  ticket: { ...TICKET, fel },
  html: `<!DOCTYPE html><html><head><title>FACTURA FAC-000123</title></head><body>${texto}</body></html>`,
});
const papel = () => screen.findByTitle('Factura');

const FEL = { status: 'autorizado', authorization: '1a2b3c4d-uuid' };

describe('SaleReceiptDialog', () => {
  const abrir = vi.fn();
  let toast;
  beforeEach(() => {
    vi.clearAllMocks();
    toast = vi.fn();
    api.getSaleDocument.mockResolvedValue(factura());
    window.open = abrir;
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:ticket');
    globalThis.URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => { delete window.open; });

  const montar = () => render(<SaleReceiptDialog saleId={7} cash={1200}
    pushToast={toast} onClose={vi.fn()} />);

  it('muestra la factura que dibujó el ERP, sin dejarla ejecutar nada, y habilita las acciones', async () => {
    montar();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled();
    const marco = await papel();
    expect(marco).toHaveAttribute('srcdoc', expect.stringContaining('Madera Viva'));
    expect(marco).toHaveAttribute('sandbox', 'allow-same-origin');
    expect(api.getSaleDocument).toHaveBeenCalledWith(7, 1200);           // con cuánto pagó: el cambio lo saca el ERP
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
  });

  it('espera la autorización de la SAT para imprimir con ella', async () => {
    vi.useFakeTimers();
    try {
      api.getSaleDocument.mockResolvedValue(factura({ status: 'pendiente' }));
      montar();
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByRole('button', { name: 'Certificando…' })).toBeDisabled();
      api.getSaleDocument.mockResolvedValue(factura(FEL, 'Autorización SAT: 1a2b3c4d-uuid'));
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(screen.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
      expect(screen.getByTitle('Factura')).toHaveAttribute('srcdoc', expect.stringContaining('1a2b3c4d-uuid'));
      const llamadas = api.getSaleDocument.mock.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(api.getSaleDocument).toHaveBeenCalledTimes(llamadas);
    } finally { vi.useRealTimers(); }
  });

  it('si la SAT no contesta deja de esperar, y la rechazada se le dice al cajero', async () => {
    vi.useFakeTimers();
    try {
      api.getSaleDocument.mockResolvedValue(factura({ status: 'pendiente' }));
      const { unmount } = montar();
      await act(() => vi.advanceTimersByTimeAsync(0));
      await act(() => vi.advanceTimersByTimeAsync(9000));
      expect(screen.getByRole('button', { name: 'Imprimir' })).toBeEnabled();
      expect(screen.getByText(/La SAT no ha contestado/)).toBeInTheDocument();
      expect(api.getSaleDocument.mock.calls.length).toBeLessThanOrEqual(10);
      unmount();

      api.getSaleDocument.mockResolvedValue(factura({ status: 'rechazado', error: 'El NIT está inactivo.' }));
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
    await papel();
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(abrir).toHaveBeenCalled();
    expect(escrito.join('')).toContain('Madera Viva');
    expect(escrito.join('')).toContain('window.print()');
  });

  it('una factura en hoja se ve entera, a escala, y se imprime en una ventana ancha', async () => {
    api.getSaleDocument.mockResolvedValue({ ...factura(), paper: 'letter' });
    abrir.mockReturnValue({ document: { open: vi.fn(), write: vi.fn(), close: vi.fn() } });
    const ancho = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(408);
    montar();
    const marco = await papel();
    expect(marco).toHaveAttribute('width', '816');
    expect(marco).toHaveStyle({ transform: 'scale(0.5)' });
    expect(marco.parentElement).toHaveStyle({ width: '408px', height: '528px' });
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(abrir).toHaveBeenCalledWith('', '_blank', 'width=900,height=1000');
    ancho.mockRestore();
  });

  it('avisa si el navegador bloquea la ventana de impresión', async () => {
    abrir.mockReturnValue(null);
    montar();
    await papel();
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('ventanas emergentes'), 'danger');
  });

  it('descarga el PDF con el número del documento', async () => {
    api.getSaleTicketPdf.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    montar();
    await papel();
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
    await papel();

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
    await papel();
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
    api.getSaleDocument.mockResolvedValue(factura());
    const pendiente = printSaleTicketById(7, { pushToast: vi.fn() });
    expect(window.open).toHaveBeenCalled();            // antes de esperar al servidor
    await pendiente;
    expect(escrito.join('')).toContain('Madera Viva');
    expect(escrito.join('')).toContain('window.print()');
    // La ventana se abrió antes de saber el papel: si resulta una hoja, se agranda.
    ventana.resizeTo = vi.fn();
    api.getSaleDocument.mockResolvedValue({ ...factura(), paper: 'half_letter' });
    await printSaleTicketById(7, { pushToast: vi.fn() });
    expect(ventana.resizeTo).toHaveBeenCalledWith(900, 1000);
  });

  it('si no carga el ticket cierra la ventana y lo dice', async () => {
    const { printSaleTicketById } = await import('./SaleTicket.jsx');
    const ventana = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, close: vi.fn() };
    window.open = vi.fn(() => ventana);
    api.getSaleDocument.mockRejectedValue(new Error('sin conexión'));
    const toast = vi.fn();
    await printSaleTicketById(7, { pushToast: toast });
    expect(ventana.close).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('sin conexión'), 'danger');
  });
});
