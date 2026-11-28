import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfirmProvider } from './ConfirmDialog.jsx';
import JournalTemplateEditor from './JournalTemplateEditor.jsx';
import * as api from '../api/accounting.js';

vi.mock('../api/accounting.js', () => ({
  previewJournalTemplate: vi.fn(),
  createJournalTemplate: vi.fn(),
  updateJournalTemplate: vi.fn(),
  deleteJournalTemplate: vi.fn(),
}));

const USE_CASES = [
  { code: 'pos.venta.contado', name: 'Venta POS de contado', group: 'Ventas', documentAccount: null,
    amounts: [{ key: 'total', label: 'Total' }, { key: 'base', label: 'Base sin IVA' }, { key: 'iva', label: 'IVA' }] },
];
const ACCOUNTS = [{ id: 1, code: '110101', name: 'Caja' }, { id: 2, code: '410101', name: 'Ingresos por ventas' }];

const TEMPLATE = {
  id: 9, useCase: 'pos.venta.contado', name: 'Venta de contado', description: null, active: true,
  associatedTo: 'Venta POS de contado', used: true,
  lines: [
    { side: 'debit', accountId: 1, usesDocumentAccount: false, amounts: ['total'], description: '{descripcion}', useCostCenter: true },
    { side: 'credit', accountId: 2, usesDocumentAccount: false, amounts: ['base', 'iva'], description: null, useCostCenter: true },
  ],
};

const CUADRA = {
  lines: [
    { side: 'debit', accountCode: '110101', accountName: 'Caja', documentAccount: false, debit: 112, credit: 0, description: 'Venta F-0001' },
    { side: 'credit', accountCode: '410101', accountName: 'Ingresos por ventas', documentAccount: false, debit: 0, credit: 112, description: 'Venta F-0001' },
  ],
  totalDebit: 112, totalCredit: 112, balanced: true, errors: [],
};

const abrir = (props = {}) => render(
  <ConfirmProvider>
    <JournalTemplateEditor template={TEMPLATE} useCases={USE_CASES} accounts={ACCOUNTS}
      pushToast={vi.fn()} onClose={vi.fn()} onSaved={vi.fn()} onDeleted={vi.fn()} {...props} />
  </ConfirmProvider>,
);

describe('JournalTemplateEditor', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('prueba la plantilla en vivo y deja guardar cuando cuadra', async () => {
    api.previewJournalTemplate.mockResolvedValue(CUADRA);
    api.updateJournalTemplate.mockResolvedValue({ ...TEMPLATE, version: 2 });
    const onSaved = vi.fn();
    abrir({ onSaved });

    expect(await screen.findByText('Cuadra')).toBeInTheDocument();
    const guardar = screen.getByRole('button', { name: 'Guardar' });
    expect(guardar).toBeEnabled();
    fireEvent.click(guardar);

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const [id, body] = api.updateJournalTemplate.mock.calls[0];
    expect(id).toBe(9);
    expect(body.lines[1].amounts).toEqual(['base', 'iva']);
    expect(body.lines[0].accountId).toBe(1);
  });

  it('no deja guardar si la prueba trae errores', async () => {
    api.previewJournalTemplate.mockResolvedValue({ ...CUADRA, balanced: false, errors: ['La plantilla no cuadra.'] });
    abrir();
    expect(await screen.findByText('La plantilla no cuadra.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    expect(screen.getByText('No cuadra')).toBeInTheDocument();
  });

  it('una plantilla asociada no se borra ni cambia de caso de uso', async () => {
    api.previewJournalTemplate.mockResolvedValue(CUADRA);
    abrir();
    await screen.findByText('Cuadra');
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeDisabled();
    expect(screen.getByText(/no se le cambia el caso de uso/)).toBeInTheDocument();
  });

  it('marcar un monto lo agrega a la línea', async () => {
    api.previewJournalTemplate.mockResolvedValue(CUADRA);
    abrir({ template: null });
    await waitFor(() => expect(api.previewJournalTemplate).toHaveBeenCalled());
    const totales = screen.getAllByRole('button', { name: 'Total' });
    fireEvent.click(totales[0]);
    expect(totales[0]).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      const ultimo = api.previewJournalTemplate.mock.calls.at(-1)[0];
      expect(ultimo.lines[0].amounts).toEqual(['total']);
    });
  });
});
