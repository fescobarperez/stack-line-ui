// POS → puntos: el cliente inscrito canjea sus puntos y el canje nunca pasa de
// lo que tiene ni de lo que se cobra.
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

const { PRODUCTOS, CAJAS } = vi.hoisted(() => ({
  PRODUCTOS: [{ id: 1, sku: 'P-1', name: 'Café', price: 25, stock: 50 }], CAJAS: [],
}));
vi.mock('../hooks/useCatalog.js', () => ({ useCategories: () => [] }));
vi.mock('../hooks/useOperations.js', () => ({ useCashRegisters: () => ({ items: CAJAS }), usePendingAuthorizations: { refresh: vi.fn() } }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5 }) }));
vi.mock('../api/marketing.js', () => ({ applyPromotions: vi.fn(async () => ({ promotions: [], lines: [], totalDiscount: 0 })) }));
vi.mock('../api/pos.js', () => ({ getPosOptions: async () => ({}), getPosCredit: vi.fn(), createSale: vi.fn(), listPosProducts: async () => ({ content: PRODUCTOS, totalSize: PRODUCTOS.length }) }));
vi.mock('../api/partners.js', () => ({ listClients: vi.fn(), createClient: vi.fn(), listSuppliers: vi.fn() }));
vi.mock('../api/wave3.js', () => ({ getLoyaltyProgram: vi.fn(), listLoyaltyAccounts: vi.fn(), createLoyaltyAccount: vi.fn() }));
vi.mock('../components/SaleTicket.jsx', () => ({ default: () => null }));
vi.mock('../components/ConfirmDialog.jsx', () => ({ useConfirm: () => async () => true }));

import { listClients } from '../api/partners.js';
import { createSale } from '../api/pos.js';
import { createLoyaltyAccount, getLoyaltyProgram, listLoyaltyAccounts } from '../api/wave3.js';
import { hoyISO } from '../lib/fechas.js';
import POSModule from './POS.jsx';

const boton = (name) => screen.findByRole('button', { name });
const elegirCliente = async () => {
  fireEvent.click(await boton(/Consumidor final/));
  fireEvent.change(screen.getByLabelText('Buscar cliente por nombre o NIT'), { target: { value: 'Ana' } });
  fireEvent.click(await boton(/Ana López/));
};
const montar = async () => {
  const pushToast = vi.fn();
  render(<MemoryRouter><POSModule pushToast={pushToast} /></MemoryRouter>);
  fireEvent.click(await boton(/Café/));
  await elegirCliente();
  return pushToast;
};
const cobrar = async () => {
  fireEvent.click(await boton(/^Cobrar/));
  fireEvent.click(await boton(/Tarjeta/));
  fireEvent.click(await boton(/Confirmar cobro/));
  await waitFor(() => expect(createSale).toHaveBeenCalled());
  return createSale.mock.calls[0][0];
};

describe('POS · puntos', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    CAJAS.splice(0, CAJAS.length, { id: 3, status: 'open', userId: 5, branchId: 1, businessDate: hoyISO(), branchName: 'Central' });
    listClients.mockResolvedValue({ content: [{ id: 7, name: 'Ana López', nit: '123' }] });
    getLoyaltyProgram.mockResolvedValue({ pointValue: 0.1, tiers: [] });
    listLoyaltyAccounts.mockResolvedValue([{ id: 1, clientId: 7, memberCode: 'MEM-000001', pointsBalance: 1000 }]);
    createSale.mockResolvedValue({ id: 90, docNumber: 'F-1' });
  });

  it('propone lo máximo que cabe en la venta y cobra lo que queda', async () => {
    await montar();
    fireEvent.click(await boton(/Canjear puntos \(1,000 = Q 100.00\)/));
    const campo = screen.getByLabelText('Puntos a canjear');
    expect(campo).toHaveValue(250); // la venta es de Q25
    fireEvent.change(campo, { target: { value: '100' } });
    expect(await cobrar()).toMatchObject({ clientId: 7, loyaltyPoints: 100, discountTotal: 0 });
    expect(screen.queryByText('Q 15.00')).toBeNull(); // vendido: el carrito quedó vacío
  });

  it('no deja escribir más puntos de los que caben', async () => {
    await montar();
    fireEvent.click(await boton(/Canjear puntos/));
    fireEvent.change(screen.getByLabelText('Puntos a canjear'), { target: { value: '9999' } });
    expect(screen.getByLabelText('Puntos a canjear')).toHaveValue(250);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar canje' }));
    expect(await cobrar()).toMatchObject({ loyaltyPoints: null });
  });

  it('inscribe al cliente desde la venta', async () => {
    listLoyaltyAccounts.mockResolvedValue([]);
    createLoyaltyAccount.mockResolvedValue({ id: 2, clientId: 7, memberCode: 'MEM-000002', pointsBalance: 0 });
    const pushToast = await montar();
    fireEvent.click(await boton('Inscribir al cliente en puntos'));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Ana López ya acumula puntos (MEM-000002)', 'success'));
    expect(createLoyaltyAccount).toHaveBeenCalledWith({ clientId: 7 });
    expect(screen.queryByRole('button', { name: 'Inscribir al cliente en puntos' })).toBeNull();
  });

  it('si no responde el programa de puntos, se vende igual', async () => {
    getLoyaltyProgram.mockRejectedValue(new Error('sin red'));
    await montar();
    expect(await cobrar()).toMatchObject({ clientId: 7, loyaltyPoints: null });
  });
});
