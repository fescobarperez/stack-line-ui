// Facturar un proyecto al crédito: pasar del límite del cliente pide la
// autorización antes de emitir.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../hooks/useOperations.js', () => ({ usePendingAuthorizations: { refresh: vi.fn() } }));
vi.mock('../api/authorizations.js', () => ({ evaluateAuthorization: vi.fn(), createAuthorization: vi.fn() }));
vi.mock('../api/pos.js', () => ({ createSale: vi.fn(), listCashRegisters: vi.fn() }));
vi.mock('../api/auth.js', async (original) => ({ ...(await original()), sessionUser: () => ({ id: 5 }) }));
vi.mock('../api/partners.js', () => ({ getClient: vi.fn() }));

import { createAuthorization, evaluateAuthorization } from '../api/authorizations.js';
import { getClient } from '../api/partners.js';
import { createSale, listCashRegisters } from '../api/pos.js';
import { hoyISO } from '../lib/fechas.js';
import ProjectInvoiceModal from './ProjectInvoiceModal.jsx';

const PROYECTO = { id: 4, code: 'PRY-4', name: 'Pérgola', clientId: 7, pendingToInvoice: 500 };
const emitir = () => fireEvent.click(screen.getByRole('button', { name: 'Emitir' }));
const montar = () => {
  const p = { pushToast: vi.fn(), onDone: vi.fn(), onClose: vi.fn() };
  render(<ProjectInvoiceModal project={PROYECTO} {...p} />);
  return p;
};

describe('Factura de proyecto · límite de crédito', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    getClient.mockResolvedValue({ id: 7, name: 'Hotel', creditLimit: 1000, balance: 700 });
    createSale.mockResolvedValue({ docNumber: 'FAC-9' });
    evaluateAuthorization.mockResolvedValue({ required: true, resolutionMode: 'both', levelName: 'Supervisor' });
    createAuthorization.mockResolvedValue({ id: 55, status: 'approved' });
  });

  it('pide la autorización con lo que usaría del límite y la adjunta a la factura', async () => {
    const { onDone } = montar();
    emitir();
    fireEvent.change(await screen.findByLabelText('Correo del autorizador'), { target: { value: 'jefe@x.gt' } });
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave' } });
    expect(createSale).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Autorizar' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(evaluateAuthorization).toHaveBeenCalledWith(expect.objectContaining({ type: 'credit_limit', amount: 500, percent: 120 }));
    // El ERP comprueba que se pidió para este cliente.
    expect(JSON.parse(createAuthorization.mock.calls[0][0].payload)).toMatchObject({ clienteId: 7, limite: 1000, saldo: 700 });
    expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ creditAuthorizationId: 55, credit: true, clientId: 7 }));
  });

  it('si va a la bandeja no emite y lo dice', async () => {
    evaluateAuthorization.mockResolvedValue({ required: true, resolutionMode: 'tray', levelName: 'Gerente' });
    createAuthorization.mockResolvedValue({ id: 56, status: 'pending' });
    const { pushToast } = montar();
    emitir();
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith(expect.stringContaining('Se envió a autorización de Gerente'), ''));
    expect(createSale).not.toHaveBeenCalled();
  });

  it('de contado entra a mi turno de hoy, con su forma de pago', async () => {
    const turno = { id: 31, status: 'open', userId: 5, businessDate: hoyISO(), branchId: 2, cashPointName: 'Caja 1' };
    listCashRegisters.mockResolvedValue([{ ...turno, id: 30, userId: 6 }, { ...turno, id: 29, businessDate: '2026-01-02' }, turno]);
    const { onDone } = montar();
    fireEvent.click(screen.getByRole('switch'));
    expect(await screen.findByText('Entra a tu turno abierto en Caja 1.')).toBeInTheDocument();
    fireEvent.focus(screen.getByRole('combobox', { name: 'Forma de pago' }));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Tarjeta' }));
    emitir();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ credit: false, paymentMethod: 'tarjeta', cashRegisterId: 31, branchId: 2 }));
    expect(evaluateAuthorization).not.toHaveBeenCalled();
  });

  it('de contado sin turno lo dice y no deja emitir; a crédito no hace falta', async () => {
    listCashRegisters.mockResolvedValue([]);
    montar();
    fireEvent.click(screen.getByRole('switch'));
    expect(await screen.findByRole('alert')).toHaveTextContent('abre primero tu turno en Caja y Cortes');
    expect(screen.getByRole('button', { name: 'Emitir' })).toBeDisabled();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('button', { name: 'Emitir' })).toBeEnabled();
  });

  it('sin límite no pregunta', async () => {
    getClient.mockResolvedValue({ id: 7, creditLimit: 0, balance: 700 });
    const { onDone } = montar();
    emitir();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(evaluateAuthorization).not.toHaveBeenCalled();
    expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ creditAuthorizationId: null }));
  });

  it('facturar más de lo contratado pide su autorización aparte de la del crédito', async () => {
    evaluateAuthorization.mockImplementation(async ({ type }) => ({
      required: true, resolutionMode: 'both', levelName: type === 'project_overbill' ? 'Gerente' : 'Supervisor',
    }));
    createAuthorization.mockImplementation(async ({ type }) => ({ id: type === 'project_overbill' ? 71 : 72, status: 'approved' }));
    createSale.mockRejectedValueOnce(new Error('Sin conexión'));
    const p = { pushToast: vi.fn(), onDone: vi.fn(), onClose: vi.fn() };
    render(<ProjectInvoiceModal {...p} project={{ ...PROYECTO, currency: 'GTQ', contracted: 1000, invoiced: 700, pendingToInvoice: 300 }} />);
    fireEvent.change(screen.getByDisplayValue('300'), { target: { value: '500' } });
    emitir();
    const autorizar = async (porque) => {
      expect(await screen.findByText(porque)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Correo del autorizador'), { target: { value: 'jefe@x.gt' } });
      fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave' } });
      fireEvent.click(screen.getByRole('button', { name: 'Autorizar' }));
    };
    await autorizar('Llevaría lo facturado a 120 % de lo contratado.');
    await autorizar('Usaría 120 % de su límite de crédito.');
    await waitFor(() => expect(p.pushToast).toHaveBeenCalledWith('Sin conexión', 'danger'));
    expect(JSON.parse(createAuthorization.mock.calls[0][0].payload)).toMatchObject({ projectId: 4, contracted: 1000, invoiced: 700 });
    // Reintentar no vuelve a pedir ninguna de las dos.
    emitir();
    await waitFor(() => expect(p.onDone).toHaveBeenCalled());
    expect(createAuthorization).toHaveBeenCalledTimes(2);
    expect(createSale).toHaveBeenLastCalledWith(expect.objectContaining({ authorizationId: 71, creditAuthorizationId: 72, projectId: 4 }));
  });
});
