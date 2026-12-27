import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';

vi.mock('../hooks/usePayroll.js', () => {
  const lista = (...items) => ({ items, loading: false, error: null, reload: () => {} });
  return { useEmployees: () => lista(), usePayrollPeriods: () => lista({ id: 'PL-2026-11', backendId: 9, period: 'Noviembre 2026', status: 'closed', employees: 1, total: 4700.17 }) };
});
vi.mock('../api/wave2.js', () => ({ listSettings: vi.fn(async () => []) }));
vi.mock('../api/wave3.js', () => ({
  payrollIgssReport: vi.fn(async () => ({ periodName: 'Noviembre 2026', employeeCount: 1, totalBase: 5000, totalLaboral: 241.5, totalPatronal: 533.5, totalIgss: 775,
    lines: [{ name: 'Ana <López>', dpi: '123', nit: null, baseSalary: 5000, igssLaboral: 241.5, igssPatronal: 533.5 }] })),
  payrollIsrReport: vi.fn(async () => ({ periodName: 'Noviembre 2026', employeeCount: 1, totalIsrAnnual: 700, totalIsrMonthly: 58.33,
    lines: [{ name: 'Ana <López>', nit: '45-6', annualSalary: 60000, taxableIncome: 14000, isrAnnual: 700, isrMonthly: 58.33 }] })),
}));
import Payroll from './Payroll.jsx';

describe('Planilla: reportes de IGSS y SAT', () => {
  const hoja = { document: { write: vi.fn(), close: vi.fn() } };
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.setItem('maya_session', JSON.stringify({ company: { name: 'Madera Viva' }, user: { name: 'Eva' } }));
    vi.spyOn(window, 'open').mockReturnValue(hoja);
  });
  afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

  const imprimir = async (boton, titulo) => {
    render(<Payroll pushToast={vi.fn()} />);
    fireEvent.click(screen.getByText(/^Historial/));
    fireEvent.click(screen.getByRole('button', { name: boton }));
    await screen.findByRole('heading', { name: new RegExp(titulo) });
    fireEvent.click(screen.getAllByRole('button', { name: 'Imprimir' }).at(-1));
    await waitFor(() => expect(hoja.document.write).toHaveBeenCalled());
    return new DOMParser().parseFromString(hoja.document.write.mock.calls[0][0], 'text/html');
  };
  const filas = (doc) => [...doc.querySelectorAll('.datos tbody tr')].map((f) => [...f.children].map((c) => c.textContent));

  it('la planilla de IGSS lleva el encabezado general, los totales y lo que se paga', async () => {
    const doc = await imprimir('IGSS', 'Planilla de IGSS');
    expect(doc.querySelector('.empresa').textContent).toBe('Madera Viva');
    expect(doc.querySelector('h1').textContent).toBe('Planilla de IGSS');
    expect(doc.querySelector('.filtros').textContent).toMatch(/Período\s*Noviembre 2026/);
    expect(doc.querySelector('.emitido').textContent).toMatch(/^Generado el .* por Eva$/);
    expect(filas(doc)).toEqual([
      ['Ana <López>', '123', '—', 'Q 5,000.00', 'Q 241.50', 'Q 533.50'],
      ['Totales (1 empleados)', '', '', 'Q 5,000.00', 'Q 241.50', 'Q 533.50'],
      ['Total a enterar al IGSS (laboral + patronal)', 'Q 775.00']]);
  });

  it('el formulario de retención del ISR no inventa totales de lo que no suma el ERP', async () => {
    const doc = await imprimir('SAT', 'Formulario SAT');
    expect(filas(doc)).toEqual([
      ['Ana <López>', '45-6', 'Q 60,000.00', 'Q 14,000.00', 'Q 700.00', 'Q 58.33'],
      ['Totales (1 empleados)', '', '', '', 'Q 700.00', 'Q 58.33']]);
  });
});
