import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import '../i18n/index.js';
import CxC from './CxC.jsx';
import { red } from '../test/red.js';

const doc = (id, docNumber, clientName) => ({ id, docNumber, clientName, clientId: id, date: '2026-12-01', dueDate: '2026-12-31', total: 100, paid: 0, credited: 0, balance: 100, daysOverdue: 0, bucket: 'current' });

describe('Cuentas por Cobrar', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('se busca por número sin fijarse en mayúsculas', async () => {
    await i18n.changeLanguage('es');
    red((ruta) => ({ '/api/receivables/aging': { summary: [], byClient: [], invoices: [doc(1, 'FAC-000058', 'Hotel'), doc(2, 'FAC-000060', 'Café')] } }[ruta]));
    render(<CxC pushToast={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Documentos' }));
    await screen.findAllByText('FAC-000058');
    fireEvent.change(screen.getByPlaceholderText('Cliente, documento…'), { target: { value: 'fac-000060' } });
    expect(screen.queryByText('FAC-000058')).toBeNull();
    expect(screen.getAllByText('FAC-000060').length).toBeGreaterThan(0);
  });
});
