import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';

const { datos, mes, anio } = vi.hoisted(() => {
  const hoy = new Date();
  return { datos: { empleados: [], planillas: [] }, mes: hoy.getMonth(), anio: hoy.getFullYear() };
});
vi.mock('../hooks/usePayroll.js', () => {
  const lista = (items) => ({ items, loading: false, error: null, reload: () => {} });
  return { useEmployees: () => lista(datos.empleados), usePayrollPeriods: () => lista(datos.planillas) };
});
vi.mock('../api/wave2.js', () => ({ listSettings: vi.fn(async () => []) }));
vi.mock('../api/wave3.js', () => ({
  createEmployee: vi.fn(async () => ({})),
  updateEmployee: vi.fn(async () => ({})),
  generatePayroll: vi.fn(async () => ({ id: 30, employeeCount: 1 })),
  closePayroll: vi.fn(async () => ({})),
  payrollIgssReport: vi.fn(async () => ({ periodName: 'Noviembre 2026', employeeCount: 1, totalBase: 5000, totalLaboral: 241.5, totalPatronal: 533.5, totalIgss: 775,
    lines: [{ name: 'Ana <López>', dpi: '123', nit: null, baseSalary: 5000, igssLaboral: 241.5, igssPatronal: 533.5 }] })),
  payrollIsrReport: vi.fn(async () => ({ periodName: 'Noviembre 2026', employeeCount: 1, totalIsrAnnual: 700, totalIsrMonthly: 58.33,
    lines: [{ name: 'Ana <López>', nit: '45-6', annualSalary: 60000, taxableIncome: 14000, isrAnnual: 700, isrMonthly: 58.33 }] })),
}));
import Payroll from './Payroll.jsx';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import { closePayroll, createEmployee, generatePayroll, payrollIgssReport, updateEmployee } from '../api/wave3.js';
import { listSettings } from '../api/wave2.js';

const NOVIEMBRE = { id: 'PL-2025-11', backendId: 9, month: 10, year: 2025, period: 'Noviembre 2025', status: 'closed', employees: 1, total: 4700.17 };
const ANA = { backendId: 4, id: 'E-1', name: 'Ana López', dept: 'Taller', pos: 'Ebanista', salary: 5000, status: 'active', hired: '2024-03-01', dpi: '123', nit: '45-6', banco: 'BI', cuenta: '99', branchId: 2, userId: 7 };
const abrir = () => { const pushToast = vi.fn(); render(<ConfirmProvider><Payroll pushToast={pushToast} /></ConfirmProvider>); return pushToast; };
beforeEach(() => { vi.clearAllMocks(); datos.empleados = []; datos.planillas = [NOVIEMBRE]; });

describe('Planilla: reportes de IGSS y SAT', () => {
  const hoja = { document: { write: vi.fn(), close: vi.fn() } };
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.setItem('maya_session', JSON.stringify({ company: { name: 'Madera Viva' }, user: { name: 'Eva' } }));
    vi.spyOn(window, 'open').mockReturnValue(hoja);
  });
  afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

  const imprimir = async (boton, titulo) => {
    abrir();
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

describe('Planilla: empleados', () => {
  beforeEach(() => { datos.empleados = [ANA, { ...ANA, backendId: 5, id: 'E-2', name: 'Luis Paz', status: 'inactive' }]; });

  it('se cambian sus datos sin perder lo que la ficha no enseña', async () => {
    const pushToast = abrir();
    fireEvent.click(screen.getByText(/^Empleados/));
    fireEvent.click(screen.getByRole('button', { name: 'Editar a Ana López' }));
    const ficha = screen.getByRole('heading', { name: 'Editar empleado' }).closest('.modal');
    // Su departamento y su puesto no están en la lista fija: se conservan.
    expect(within(ficha).getByDisplayValue('Taller')).toBeTruthy();
    expect(within(ficha).getByDisplayValue('Ebanista')).toBeTruthy();
    fireEvent.change(within(ficha).getByDisplayValue('5000'), { target: { value: '5500' } });
    fireEvent.click(within(ficha).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Cambios de Ana López guardados', 'success'));
    expect(updateEmployee).toHaveBeenCalledWith(4, { employeeCode: 'E-1', name: 'Ana López', department: 'Taller', position: 'Ebanista', salary: 5500,
      status: 'active', hiredDate: '2024-03-01', dpi: '123', nit: '45-6', bankName: 'BI', bankAccount: '99', branchId: 2, userId: 7 });
    expect(createEmployee).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Editar empleado' })).toBeNull();
  });

  it('si el ERP no lo acepta lo dice y la ficha sigue abierta', async () => {
    updateEmployee.mockRejectedValueOnce(new Error('Ese código ya existe'));
    const pushToast = abrir();
    fireEvent.click(screen.getByText(/^Empleados/));
    fireEvent.click(screen.getByRole('button', { name: 'Editar a Ana López' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudieron guardar los cambios: Ese código ya existe', 'danger'));
    expect(screen.getByRole('heading', { name: 'Editar empleado' })).toBeTruthy();
  });

  it('el recibo lleva la razón social de Configuración', async () => {
    listSettings.mockResolvedValue([{ settingKey: 'company.legal_name', settingValue: 'Maderas, S.A.' }]);
    abrir();
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver' })[0]);
    expect(await screen.findByText('Maderas, S.A.')).toBeTruthy();
    expect(screen.getByText('RECIBO DE SUELDO')).toBeTruthy();
  });
});

describe('Planilla: historial y reportes del mes', () => {
  const actual = (extra) => ({ id: 'PL-X', backendId: 21, month: mes, year: anio, period: 'La de este mes', status: 'processed', employees: 1, total: 5008.5, ...extra });
  beforeEach(() => { datos.empleados = [ANA]; });

  it('cada planilla dice su estado y solo la que falta se puede cerrar', async () => {
    datos.planillas = [actual(), NOVIEMBRE];
    abrir();
    fireEvent.click(screen.getByText(/^Historial/));
    expect(screen.getAllByText('Cerrada')).toHaveLength(1);
    expect(screen.getAllByText('Sin cerrar')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar planilla' }));
    const pregunta = await screen.findByRole('alertdialog');
    expect(closePayroll).not.toHaveBeenCalled();
    fireEvent.click(within(pregunta).getByRole('button', { name: 'Cerrar planilla' }));
    await waitFor(() => expect(closePayroll).toHaveBeenCalledWith(21));
  });

  it('sin planilla del mes, pedir un reporte pregunta antes de generarla', async () => {
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Generar planilla IGSS' }));
    let pregunta = await screen.findByRole('alertdialog');
    fireEvent.click(within(pregunta).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(generatePayroll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Generar planilla IGSS' }));
    pregunta = await screen.findByRole('alertdialog');
    fireEvent.click(within(pregunta).getByRole('button', { name: 'Generar y ver' }));
    await waitFor(() => expect(payrollIgssReport).toHaveBeenCalledWith(30));
    expect(generatePayroll).toHaveBeenCalledTimes(1);
  });

  it('con la del mes ya cerrada abre su reporte y no genera nada', async () => {
    datos.planillas = [actual({ status: 'closed', total: 1 })];
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Generar planilla IGSS' }));
    await waitFor(() => expect(payrollIgssReport).toHaveBeenCalledWith(21));
    expect(generatePayroll).not.toHaveBeenCalled();
  });

  it('si está al día usa la que hay; si cambió un sueldo, avisa', async () => {
    datos.planillas = [actual()];
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Generar planilla IGSS' }));
    await waitFor(() => expect(payrollIgssReport).toHaveBeenCalledWith(21));
    cleanup();
    datos.empleados = [{ ...ANA, salary: 9000 }];
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Generar planilla IGSS' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Hubo cambios desde que se generó');
  });
});
