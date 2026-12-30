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

const UNIDADES = [{ id: 1, code: 'MT', name: 'Metro', symbol: 'm', uomType: 'length', active: true, sellStep: 0.5 }];

/** Contesta como el ERP: la página y los totales salen de los mismos filtros. */
function abrir({ sucursales = SUCURSALES, ajuste = () => ({ id: 1 }) } = {}) {
  const pedidos = [];
  const escrito = red((ruta, method, body, q) => {
    if (method === 'GET' && ruta.startsWith('/api/products')) pedidos.push(`${ruta}?${q}`);
    if (method === 'PUT') return { ...body, id: 7 };
    if (method === 'POST' && ruta === '/api/products') return { ...body, id: 50 };
    if (method === 'POST' && ruta === '/api/stock/adjustments') return ajuste(body);
    const lista = PRODUCTOS.filter((p) => !q.get('categoryId') || String(p.categoryId) === q.get('categoryId'));
    return {
      '/api/products': { content: lista, totalSize: lista.length }, '/api/uom/units': UNIDADES,
      '/api/products/summary': { products: 15000, stock: 8, valueCost: 1000, valueAvg: 1100, valueSale: 1500, withAvgCost: 9, otherPurchaseUnit: 0 }, '/api/branches': sucursales, '/api/products/review-count': { pending: 0 },
      '/api/categories': [{ id: 12, name: 'Puertas' }, { id: 13, name: 'Ventanas' }],
      '/api/stock/movements': { content: [{ id: 1, productId: 7, sku: 'PTA-7', productName: 'Puerta', movementType: 'sale', quantity: -2, branchId: 1, createdAt: '2026-12-20T10:00:00Z' }] },
    }[ruta];
  });
  const pushToast = vi.fn();
  render(<MemoryRouter><ConfirmProvider><Inventory pushToast={pushToast} /></ConfirmProvider></MemoryRouter>);
  return { escrito, pushToast, pedidos };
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
  escribir(screen.getByPlaceholderText('Ej. CAB-12'), 'SIL-1');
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

  it('las cifras salen ya sumadas del ERP, y ordenar o buscar no descarga el catálogo', async () => {
    const { pedidos } = abrir();
    expect(await screen.findByText('Q 500.00')).toBeInTheDocument();
    expect(within(document.querySelector('[data-tour="inv-figures"]')).getAllByText((15000).toLocaleString('es-GT'))).toHaveLength(1);
    await screen.findByText('Puerta');
    expect(pedidos.sort()).toEqual(['/api/products/review-count?', '/api/products/summary?', '/api/products?page=0&size=12']);
    fireEvent.click(screen.getByRole('columnheader', { name: /Precio/ }));
    await waitFor(() => expect(pedidos.at(-1)).toBe('/api/products?page=0&size=12&sort=price'));
    fireEvent.click(screen.getByRole('button', { name: 'Agotados' }));
    await waitFor(() => expect(pedidos).toContain('/api/products?page=0&size=12&stock=out&sort=price'));
    escribir(screen.getByPlaceholderText('Buscar por nombre, código, marca…'), '7401');
    await waitFor(() => expect(pedidos).toContain('/api/products?page=0&size=12&search=7401&stock=out&sort=price'));
    expect(pedidos).toContain('/api/products/summary?search=7401&stock=out');
  });

  it('la ficha guarda la marca, los códigos escaneados y de cuánto en cuánto se vende', async () => {
    const { escrito, pushToast } = abrir();
    await nuevo();
    escribir(screen.getByLabelText('Marca'), ' Durman ');
    const codigos = screen.getByLabelText('Códigos de barras');
    for (const c of ['7401234567890', '7401234567890', '7409999999999']) {
      escribir(codigos, c);
      fireEvent.keyDown(codigos, { key: 'Enter' });
      expect(codigos).toHaveValue('');
    }
    escribir(codigos, 'SIN-ENTER');
    fireEvent.blur(codigos);
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el código 7409999999999' }));

    // El de la unidad, mientras nadie lo toque.
    const paso = screen.getByLabelText('Se vende de a');
    expect(paso).toHaveValue('1');
    await elegir('Unidad de medida', 'Metro');
    expect(paso).toHaveValue('0.5');
    expect(screen.getByText('Se puede vender 0.5, 1, 1.5…')).toBeInTheDocument();
    escribir(paso, '0');
    guardar();
    expect(pushToast).toHaveBeenCalledWith(expect.stringContaining('Se vende de a'), 'danger');
    expect(escrito).toEqual([]);
    escribir(paso, '0,25');
    guardar();
    await waitFor(() => expect(escrito).toHaveLength(1));
    expect(escrito[0].body).toMatchObject({ brand: 'Durman', barcodes: ['7401234567890', 'SIN-ENTER'], unit: 'Metro', sellStep: 0.25 });
  });

  it('sin tocar «Se vende de a», el producto nuevo toma el de su unidad en el ERP; una materia prima ni lo pregunta', async () => {
    const { escrito } = abrir();
    await nuevo();
    await elegir('Tipo de artículo', 'Materia prima');
    expect(screen.queryByLabelText('Se vende de a')).toBeNull();
    await elegir('Tipo de artículo', 'Vendible (POS)');
    guardar();
    await waitFor(() => expect(escrito).toHaveLength(1));
    expect(escrito[0].body).toMatchObject({ brand: '', barcodes: [], sellStep: null });
  });

  it('el kárdex enseña el código del producto y se busca por él', async () => {
    abrir();
    fireEvent.click(await screen.findByText(/Kárdex \/ Movimientos/));
    const tabla = document.querySelector('[data-tour="inv-kardex"]') ?? document.body;
    expect(await within(tabla).findByText('PTA-7')).toBeInTheDocument();
  });
});
