import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CloseModal } from './CashRegister.jsx';

const TURNO = {
  branch: 'Central', cashPoint: 'CC1', cashier: 'Ana',
  openingAmount: 500, salesCash: 0, salesCard: 0, salesTotal: 0, refunds: 0,
};
const abrir = (cambios) => {
  const onSave = vi.fn();
  render(<CloseModal register={{ ...TURNO, ...cambios }} onSave={onSave} onClose={() => {}} />);
  return onSave;
};

describe('Cierre de caja', () => {
  it('muestra el fondo y resta las devoluciones con su signo', () => {
    abrir({ salesCard: -99.99, salesTotal: -99.99, refunds: 200 });
    expect(screen.getByText('Fondo de apertura').nextSibling).toHaveTextContent('500.00');
    expect(screen.getByText('Tarjeta / transferencia').nextSibling).toHaveTextContent('-99.99');
    expect(screen.getByText('Devoluciones en efectivo').nextSibling).toHaveTextContent('-200.00');
    expect(screen.getByRole('spinbutton')).toHaveValue(300);
  });

  it('un cierre cuadrado no dice que sobra por un residuo de decimales', () => {
    const onSave = abrir({ openingAmount: 0.1, salesCash: 0.2 });
    expect(screen.queryByText(/Sobrante|Faltante/)).toBeNull();
    fireEvent.submit(screen.getByRole('spinbutton').closest('form'));
    expect(onSave).toHaveBeenCalledWith({ closingAmount: 0.3, diff: 0 });
  });

  it('si salió más de lo que había, propone cero y no un efectivo negativo', () => {
    abrir({ refunds: 535.98 });
    expect(screen.getByRole('spinbutton')).toHaveValue(0);
    expect(screen.getByText(/Sobrante/)).toBeInTheDocument();
  });
});
