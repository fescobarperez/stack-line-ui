import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import PriceLists from './PriceLists.jsx';
import { ClientForm } from './Clients.jsx';
import { linePrice } from '../components/QuoteDraftEditModal.jsx';
import { red } from '../test/red.js';

const CLAVO = { id: 5, sku: 'CLA', name: 'Clavo', price: 6.5, unit: 'Libra', itemType: 'sellable', saleUnits: [{ id: 7, name: 'Quintal', factor: 100, price: null, active: true }, { id: 8, name: 'Saco', factor: 50, active: false }] };

async function abrir({ falla } = {}) {
  let listas = [{ id: 1, name: 'Mayorista', percentOff: 10, active: true, clients: 2, ownPrices: 1 }];
  const propios = [{ id: 40, productId: 9, sku: 'MAR', productName: 'Martillo', saleUnitId: null, unit: 'Unidad', publicPrice: 80, percentPrice: 72, price: 70 }];
  const escrito = red((ruta, method, body) => {
    if (method !== 'GET' && falla) throw new Error(falla);
    if (method === 'POST') { const l = { id: 2, clients: 0, ownPrices: 0, ...body }; listas = [...listas, l]; return l; }
    if (method === 'DELETE' && ruta === '/api/price-lists/1') { listas = []; return {}; }
    if (method === 'PUT') return { id: 1, ...body };
    return { '/api/price-lists': listas, '/api/price-lists/1/prices': { content: propios, totalSize: 1 }, '/api/products': { content: [CLAVO], totalSize: 1 } }[ruta];
  });
  const pushToast = vi.fn();
  render(<ConfirmProvider><PriceLists pushToast={pushToast} /></ConfirmProvider>);
  await screen.findByText('Mayorista');
  return { escrito, pushToast };
}
const cajon = () => within(document.querySelector('.drawer'));
const elegirClavo = async () => {
  fireEvent.click(screen.getByText('Mayorista'));
  fireEvent.focus(cajon().getByRole('combobox', { name: 'Producto' }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: 'Clavo · CLA' }));
};
const precio = (v) => fireEvent.change(cajon().getByLabelText('Precio propio'), { target: { value: v } });

describe('Listas de precios', () => {
  beforeEach(() => i18n.changeLanguage('es'));
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

  it('crea una con su rebaja, y no deja una de 100 % o más', async () => {
    const { escrito, pushToast } = await abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Nueva lista' }));
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: ' Contratista ' } });
    const rebaja = screen.getByLabelText('Rebaja sobre el precio público (%)');
    fireEvent.change(rebaja, { target: { value: '100' } });
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    fireEvent.change(rebaja, { target: { value: '8.5' } });
    expect(screen.getByText(/Lo que cuesta Q 100.00 sale en Q 91.50/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Contratista')).toBeInTheDocument();
    expect(escrito).toEqual([{ method: 'POST', ruta: '/api/price-lists', body: { name: 'Contratista', percentOff: 8.5, active: true } }]);
    expect(pushToast).toHaveBeenCalledWith('Lista «Contratista» guardada', 'success');
  });

  it('pone precio propio en la unidad elegida, y avisa si es más alto que el público', async () => {
    const { escrito } = await abrir();
    await elegirClavo();
    expect(cajon().getByText('Público Q 6.50 · con la rebaja de la lista Q 5.85')).toBeInTheDocument();
    fireEvent.focus(cajon().getByRole('combobox', { name: 'Unidad' }));
    expect(screen.queryByRole('option', { name: 'Saco' })).toBeNull();
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Quintal' }));
    precio('651');
    expect(cajon().getByRole('alert')).toHaveTextContent('El precio público es Q 650.00');
    expect(cajon().getByRole('button', { name: 'Guardar' })).toBeDisabled();
    precio('560');
    fireEvent.click(cajon().getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(escrito).toEqual([{ method: 'PUT', ruta: '/api/price-lists/1/prices', body: { productId: 5, saleUnitId: 7, price: 560 } }]));
  });

  it('el de la tabla se toca para cambiarlo, y al quitarlo dice a cuánto vuelve', async () => {
    const { escrito } = await abrir();
    fireEvent.click(screen.getByText('Mayorista'));
    fireEvent.click(await cajon().findByText('Martillo'));
    expect(cajon().getByLabelText('Precio propio').value).toBe('70');
    precio('68');
    fireEvent.click(cajon().getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(escrito).toHaveLength(1));
    expect(escrito[0].body).toEqual({ productId: 9, saleUnitId: null, price: 68 });
    fireEvent.click(await cajon().findByTitle('Quitar el precio propio de Martillo'));
    expect(screen.getByText('«Martillo» vuelve a Q 72.00, el precio con la rebaja de la lista.')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitar' }));
    await waitFor(() => expect(escrito.at(-1)).toMatchObject({ method: 'DELETE', ruta: '/api/price-lists/1/prices/40' }));
  });

  it('si tiene clientes el ERP no la borra, y se dice por qué', async () => {
    const { pushToast } = await abrir({ falla: '2 clientes usan la lista «Mayorista».' });
    fireEvent.click(screen.getByText('Mayorista'));
    fireEvent.click(cajon().getByRole('button', { name: 'Eliminar' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo eliminar: 2 clientes usan la lista «Mayorista».', 'danger'));
    expect(document.querySelector('.drawer')).not.toBeNull();
  });
});

describe('la lista en la ficha del cliente', () => {
  const LISTAS = [{ id: 1, name: 'Mayorista', active: true }, { id: 2, name: 'Vieja', active: false }];
  const ficha = async (initial, perms) => {
    sessionStorage.setItem('maya_session', JSON.stringify({ user: { id: 5, perms } }));
    red((ruta) => ({ '/api/price-lists': LISTAS }[ruta]));
    const onSave = vi.fn();
    render(<ClientForm initial={initial} onSave={onSave} onCancel={() => {}} />);
    return { onSave, campo: await screen.findByRole('combobox', { name: 'Lista de precios' }) };
  };
  beforeEach(() => i18n.changeLanguage('es'));
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

  it('se elige entre las activas', async () => {
    const { onSave, campo } = await ficha({ name: 'Ana' }, ['*']);
    fireEvent.focus(campo);
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['Mayorista']);
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Mayorista' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(onSave.mock.calls[0][0].priceListId).toBe('1');
  });

  it('sin permiso se ve y no se cambia; una desactivada dice que no se aplica', async () => {
    const { campo } = await ficha({ name: 'Ana', priceList: { id: 2, name: 'Vieja', applies: false } }, ['clients|editar']);
    expect(campo).toBeDisabled();
    expect(screen.getByText('Para cambiarla hace falta permiso en Listas de precios.')).toBeInTheDocument();
    cleanup();
    await ficha({ name: 'Ana', priceList: { id: 2, name: 'Vieja', applies: false } }, ['clients|editar', 'pricelists|editar']);
    expect(screen.getByText('Esta lista no se está aplicando: paga el precio público.')).toBeInTheDocument();
  });
});

describe('el precio de la línea de una cotización', () => {
  const linea = { productId: 5, quantity: '2', unitPrice: '6.5', saved: { quantity: '2', unitPrice: '6.5' } };
  it('al cambiar solo la cantidad lo pone el ERP; el que se escribió se manda', () => {
    expect(linePrice(linea)).toBe(6.5);
    expect(linePrice({ ...linea, quantity: '12' })).toBeNull();
    expect(linePrice({ ...linea, quantity: '12', unitPrice: '6' })).toBe(6);
    expect(linePrice({ ...linea, quantity: '12', productId: null })).toBe(6.5);
  });
});
