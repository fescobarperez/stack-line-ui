// La lista y las tarjetas muestran el total que guarda el ERP: con gastos,
// ganancia e IVA. Antes sumaban las líneas y daban menos que el detalle y el PDF.
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), del: vi.fn() } }));
vi.mock('../api/auth.js', () => ({ sessionUser: () => ({ id: 5, name: 'Ana Ruiz', perms: ['*'] }) }));
// El de cargos es el de verdad: es el que recalcula el total.
vi.mock('../components/QuotePlanPanel.jsx', () => ({ default: () => null }));
vi.mock('../components/QuoteDesignPanel.jsx', () => ({ default: () => null }));
vi.mock('../components/QuoteChangeRequestsPanel.jsx', () => ({ default: () => null }));

import { api } from '../api/client.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import Quotes from './Quotes.jsx';

const cot = (id, status, linea, total) => ({ id, docNumber: `COT-${id}`, partyType: 'client', clientName: 'Luis', status, total,
  quoteDate: '2026-12-01', validUntil: '2099-01-01', history: [], items: [{ id, productName: 'Pérgola', quantity: 1, unitPrice: linea }] });
const RFQ = { id: 9, docNumber: 'RFQ-9', partyType: 'supplier', supplierName: 'Maderas', status: 'recibida', quoteDate: '2026-12-01',
  history: [], total: 168, items: [{ id: 1, productName: 'Tablón', quantity: 3, unitPrice: 50 }] };
/** Lo guardado en el ERP, y lo que da el recálculo de un borrador al abrirlo. */
let guardadas;
let alAbrir;

beforeEach(() => {
  vi.clearAllMocks();
  guardadas = [cot(5, 'enviada', 20000, 29120), cot(2, 'aprobada', 120, 134.4), cot(7, 'borrador', 100, 21000), cot(6, 'abandonada', 500, 700)];
  alAbrir = {};
  const resumen = (id, total) => {
    const q = guardadas.find((x) => x.id === id);
    if (total != null) q.total = total;
    return { subtotal: 100, manualAdjustment: 0, taxRate: 12, charges: [], total: q.total };
  };
  api.get.mockImplementation(async (url) => {
    if (url.startsWith('/api/quotes?')) return { content: url.includes('supplier') ? [RFQ] : guardadas.map((q) => ({ ...q })) };
    const [, id, resto] = url.match(/^\/api\/quotes\/(\d+)(\/charges)?$/) || [];
    if (resto) return resumen(Number(id), alAbrir[id]);
    if (id) return { ...guardadas.find((q) => q.id === Number(id)) };
    return [];
  });
  api.put.mockImplementation(async (url, body) => resumen(Number(url.split('/')[3]), 21000 + body.amount));
});

const pinta = () => render(<MemoryRouter><ConfirmProvider><Quotes pushToast={vi.fn()} /></ConfirmProvider></MemoryRouter>);
const fila = (doc) => screen.getAllByText(doc).map((n) => n.closest('tr')).find(Boolean);
const vecesPedida = () => api.get.mock.calls.filter(([u]) => u.startsWith('/api/quotes?') && u.includes('client')).length;

describe('total en la lista de cotizaciones', () => {
  it('es el del ERP en cada fila y en las tarjetas, no la suma de las líneas', async () => {
    pinta();
    await screen.findByText('COT-5');
    expect(within(fila('COT-5')).getByText('Q 29,120.00')).toBeTruthy();
    expect(within(fila('COT-2')).getByText('Q 134.40')).toBeTruthy();
    // Borrador + enviada + aprobada; la abandonada no cuenta.
    expect(screen.getByText('Q 50,254.40 en proceso')).toBeTruthy();
    expect(screen.getByText('Q 134.40 listas para facturar')).toBeTruthy();
  });

  it('ordena por ese total', async () => {
    pinta();
    await screen.findByText('COT-5');
    fireEvent.click(screen.getByText('Total (c/IVA)'));
    expect(screen.getAllByText(/^COT-\d$/).map((n) => n.textContent)).toEqual(['COT-2', 'COT-6', 'COT-7', 'COT-5']);
  });

  it('en una solicitud a proveedor sigue siendo la suma de lo que cotizó', async () => {
    pinta();
    fireEvent.click(await screen.findByText('A proveedores'));
    await screen.findByText('RFQ-9');
    expect(within(fila('RFQ-9')).getByText('Q 150.00')).toBeTruthy();
  });
});

describe('si el total cambia dentro del detalle', () => {
  it('por un ajuste, la lista y la tarjeta lo siguen', async () => {
    pinta();
    fireEvent.click(await screen.findByText('COT-7'));
    fireEvent.change(await screen.findByPlaceholderText('0.00', { selector: '.quote-adj-row input' }), { target: { value: '500' } });
    expect(vecesPedida()).toBe(1); // abrirla no la cambió: no se vuelve a pedir
    fireEvent.click(screen.getByText('Aplicar'));
    await waitFor(() => expect(within(fila('COT-7')).getByText('Q 21,500.00')).toBeTruthy());
    expect(screen.getByText('Q 50,754.40 en proceso')).toBeTruthy();
    expect(vecesPedida()).toBe(2);
  });

  it('por recalcular un borrador al abrirlo, también', async () => {
    alAbrir = { 7: 22000 };
    pinta();
    fireEvent.click(await screen.findByText('COT-7'));
    await waitFor(() => expect(within(fila('COT-7')).getByText('Q 22,000.00')).toBeTruthy());
    expect(vecesPedida()).toBe(2);
  });
});
