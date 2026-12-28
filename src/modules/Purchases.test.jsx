import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';
import Purchases from './Purchases.jsx';
import { hoyISO } from '../lib/fechas.js';
import { red } from '../test/red.js';

const orden = (id, orderDate, total, status = 'received') => ({
  id, docNumber: `OC-${id}`, orderDate, total, status, supplierName: 'Mayoreo', branchName: 'Central',
  items: [{ id, productId: 7, sku: 'PTA-7', productName: 'Puerta', qtyOrdered: 1, qtyReceived: 1, unitCost: total }],
});
const ORDENES = [orden(1, hoyISO(), 696), orden(2, hoyISO(), 5000, 'cancelled'), orden(3, '2020-01-15', 8140)];

describe('Compras', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    red((ruta) => ({
      '/api/purchase-orders': { content: ORDENES, totalSize: 3 }, '/api/branches': [{ id: 1, name: 'Central', status: 'active' }],
      '/api/products': { content: [{ id: 7, sku: 'PTA-7', name: 'Puerta', cost: 2.5, unit: 'Unidad', purchaseUnit: 'Caja', purchaseFactor: 24 }], totalSize: 1 },
    }[ruta]));
    render(<Purchases pushToast={vi.fn()} />);
    await screen.findByText('OC-1');
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('lo comprado en el mes va completo, sin otros meses ni canceladas', () => {
    const cifras = within(document.querySelector('[data-tour="pur-figures"]'));
    expect(cifras.getByText('Q 696.00')).toBeInTheDocument();
    expect(cifras.getByText('1 canceladas')).toBeInTheDocument();
  });

  it('el detalle enseña el código del producto, no su número interno', () => {
    fireEvent.click(screen.getByText('OC-1'));
    expect(within(document.querySelector('.drawer')).getByText('PTA-7')).toBeInTheDocument();
  });

  it('lo que se compra por caja se pide por caja: el costo sugerido y el aviso van por caja', async () => {
    fireEvent.click(document.querySelector('[data-tour="pur-new"]'));
    fireEvent.change(screen.getByPlaceholderText('Buscar producto para agregar…'), { target: { value: 'pue' } });
    fireEvent.click(await screen.findByText('Puerta'));
    expect(screen.getByPlaceholderText('0.00')).toHaveValue(60);
    expect(screen.getByText('Cantidad y costo por Caja: cada una trae 24 Unidad.')).toBeInTheDocument();
  });
});
