// «Convertir a venta» y «Convertir a OC» emiten el documento de verdad y
// guardan su número en el historial. Antes inventaban uno al azar.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5, name: 'Ana Ruiz', perms: ['*'] }) }));
// Los paneles del detalle tienen sus propias consultas y pruebas; aquí estorban.
vi.mock('../components/QuoteChargesPanel.jsx', () => ({ default: () => null }));
vi.mock('../components/QuotePlanPanel.jsx', () => ({ default: () => null }));
vi.mock('../components/QuoteDesignPanel.jsx', () => ({ default: () => null }));
vi.mock('../components/QuoteChangeRequestsPanel.jsx', () => ({ default: () => null }));

import { api } from '../api/client.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import Quotes from './Quotes.jsx';

const COT = { id: 1, docNumber: 'COT-1', partyType: 'client', projectId: 7, clientId: 2, clientName: 'Luis', status: 'aprobada',
  quoteDate: '2026-12-01', validUntil: '2099-01-01', subtotal: 100, tax: 0, total: 100, items: [], history: [] };
const RFQ = { id: 2, docNumber: 'RFQ-1', partyType: 'supplier', supplierName: 'Maderas', supplierNit: '1234567', status: 'aprobada',
  quoteDate: '2026-12-01', items: [{ id: 1, productName: 'Tablón', quantity: 3, unitPrice: 50, discount: 0 }], history: [] };
let porFacturar;

beforeEach(() => {
  vi.clearAllMocks();
  porFacturar = 80;
  api.get.mockImplementation(async (url) => {
    if (url.startsWith('/api/quotes/1')) return COT;
    if (url.startsWith('/api/quotes/2')) return RFQ;
    if (url.startsWith('/api/quotes?')) return { content: url.includes('supplier') ? [RFQ] : [COT] };
    if (url === '/api/projects/7') return { id: 7, code: 'PRY-7', clientId: 2, pendingToInvoice: porFacturar };
    if (url.startsWith('/api/products')) return { content: [{ id: 10, sku: 'TAB', name: 'Tablón', cost: 40 }] };
    if (url.startsWith('/api/suppliers')) return { content: [{ id: 3, name: 'Maderas', nit: '1234567' }] };
    if (url.startsWith('/api/branches')) return [{ id: 1, name: 'Central', status: 'active' }];
    return [];
  });
  const guardar = async (url, body) => {
    if (url === '/api/sales') return { id: 90, docNumber: 'T-000090' };
    if (url === '/api/purchase-orders') return { id: 91, docNumber: 'OC-91' };
    return { ...(url.includes('/2/') ? RFQ : COT), status: body?.status };
  };
  [api.post, api.put, api.patch].forEach((f) => f.mockImplementation(guardar));
});

const llamadas = () => [...api.post.mock.calls, ...api.put.mock.calls, ...api.patch.mock.calls];
const cambio = (id) => llamadas().find(([u]) => u.startsWith(`/api/quotes/${id}/status`))?.[1];
const pinta = () => render(<MemoryRouter><ConfirmProvider><Quotes pushToast={vi.fn()} /></ConfirmProvider></MemoryRouter>);

describe('convertir una cotización', () => {
  it('emite la venta por lo pendiente del proyecto y anota su número', async () => {
    pinta();
    fireEvent.click(await screen.findByText('COT-1'));
    fireEvent.click(await screen.findByText('Convertir a venta'));
    fireEvent.click(await screen.findByText('Emitir'));
    await waitFor(() => expect(cambio(1)).toBeTruthy());
    const venta = llamadas().find(([u]) => u === '/api/sales')[1];
    expect(venta).toMatchObject({ projectId: 7, clientId: 2, items: [{ unitPrice: 80, concept: 'Cotización COT-1' }] });
    expect(cambio(1)).toEqual({ status: 'convertida', note: 'Convertida a venta — documento T-000090', actor: 'Ana Ruiz' });
  });

  it('si el proyecto ya está facturado no emite otro documento', async () => {
    porFacturar = 0;
    pinta();
    fireEvent.click(await screen.findByText('COT-1'));
    fireEvent.click(await screen.findByText('Convertir a venta'));
    fireEvent.click(await screen.findByText('Marcar convertida'));
    await waitFor(() => expect(cambio(1)?.note).toBe('Convertida a venta — facturada desde el proyecto PRY-7'));
    expect(llamadas().some(([u]) => u === '/api/sales')).toBe(false);
  });
});

describe('convertir una solicitud a proveedor', () => {
  it('crea la orden con lo cotizado y anota su número', async () => {
    pinta();
    fireEvent.click(await screen.findByText('A proveedores'));
    fireEvent.click(await screen.findByText('RFQ-1'));
    fireEvent.click(await screen.findByText('Convertir a OC'));
    fireEvent.click(await screen.findByText('Crear OC'));
    await waitFor(() => expect(cambio(2)).toBeTruthy());
    const orden = llamadas().find(([u]) => u === '/api/purchase-orders')[1];
    expect(orden).toMatchObject({ supplierId: 3, branchId: 1, notes: 'Solicitud RFQ-1', items: [{ productId: 10, qtyOrdered: 3, unitCost: 50 }] });
    expect(cambio(2)).toEqual({ status: 'convertida', note: 'Convertida a orden de compra — OC-91', actor: 'Ana Ruiz' });
  });
});
