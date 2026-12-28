// Clientes: la ficha completa llega al ERP, el cobro lleva su cuenta y los
// prospectos se ven y se convierten en cliente.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5, name: 'Ana', perms: ['*'] }), sessionCompany: () => null }));

import { api } from '../api/client.js';
import Clients from './Clients.jsx';

const CLIENTE = {
  id: 7, name: 'Hotel Las Flores', nit: '576937K', clientType: 'minorista', address: 'Zona 1', phone: '5555-1234', email: null,
  creditLimit: 1000, paymentTerms: 30, openingBalance: 40, balance: 300, status: 'active', notes: 'Paga los viernes', birthDate: null,
  createdAt: '2026-03-04T18:00:00Z',
};
const PROSPECTOS = [
  { id: 1, source: 'tino_whatsapp', name: 'Juan Pérez', companyName: 'Café Luna', phone: '4444-0000', email: null, interest: 'Mesas',
    message: 'Quiero cotizar 10 mesas', wantsDemo: true, status: 'nuevo', createdAt: '2026-12-20T15:00:00Z', clientId: null },
  { id: 2, source: 'web_form', name: 'Luisa Paz', phone: null, email: 'l@x.gt', status: 'descartado', wantsDemo: false, createdAt: '2026-12-01T15:00:00Z' },
];
const CUENTAS = { banks: [{ id: 3, name: 'BI · 123 (GTQ)' }, { id: 4, name: 'GyT · 9 (GTQ)' }], cash: [{ id: 8, code: '110101', name: 'Caja' }] };
const pagina = (filas) => ({ content: filas, totalSize: filas.length });

let clientes;
const montar = async () => {
  const pushToast = vi.fn();
  render(<MemoryRouter><Clients pushToast={pushToast} /></MemoryRouter>);
  await screen.findAllByText(CLIENTE.name);
  return pushToast;
};
const elegir = async (campo, opcion) => {
  fireEvent.focus(screen.getByRole('combobox', { name: campo }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};
const abrirFicha = () => fireEvent.click(screen.getAllByText(CLIENTE.name)[0]);

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage('es');
  clientes = [CLIENTE];
  api.get.mockImplementation(async (url) => {
    if (url.startsWith('/api/clients')) return pagina(clientes);
    if (url.startsWith('/api/payments/accounts')) return CUENTAS;
    if (url.startsWith('/api/payments')) return pagina([]);
    if (url.startsWith('/api/leads')) return pagina(PROSPECTOS);
    return [];
  });
  api.put.mockImplementation(async (_u, d) => ({ ...CLIENTE, ...d }));
  api.post.mockImplementation(async (_u, d) => ({ id: 99, ...d }));
  api.patch.mockResolvedValue({});
});

describe('Clientes', () => {
  it('la ficha muestra las notas y desde cuándo es cliente, y al guardar no se pierden', async () => {
    const pushToast = await montar();
    abrirFicha();
    expect(screen.getByText('Paga los viernes')).toBeInTheDocument();
    expect(screen.getByText('2026-03-04')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByDisplayValue('Paga los viernes'), { target: { value: 'Paga los lunes' } });
    const ficha = document.querySelector('form.drawer-body');
    fireEvent.focus(within(ficha).getByRole('combobox', { name: 'Estado' }));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Bloqueado' }));
    expect(screen.getByText(/No se le podrá vender/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Cliente actualizado', 'success'));
    const [url, datos] = api.put.mock.calls[0];
    expect(url).toBe('/api/clients/7');
    expect(datos).toMatchObject({ name: CLIENTE.name, notes: 'Paga los lunes', status: 'blocked', creditLimit: 1000, paymentTerms: 30 });
    expect(datos).not.toHaveProperty('openingBalance'); // el ERP conserva el que tiene
  });

  it('el saldo total suma a todos los clientes, no solo la primera página', async () => {
    api.get.mockImplementation(async (url) => {
      if (!url.startsWith('/api/clients?')) return pagina([]);
      const n = Number(new URLSearchParams(url.split('?')[1]).get('page'));
      return {
        content: Array.from({ length: n < 2 ? 100 : 30 }, (_, i) => ({ ...CLIENTE, id: n * 100 + i + 1, balance: 1 })), totalSize: 230,
      };
    });
    await montar();
    expect((await screen.findAllByText('Q 230.00')).length).toBeGreaterThan(0);
  });

  it('un pago por transferencia pide la cuenta y la manda', async () => {
    const pushToast = await montar();
    abrirFicha();
    fireEvent.click(screen.getByRole('button', { name: 'Pago' }));
    fireEvent.change(screen.getByLabelText('Monto del abono'), { target: { value: '120.50' } });
    await elegir('Método', 'Transferencia');
    const registrar = screen.getByRole('button', { name: 'Registrar abono' });
    fireEvent.click(registrar);
    expect(pushToast).toHaveBeenCalledWith('Elige la cuenta bancaria a la que entró el dinero', 'danger');
    expect(api.post).not.toHaveBeenCalled();

    await elegir('Cuenta bancaria', /GyT/);
    fireEvent.click(registrar);
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0]).toEqual(['/api/payments', expect.objectContaining({
      clientId: 7, saleId: null, amount: 120.5, method: 'transferencia', bankAccountId: 4, cashAccountId: null,
    })]);
  });

  it('un pago a una cuenta en dólares pide cuántos entraron', async () => {
    const base = api.get.getMockImplementation();
    api.get.mockImplementation(async (url) => (url.startsWith('/api/payments/accounts')
      ? { ...CUENTAS, banks: [{ id: 9, name: 'Citi (USD)', currency: 'USD' }] } : base(url)));
    const pushToast = await montar();
    abrirFicha();
    fireEvent.click(screen.getByRole('button', { name: 'Pago' }));
    fireEvent.change(screen.getByLabelText('Monto del abono'), { target: { value: '78' } });
    await elegir('Método', 'Transferencia');
    await elegir('Cuenta bancaria', 'Citi (USD)');
    const registrar = screen.getByRole('button', { name: 'Registrar abono' });
    fireEvent.click(registrar);
    expect(pushToast).toHaveBeenCalledWith('Escribe cuánto entró a la cuenta, en USD', 'danger');
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Entró al banco (USD) *'), { target: { value: '10' } });
    fireEvent.click(registrar);
    await waitFor(() => expect(api.post.mock.calls[0]?.[1]).toMatchObject({ amount: 78, bankAccountId: 9, bankAmount: 10 }));
  });

  it('un pago en efectivo entra a la caja sin preguntar', async () => {
    await montar();
    abrirFicha();
    fireEvent.click(screen.getByRole('button', { name: 'Pago' }));
    expect(await screen.findByDisplayValue('110101 · Caja')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Monto del abono'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar abono' }));
    await waitFor(() => expect(api.post.mock.calls[0][1]).toMatchObject({ method: 'efectivo', cashAccountId: 8, bankAccountId: null }));
  });
});

describe('Prospectos', () => {
  const abrir = async () => {
    const pushToast = await montar();
    fireEvent.click(screen.getByText('Prospectos'));
    fireEvent.click(await screen.findByText('Juan Pérez'));
    return pushToast;
  };

  it('muestra los que faltan por atender y deja marcarlos', async () => {
    await abrir();
    expect(screen.queryByText('Luisa Paz')).toBeNull(); // descartado
    expect(screen.getByText('Quiero cotizar 10 mesas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /4444-0000/ })).toHaveAttribute('href', 'https://wa.me/50244440000');
    fireEvent.click(screen.getByRole('button', { name: 'Ya lo contacté' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/api/leads/1/status', { status: 'contactado', clientId: null }));
  });

  it('se convierte en cliente con sus datos y queda enlazado', async () => {
    await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Convertir en cliente' }));
    expect(screen.getByDisplayValue('Café Luna')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/api/leads/1/status', { status: 'convertido', clientId: 99 }));
    expect(api.post.mock.calls[0]).toEqual(['/api/clients', expect.objectContaining({
      name: 'Café Luna', phone: '4444-0000', notes: 'Contacto: Juan Pérez\nInterés: Mesas\nQuiero cotizar 10 mesas',
    })]);
  });

  it('si no se puede crear el cliente, el prospecto sigue abierto', async () => {
    api.post.mockRejectedValue(new Error('Ya hay un cliente con ese NIT'));
    const pushToast = await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Convertir en cliente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith(expect.stringContaining('Ya hay un cliente con ese NIT'), 'danger'));
    expect(api.patch).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Café Luna')).toBeInTheDocument();
  });
});
