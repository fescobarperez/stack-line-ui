import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import CashRegister, { CloseModal, CorteModal, TurnoDrawer } from './CashRegister.jsx';
import { getCashRegisterDetail, listCashRegisters } from '../api/pos.js';

vi.mock('../api/pos.js', async (original) => ({ ...(await original()), getCashRegisterDetail: vi.fn(),
  listCashRegisters: vi.fn(async () => []), listCashPoints: async () => [], listPendingRegisters: async () => [] }));
vi.mock('../api/wave2.js', async (original) => ({ ...(await original()), listSettings: async () => [] }));
vi.mock('../hooks/useMasters.js', async (original) => ({ ...(await original()), useBranches: () => ({ items: [] }) }));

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

  const interruptor = () => screen.getByRole('switch', { name: 'Contar billetes y monedas' });
  const hay = (nombre, cuantos) => fireEvent.change(screen.getByRole('textbox', { name: nombre }), { target: { value: cuantos } });
  const contado = () => screen.getByLabelText(/Efectivo contado/);

  it('el conteo sale al activar el interruptor, y suma solo el efectivo contado', () => {
    const onSave = abrir({ salesCash: 211.99 });
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(interruptor());
    hay('Billetes de Q 200', '3');
    hay('Billetes de Q 1', '2 u');
    hay('Monedas de Q 1', '9');
    hay('Monedas de Q 0.25', '4');
    expect(contado()).toHaveValue(612);
    expect(contado()).toHaveAttribute('readonly');
    expect(screen.getByText('Diferencia').nextSibling).toHaveTextContent('-99.99');
    fireEvent.submit(contado().closest('form'));
    expect(onSave).toHaveBeenCalledWith({ closingAmount: 612, diff: -99.99, cashCount: [
      { kind: 'bill', value: 200, quantity: 3 }, { kind: 'bill', value: 1, quantity: 2 },
      { kind: 'coin', value: 1, quantity: 9 }, { kind: 'coin', value: 0.25, quantity: 4 },
    ] });
  });

  it('sin contar nada no cierra en cero; con la gaveta vacía basta escribir un 0', () => {
    const onSave = abrir({ salesCash: 100 });
    fireEvent.click(interruptor());
    expect(screen.queryByText('Diferencia')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cerrar caja' })).toBeDisabled();
    fireEvent.submit(contado().closest('form'));
    expect(onSave).not.toHaveBeenCalled();
    hay('Billetes de Q 200', '0');
    fireEvent.submit(contado().closest('form'));
    expect(onSave).toHaveBeenCalledWith({ closingAmount: 0, diff: -600, cashCount: [] });
  });

  it('al apagarlo queda lo contado para corregirlo a mano, y ya no se manda el conteo', () => {
    const onSave = abrir({});
    fireEvent.click(interruptor());
    fireEvent.click(interruptor());
    expect(contado()).toHaveValue(500);   // no se contó nada: sigue lo esperado
    fireEvent.click(interruptor());
    hay('Billetes de Q 100', '4');
    fireEvent.click(interruptor());
    expect(contado()).toHaveValue(400);
    expect(contado()).not.toHaveAttribute('readonly');
    fireEvent.submit(contado().closest('form'));
    expect(onSave).toHaveBeenCalledWith({ closingAmount: 400, diff: -100, cashCount: undefined });
  });

  it('Enter pasa a la siguiente cantidad en vez de cerrar la caja', () => {
    abrir({});
    fireEvent.click(interruptor());
    const primero = screen.getByRole('textbox', { name: 'Billetes de Q 200' });
    expect(primero).toHaveFocus();
    expect(fireEvent.keyDown(primero, { key: 'Enter' })).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Billetes de Q 100' })).toHaveFocus();
    expect(fireEvent.keyDown(interruptor(), { key: 'Enter' })).toBe(false);
  });

  const corte = (cambios) => render(<CorteModal onClose={() => {}} register={{ ...TURNO, openedAt: '2026-12-29 17:39', closedAt: '2026-12-29 21:00', ...cambios }} />);
  const valor = (rotulo) => screen.getByText(rotulo).nextSibling;

  it('un corte dice lo vendido, lo contado y cuánto faltó, con sus billetes y monedas', () => {
    corte({ salesCash: 211.99, salesCard: 100, salesTotal: 311.99, closingAmount: 701.5, diff: -10.49, cashCount: [{ kind: 'bill', value: 100, quantity: 7 }, { kind: 'coin', value: 0.5, quantity: 3 }] });
    expect(valor('Total ventas')).toHaveTextContent('Q 311.99');
    expect(valor('Efectivo esperado en caja')).toHaveTextContent('Q 711.99');
    expect(valor('Efectivo contado')).toHaveTextContent('Q 701.50');
    expect(valor('Diferencia')).toHaveTextContent('Q -10.49');
    expect(screen.getByText(/^Faltó efectivo/)).toBeInTheDocument();
    expect(screen.getByText('Del 2026-12-29 17:39 al 2026-12-29 21:00')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Billetes' })).toHaveTextContent('Billetes700.00Q 100× 7700.00');
    expect(screen.getByRole('group', { name: 'Monedas' })).toHaveTextContent('Monedas1.50Q 0.50× 31.50');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('un corte sin conteo se abre igual, y dice si cuadró', () => {
    corte({ closingAmount: 500, diff: 0, cashCount: null });
    expect(valor('Efectivo contado')).toHaveTextContent('Q 500.00');
    expect(screen.getByText(/^Cuadró/)).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
  });
});

describe('Detalle del turno', () => {
  const venta = (id, cambios) => ({ id, docNumber: `FAC-${id}`, createdAt: '2026-12-29T23:39:00Z', paymentMethod: 'efectivo', total: 211.99, status: 'paid', ...cambios });
  const ver = async (lastSales, ticketCount) => {
    getCashRegisterDetail.mockResolvedValue({ register: { ...TURNO, salesTotal: 211.99 }, ticketCount, averageTicket: 211.99, otherTotal: 0, expectedCash: 711.99, lastSales });
    render(<TurnoDrawer register={{ ...TURNO, id: 20 }} onClose={() => {}} onCerrar={() => {}} />);
    return (await screen.findByText('FAC-1')).closest('tr');
  };

  it('una venta anulada lo dice y su monto sale tachado', async () => {
    const buena = await ver([venta(2, { status: 'cancelled' }), venta(1)], 1);
    const anulada = screen.getByText('FAC-2').closest('tr');
    expect(anulada).toHaveTextContent('Anulada');
    expect(anulada.querySelector('.billing-void-amount')).toHaveTextContent('Q 211.99');
    expect(buena).not.toHaveTextContent('Anulada');
    expect(buena.querySelector('.billing-void-amount')).toBeNull();
    expect(screen.queryByText(/Mostrando las últimas/)).toBeNull();
  });

  it('cuando faltan ventas por ver, no cuenta las anuladas ni las notas', async () => {
    await ver([venta(3, { status: 'cancelled' }), venta(2, { docNumber: 'NCR-2', total: -50 }), venta(1)], 2);
    expect(screen.getByText(/Mostrando las últimas/)).toHaveTextContent('Mostrando las últimas 1 de 2.');
  });
});

describe('Historial de cortes', () => {
  // 30 cortes, uno por día de noviembre; los impares son de la caja CC1.
  const cortes = Array.from({ length: 30 }, (_, i) => {
    const dia = String(i + 1).padStart(2, '0');
    return { id: i + 1, branchName: 'Central', cashPointCode: i % 2 ? 'C2' : 'CC1', cashPointName: i % 2 ? 'Mostrador' : 'Consultorio', userName: `Cajero ${dia}`,
      openedAt: `2026-11-${dia}T08:00:00`, closedAt: `2026-11-${dia}T17:00:00`, openingAmount: 0, closingAmount: 10, salesTotal: 10, difference: i === 0 ? -5 : 0, status: 'closed' };
  });
  const filas = () => [...document.querySelectorAll('[data-tour="cash-history"] tbody tr')].map((f) => f.textContent.match(/Cajero (\d\d)/)?.[1]).filter(Boolean);
  // En tableta y teléfono salen como tarjetas; aquí se lee la tabla de escritorio.
  const ancho = window.innerWidth;
  beforeEach(() => { window.innerWidth = 1280; });
  afterEach(() => { window.innerWidth = ancho; });
  const abrirHistorial = async () => {
    listCashRegisters.mockResolvedValue(cortes);
    render(<CashRegister />);
    fireEvent.click(screen.getByText('Historial de cortes'));
    await screen.findByText('Cajero 30');
  };

  it('va por páginas, y al filtrar vuelve a la primera sin tocar las tarjetas de arriba', async () => {
    await abrirHistorial();
    expect(filas()).toHaveLength(12);
    expect(screen.getByText('1–12 de 30')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(filas()[0]).toBe('18');
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cortes' }), { target: { value: 'cc1' } });
    expect(screen.getByText('1–12 de 15')).toBeInTheDocument();
    expect(filas()[0]).toBe('29');
    expect(screen.getByText('15 cortes')).toBeInTheDocument();
    expect(screen.getByText('Historial de cortes')).toHaveTextContent('30');
    // El único corte con diferencia es el del día 1: buscar otra cosa no lo quita de la tarjeta.
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cortes' }), { target: { value: '15/11/2026' } });
    expect(filas()).toEqual(['15']);
    expect(screen.getByText('Diferencias detectadas').closest('.kpi')).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(screen.getByText('1–12 de 30')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar cortes' }), { target: { value: 'nadie' } });
    expect(screen.getByText('Sin coincidencias')).toBeInTheDocument();
  });

  it('se puede filtrar por el día de apertura y por el de cierre', async () => {
    await abrirHistorial();
    const elegir = (campo, fecha) => {
      fireEvent.click(screen.getByRole('button', { name: campo }));
      const escrita = screen.getByRole('textbox', { name: 'Escribir fecha' });
      fireEvent.change(escrita, { target: { value: fecha } });
      fireEvent.keyDown(escrita, { key: 'Enter' });
    };
    elegir('Apertura', '07/11/2026');
    expect(filas()).toEqual(['07']);
    // Ningún turno abrió el 7 y cerró el 8.
    elegir('Cierre', '08/11/2026');
    expect(screen.getByText('Sin coincidencias')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
    elegir('Cierre', '08/11/2026');
    expect(filas()).toEqual(['08']);
  });
});
