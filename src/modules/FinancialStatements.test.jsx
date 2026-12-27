import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('../lib/exportar.js', async (original) => ({ ...(await original()), exportar: vi.fn(async () => 1) }));
import { exportar } from '../lib/exportar.js';
import FinancialStatements from './FinancialStatements.jsx';
import * as hooks from '../hooks/useAccounting.js';

vi.mock('../hooks/useAccounting.js', () => ({ usePeriods: vi.fn(() => []), useFinancialStatements: vi.fn() }));

const BALANCE = {
  periodId: null, asOf: null, fiscalYear: 2026,
  assets: [{ code: '120101', name: 'Mobiliario', amount: 3000 }, { code: '120201', name: 'Depreciación acumulada', amount: -250 }],
  liabilities: [{ code: '210101', name: 'Proveedores', amount: 3000 }],
  equity: [], currentYearResult: -250, priorYearsResult: 0,
  totalAssets: 2750, totalLiabilities: 3000, totalEquity: -250, totalLiabilitiesAndEquity: 2750,
};
const RESULTADOS = { income: [], expenses: [{ code: '520104', name: 'Depreciaciones', amount: 250 }], totalIncome: 0, totalExpenses: 250, netIncome: -250 };

const abrirBalance = (cambios = {}) => {
  hooks.useFinancialStatements.mockReturnValue({ balanceSheet: { ...BALANCE, ...cambios }, incomeStatement: RESULTADOS, loading: false });
  render(<FinancialStatements />);
  fireEvent.click(screen.getByRole('button', { name: 'Balance General' }));
};
const fila = (texto) => screen.getByText(texto).closest('tr');

describe('Estados financieros', () => {
  beforeEach(() => vi.clearAllMocks());

  it('el balance resta la depreciación, muestra el resultado del ejercicio y cuadra', () => {
    abrirBalance();
    expect(fila('120201 · Depreciación acumulada')).toHaveTextContent('(Q 250.00)');
    expect(fila('Resultado del ejercicio 2026')).toHaveTextContent('(Q 250.00)');
    expect(screen.getByText('✓ Balance cuadra')).toBeInTheDocument();
    expect(screen.queryByText(/El balance no cuadra/)).toBeNull();
    expect(screen.queryByText('Resultado de años anteriores sin cerrar')).toBeNull();
  });

  it('con período dice a qué fecha son los saldos y separa lo de años anteriores', () => {
    abrirBalance({ asOf: '2026-12-31', priorYearsResult: 100, currentYearResult: -350 });
    expect(screen.getByText(/Saldos al 31\/12\/2026/)).toBeInTheDocument();
    expect(fila('Resultado de años anteriores sin cerrar')).toHaveTextContent('Q 100.00');
    expect(fila('Resultado del ejercicio 2026')).toHaveTextContent('(Q 350.00)');
    fireEvent.click(screen.getByRole('button', { name: 'Estado de Resultados' }));
    expect(screen.queryByText(/Saldos al/)).toBeNull();
  });

  it('con el ejercicio cerrado no repite el resultado: dice que ya está en el capital', () => {
    abrirBalance({ asOf: '2026-12-31', currentYearResult: 0, transferredResult: -250,
      equity: [{ code: '310201', name: 'Utilidades acumuladas', amount: -250 }] });
    expect(fila('310201 · Utilidades acumuladas')).toHaveTextContent('(Q 250.00)');
    expect(screen.queryByText('Resultado del ejercicio 2026')).toBeNull();
    expect(screen.getByText(/El ejercicio 2026 está cerrado: su resultado \(-Q 250.00\)/)).toBeInTheDocument();
    expect(screen.getByText('✓ Balance cuadra')).toBeInTheDocument();
  });

  it('exporta el estado abierto: subtotales en negrita, el total aparte y a qué fecha son los saldos', async () => {
    abrirBalance({ asOf: '2026-12-31' });
    const pedir = async () => {
      exportar.mockClear();
      fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }));
      await waitFor(() => expect(exportar).toHaveBeenCalled());
      return exportar.mock.calls[0][1];
    };
    let p = await pedir();
    expect(p.titulo).toBe('Balance General');
    expect(p.filtros).toEqual([['Período', 'Todos los períodos'], ['Saldos al', '31/12/2026']]);
    const [b] = p.bloques;
    expect(b.filas).toContainEqual(['120201', 'Depreciación acumulada', -250]);
    expect(b.filas).toContainEqual(['', 'Resultado del ejercicio 2026', -250]);
    expect(b.fuertes.map((i) => b.filas[i][1])).toEqual(['ACTIVO', 'TOTAL ACTIVO', 'PASIVO', 'TOTAL PASIVO', 'CAPITAL Y RESERVAS', 'Total Capital y Reservas']);
    expect(b.totales).toEqual(['', 'TOTAL PASIVO + CAPITAL', 2750]);

    fireEvent.click(screen.getByRole('button', { name: 'Estado de Resultados' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar' })).toBeEnabled());
    p = await pedir();
    expect(p.titulo).toBe('Estado de Resultados');
    expect(p.filtros.filter(Boolean)).toHaveLength(1);
    expect(p.bloques[0].totales[2]).toBe(-250);
  });
});
