// POS → un producto que se vende en varias unidades: clavo por libra y por quintal.
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

const { CAJAS, CLAVO } = vi.hoisted(() => ({
  CAJAS: [],
  CLAVO: {
    id: 1, sku: 'CLA', name: 'Clavo', price: 6.5, sellStep: 1, categoryId: 1, categoryName: 'Fijación', unit: 'Libra', tracksStock: true, stock: 40,
    minStock: 50, stockElsewhere: 0, saleUnits: [{ id: 7, name: 'Quintal', factor: 100, price: 590, sellStep: 0.5, preferred: false }],
  },
}));
vi.mock('../hooks/useCatalog.js', () => ({ useCategories: () => [] }));
vi.mock('../hooks/useOperations.js', () => ({ useCashRegisters: () => ({ items: CAJAS }), usePendingAuthorizations: { refresh: vi.fn() } }));
vi.mock('../hooks/useMasters.js', () => ({ useBranches: () => ({ items: [] }) }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5 }) }));
vi.mock('../api/marketing.js', () => ({ applyPromotions: vi.fn() }));
vi.mock('../api/pos.js', () => ({ getPosOptions: async () => ({}), getPosCredit: vi.fn(), createSale: vi.fn(), listPosProducts: vi.fn() }));
vi.mock('../components/SaleTicket.jsx', () => ({ default: () => null }));
vi.mock('../components/ConfirmDialog.jsx', () => ({ useConfirm: () => async () => true }));

import { applyPromotions } from '../api/marketing.js';
import { createSale, listPosProducts } from '../api/pos.js';
import { hoyISO } from '../lib/fechas.js';
import POSModule from './POS.jsx';

const CODIGOS = { 7400000000001: 0, 7400000000100: 7 };
const servidor = async ({ q = '' }) => ({
  content: [{ ...CLAVO, exact: q in CODIGOS || q.toUpperCase() === 'CLA', scannedUnitId: CODIGOS[q] ?? null }], totalSize: 1,
});
const campo = () => screen.getByRole('textbox', { name: 'Busca un producto o escanea su código' });
const escribir = (texto) => { fireEvent.change(campo(), { target: { value: texto } }); fireEvent.keyDown(campo(), { key: 'Enter' }); };
/** [unidad, cantidad, total] de cada renglón. */
const renglones = () => [...document.querySelectorAll('.pos-line')].map((l) => [
  within(l).getByRole('combobox').selectedOptions[0].textContent, within(l).getByRole('textbox').value, l.querySelector('.pos-line-total').textContent,
]);
let pushToast;
const montar = async () => {
  pushToast = vi.fn();
  render(<MemoryRouter><POSModule pushToast={pushToast} /></MemoryRouter>);
  await screen.findByRole('button', { name: /Clavo/ });
};

describe('POS: unidades de venta', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    vi.stubGlobal('innerWidth', 1280);
    CAJAS.splice(0, CAJAS.length, { id: 9, status: 'open', userId: 5, businessDate: hoyISO(), branchId: 1, branchName: 'Central' });
    CLAVO.saleUnits[0].preferred = false;
    listPosProducts.mockReset().mockImplementation(servidor);
    applyPromotions.mockReset().mockResolvedValue({ promotions: [], lines: [], totalDiscount: 0 });
    createSale.mockReset().mockResolvedValue({ id: 1, docNumber: 'FAC-1' });
  });

  it('escanear la caja agrega una caja; la pieza, una pieza; y 3* multiplica lo escaneado', async () => {
    await montar();
    escribir('3*7400000000100');
    await waitFor(() => expect(renglones()).toEqual([['Quintal', '3', 'Q 1,770.00']]));
    escribir('7400000000001');
    await waitFor(() => expect(renglones()).toEqual([['Quintal', '3', 'Q 1,770.00'], ['Libra', '1', 'Q 6.50']]));
    escribir('7400000000100');
    await waitFor(() => expect(renglones()[0][1]).toBe('4'));
  });

  it('la tarjeta y el SKU usan la que propone la ficha', async () => {
    CLAVO.saleUnits[0].preferred = true;
    await montar();
    const tarjeta = screen.getByRole('button', { name: /Clavo/ });
    expect(tarjeta.textContent).toContain('Q 590.00 / Quintal');
    expect(tarjeta.textContent).toContain('Quedan 40 Libra');
    fireEvent.click(tarjeta);
    await waitFor(() => expect(renglones()).toEqual([['Quintal', '1', 'Q 590.00']]));
    escribir('cla');
    await waitFor(() => expect(renglones()).toEqual([['Quintal', '2', 'Q 1,180.00']]));
  });

  it('se cambia la unidad en el renglón, y cada una se vende de a lo suyo', async () => {
    await montar();
    escribir('2*cla');
    await waitFor(() => expect(renglones()).toEqual([['Libra', '2', 'Q 13.00']]));
    fireEvent.change(screen.getByRole('combobox', { name: 'Unidad de Clavo' }), { target: { value: '7' } });
    expect(renglones()).toEqual([['Quintal', '2', 'Q 1,180.00']]);
    const cantidad = within(document.querySelector('.pos-line')).getByRole('textbox');
    const poner = (v) => { fireEvent.focus(cantidad); fireEvent.change(cantidad, { target: { value: v } }); fireEvent.blur(cantidad); };
    poner('1.5');
    expect(renglones()).toEqual([['Quintal', '1.5', 'Q 885.00']]);
    poner('1.2');
    expect(pushToast).toHaveBeenCalledWith('Clavo (Quintal) se vende de 0.5 en 0.5', 'danger');
    expect(renglones()[0][1]).toBe('1.5');
  });

  it('cobra cada renglón con su unidad y el descuento que le toca', async () => {
    applyPromotions.mockImplementation(async ({ items }) => ({
      promotions: [{ label: 'Diez', discount: 59 }], totalDiscount: 59,
      lines: items.map((i) => ({ productId: i.productId, saleUnitId: i.saleUnitId, discount: i.saleUnitId === 7 ? 59 : 0, promotionId: 3 })),
    }));
    await montar();
    escribir('7400000000100');
    await waitFor(() => expect(renglones()).toHaveLength(1));
    escribir('15*7400000000001');
    await waitFor(() => expect(renglones()).toEqual([['Quintal', '1', 'Q 531.00'], ['Libra', '15', 'Q 97.50']]));
    fireEvent.keyDown(window, { key: 'F9' });
    fireEvent.change(await screen.findByPlaceholderText('628.50'), { target: { value: '700' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Confirmar cobro/ })); });
    expect(createSale.mock.calls[0][0].items).toEqual([
      { productId: 1, saleUnitId: 7, quantity: 1, unitPrice: 590, discount: 59, discountSource: 'promo', promotionId: 3 },
      { productId: 1, saleUnitId: null, quantity: 15, unitPrice: 6.5, discount: 0, discountSource: 'none', promotionId: null },
    ]);
  });
});
