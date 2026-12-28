import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '../i18n/index.js';
import i18n from 'i18next';

vi.mock('../api/wave3.js', () => ({
  listBudgets: vi.fn(), createBudget: vi.fn(), addBudgetLine: vi.fn(), updateBudgetLine: vi.fn(), deleteBudgetLine: vi.fn(), activateBudget: vi.fn(),
}));
vi.mock('../api/accounting.js', () => ({ listAccounts: vi.fn(), listPeriods: vi.fn() }));
vi.mock('../api/auth.js', () => ({ sessionUser: vi.fn() }));
vi.mock('../api/exports.js', () => ({ crearPdf: vi.fn(async () => new Blob(['%PDF'])) }));
vi.mock('../lib/saleTicket.js', () => ({ descargarBlob: vi.fn() }));
import { activateBudget, createBudget, listBudgets, addBudgetLine, updateBudgetLine, deleteBudgetLine } from '../api/wave3.js';
import { listAccounts } from '../api/accounting.js';
import { sessionUser } from '../api/auth.js';
import { crearPdf } from '../api/exports.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import Presupuestos from './Presupuestos.jsx';

const ANIO = new Date().getFullYear();
const CUENTAS = [
  { id: 1, code: '110101', name: 'Caja', normalBalance: 'debit', allowsEntries: true },
  { id: 2, code: '410101', name: 'Ingresos por ventas', normalBalance: 'credit', allowsEntries: true },
  { id: 3, code: '51', name: 'Costo de ventas', normalBalance: 'debit', allowsEntries: false },
  { id: 4, code: '510101', name: 'Renta', normalBalance: 'debit', allowsEntries: true },
];
// Como responde el ERP: una fila por mes. Los ids van de `id` a `id + 11`.
const linea = (id, accountCode, name, montos, reales = [], department = 'Gastos Administrativos') =>
  Array.from({ length: 12 }, (_, i) => ({ id: id + i, accountCode, name, department, isIncome: false, costCenterId: null,
    periodMonth: i + 1, budgetedAmount: Array.isArray(montos) ? montos[i] : montos, actualAmount: reales[i] ?? 0 }));
const presupuesto = (lineas, status = 'active') => [{ id: 9, year: ANIO, status, totalBudget: 1500, executionPct: 60, lines: lineas.flat() }];

const pushToast = vi.fn();
async function abrir(departamento = 'Gastos Administrativos') {
  render(<ConfirmProvider><Presupuestos pushToast={pushToast} /></ConfirmProvider>);
  await screen.findByText(departamento);
  await waitFor(() => expect(listAccounts).toHaveBeenCalled());
}
const abrirPanel = async (departamento) => { await abrir(departamento); fireEvent.click(screen.getByText(departamento ?? 'Gastos Administrativos')); };
const fila = (nombre) => screen.getByText(nombre).closest('tr');
const campo = (name) => screen.getByRole('combobox', { name });
const elegir = async (name, opcion) => {
  fireEvent.focus(campo(name));
  fireEvent.mouseDown(await screen.findByRole('option', { name: opcion }));
};
const pulsar = (name, dentro = screen) => fireEvent.click(dentro.getByRole('button', { name }));

describe('Presupuestos', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('es');
    sessionUser.mockReturnValue({ perms: ['*'] });
    listAccounts.mockResolvedValue(CUENTAS);
    listBudgets.mockResolvedValue(presupuesto([
      linea(100, '510101', 'Renta', 1000, Array(12).fill(900)), linea(200, '6-030', 'Papelería', 500),
      linea(300, null, 'Viáticos', 0), linea(400, null, 'Capacitación', 0),
    ]));
    for (const f of [addBudgetLine, updateBudgetLine, deleteBudgetLine]) f.mockResolvedValue({});
  });

  it('muestra el real de cada línea y avisa cuál no tiene cuenta del plan', async () => {
    const consola = vi.spyOn(console, 'error');
    await abrirPanel();
    const acumulado = 900 * (new Date().getMonth() + 1);
    expect(within(fila('Renta')).getByText(`Q ${acumulado.toLocaleString('es-GT')}`)).toBeTruthy();
    expect(within(fila('Renta')).queryByText(/Sin cuenta del plan/)).toBeNull();
    for (const nombre of ['Papelería', 'Viáticos', 'Capacitación']) {
      expect(within(fila(nombre)).getByText('Sin cuenta del plan: su real queda en 0')).toBeTruthy();
    }
    // Varias líneas sin cuenta: cada fila con su propia llave.
    expect(consola.mock.calls.filter(([m]) => /same key/.test(String(m)))).toEqual([]);
    consola.mockRestore();
  });

  it('exporta la pestaña abierta, con los meses que aún no llegan vacíos y no en cero', async () => {
    const exportar = async () => {
      crearPdf.mockClear();
      pulsar('Exportar');
      fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }));
      await waitFor(() => expect(crearPdf).toHaveBeenCalled());
      const pedido = crearPdf.mock.calls[0][0];
      for (const b of pedido.blocks) for (const f of [...b.rows, b.totals ?? b.columns]) expect(f).toHaveLength(b.columns.length);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar' })).toBeEnabled());
      return pedido;
    };
    const mes = new Date().getMonth();
    const q = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2 });
    await abrir();
    let p = await exportar();
    expect(p.filters).toEqual([{ label: 'Año fiscal', value: expect.stringMatching(/^\d{4}$/) }, { label: 'Vista', value: 'Resumen ejecutivo' }]);
    expect(p.blocks[0].rows[0].slice(1, 3)).toEqual([`Q ${q(1500 * (mes + 1))}`, `Q ${q(900 * (mes + 1))}`]);
    expect(p.blocks[0].totals[0]).toBe('Utilidad operativa');

    fireEvent.click(screen.getByText('Detalle por departamento'));
    pulsar('Real');
    p = await exportar();
    expect(p.blocks[0].title).toBe('Gastos Administrativos — Real ejecutado');
    const renta = p.blocks[0].rows.find((f) => f[1] === 'Renta');
    expect(renta).toEqual(['510101', 'Renta', ...Array.from({ length: 12 }, (_, m) => (m > mes ? '' : '900.00')), q(900 * (mes + 1))]);
    expect(p.blocks[0].totals.at(-1)).toBe(q(900 * (mes + 1)));

    for (const [pestana, filas] of [['Comparativo mensual', 12], ['Períodos', 1]]) {
      fireEvent.click(screen.getByText(pestana));
      p = await exportar();
      expect(p.blocks[0].rows, pestana).toHaveLength(filas);
    }
  });

  it('la línea nueva elige su cuenta del plan y toma su nombre', async () => {
    await abrir();
    pulsar('Nueva línea');
    await elegir('Cuenta contable', '410101 · Ingresos por ventas');
    // Al pasar a un gasto, la cuenta de ingresos ya no aplica.
    await elegir('Departamento', 'Gastos de Operación');
    expect(campo('Cuenta contable').value).toBe('');
    fireEvent.focus(campo('Cuenta contable'));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual(['51 · Costo de ventas (con sus subcuentas)', '510101 · Renta']);
    fireEvent.mouseDown(screen.getByRole('option', { name: '510101 · Renta' }));
    fireEvent.change(screen.getByLabelText(/Monto mensual/), { target: { value: '750' } });
    pulsar('Guardar');
    await waitFor(() => expect(addBudgetLine).toHaveBeenCalledWith(9, { accountCode: '510101', name: 'Renta',
      department: 'Gastos de Operación', isIncome: false, periodMonth: null, budgetedAmount: 750 }));
  });

  it('a una línea sin cuenta se le elige una y el panel muestra su real', async () => {
    await abrirPanel();
    pulsar('Editar', within(fila('Capacitación')));
    expect(screen.getByText('Editar línea presupuestaria')).toBeTruthy();
    expect(screen.getByLabelText('Nombre').value).toBe('Capacitación');
    expect(screen.getByLabelText(/Monto mensual/).value).toBe('0');
    await elegir('Cuenta contable', '51 · Costo de ventas (con sus subcuentas)');
    // El nombre escrito a mano se queda.
    expect(screen.getByLabelText('Nombre').value).toBe('Capacitación');
    fireEvent.change(screen.getByLabelText(/Monto mensual/), { target: { value: '200' } });

    listBudgets.mockResolvedValue(presupuesto([linea(400, '51', 'Capacitación', 200, Array(12).fill(70))]));
    pulsar('Guardar');
    await waitFor(() => expect(updateBudgetLine).toHaveBeenCalledWith(9, 400, { accountCode: '51', name: 'Capacitación',
      department: 'Gastos Administrativos', isIncome: false, budgetedAmount: 200 }));
    await waitFor(() => expect(within(fila('Capacitación')).queryByText(/Sin cuenta del plan/)).toBeNull());
    expect(within(fila('Capacitación')).getByText(`Q ${(70 * (new Date().getMonth() + 1)).toLocaleString('es-GT')}`)).toBeTruthy();
    expect(pushToast).toHaveBeenCalledWith('Línea actualizada', 'success');
  });

  it('corregir solo el nombre respeta el código viejo y los montos de cada mes', async () => {
    listBudgets.mockResolvedValue(presupuesto([linea(200, '6-030', 'Papelería', [10, 20, ...Array(10).fill(30)])]));
    await abrirPanel();
    pulsar('Editar', within(fila('Papelería')));
    expect(campo('Cuenta contable').value).toBe('6-030 · no está en el plan');
    expect(screen.getByLabelText(/Monto mensual/).value).toBe('');
    expect(screen.getByText('Déjalo vacío para conservar el monto de cada mes.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Papelería y útiles' } });
    pulsar('Guardar');
    await waitFor(() => expect(updateBudgetLine).toHaveBeenCalledWith(9, 200, { accountCode: '6-030', name: 'Papelería y útiles',
      department: 'Gastos Administrativos', isIncome: false, budgetedAmount: null }));
  });

  it('un departamento que no es de la lista se conserva al editar', async () => {
    listBudgets.mockResolvedValue(presupuesto([linea(500, '510101', 'Fletes', 80, [], 'Logística')]));
    await abrirPanel('Logística');
    pulsar('Editar', within(fila('Fletes')));
    expect(campo('Departamento').value).toBe('Logística');
    pulsar('Guardar');
    await waitFor(() => expect(updateBudgetLine).toHaveBeenCalledWith(9, 500, { accountCode: '510101', name: 'Fletes',
      department: 'Logística', isIncome: false, budgetedAmount: 80 }));
  });

  it('eliminar pide confirmación y quita la línea completa', async () => {
    await abrirPanel();
    pulsar('Eliminar', within(fila('Papelería')));
    const pregunta = await screen.findByRole('alertdialog');
    expect(within(pregunta).getByText(`Se elimina «Papelería» de los 12 meses de ${ANIO}. No se puede deshacer.`)).toBeTruthy();
    pulsar('Cancelar', within(pregunta));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(deleteBudgetLine).not.toHaveBeenCalled();

    pulsar('Eliminar', within(fila('Papelería')));
    pulsar('Eliminar', within(await screen.findByRole('alertdialog')));
    await waitFor(() => expect(deleteBudgetLine).toHaveBeenCalledWith(9, 200));
  });

  it('si el ERP rechaza el cambio lo dice y deja abierto el diálogo', async () => {
    updateBudgetLine.mockRejectedValue(new Error('La cuenta 510101 ya tiene una línea en el presupuesto'));
    await abrirPanel();
    pulsar('Editar', within(fila('Papelería')));
    pulsar('Guardar');
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith(
      'No se pudo guardar la línea: La cuenta 510101 ya tiene una línea en el presupuesto', 'danger'));
    expect(screen.getByText('Editar línea presupuestaria')).toBeTruthy();
  });

  it('un presupuesto cerrado lo dice y no ofrece cambiarlo', async () => {
    listBudgets.mockResolvedValue(presupuesto([linea(100, '510101', 'Renta', 1000)], 'closed'));
    await abrirPanel();
    expect(within(fila('Renta')).queryAllByRole('button')).toEqual([]);
    expect(screen.getByRole('button', { name: 'Nueva línea' }).disabled).toBe(true);
    expect(screen.getByText('Cerrado')).toBeTruthy();
  });

  it('«Ver detalle» abre el año elegido, con sus propios meses', async () => {
    const [este] = presupuesto([linea(100, '510101', 'Renta', 1000, Array(12).fill(900))]);
    const [pasado] = presupuesto([linea(700, '510101', 'Alquiler viejo', 100, Array(12).fill(90))], 'closed');
    const [proximo] = presupuesto([linea(800, '510101', 'Alquiler nuevo', 100)], 'draft');
    listBudgets.mockResolvedValue([{ ...proximo, id: 11, year: ANIO + 1 }, este, { ...pasado, id: 8, year: ANIO - 1 }]);
    await abrir();
    fireEvent.click(screen.getByText('Períodos'));
    const anio = (a) => screen.getByText(String(a), { selector: 'td' }).closest('tr');
    expect([ANIO + 1, ANIO, ANIO - 1].map((a) => within(anio(a)).getAllByRole('cell')[1].textContent)).toEqual(['Borrador', 'Vigente', 'Cerrado']);

    pulsar('Ver detalle', within(anio(ANIO - 1)));
    expect(await screen.findByText('Alquiler viejo')).toBeTruthy();
    expect(document.querySelector('.page-title')).toHaveTextContent(`Presupuestos ${ANIO - 1} Cerrado`);
    expect(screen.getByRole('button', { name: 'Nueva línea' })).toBeDisabled();
    // Un año que ya pasó tiene su real completo, sin mes en curso.
    fireEvent.click(screen.getByText('Resumen ejecutivo'));
    expect(screen.getByText('Gastos Administrativos').closest('tr')).toHaveTextContent('Q 1,080');
    expect(document.body.textContent).not.toContain('▲');

    fireEvent.click(screen.getByText('Períodos'));
    pulsar('Ver detalle', within(anio(ANIO + 1)));
    expect(await screen.findByText('Alquiler nuevo')).toBeTruthy();
    expect(screen.getByText('Año fiscal ene–dic · Todavía no empieza')).toBeTruthy();
  });

  it('un borrador se pone en vigor', async () => {
    const lineas = [linea(100, '510101', 'Renta', 1000)];
    listBudgets.mockResolvedValue(presupuesto(lineas, 'draft'));
    await abrir();
    expect(document.querySelector('.page-title')).toHaveTextContent('Borrador');
    activateBudget.mockResolvedValue({});
    listBudgets.mockResolvedValue(presupuesto(lineas));
    pulsar('Poner en vigor');
    await waitFor(() => expect(activateBudget).toHaveBeenCalledWith(9));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Poner en vigor' })).toBeNull());
    expect(pushToast).toHaveBeenCalledWith(`El presupuesto ${ANIO} ya está vigente`, 'success');
  });

  it('la primera línea crea el presupuesto del año ya vigente', async () => {
    listBudgets.mockResolvedValue([]);
    createBudget.mockResolvedValue({ id: 30 });
    render(<ConfirmProvider><Presupuestos pushToast={pushToast} /></ConfirmProvider>);
    await waitFor(() => expect(listAccounts).toHaveBeenCalled());
    pulsar('Nueva línea');
    await elegir('Cuenta contable', '410101 · Ingresos por ventas');
    fireEvent.change(screen.getByLabelText(/Monto mensual/), { target: { value: '750' } });
    pulsar('Guardar');
    await waitFor(() => expect(addBudgetLine).toHaveBeenCalledWith(30, expect.objectContaining({ accountCode: '410101' })));
    expect(createBudget).toHaveBeenCalledWith(expect.objectContaining({ year: ANIO, status: 'active' }));
  });

  it('cada botón pide su propio permiso', async () => {
    sessionUser.mockReturnValue({ perms: ['presupuestos|ver', 'presupuestos|editar'] });
    await abrirPanel();
    expect(within(fila('Renta')).getAllByRole('button').map((b) => b.title)).toEqual(['Editar']);
  });
});
