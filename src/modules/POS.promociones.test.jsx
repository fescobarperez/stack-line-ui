// Lo que el POS manda al motor de promociones: la categoría por su nombre —con
// el id nunca coincidía ninguna— y la sucursal aunque la caja no esté abierta.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5, name: 'Ana', perms: ['*'], branch: 'Norte' }), sessionCompany: () => null }));

import { api } from '../api/client.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import POSModule from './POS.jsx';

let sucursales;
beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation(async (url) => {
    if (url.startsWith('/api/products')) return { content: [{ id: 10, sku: 'COCA', name: 'Coca cola', price: 6, categoryId: 4, categoryName: 'Gaseosas', itemType: 'sellable' }] };
    if (url.startsWith('/api/categories')) return [{ id: 4, name: 'Gaseosas' }];
    if (url.startsWith('/api/branches')) return sucursales;
    return [];
  });
  api.post.mockResolvedValue({ promotions: [], lines: [], totalDiscount: 0 });
});

const pedido = async () => {
  render(<MemoryRouter><ConfirmProvider><POSModule pushToast={vi.fn()} /></ConfirmProvider></MemoryRouter>);
  await waitFor(() => expect(api.get.mock.calls.some(([u]) => u.startsWith('/api/branches'))).toBe(true));
  fireEvent.click(await screen.findByText('Coca cola'));
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  const [url, cuerpo] = api.post.mock.calls.at(-1);
  expect(url).toBe('/api/promotions/apply');
  return cuerpo;
};

describe('POS · promociones', () => {
  it('manda el nombre de la categoría y la única sucursal', async () => {
    sucursales = [{ id: 1, name: 'Central', status: 'active' }];
    expect(await pedido()).toMatchObject({ branchId: 1, items: [{ productId: 10, category: 'Gaseosas', quantity: 1, unitPrice: 6 }] });
  });

  it('con varias sucursales, usa la del usuario', async () => {
    sucursales = [{ id: 1, name: 'Central', status: 'active' }, { id: 2, name: 'Norte', status: 'active' }];
    expect(await pedido()).toMatchObject({ branchId: 2 });
  });
});
