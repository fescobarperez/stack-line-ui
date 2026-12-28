import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';
import StockCount from './StockCount.jsx';
import { red } from '../test/red.js';

beforeEach(() => i18n.changeLanguage('es'));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('el historial dice cuántos productos se contaron, aunque sean cero', async () => {
  red((ruta) => (ruta === '/api/stock-counts'
    ? { content: [{ id: 1, docNumber: 'CNT-1', countDate: '2026-12-01', status: 'cancelled', items: [] }], totalSize: 1 } : undefined));
  render(<StockCount pushToast={vi.fn()} />);
  fireEvent.click(await screen.findByText(/Historial/));
  const celdas = (await screen.findByText('CNT-1')).closest('tr').querySelectorAll('td.num');
  expect(celdas[0].textContent).toBe('0');
});
