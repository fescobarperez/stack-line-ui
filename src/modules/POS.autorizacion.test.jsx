import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

// POS → descuento autorizado: si la venta falla, reintentarla no vuelve a
// pedir la contraseña; la venta siguiente sí.
const { PRODUCTOS, CAJAS } = vi.hoisted(() => ({
  PRODUCTOS: [{ id: 1, sku: 'P-1', name: 'Puerta', price: 1000, stock: 50 }],
  CAJAS: [],
}));
vi.mock('../hooks/useCatalog.js', () => ({ useCategories: () => [] }));
vi.mock('../hooks/useOperations.js', () => ({
  useCashRegisters: () => ({ items: CAJAS }), usePendingAuthorizations: { refresh: vi.fn() },
}));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5 }) }));
vi.mock('../api/marketing.js', () => ({ applyPromotions: vi.fn(async () => ({ promotions: [], lines: [], totalDiscount: 0 })) }));
vi.mock('../api/authorizations.js', () => ({ evaluateAuthorization: vi.fn(), createAuthorization: vi.fn() }));
vi.mock('../api/pos.js', () => ({ getPosOptions: async () => ({}), getPosCredit: vi.fn(), createSale: vi.fn(), listPosProducts: async () => ({ content: PRODUCTOS, totalSize: PRODUCTOS.length }) }));
vi.mock('../components/SaleTicket.jsx', () => ({ default: () => null }));
vi.mock('../components/ConfirmDialog.jsx', () => ({ useConfirm: () => async () => true }));

import { createAuthorization, evaluateAuthorization } from '../api/authorizations.js';
import { createSale } from '../api/pos.js';
import { hoyISO } from '../lib/fechas.js';
import POSModule from './POS.jsx';

const boton = (nombre) => screen.findByRole('button', { name: nombre });

async function armarVenta(descuento) {
  fireEvent.click(await boton(/Puerta/));
  fireEvent.click(await boton(/Agregar descuento/));
  fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: descuento } });
}
async function cobrar() {
  fireEvent.click(await boton(/^Cobrar/));
  fireEvent.click(await boton(/Tarjeta/));
  fireEvent.click(await boton(/Confirmar cobro/));
}
async function autorizar() {
  fireEvent.change(await screen.findByLabelText('Correo del autorizador'), { target: { value: 'jefe@x.gt' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave' } });
  fireEvent.click(screen.getByRole('button', { name: 'Autorizar' }));
}

describe('POS · reintentar una venta con descuento autorizado', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    CAJAS.splice(0, CAJAS.length, { id: 3, status: 'open', userId: 5, branchId: 1, businessDate: hoyISO(), branchName: 'Central' });
    let id = 10;
    evaluateAuthorization.mockResolvedValue({ required: true, resolutionMode: 'both', levelName: 'Supervisor' });
    createAuthorization.mockImplementation(async () => ({ id: ++id, status: 'approved' }));
  });

  it('reutiliza la autorización al reintentar y la suelta al vender', async () => {
    createSale.mockRejectedValueOnce(new Error('Sin existencias')).mockResolvedValue({ id: 90, docNumber: 'F-1' });
    const pushToast = vi.fn();
    render(<MemoryRouter><POSModule pushToast={pushToast} /></MemoryRouter>);

    await armarVenta('15');
    await cobrar();
    await autorizar();
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo registrar la venta: Sin existencias', 'danger'));

    fireEvent.click(await boton(/Confirmar cobro/));
    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(2));
    expect(createAuthorization).toHaveBeenCalledTimes(1);
    expect(createSale.mock.calls.map(([v]) => v.authorizationId)).toEqual([11, 11]);

    // Una venta nueva, idéntica: necesita su propia autorización.
    await waitFor(() => expect(screen.queryByRole('button', { name: /Confirmar cobro/ })).toBeNull());
    await armarVenta('15');
    await cobrar();
    await autorizar();
    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(3));
    expect(createSale.mock.calls[2][0].authorizationId).toBe(12);
  });
});
