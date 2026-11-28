import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ConfirmProvider } from './ConfirmDialog.jsx';
import PostingRulesTable from './PostingRulesTable.jsx';
import * as api from '../api/accounting.js';

vi.mock('../api/accounting.js', () => ({ putPostingRule: vi.fn() }));

const RULES = [
  { useCase: 'pos.venta.contado', useCaseName: 'Venta POS de contado', group: 'Ventas', templateId: 1, templateName: 'Venta de contado', active: true },
  { useCase: 'cxc.cobro', useCaseName: 'Cobro de cliente', group: 'Cobros y pagos', templateId: null, templateName: null, active: null },
];
const TEMPLATES = [{ id: 1, useCase: 'pos.venta.contado', name: 'Venta de contado', active: true }];

const abrir = (props = {}) => render(
  <ConfirmProvider>
    <PostingRulesTable rules={RULES} templates={TEMPLATES} pushToast={vi.fn()} onChanged={vi.fn()} {...props} />
  </ConfirmProvider>,
);

describe('PostingRulesTable', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('marca el caso sin plantilla como bloqueado', () => {
    abrir();
    expect(screen.getByText('Sin plantilla · se bloquea')).toBeInTheDocument();
    expect(screen.getByText('Crea una plantilla para este caso')).toBeInTheDocument();
    // Sin instancia de i18n el nombre accesible no interpola el caso: van por fila.
    const [venta, cobro] = screen.getAllByRole('checkbox');
    expect(venta).toBeChecked();
    expect(cobro).toBeDisabled();
  });

  it('desactivar pide confirmación antes de guardar', async () => {
    api.putPostingRule.mockResolvedValue({});
    const onChanged = vi.fn();
    abrir({ onChanged });

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(await screen.findByText('¿Desactivar la asociación?')).toBeInTheDocument();
    expect(api.putPostingRule).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(api.putPostingRule).toHaveBeenCalledWith('pos.venta.contado', { templateId: 1, active: false }));
    expect(onChanged).toHaveBeenCalled();
  });
});
