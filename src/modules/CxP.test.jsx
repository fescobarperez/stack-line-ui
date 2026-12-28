// Cuentas por Pagar: los vencimientos se cuentan con el día de aquí, y cada
// factura se reconoce por lo suyo: su orden, su proveedor y su número.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';
import CxP from './CxP.jsx';
import { red } from '../test/red.js';

const factura = (id, docNumber, supplierId, dueDate, mas = {}) => ({
  id, docNumber, supplierId, supplierName: supplierId === 1 ? 'Maderas' : 'Herrajes', purchaseOrderId: null, purchaseOrderNumber: null,
  invoiceDate: '2026-12-01', dueDate, amount: 100, paidAmount: 0, status: 'open', ...mas,
});
const FACTURAS = [
  factura(1, 'A-100', 1, '2026-12-27', { purchaseOrderId: 6, purchaseOrderNumber: 'OC-2026-014' }),
  factura(2, 'A-100', 2, '2026-12-26'),
  factura(3, 'B-7', 2, '2027-01-10'),
  factura(4, 'C-9', 1, '2026-11-10', { paidAmount: 100, status: 'paid' }),
];
const pagina = (filas) => ({ content: filas, totalSize: filas.length });
const abrir = async (pagos = [], facturas = FACTURAS) => {
  red((ruta) => ({
    '/api/purchase-invoices': pagina(facturas), '/api/supplier-payments': pagina(pagos),
    '/api/suppliers': pagina([{ id: 1, name: 'Maderas' }, { id: 2, name: 'Herrajes' }]),
  }[ruta]));
  render(<CxP pushToast={vi.fn()} />);
  await screen.findAllByText('Maderas');
};
const pestana = (name) => fireEvent.click(screen.getByRole('button', { name }));
const filas = () => screen.getAllByRole('row').slice(1).map((f) => within(f).getAllByRole('cell').map((c) => c.textContent));
const buscar = (value) => fireEvent.change(screen.getByPlaceholderText('Proveedor, documento…'), { target: { value } });

describe('Cuentas por Pagar', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    // Las 7 de la noche de aquí: en UTC ya es el día siguiente.
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 19, 0), toFake: ['Date'] });
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('la que vence hoy no está vencida, aunque sea de noche', async () => {
    await abrir();
    pestana('Documentos');
    expect(filas().map((f) => [f[0], f[1], f[7]])).toEqual([
      ['A-100', 'Maderas', 'Al día'], ['A-100', 'Herrajes', '1-30 días'], ['B-7', 'Herrajes', 'Al día'],
    ]);
    fireEvent.click(screen.getByText('OC-2026-014'));
    expect(screen.getByText('Vence hoy')).toBeInTheDocument();
  });

  it('si la pantalla se queda abierta, al día siguiente ya cuenta como vencida', async () => {
    await abrir();
    pestana('Documentos');
    expect(filas()[0][7]).toBe('Al día');
    vi.setSystemTime(new Date(2026, 11, 28, 8, 0));
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(filas()[0][7]).toBe('1-30 días');
  });

  it('enseña el número de la orden, no el interno', async () => {
    await abrir();
    pestana('Documentos');
    expect(filas()[0][2]).toBe('OC-2026-014');
    expect(screen.queryByText('OC-6')).toBeNull();
  });

  it('dos proveedores pueden usar el mismo número sin mezclarse', async () => {
    const queja = vi.spyOn(console, 'error').mockImplementation(() => {});
    await abrir();
    pestana('Documentos');
    buscar('maderas');
    expect(filas()).toHaveLength(1);
    buscar('');
    expect(filas().map((f) => f[1])).toEqual(['Maderas', 'Herrajes', 'Herrajes']);
    expect(queja.mock.calls.filter(([m]) => String(m).includes('same key'))).toEqual([]);
    queja.mockRestore();
  });

  it('se busca por número sin fijarse en mayúsculas ni en espacios de más', async () => {
    await abrir();
    pestana('Documentos');
    buscar(' b-7 ');
    expect(filas().map((f) => f[0])).toEqual(['B-7']);
  });

  it('sin pagos lo dice, y con pagos nombra la factura', async () => {
    await abrir();
    pestana('Pagos realizados');
    expect(screen.getByText('Sin pagos registrados')).toBeInTheDocument();
    cleanup();
    await abrir([{ id: 9, supplierId: 1, supplierName: 'Maderas', purchaseInvoiceId: 4, amount: 100, paymentDate: '2026-12-02', method: 'efectivo' }]);
    pestana('Pagos realizados');
    expect(filas().map((f) => f.slice(1, 3))).toEqual([['Maderas', 'C-9']]);
    expect(screen.queryByText('Sin pagos registrados')).toBeNull();
  });

  it('una pagada no sale como vencida', async () => {
    await abrir();
    pestana('Documentos');
    fireEvent.focus(screen.getByRole('combobox', { name: 'Estado' }));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Pagados' }));
    fireEvent.click(screen.getByText('C-9'));
    expect(screen.queryByText(/días vencida/)).toBeNull();
  });
});
