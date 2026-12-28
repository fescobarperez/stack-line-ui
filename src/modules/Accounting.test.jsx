import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Accounting, { AccountModal } from './Accounting.jsx';
import { createAccount, createJournalEntry, enableAccount, getAccountUsage, listAccounts, listJournalEntries, listPeriods, reverseJournalEntry, suspendAccount, updateAccount } from '../api/accounting.js';
import { listCostCenters } from '../api/wave2.js';

vi.mock('../api/accounting.js', () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  enableAccount: vi.fn(async () => ({})),
  suspendAccount: vi.fn(async () => ({})),
  deleteAccount: vi.fn(),
  getAccountUsage: vi.fn(),
  createJournalEntry: vi.fn(),
  reverseJournalEntry: vi.fn(),
  listAccounts: vi.fn(async () => []),
  listJournalEntries: vi.fn(async () => []),
  listPeriods: vi.fn(async () => []),
  listFelDocuments: vi.fn(async () => []),
}));
vi.mock('../api/wave2.js', async (original) => ({ ...(await original()), listCostCenters: vi.fn(async () => []) }));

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

describe('Crear una subcuenta desde su cuenta', () => {
  it('el diálogo ya sabe el nivel, el padre y el código; solo falta el nombre', () => {
    const onSave = abrir({ parent: PLAN[2] });
    expect(screen.getByRole('heading', { name: 'Nueva subcuenta de 1101 · Efectivo y equivalentes' })).toBeInTheDocument();
    // El nivel y el padre están decididos: se leen en el encabezado, no se eligen.
    expect(screen.getByText('Nivel 4 — Subcuenta')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nivel')).toBeNull();
    expect(screen.queryByLabelText('Cuenta padre')).toBeNull();
    expect(screen.getByLabelText('Código *')).toHaveValue('110102');
    expect(screen.getByLabelText('Nombre *')).toHaveFocus();
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Bancos' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      code: '110102', name: 'Bancos', level: '4', parentId: 3, normalBalance: 'debit', allowsEntries: true,
    }));
  });

  it('avisa que una cuenta de detalle sigue recibiendo partidas', () => {
    abrir({ parent: PLAN[3] });
    expect(screen.getByText(/110101 es una cuenta de detalle/)).toBeInTheDocument();
    expect(screen.getByLabelText('Código *')).toHaveValue('11010101');
  });

  it('no manda un código que ya existe', () => {
    const onSave = abrir({ parent: PLAN[2] });
    fireEvent.change(screen.getByLabelText('Código *'), { target: { value: '110101' } });
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Otra caja' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Ya existe la cuenta 110101 · Caja');
  });

  it('cada cuenta tiene su opción, y crear cuelga la nueva de esa cuenta', async () => {
    const ultima = { id: 6, code: '119999999', name: 'Último nivel', level: 9, parentId: 1, normalBalance: 'debit', allowsEntries: true };
    listAccounts.mockResolvedValue([...PLAN, ultima]);
    createAccount.mockResolvedValue({ id: 10 });
    const pushToast = vi.fn();
    render(<Accounting pushToast={pushToast} />);

    const fila = (await screen.findByText('Activo corriente')).closest('tr');
    expect(screen.getAllByRole('button', { name: /Crear subcuenta de/ })).toHaveLength(PLAN.length);
    expect(within(screen.getByText('Último nivel').closest('tr')).queryByRole('button', { name: /Crear subcuenta/ })).toBeNull();

    fireEvent.click(within(fila).getByRole('button', { name: 'Crear subcuenta de 11' }));
    // Abre el de crear, no el de editar la fila.
    expect(screen.getByRole('heading', { name: /Nueva subcuenta de 11 · Activo corriente/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Cuentas por cobrar' } });
    fireEvent.click(screen.getByRole('button', { name: /Crear cuenta/ }));

    await waitFor(() => expect(createAccount).toHaveBeenCalledWith({
      code: '1102', name: 'Cuentas por cobrar', parentId: 2, level: 3, normalBalance: 'debit', allowsEntries: false,
    }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: /Nueva subcuenta/ })).toBeNull());
    expect(pushToast).toHaveBeenCalledWith('Cuenta 1102 creada', 'success');
  });
});

describe('Suspender y habilitar una cuenta', () => {
  const BANCOS = { id: 6, code: '110102', name: 'Bancos', level: 4, parentId: 3, normalBalance: 'debit', allowsEntries: true, active: true };
  const fila = async (nombre) => (await screen.findByText(nombre)).closest('tr');

  it('suspende desde su fila, después de confirmar, y no abre el de editar', async () => {
    listAccounts.mockResolvedValueOnce([...PLAN, BANCOS]).mockResolvedValue([...PLAN, { ...BANCOS, active: false }]);
    getAccountUsage.mockResolvedValue({ canDelete: true, canSuspend: true, items: [] });
    render(<Accounting pushToast={vi.fn()} />);
    fireEvent.click(within(await fila('Bancos')).getByRole('button', { name: 'Suspender 110102' }));
    expect(screen.queryByRole('heading', { name: /Editar cuenta/ })).toBeNull();
    await screen.findByText(/Ya no se podrá usar en partidas nuevas/);
    fireEvent.click(screen.getByRole('button', { name: 'Suspender' }));
    await waitFor(() => expect(suspendAccount).toHaveBeenCalledWith(6));
    expect(await screen.findByText('Suspendida')).toBeInTheDocument();
  });

  it('la suspendida se habilita con un clic y no admite subcuentas', async () => {
    listAccounts.mockResolvedValue([...PLAN, { ...BANCOS, active: false }]);
    const pushToast = vi.fn();
    render(<Accounting pushToast={pushToast} />);
    const f = await fila('Bancos');
    expect(within(f).getByText('Suspendida')).toBeInTheDocument();
    expect(within(f).queryByRole('button', { name: /Crear subcuenta/ })).toBeNull();
    fireEvent.click(within(f).getByRole('button', { name: 'Habilitar 110102' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('Cuenta 110102 habilitada', 'success'));
    expect(enableAccount).toHaveBeenCalledWith(6);
  });

  it('la partida manual solo ofrece cuentas habilitadas', async () => {
    listAccounts.mockResolvedValue([...PLAN, { ...BANCOS, active: false }]);
    listPeriods.mockResolvedValue([]);
    render(<Accounting pushToast={vi.fn()} />);
    await fila('Bancos');
    fireEvent.click(screen.getByText('Partidas contables', { exact: false }));
    fireEvent.click(screen.getByRole('button', { name: /Nueva partida/ }));
    fireEvent.focus(screen.getAllByLabelText('Cuenta')[0]);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['110101 · Caja']);
  });
});

describe('Cambiar una cuenta de detalle a agrupadora', () => {
  const CAJA = { id: 5, code: '110199', name: 'Caja dos', level: 4, parentId: 3, normalBalance: 'debit', allowsEntries: true, active: true };
  const abrirEditar = async () => {
    listAccounts.mockResolvedValue([...PLAN.filter((a) => a.id !== 5), CAJA]);
    render(<Accounting pushToast={vi.fn()} />);
    fireEvent.click(await screen.findByText('Caja dos'));
    return screen.getByRole('switch');
  };

  it('si una plantilla activa la usa, lo dice y el interruptor sigue encendido', async () => {
    getAccountUsage.mockResolvedValue({ canDelete: false, canSuspend: false, items: [
      { kind: 'subaccounts', count: 1, names: ['11019901'], blocking: ['11019901'] },
      { kind: 'movements', count: 4 },
      { kind: 'templates', count: 2, names: ['Venta de contado', 'Vieja'], blocking: ['Venta de contado'] }] });
    const interruptor = await abrirEditar();
    fireEvent.click(interruptor);
    const aviso = await screen.findByRole('alert');
    expect(within(aviso).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Plantillas de partidas: Venta de contado']);
    expect(interruptor).toBeChecked();
  });

  it('si nada la necesita, se puede guardar como agrupadora', async () => {
    getAccountUsage.mockResolvedValue({ canDelete: true, canSuspend: true });
    updateAccount.mockResolvedValue({ ...CAJA, allowsEntries: false });
    const interruptor = await abrirEditar();
    fireEvent.click(interruptor);
    await waitFor(() => expect(getAccountUsage).toHaveBeenCalledWith(5));
    expect(interruptor).not.toBeChecked();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    await waitFor(() => expect(updateAccount).toHaveBeenCalledWith(5, expect.objectContaining({ allowsEntries: false })));
  });
});

// El calendario recibe la fecha escrita dentro de su panel.
const escribirFecha = (boton, texto) => {
  fireEvent.click(boton);
  const campo = screen.getByLabelText('Escribir fecha');
  fireEvent.change(campo, { target: { value: texto } });
  fireEvent.keyDown(campo, { key: 'Enter' });
};

describe('El período de una partida manual', () => {
  const NOV = { id: 12, name: 'Noviembre 2020', startDate: '2020-11-01', endDate: '2020-11-30', status: 'closed' };
  const hoy = new Date();
  const mes = (dia) => `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  const ACTUAL = { id: 13, name: 'Mes en curso', startDate: mes(1), endDate: mes(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate()), status: 'open' };
  const PLAN_VENTA = [...PLAN, { id: 6, code: '410101', name: 'Ventas', level: 4, parentId: 5, normalBalance: 'credit', allowsEntries: true }];

  it('sale de la fecha y con uno cerrado no se puede guardar', async () => {
    listAccounts.mockResolvedValue(PLAN_VENTA);
    listPeriods.mockResolvedValue([ACTUAL, NOV]);
    createJournalEntry.mockResolvedValue({ id: 9 });
    render(<Accounting pushToast={vi.fn()} />);
    fireEvent.click(await screen.findByText('Partidas contables'));
    await screen.findAllByText('Mes en curso');
    fireEvent.click(screen.getByRole('button', { name: /Nueva partida/ }));

    expect(screen.queryByRole('combobox', { name: 'Período' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Mes en curso');
    fireEvent.change(screen.getByPlaceholderText('Concepto de la partida...'), { target: { value: 'Ajuste' } });
    const cuentas = screen.getAllByLabelText('Cuenta');
    [['110101 · Caja', 0], ['410101 · Ventas', 1]].forEach(([nombre, i]) => {
      fireEvent.focus(cuentas[i]);
      fireEvent.mouseDown(screen.getByRole('option', { name: nombre }));
    });
    const montos = screen.getAllByPlaceholderText('0.00');
    fireEvent.change(montos[0], { target: { value: '10' } });
    fireEvent.change(montos[3], { target: { value: '10' } });

    const fecha = screen.getByLabelText('Fecha');
    const guardar = screen.getByRole('button', { name: /Registrar partida/ });
    expect(guardar).toBeEnabled();
    escribirFecha(fecha, '29/11/2020');
    expect(screen.getByRole('status')).toHaveTextContent('Noviembre 2020 está cerrado');
    expect(guardar).toBeDisabled();
    escribirFecha(fecha, '15/10/2020');
    expect(screen.getByRole('status')).toHaveTextContent('La contabilidad está cerrada hasta el 30/11/2020');

    escribirFecha(fecha, mes(1).split('-').reverse().join('/'));
    fireEvent.click(guardar);
    await waitFor(() => expect(createJournalEntry).toHaveBeenCalled());
    expect(createJournalEntry.mock.calls[0][0]).toMatchObject({ entryDate: mes(1), entryType: 'manual' });
    expect(createJournalEntry.mock.calls[0][0]).not.toHaveProperty('periodId');
  });
});

describe('Comprobantes', () => {
  const hoy = new Date();
  const mes = (dia) => `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  const ACTUAL = { id: 13, name: 'Mes en curso', startDate: mes(1), endDate: mes(28), status: 'open' };
  const PLAN_VENTA = [...PLAN, { id: 6, code: '410101', name: 'Ventas', level: 4, parentId: 5, normalBalance: 'credit', allowsEntries: true }];
  const partida = (id, cambios = {}) => ({ id, entryDate: mes(1), periodId: 13, entryType: 'manual', sourceType: null, description: `Partida ${id}`, reference: null,
    status: 'posted', reversesEntryId: null, totalDebit: 10, totalCredit: 10,
    lines: [{ id: id * 10, accountCode: '110101', accountName: 'Caja', debit: 10, credit: 0, description: 'Del turno 4', costCenterId: 2 },
      { id: id * 10 + 1, accountCode: '410101', accountName: 'Ventas', debit: 0, credit: 10, description: null, costCenterId: null }], ...cambios });
  const CENTROS = [{ id: 2, code: 'VTA', name: 'Ventas', costGroup: 'Comercial', centerType: 'profit', budget: 0, active: true, monthSpent: 0 },
    { id: 3, code: 'OLD', name: 'Bodega vieja', costGroup: 'x', centerType: 'cost', budget: 0, active: false, monthSpent: 0 }];

  const abrirPartidas = async (partidas, { centros = [], periodo = {} } = {}) => {
    listAccounts.mockResolvedValue(PLAN_VENTA);
    listPeriods.mockResolvedValue([{ ...ACTUAL, ...periodo }]);
    listJournalEntries.mockResolvedValue(partidas);
    listCostCenters.mockResolvedValue(centros);
    const pushToast = vi.fn();
    render(<Accounting pushToast={pushToast} />);
    fireEvent.click(await screen.findByText('Partidas contables'));
    return pushToast;
  };
  const abrirUna = async (texto) => fireEvent.click((await screen.findByText(texto)).closest('tr'));

  it('revertir se guarda en el ERP, con su motivo, y la pantalla vuelve a leer las partidas', async () => {
    const pushToast = await abrirPartidas([partida(40)]);
    await abrirUna('Partida 40');
    fireEvent.click(screen.getByRole('button', { name: 'Revertir' }));
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo).toHaveTextContent('¿Revertir el comprobante #40?');
    fireEvent.change(within(dialogo).getByLabelText(/Motivo/), { target: { value: ' Monto equivocado ' } });
    reverseJournalEntry.mockResolvedValue({ id: 41 });
    listJournalEntries.mockResolvedValue([partida(41, { description: 'Reversión de Partida 40', reversesEntryId: 40 }), partida(40, { status: 'void' })]);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Revertir' }));

    await waitFor(() => expect(reverseJournalEntry).toHaveBeenCalledWith(40, 'Monto equivocado'));
    expect(await screen.findByText('Reversión de Partida 40')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(pushToast).toHaveBeenCalledWith('Comprobante #40 revertido con el #41', 'success');
  });

  it('si el ERP no la revierte, lo dice y no la da por revertida', async () => {
    const pushToast = await abrirPartidas([partida(42)]);
    await abrirUna('Partida 42');
    fireEvent.click(screen.getByRole('button', { name: 'Revertir' }));
    reverseJournalEntry.mockRejectedValue(new Error('El período está cerrado'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Revertir' }));
    await waitFor(() => expect(pushToast).toHaveBeenCalledWith('No se pudo revertir: El período está cerrado', 'danger'));
    expect(pushToast).not.toHaveBeenCalledWith(expect.anything(), 'success');
  });

  it.each([
    ['una que hizo el sistema', { entryType: 'auto', sourceType: 'sale' }, /anula el documento de donde salió/],
    ['el cierre del año', { entryType: 'closing' }, /al reabrir su período/],
    ['un traslado entre bancos', { sourceType: 'bank_transfer' }, /registra otra en sentido contrario/],
    ['una comisión del banco', { entryType: 'auto', sourceType: 'bank_movement' }, /anota el contrario en Bancos y Cuentas/],
    ['el saldo inicial de un banco', { entryType: 'auto', sourceType: 'bank_opening' }, /una partida manual al revés/],
  ])('%s no se revierte desde aquí, y dice qué hacer', async (_nombre, cambios, texto) => {
    await abrirPartidas([partida(43, cambios)]);
    await abrirUna('Partida 43');
    expect(screen.getByText(texto)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Revertir' })).toBeNull();
  });

  it('el comprobante enseña la nota y el centro de cada línea, y lleva al que lo deshizo', async () => {
    await abrirPartidas([partida(45, { reversesEntryId: 44, description: 'La contraria' }), partida(44, { status: 'void' })], { centros: CENTROS });
    await abrirUna('Partida 44');
    const lineas = () => document.querySelector('.voucher-lines');
    await waitFor(() => expect(lineas()).toHaveTextContent('Centro de costo: Ventas'));
    expect(lineas()).toHaveTextContent('Del turno 4');
    expect(screen.queryByRole('button', { name: 'Revertir' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '#45' }));
    expect(screen.getByText('Comprobante #45')).toBeTruthy();
    expect(screen.getByRole('button', { name: '#44' })).toBeTruthy();
  });

  it('cuenta solo los del período abierto', async () => {
    await abrirPartidas([partida(50), partida(51, { entryType: 'auto' }), partida(52, { periodId: 12, entryDate: '2020-01-05' })]);
    const tarjeta = (await screen.findByText('Comprobantes (período)')).closest('.kpi');
    await waitFor(() => expect(tarjeta).toHaveTextContent('1 automáticas · 1 manuales'));
    expect(tarjeta.querySelector('.kpi-val')).toHaveTextContent(/^2$/);
  });

  it('la partida manual manda la nota y el centro de cada línea; los centros inactivos no se ofrecen', async () => {
    createJournalEntry.mockReset().mockResolvedValue({ id: 60 });
    await abrirPartidas([], { centros: CENTROS });
    fireEvent.click(screen.getByRole('button', { name: /Nueva partida/ }));
    fireEvent.change(screen.getByPlaceholderText('Concepto de la partida...'), { target: { value: 'Renta' } });
    [['110101 · Caja', 0], ['410101 · Ventas', 1]].forEach(([nombre, i]) => {
      fireEvent.focus(screen.getAllByLabelText('Cuenta')[i]);
      fireEvent.mouseDown(screen.getByRole('option', { name: nombre }));
    });
    const montos = screen.getAllByPlaceholderText('0.00');
    fireEvent.change(montos[0], { target: { value: '10' } });
    fireEvent.change(montos[3], { target: { value: '10' } });
    fireEvent.change(screen.getAllByLabelText('Nota')[0], { target: { value: 'Local 2' } });
    fireEvent.focus((await screen.findAllByRole('combobox', { name: 'Centro de costo' }))[0]);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['VTA · Ventas']);
    fireEvent.mouseDown(screen.getByRole('option', { name: 'VTA · Ventas' }));
    fireEvent.click(screen.getByRole('button', { name: /Registrar partida/ }));
    await waitFor(() => expect(createJournalEntry).toHaveBeenCalled());
    expect(createJournalEntry.mock.calls[0][0].lines).toEqual([
      expect.objectContaining({ accountId: 4, debit: 10, description: 'Local 2', costCenterId: 2 }),
      expect.objectContaining({ accountId: 6, credit: 10, description: null, costCenterId: null }),
    ]);
  });
});
