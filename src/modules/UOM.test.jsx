import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';
import UOM from './UOM.jsx';
import { red } from '../test/red.js';

const UNIDADES = [{ id: 1, code: 'CJ', name: 'Caja', symbol: 'cj', uomType: 'pack', active: true }, { id: 2, code: 'TN', name: 'Tonel', symbol: 'tn', uomType: 'pack', active: false }];

async function abrir({ falla } = {}) {
  let productos = [{ id: 7, sku: 'AGUA-600', name: 'Agua', unit: 'Unidad', purchaseUnit: null, purchaseFactor: 1 }];
  const escrito = red((ruta, method, body) => {
    if (method === 'PUT' && falla) throw new Error(falla);
    if (method === 'PUT') { productos = productos.map((p) => ({ ...p, ...body })); return productos[0]; }
    return { '/api/uom/units': UNIDADES, '/api/products': { content: productos, totalSize: 1 }, '/api/products/summary': { products: 40, otherPurchaseUnit: 3 } }[ruta];
  });
  const pushToast = vi.fn();
  render(<UOM pushToast={pushToast} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Unidad de compra por producto' }));
  fireEvent.click(await screen.findByText('Agua'));
  const cajon = within(document.querySelector('.drawer'));
  return { escrito, pushToast, cajon, guardar: () => fireEvent.click(cajon.getByRole('button', { name: 'Guardar cambios' })) };
}
const comprarPor = async (cajon, unidad) => {
  fireEvent.focus(cajon.getByRole('combobox', { name: 'Se compra por' }));
  fireEvent.mouseDown(await screen.findByRole('option', { name: unidad }));
};

describe('Unidades de Medida', () => {
  beforeEach(() => i18n.changeLanguage('es'));
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('guarda por cuánto se compra un producto y la lista lo enseña', async () => {
    const { escrito, pushToast, cajon, guardar } = await abrir();
    await comprarPor(cajon, 'Caja');
    expect(cajon.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    fireEvent.change(cajon.getByLabelText(/¿Cuántas trae\?/), { target: { value: '24' } });
    expect(cajon.getByText('Si recibes 10 Caja, entran 240 Unidad a tu inventario.')).toBeInTheDocument();
    guardar();
    expect(await screen.findByText('Caja de 24')).toBeInTheDocument();
    expect(escrito).toEqual([{ method: 'PUT', ruta: '/api/uom/products/7', body: { purchaseUnit: 'Caja', purchaseFactor: 24 } }]);
    expect(pushToast).toHaveBeenCalledWith(expect.any(String), 'success');
    await waitFor(() => expect(document.querySelector('.drawer')).toBeNull());
  });

  it('solo ofrece las unidades activas y no la misma en que se guarda', async () => {
    const { cajon } = await abrir();
    fireEvent.focus(cajon.getByRole('combobox', { name: 'Se compra por' }));
    const nombres = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(nombres.filter((n) => n === 'Caja')).toHaveLength(1);
    expect(nombres).not.toContain('Tonel');
    expect(nombres).not.toContain('Unidad');
  });

  it('si el ERP no lo guarda, lo dice y no cierra', async () => {
    const { pushToast, cajon, guardar } = await abrir({ falla: 'Sin permiso.' });
    await comprarPor(cajon, 'Caja');
    fireEvent.change(cajon.getByLabelText(/¿Cuántas trae\?/), { target: { value: '24' } });
    guardar();
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith(expect.stringContaining('Sin permiso.'), 'danger'));
    expect(document.querySelector('.drawer')).not.toBeNull();
  });

  it('de una unidad que ya existe solo se cambia de cuánto en cuánto se vende', async () => {
    const escrito = red((ruta, method, body) => (method === 'PUT' ? body
      : { '/api/uom/units': UNIDADES, '/api/products/summary': { products: 40, otherPurchaseUnit: 3 } }[ruta]));
    const pushToast = vi.fn();
    render(<UOM pushToast={pushToast} />);
    fireEvent.click(await screen.findByText('Caja'));
    expect(screen.queryByPlaceholderText('ej. TND')).toBeNull();
    const paso = screen.getByLabelText('Se vende de a');
    fireEvent.change(paso, { target: { value: '0.0001' } });
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    fireEvent.change(paso, { target: { value: '0.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(escrito).toHaveLength(1));
    expect(escrito[0]).toEqual({ method: 'PUT', ruta: '/api/uom/units/1',
      body: { code: 'CJ', name: 'Caja', symbol: 'cj', uomType: 'pack', isBase: false, active: true, sellStep: 0.5 } });
    // Las cifras son de todo el catálogo, no de la página que se ve.
    expect(screen.getByText('37')).toBeInTheDocument();
  });
});
