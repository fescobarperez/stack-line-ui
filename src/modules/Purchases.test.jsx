import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const PRODUCTOS = [
  { id: 7, sku: 'PTA-7', name: 'Puerta', cost: 2.5, unit: 'Unidad', purchaseUnit: 'Caja', purchaseFactor: 24, barcodes: ['7401'] },
  { id: 8, sku: 'PTA-70', name: 'Puerta doble', cost: 9, unit: 'Unidad', barcodes: ['74012'] },
];

describe('Compras', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('es');
    red((ruta, method, body, q) => ({
      '/api/purchase-orders': { content: ORDENES, totalSize: 3 }, '/api/branches': [{ id: 1, name: 'Central', status: 'active' }],
      '/api/products': { content: PRODUCTOS.filter((p) => JSON.stringify(p).toLowerCase().includes((q.get('search') ?? '').toLowerCase())) },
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

  it('con el lector entra el del código exacto; el que sigue va en otra línea y el repetido suma', async () => {
    fireEvent.click(document.querySelector('[data-tour="pur-new"]'));
    const campo = screen.getByPlaceholderText('Buscar producto para agregar…');
    const escanear = (codigo) => {
      fireEvent.change(campo, { target: { value: codigo } });
      expect(fireEvent.keyDown(campo, { key: 'Enter' })).toBe(false);   // no manda el formulario
    };
    // Uno tras otro, sin esperar al ERP.
    escanear('7401');
    escanear('74012');
    escanear('7401');
    const lineas = () => [...document.querySelectorAll('[data-tour="pur-items"] tbody tr')]
      .map((tr) => [tr.querySelector('.mono.muted')?.textContent, tr.querySelector('input[type="number"]').value]);
    await waitFor(() => expect(lineas()).toEqual([['PTA-7', '2'], ['PTA-70', '1']]));
    expect(campo).toHaveValue('');
    // «puerta» son dos: se queda escrito y se elige en la lista.
    escanear('puerta');
    await waitFor(() => expect(campo).toHaveValue('puerta'));
    await waitFor(() => expect(document.querySelectorAll('.product-adder-list [role="option"]')).toHaveLength(2));
    expect(lineas()).toHaveLength(2);
  });
});
