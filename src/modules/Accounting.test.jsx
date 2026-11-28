import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AccountModal } from './Accounting.jsx';

vi.mock('../api/accounting.js', () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  createJournalEntry: vi.fn(),
  listAccounts: vi.fn(async () => []),
  listJournalEntries: vi.fn(async () => []),
  listPeriods: vi.fn(async () => []),
  listFelDocuments: vi.fn(async () => []),
}));

const PLAN = [
  { id: 1, code: '1', name: 'Activo', level: 1, parentId: null, normalBalance: 'debit', allowsEntries: false },
  { id: 2, code: '11', name: 'Activo corriente', level: 2, parentId: 1, normalBalance: 'debit', allowsEntries: false },
  { id: 3, code: '1101', name: 'Efectivo y equivalentes', level: 3, parentId: 2, normalBalance: 'debit', allowsEntries: false },
  { id: 4, code: '110101', name: 'Caja', level: 4, parentId: 3, normalBalance: 'debit', allowsEntries: true },
  { id: 5, code: '4', name: 'Ingresos', level: 1, parentId: null, normalBalance: 'credit', allowsEntries: false },
];

const abrir = (props = {}) => {
  const onSave = vi.fn();
  render(<AccountModal accounts={PLAN} onSave={onSave} onClose={vi.fn()} {...props} />);
  return onSave;
};

const elegir = (etiqueta, opcion) => {
  fireEvent.focus(screen.getByLabelText(etiqueta));
  fireEvent.mouseDown(screen.getByRole('option', { name: opcion }));
};

describe('AccountModal — el árbol del plan de cuentas', () => {
  it('ofrece como padre solo las cuentas del nivel anterior y sugiere el código', () => {
    const onSave = abrir();
    // Nivel 4 por defecto: solo cuelga de las de nivel 3.
    fireEvent.focus(screen.getByLabelText('Cuenta padre'));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['1101 · Efectivo y equivalentes']);
    fireEvent.mouseDown(screen.getByRole('option', { name: /1101/ }));

    expect(screen.getByLabelText('Código *')).toHaveValue('110102');
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Caja chica' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      code: '110102', name: 'Caja chica', level: '4', parentId: 3, normalBalance: 'debit',
    }));
  });

  it('no deja guardar un nivel 2 sin su nivel 1', () => {
    const onSave = abrir();
    elegir('Nivel', '2 — Grupo');
    fireEvent.change(screen.getByLabelText('Código *'), { target: { value: '41' } });
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Ingresos de operación' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/elige su cuenta padre/);

    elegir('Cuenta padre', /^4 · Ingresos/);
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ level: '2', parentId: 5, normalBalance: 'credit' }));
  });

  it('una de nivel 1 es raíz: sin cuenta padre', () => {
    const onSave = abrir();
    elegir('Nivel', '1 — Clase');
    expect(screen.getByLabelText('Cuenta padre')).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Código *'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Pasivo' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ level: '1', parentId: null }));
  });

  it('al cambiar de nivel suelta un padre que ya no corresponde', () => {
    abrir();
    elegir('Cuenta padre', /1101/);
    expect(screen.getByLabelText('Código *')).toHaveValue('110102');
    elegir('Nivel', '3 — Cuenta');
    // El código sugerido se va con el padre; el padre ahora es de nivel 2.
    expect(screen.getByLabelText('Código *')).toHaveValue('');
    fireEvent.focus(screen.getByLabelText('Cuenta padre'));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['11 · Activo corriente']);
  });

  it('avisa cuando todavía no existe el nivel anterior', () => {
    render(<AccountModal accounts={[PLAN[0]]} onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/Crea primero la de nivel/)).toBeInTheDocument();
  });

  it('edita una cuenta huérfana para colgarla de su padre', () => {
    const huerfana = { id: 9, code: '41', name: 'Ingresos de operación', level: 2, parentId: null, normalBalance: 'credit', allowsEntries: false };
    const onSave = abrir({ accounts: [...PLAN, huerfana], account: huerfana });
    expect(screen.getByLabelText('Código *')).toHaveValue('41');

    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(onSave).not.toHaveBeenCalled();

    elegir('Cuenta padre', /^4 · Ingresos/);
    // Editando no se toca el código que ya tiene.
    expect(screen.getByLabelText('Código *')).toHaveValue('41');
    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ code: '41', level: '2', parentId: 5 }));
  });
});
