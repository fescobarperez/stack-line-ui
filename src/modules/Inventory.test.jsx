import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from 'i18next';
import '../i18n/index.js';
import Inventory from './Inventory.jsx';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import { red } from '../test/red.js';

const PRODUCTOS = [
  { id: 7, sku: 'PTA-7', name: 'Puerta', price: 65, cost: 40, minStock: 1, categoryId: 12, unit: 'Unidad', itemType: 'sellable', status: 'ACTIVE' },
  { id: 8, sku: 'VEN-8', name: 'Ventana', price: 90, cost: 50, minStock: 1, categoryId: 13, unit: 'Unidad', itemType: 'sellable', status: 'ACTIVE' },
];
const SUCURSALES = [{ id: 1, name: 'Central', status: 'active' }, { id: 2, name: 'Norte', status: 'active' }];

function abrir({ sucursales = SUCURSALES, ajuste = () => ({ id: 1 }) } = {}) {
  const escrito = red((ruta, method, body) => {
    if (method === 'POST' && ruta === '/api/products') return { ...body, id: 50 };
    if (method === 'POST' && ruta === '/api/stock/adjustments') return ajuste(body);
    return {
      '/api/products': { content: PRODUCTOS, totalSize: 2 }, '/api/branches': sucursales, '/api/products/review-count': { pending: 0 },
      '/api/categories': [{ id: 12, name: 'Puertas' }, { id: 13, name: 'Ventanas' }],
      '/api/stock/movements': { content: [{ id: 1, productId: 7, sku: 'PTA-7', productName: 'Puerta', movementType: 'sale', quantity: -2, branchId: 1, createdAt: '2026-12-20T10:00:00Z' }] },
    }[ruta];
  });
  const pushToast = vi.fn();
  render(<MemoryRouter><ConfirmProvider><Inventory pushToast={pushToast} /></ConfirmProvider></MemoryRouter>);
  return { escrito, pushToast };
}
const escribir = (el, value) => fireEvent.change(el, { target: { value } });
const elegir = async (combo, opcion) => {
  fireEvent.focus(screen.getByRole('combobox', { name: combo }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};
async function nuevo({ stock } = {}) {
  await screen.findByText('Puerta');
  fireEvent.click(document.querySelector('[data-tour="inv-new"]'));
  escribir(screen.getByPlaceholderText('Ej. Coca-Cola 600ml'), 'Silla');
  escribir(screen.getByPlaceholderText('7501...'), 'SIL-1');
  if (stock != null) escribir(screen.getByLabelText('Stock inicial'), stock);
}
const guardar = () => fireEvent.click(document.querySelector('[data-tour="inv-save"]'));

describe('Productos y stock', () => {
  beforeEach(() => i18n.changeLanguage('es'));
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('el stock inicial entra a la sucursal elegida como existencia inicial', async () => {
    const { escrito, pushToast } = abrir();
    await nuevo({ stock: '15' });
    await elegir('Sucursal del stock inicial', 'Norte');
    guardar();
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('"Silla" creado', 'success'));
    expect(escrito.map((e) => e.ruta)).toEqual(['/api/products', '/api/stock/adjustments']);
    expect(escrito[1].body).toMatchObject({ productId: 50, branchId: 2, quantity: 15, reason: 'inicial', batch: null, expiry: null });
    expect(pushToast).toHaveBeenCalledTimes(1);
  });

  it('con una sola sucursal no se pregunta cuál, y sin stock inicial no se registra nada', async () => {
    const { escrito, pushToast } = abrir({ sucursales: SUCURSALES.slice(0, 1) });
    await nuevo({ stock: '3' });
    expect(screen.queryByRole('combobox', { name: 'Sucursal del stock inicial' })).toBeNull();
    escribir(screen.getByLabelText('Stock inicial'), '');
    guardar();
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('"Silla" creado', 'success'));
    expect(escrito.map((e) => e.ruta)).toEqual(['/api/products']);
  });

  it('con lotes pide el lote antes de crear el producto', async () => {
    const { escrito, pushToast } = abrir({ sucursales: SUCURSALES.slice(0, 1) });
    await nuevo({ stock: '3' });
    await elegir('Control de lotes', 'Lote');
    guardar();
    expect(pushToast).toHaveBeenCalledWith('Indica el lote del stock inicial', 'danger');
    expect(escrito).toEqual([]);
    escribir(screen.getByLabelText('Lote del stock inicial'), ' L-9 ');
    guardar();
    await waitFor(() => expect(escrito).toHaveLength(2));
    expect(escrito[1].body).toMatchObject({ quantity: 3, batch: 'L-9' });
  });

  it('un servicio no lleva stock inicial', async () => {
    const { escrito } = abrir();
    await nuevo({ stock: '4' });
    await elegir('Tipo de artículo', 'Servicio / mano de obra');
    expect(screen.queryByLabelText('Stock inicial')).toBeNull();
    guardar();
    await waitFor(() => expect(escrito.map((e) => e.ruta)).toEqual(['/api/products']));
  });

  it('si el stock no se pudo registrar, lo dice: no lo da por hecho', async () => {
    const { pushToast } = abrir({ ajuste: () => { throw new Error('El período está cerrado.'); } });
    await nuevo({ stock: '4' });
    guardar();
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith(expect.stringMatching(/su stock inicial no: .*El período está cerrado\./), 'danger'));
  });

  it('cuenta todas las categorías, filtra por una y vuelve a todas', async () => {
    abrir();
    expect(await screen.findByText('2 categorías')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Filtrar' })).toBeNull();
    await elegir('Categoría', 'Ventanas');
    await waitFor(() => expect(screen.queryByText('Puerta')).toBeNull());
    expect(screen.getByText('Ventana')).toBeInTheDocument();
    await elegir('Categoría', 'Todas las categorías');
    expect(await screen.findByText('Puerta')).toBeInTheDocument();
  });

  it('el kárdex enseña el código del producto y se busca por él', async () => {
    abrir();
    fireEvent.click(await screen.findByText(/Kárdex \/ Movimientos/));
    const tabla = document.querySelector('[data-tour="inv-kardex"]') ?? document.body;
    expect(await within(tabla).findByText('PTA-7')).toBeInTheDocument();
  });
});
