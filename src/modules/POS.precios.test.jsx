// POS → el precio que le toca al cliente: por su lista y por la cantidad que lleva.
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

const { CAJAS } = vi.hoisted(() => ({ CAJAS: [] }));
vi.mock('../hooks/useCatalog.js', () => ({ useCategories: () => [] }));
vi.mock('../hooks/useOperations.js', () => ({ useCashRegisters: () => ({ items: CAJAS }), usePendingAuthorizations: { refresh: vi.fn() } }));
vi.mock('../hooks/useMasters.js', () => ({ useBranches: () => ({ items: [] }) }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5 }) }));
vi.mock('../api/marketing.js', () => ({ applyPromotions: vi.fn() }));
vi.mock('../api/partners.js', () => ({ createClient: vi.fn(), listClients: vi.fn() }));
vi.mock('../api/pos.js', () => ({ getPosOptions: async () => ({}), getPosCredit: vi.fn(), createSale: vi.fn(), listPosProducts: vi.fn() }));
vi.mock('../components/SaleTicket.jsx', () => ({ default: () => null }));
vi.mock('../components/ConfirmDialog.jsx', () => ({ useConfirm: () => async () => true }));

import { applyPromotions } from '../api/marketing.js';
import { listClients } from '../api/partners.js';
import { createSale, listPosProducts } from '../api/pos.js';
import { hoyISO } from '../lib/fechas.js';
import POSModule from './POS.jsx';

const VOLUMEN = { min: 12, price: 5.9, source: 'volume' };
let publico;
const servidor = async ({ clientId }) => ({
  content: [{
    id: 1, sku: 'CLA', name: 'Clavo', price: publico, stock: 1000, sellStep: 1, unit: 'Unidad', exact: false, categoryId: 1,
    tiers: clientId === 7 ? [{ min: 0, price: 6, source: 'list' }, VOLUMEN] : [VOLUMEN],
  }], totalSize: 1,
});
const linea = () => document.querySelector('.pos-line');
const poner = (n) => { const c = within(linea()).getByRole('textbox'); fireEvent.focus(c); fireEvent.change(c, { target: { value: String(n) } }); fireEvent.blur(c); };
const total = () => linea().querySelector('.pos-line-total').textContent;
let pushToast;
const vender = async () => {
  pushToast = vi.fn();
  render(<MemoryRouter><POSModule pushToast={pushToast} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /Clavo/ }));
};
const elegirAna = async () => {
  fireEvent.click(document.querySelector('.pos-client'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cliente por nombre o NIT' }), { target: { value: 'Ana' } });
  fireEvent.click(await screen.findByRole('button', { name: /Ana López/ }));
};
const cobrar = async () => {
  fireEvent.keyDown(window, { key: 'F9' });
  const [boton] = await screen.findAllByRole('button', { name: /Confirmar cobro/ });
  fireEvent.change(document.querySelector('.modal input[type="number"]'), { target: { value: '500' } });
  await act(async () => { fireEvent.click(boton); });
};

describe('POS: precio por lista y por volumen', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    vi.stubGlobal('innerWidth', 1280);
    publico = 6.5;
    CAJAS.splice(0, CAJAS.length, { id: 9, status: 'open', userId: 5, businessDate: hoyISO(), branchId: 1, branchName: 'Central' });
    listPosProducts.mockReset().mockImplementation(servidor);
    listClients.mockReset().mockResolvedValue({ content: [{ id: 7, name: 'Ana López', nit: 'CF', priceList: { id: 3, name: 'Mayorista', applies: true } }] });
    applyPromotions.mockReset().mockResolvedValue({ promotions: [], lines: [], totalDiscount: 0 });
    createSale.mockReset().mockResolvedValue({ id: 1, docNumber: 'FAC-1' });
  });

  it('avisa cuando falta poco, y al llegar a la cantidad baja el precio de toda la línea', async () => {
    await vender();
    expect(screen.queryByText('Desde 12: Q 5.90')).toBeNull();
    poner(8);
    expect(total()).toBe('Q 52.00');
    fireEvent.click(screen.getByText('Desde 12: Q 5.90'));
    expect(total()).toBe('Q 70.80');
    expect(linea().querySelector('.pos-line-meta').textContent).toBe('Q 6.50 Q 5.90Desde 12');
    expect(screen.queryByText('Desde 12: Q 5.90')).toBeNull();
    // La promoción se calcula sobre el precio que se va a cobrar.
    await waitFor(() => expect(applyPromotions.mock.calls.at(-1)[0].items[0]).toMatchObject({ quantity: 12, unitPrice: 5.9 }));
    poner(11);
    expect(total()).toBe('Q 71.50');
  });

  it('al elegir al cliente el carrito cambia a los precios de su lista y lo dice; al quitarlo, regresa', async () => {
    await vender();
    poner(2);
    await elegirAna();
    await waitFor(() => expect(total()).toBe('Q 12.00'));
    expect(pushToast).toHaveBeenCalledWith('1 producto con los precios de «Mayorista»', 'success');
    expect(linea()).toHaveTextContent('Mayorista');
    expect(document.querySelector('.pos-client')).toHaveTextContent('Lista Mayorista');
    await waitFor(() => expect(document.querySelector('.pos-prod .pr').textContent).toBe('Q 6.50 Q 6.00'));
    // Con 12, el de volumen es más bajo que el de su lista.
    poner(12);
    expect(total()).toBe('Q 70.80');
    poner(2);
    fireEvent.click(document.querySelector('.pos-client'));
    fireEvent.click(await screen.findByRole('button', { name: /NIT CF$/ }));
    await waitFor(() => expect(total()).toBe('Q 13.00'));
    expect(pushToast).toHaveBeenCalledWith('1 producto cambió de precio con este cliente', 'success');
  });

  it('manda a cobrar el precio que le toca', async () => {
    await vender();
    await elegirAna();
    await waitFor(() => expect(total()).toBe('Q 6.00'));
    await cobrar();
    expect(createSale.mock.calls[0][0]).toMatchObject({ clientId: 7, items: [{ productId: 1, quantity: 1, unitPrice: 6, discount: 0 }] });
  });

  it('si el precio cambió mientras se armaba la venta, lo dice al abrir el cobro', async () => {
    await vender();
    publico = 7;
    fireEvent.keyDown(window, { key: 'F9' });
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Cambió el precio de 1 producto: revisa el total', 'danger'));
    expect(total()).toBe('Q 7.00');
  });

  it('si el ERP rechaza el precio, el carrito queda con el bueno para volver a cobrar', async () => {
    await vender();
    createSale.mockImplementationOnce(async () => { publico = 5; throw new Error('El precio de Clavo (Unidad) es Q 5.00, no Q 6.50.'); });
    await cobrar();
    await waitFor(() => expect(total()).toBe('Q 5.00'));
    expect(pushToast).toHaveBeenLastCalledWith('Cambió el precio de 1 producto: revisa el total', 'danger');
  });
});
