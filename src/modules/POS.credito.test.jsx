// POS → vender al crédito y vender sin existencia: qué se ve antes de cobrar, qué
// autorización se pide y con qué sale la venta.
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

const { CAJAS } = vi.hoisted(() => ({ CAJAS: [] }));
vi.mock('../hooks/useCatalog.js', () => ({ useCategories: () => [] }));
vi.mock('../hooks/useOperations.js', () => ({ useCashRegisters: () => ({ items: CAJAS }), usePendingAuthorizations: { refresh: vi.fn() } }));
vi.mock('../hooks/useMasters.js', () => ({ useBranches: () => ({ items: [] }) }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5 }) }));
vi.mock('../api/authorizations.js', () => ({ evaluateAuthorization: vi.fn(), createAuthorization: vi.fn() }));
vi.mock('../api/marketing.js', () => ({ applyPromotions: vi.fn() }));
vi.mock('../api/partners.js', () => ({ createClient: vi.fn(), listClients: vi.fn() }));
vi.mock('../api/pos.js', () => ({ createSale: vi.fn(), listPosProducts: vi.fn(), getPosOptions: vi.fn(), getPosCredit: vi.fn() }));
vi.mock('../components/SaleTicket.jsx', () => ({ default: () => null }));
vi.mock('../components/ConfirmDialog.jsx', () => ({ useConfirm: () => async () => true }));

import { createAuthorization, evaluateAuthorization } from '../api/authorizations.js';
import { applyPromotions } from '../api/marketing.js';
import { listClients } from '../api/partners.js';
import { createSale, getPosCredit, getPosOptions, listPosProducts } from '../api/pos.js';
import { hoyISO } from '../lib/fechas.js';
import POSModule from './POS.jsx';

const FIADO = { clientId: 7, limit: 1000, balance: 300, available: 700, paymentTerms: 30, dueDate: '2027-01-28', allowed: true };
let existencia;
let lotes;
let pushToast;
const boton = (nombre) => screen.queryByRole('button', { name: nombre });
const vender = async (veces = 1) => {
  pushToast = vi.fn();
  render(<MemoryRouter><POSModule pushToast={pushToast} /></MemoryRouter>);
  const taladro = await screen.findByRole('button', { name: /Taladro/ });
  for (let i = 0; i < veces; i += 1) fireEvent.click(taladro);
};
const elegirAna = async (nombre = /Ana López/) => {
  fireEvent.click(document.querySelector('.pos-client'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cliente por nombre o NIT' }), { target: { value: 'Ana' } });
  const ana = await screen.findByRole('button', { name: nombre });
  await act(async () => { fireEvent.click(ana); });
};
const abrirCobro = () => act(async () => { fireEvent.keyDown(window, { key: 'F9' }); });
const confirmar = () => act(async () => { fireEvent.click(boton(/Confirmar cobro/)); });
const pagarExacto = () => fireEvent.change(document.querySelector('.modal input[type="number"]'), { target: { value: '5000' } });
const autorizar = async () => {
  fireEvent.change(await screen.findByLabelText('Correo del autorizador'), { target: { value: 'jefe@x.gt' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave' } });
  await act(async () => { fireEvent.click(boton('Autorizar')); });
};

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage('es');
  vi.stubGlobal('innerWidth', 1280);
  existencia = 10;
  lotes = false;
  CAJAS.splice(0, CAJAS.length, { id: 9, status: 'open', userId: 5, businessDate: hoyISO(), branchId: 1, branchName: 'Central' });
  applyPromotions.mockResolvedValue({ promotions: [], lines: [], totalDiscount: 0 });
  listClients.mockResolvedValue({ content: [{ id: 7, name: 'Ana López', nit: '9116931-3' }] });
  listPosProducts.mockImplementation(async () => ({ content: [{ id: 1, sku: 'TAL', name: 'Taladro', price: 350, stock: existencia, sellStep: 1, unit: 'Unidad', usesLots: lotes }], totalSize: 1 }));
  getPosOptions.mockResolvedValue({ creditEnabled: true, creditRequiresLimit: true, stockPolicy: 'avisar' });
  getPosCredit.mockResolvedValue(FIADO);
  evaluateAuthorization.mockResolvedValue({ required: false });
  createAuthorization.mockResolvedValue({ id: 77, status: 'approved' });
  createSale.mockResolvedValue({ id: 90, docNumber: 'FAC-1' });
});

describe('POS: al crédito', () => {
  it('no sale si la empresa no fía, ni a Consumidor final', async () => {
    await vender();
    await abrirCobro();
    expect(boton('Crédito')).toBeNull();
    expect(getPosCredit).not.toHaveBeenCalled();
    fireEvent.click(boton('Cancelar'));
    getPosOptions.mockResolvedValue({ creditEnabled: false, stockPolicy: 'avisar' });
    await elegirAna();
    await abrirCobro();   // la lee de nuevo al abrir: la acaban de apagar
    expect(boton('Crédito')).toBeNull();
  });

  it('muestra lo que debe, lo que le queda y cuándo vence, y la venta sale sin pago', async () => {
    await vender();
    await elegirAna();
    await abrirCobro();
    fireEvent.click(boton('Crédito'));
    const datos = document.querySelector('.pos-credit').textContent;
    expect(datos).toContain('LímiteQ 1,000.00');
    expect(datos).toContain('DebeQ 300.00');
    expect(datos).toContain('DisponibleQ 700.00');
    expect(datos).toContain('Vence28/01/2027 (30 días)');
    expect(boton(/Dividir el pago/)).toBeNull();
    await confirmar();
    expect(evaluateAuthorization).toHaveBeenCalledWith({ type: 'credit_limit', branchId: 1, amount: 350, currency: undefined, percent: 65 });
    expect(createSale).toHaveBeenCalledWith(expect.objectContaining({
      clientId: 7, credit: true, paymentMethod: 'credito', payments: null, cashRegisterId: 9, creditAuthorizationId: null, stockAuthorizationId: null,
    }));
  });

  it('si se pasa del límite lo dice y pide la autorización de ese cliente', async () => {
    evaluateAuthorization.mockImplementation(async ({ type }) => (type === 'credit_limit' ? { required: true, resolutionMode: 'both', levelName: 'Supervisor' } : { required: false }));
    await vender(3);
    await elegirAna();
    await abrirCobro();
    fireEvent.click(boton('Crédito'));
    expect(screen.getByText('Con esta venta pasa su límite por Q 350.00: puede necesitar autorización.')).toBeInTheDocument();
    await confirmar();
    await autorizar();
    const pedida = createAuthorization.mock.calls[0][0];
    expect(pedida).toMatchObject({ type: 'credit_limit', amount: 1050, percent: 135 });
    expect(JSON.parse(pedida.payload)).toEqual({ clienteId: 7, cliente: 'Ana López', limite: 1000, saldo: 300 });
    await waitFor(() => expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ creditAuthorizationId: 77, stockAuthorizationId: null, authorizationId: null })));
  });

  it('sin límite definido no sale, y dice dónde se pone', async () => {
    getPosCredit.mockResolvedValue({ clientId: 7, balance: 0, paymentTerms: 0, dueDate: '2026-12-29', allowed: false, reason: 'no_limit' });
    await vender();
    await elegirAna();
    await abrirCobro();
    expect(boton('Crédito')).toBeNull();
    expect(screen.getByText('Ana López no tiene límite de crédito: se define en su ficha de Clientes.')).toBeInTheDocument();
  });

  it('si el ERP la rechaza vuelve a leer el saldo; y con otro cliente se vuelve a elegir cómo paga', async () => {
    createSale.mockRejectedValue(new Error('Ana López quedaría debiendo Q 1200.00'));
    await vender();
    await elegirAna();
    await abrirCobro();
    fireEvent.click(boton('Crédito'));
    getPosCredit.mockResolvedValue({ ...FIADO, balance: 850, available: 150 });
    await confirmar();
    await waitFor(() => expect(document.querySelector('.pos-credit').textContent).toContain('DebeQ 850.00'));
    fireEvent.click(boton('Cancelar'));
    listClients.mockResolvedValue({ content: [{ id: 8, name: 'Ana López Ruiz', nit: 'CF' }] });
    await elegirAna(/Ana López Ruiz/);
    await abrirCobro();
    expect(boton('Efectivo')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('POS: sin existencia', () => {
  beforeEach(() => { existencia = 2; });

  it('avisar: lo dice en el renglón y al cobrar, y deja vender', async () => {
    await vender(5);
    expect(document.querySelector('.pos-short').textContent).toBe('Hay 2');
    await abrirCobro();
    expect(document.querySelector('.pos-short-alert').textContent).toContain('No alcanza la existencia: Taladro (hay 2 y van 5).');
    pagarExacto();
    await confirmar();
    expect(evaluateAuthorization).not.toHaveBeenCalled();
    expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ stockAuthorizationId: null }));
  });

  it('pedir autorización: con lo que vale lo que no hay', async () => {
    getPosOptions.mockResolvedValue({ creditEnabled: false, stockPolicy: 'autorizar' });
    evaluateAuthorization.mockResolvedValue({ required: true, resolutionMode: 'both', levelName: 'Supervisor' });
    await vender(5);
    await abrirCobro();
    expect(document.querySelector('.pos-short-alert').textContent).toContain('Al confirmar se pide la autorización de un superior.');
    pagarExacto();
    await confirmar();
    expect(await screen.findByText(/No hay existencia para 60 % de esos productos/)).toBeInTheDocument();
    await autorizar();
    const pedida = createAuthorization.mock.calls[0][0];
    expect(pedida).toMatchObject({ type: 'pos_no_stock', branchId: 1, amount: 1050, percent: 60 });
    expect(JSON.parse(pedida.payload)).toEqual({ cliente: 'Consumidor final', faltan: [{ producto: 'Taladro', hay: '2', pedido: '5' }] });
    await waitFor(() => expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ stockAuthorizationId: 77 })));
  });

  it('no dejar: el cobro no se puede confirmar hasta que alcance', async () => {
    getPosOptions.mockResolvedValue({ creditEnabled: false, stockPolicy: 'bloquear' });
    await vender(3);
    await abrirCobro();
    expect(boton(/Confirmar cobro/)).toBeDisabled();
    expect(document.querySelector('.pos-short-alert').textContent).toContain('Baja la cantidad o quítalo para poder cobrar.');
    fireEvent.click(boton('Cancelar'));
    existencia = 3;   // llegó otro: al volver a cobrar ya alcanza
    await abrirCobro();
    await waitFor(() => expect(boton(/Confirmar cobro/)).toBeEnabled());
    expect(document.querySelector('.pos-short-alert')).toBeNull();
  });

  it('lo que lleva lote no se autoriza', async () => {
    lotes = true;
    getPosOptions.mockResolvedValue({ creditEnabled: false, stockPolicy: 'autorizar' });
    await vender(3);
    await abrirCobro();
    expect(document.querySelector('.pos-short-alert').textContent).toContain('Lo que lleva lote no se puede vender sin existencia.');
    pagarExacto();
    await confirmar();
    expect(evaluateAuthorization).not.toHaveBeenCalled();
  });

  it('si no se pudo leer la configuración, vende como siempre', async () => {
    getPosOptions.mockRejectedValue(new Error('404'));
    await vender(3);
    await abrirCobro();
    expect(boton('Crédito')).toBeNull();
    pagarExacto();
    await confirmar();
    expect(createSale).toHaveBeenCalled();
  });
});
