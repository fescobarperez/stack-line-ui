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
    expect(screen.getByText('Tarjeta').nextSibling).toHaveTextContent('-99.99');
    expect(screen.getByText('Devoluciones en efectivo').nextSibling).toHaveTextContent('-200.00');
    expect(screen.getByRole('spinbutton')).toHaveValue(300);
  });

  it('la transferencia y el cheque van aparte de la tarjeta, y todo suma el total', () => {
    abrir({ salesCash: 80, salesCard: 112, salesTotal: 248 });
    expect(screen.getByText('Tarjeta').nextSibling).toHaveTextContent('112.00');
    expect(screen.getByText('Transferencia y otros').nextSibling).toHaveTextContent('56.00');
    expect(screen.getByText('Total ventas').nextSibling).toHaveTextContent('248.00');
    // En la gaveta solo se espera el efectivo.
    expect(screen.getByRole('spinbutton')).toHaveValue(580);
  });

  it('lo vendido al crédito sale aparte: ni en el total ni en lo que se cuenta', () => {
    abrir({ salesCash: 80, salesTotal: 80, salesCredit: 700 });
    expect(screen.getByText('Vendido al crédito').nextSibling).toHaveTextContent('700.00');
    expect(screen.getByText('Total ventas').nextSibling).toHaveTextContent('80.00');
    expect(screen.getByText('Transferencia y otros').nextSibling).toHaveTextContent('0.00');
    expect(screen.getByRole('spinbutton')).toHaveValue(580);
  });

  it('sin ventas al crédito no se menciona', () => {
    abrir({ salesCash: 80, salesTotal: 80, salesCredit: 0 });
    expect(screen.queryByText('Vendido al crédito')).toBeNull();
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
