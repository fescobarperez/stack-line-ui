import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
});
