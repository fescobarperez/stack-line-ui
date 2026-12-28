// Cada pantalla con «Exportar»: qué manda al PDF (y por lo tanto al Excel, que
// sale de las mismas tablas). Se pulsa el botón de verdad, con datos de prueba.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../i18n/index.js';

const D = vi.hoisted(() => {
  const lista = (...items) => ({ items, loading: false, error: null, reload: () => {} });
  return {
    lista,
    cargando: false,
    tendencia: [],
    dashboard: {
      salesTrend: [{ d: '2026-12-23', total: 100, tickets: 1 }, { d: '2026-12-24', total: 50.5, tickets: 2 }],
      salesByCat: [{ cat: null, total: 100, pct: 66 }, { cat: 'Pisos', total: 50.5, pct: 34 }], topProducts: [{ sku: 'P-1', name: 'Tabla', qty: 3, total: 150.5, trend: '' }],
      branchSales: [{ id: 1, name: 'Central', sales: 150.5 }], paymentSales: [{ method: 'credito', total: 100, pct: 66 }, { method: 'efectivo', total: 50.5, pct: 34 }], lowStock: [{ sku: 'P-2', name: 'Clavo', stock: 1, min: 5 }],
      recentTickets: [{ id: 'FAC-1', date: '2026-12-24T16:00:00Z', branch: 'Central', pay: 'efectivo', total: 50.5, fel: { felState: 'certified' } }],
    },
    periodos: [{ id: 7, name: 'Diciembre 2026', startDate: '2026-12-01', endDate: '2026-12-31' }],
    balance: { data: { balanced: true, rows: [
      { accountId: 1, code: '110101', name: 'Caja', openingDebit: 10, openingCredit: 0, periodDebit: 5, periodCredit: 0, closingDebit: 15, closingCredit: 0 },
      { accountId: 2, code: '110102', name: 'Bancos', openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0 },
    ], totals: { openingDebit: 10, openingCredit: 10, periodDebit: 5, periodCredit: 5, closingDebit: 15, closingCredit: 15 } }, loading: false, source: 'api' },
    mayor: { data: { code: '110101', name: 'Caja', openingBalance: 10, closingBalance: -2.5, movements: [{ date: '2026-12-02', reference: 'FAC-1', description: 'Venta', debit: 0, credit: 12.5, balance: -2.5 }] } },
    usuarios: lista(
      { id: 1, name: 'Ana', email: 'ana@x.gt', phone: '55551111', role: 'Cajero', branch: 'Central', status: 'active', last: '24/12/26', online: false, branchIds: [] },
      { id: 2, name: 'Beto', email: '', phone: '', role: 'Gerente', branch: '', status: 'inactive', last: 'Nunca', online: false, branchIds: [] },
    ),
    promos: lista(
      { id: 'PR-1', name: 'Dos por uno', type: 'nxm', status: 'active', category: 'Pisos', product: '', clientType: 'Todos', branches: 'Todas', minCompra: 100, horaInicio: '', horaFin: '', dateStart: '2026-12-01', dateEnd: '2026-12-31', uses: 4, savings: 40, dias: [], usesByDay: [] },
      { id: 'PR-2', name: 'Vieja', type: 'pct_desc', status: 'expired', category: '', product: '', clientType: 'Mayorista', branches: 'Todas', minCompra: 0, horaInicio: '', horaFin: '', dateStart: '2026-01-01', dateEnd: '2026-01-31', uses: 0, savings: 0, dias: [], usesByDay: [] },
    ),
    bancos: lista({ id: 1, bankName: 'Industrial', alias: 'Dólares', accountNumber: '001', currency: 'USD', balance: 60, status: 'active' }),
    activos: lista({ id: 5, assetCode: 'AF-5', name: 'Camión', category: 'vehiculos', purchaseCost: 60000, acquiredDate: '2020-01-01', status: 'active', depreciationRate: 0.2, accumulatedDepreciation: 12000 }),
    empleados: lista({ backendId: 1, id: 'EMP-1', name: 'Ana <López>', dept: 'Ventas', pos: 'Vendedor', salary: 5000, status: 'active', dpi: '123' }),
    vacia: lista(),
  };
});
vi.mock('../api/client.js', () => ({ api: { get: vi.fn(async () => []), post: vi.fn(async () => new Blob(['%PDF'])), put: vi.fn(), del: vi.fn() }, currentCompanyId: () => '1' }));
vi.mock('../lib/saleTicket.js', async (original) => ({ ...(await original()), descargarBlob: vi.fn() }));
vi.mock('../hooks/useDashboard.js', () => ({ useDashboard: () => ({ data: D.dashboard, loading: D.cargando }) }));
vi.mock('../hooks/useAccounting.js', () => ({ usePeriods: () => D.periodos, useLedgerTrialBalance: () => ({ ...D.balance, loading: D.cargando }), useAccountLedger: () => D.mayor, useAccounts: () => D.vacia }));
vi.mock('../hooks/useMasters.js', () => ({ useUsers: () => D.usuarios, useRoles: () => D.vacia, useBranches: () => D.vacia, useSuppliers: () => D.vacia }));
vi.mock('../hooks/useCatalog.js', () => ({ useCategories: () => [] }));
vi.mock('../hooks/useMarketing.js', () => ({ usePromotions: () => D.promos }));
vi.mock('../hooks/useOperations.js', () => ({ useAuthLevels: () => D.vacia, useBankAccounts: () => D.bancos, useAssets: () => D.activos, usePurchaseOrders: () => D.vacia, useTaxRate: () => 12 }));
vi.mock('../hooks/usePayroll.js', () => ({ useEmployees: () => D.empleados, usePayrollPeriods: () => D.vacia }));
vi.mock('../hooks/useReports.js', () => ({ useReports: vi.fn(() => ({ source: 'api', loading: D.cargando, data: { totalSales: 112, totalTickets: 1, avgTicket: 112, byBranch: [], byPayment: [], topProducts: [], trend: D.tendencia,
  byCategory: [{ cat: undefined, sales: 62, cost: null, profit: null, marginPct: null }, { cat: 'Hogar', sales: 40, cost: 30, profit: 10, marginPct: 25 },
    { cat: undefined, sales: 10, cost: 4, profit: 6, marginPct: 60 }],
  salesDetail: [], salesBook: [{ d: '2026-12-24', tickets: 1, taxable: 100, iva: 12, total: 112 }] } })) }));
vi.mock('../api/wave3.js', () => ({ assetDepreciation: vi.fn(async (period) => ({ period, pending: 1000, registered: 0, problem: null, earlierPending: [],
  assets: [{ assetId: 5, assetCode: 'AF-5', name: 'Camión', category: 'vehiculos', amount: 1000, registered: false }],
  entry: [{ accountCode: '520104', accountName: 'Depreciaciones', description: 'Dep', debit: 1000, credit: 0 }, { accountCode: '120201', accountName: 'Acumulada', description: 'Dep', debit: 0, credit: 1000 }] })), bankMovements: vi.fn(async () => [
  { id: 1, bankAccountId: 1, movementDate: '2026-12-20', description: 'Cobro', reference: 'REC-1', movementType: 'deposito', amount: 65.5, runningBalance: 65.5 },
  { id: 2, bankAccountId: 1, movementDate: '2026-12-21', description: 'Pago', reference: 'CHQ-7', movementType: 'retiro', amount: -5.5, runningBalance: 60 }]) }));

import { api } from '../api/client.js';
import { useReports } from '../hooks/useReports.js';
import { fechaISO } from '../lib/fechas.js';
import { ConfirmProvider } from '../components/ConfirmDialog.jsx';
import { descargarBlob } from '../lib/saleTicket.js';
import Banks from './Banks.jsx';
import Dashboard from './Dashboard.jsx';
import FixedAssets from './FixedAssets.jsx';
import Ledger from './Ledger.jsx';
import Payroll from './Payroll.jsx';
import Promotions from './Promotions.jsx';
import Reports from './Reports.jsx';
import Users from './Users.jsx';

const pushToast = vi.fn();
const pestana = (texto) => fireEvent.click(screen.getAllByText(texto).map((e) => e.closest('.tab')).find(Boolean));

/** Exporta a PDF y devuelve lo que recibió el ERP, revisando que ninguna tabla esté coja. */
async function exportarPdf(cual = 0) {
  fireEvent.click(screen.getAllByRole('button', { name: 'Exportar' })[cual]);
  fireEvent.click(screen.getByRole('menuitem', { name: 'PDF (.pdf)' }));
  await waitFor(() => expect(pushToast).toHaveBeenCalled());
  expect(pushToast.mock.calls.at(-1)[1]).toBe('success');
  const [url, pedido] = api.post.mock.calls.at(-1);
  expect(url).toBe('/api/exports/pdf');
  for (const b of pedido.blocks) {
    for (const f of [...b.rows, ...(b.totals ? [b.totals] : [])]) {
      expect(f, b.title).toHaveLength(b.columns.length);
      expect(f.join('|')).not.toMatch(/undefined|NaN|\[object/);
    }
    expect(b.columns.every((c) => c.title), b.title).toBe(true);
  }
  return { ...pedido, archivo: descargarBlob.mock.calls.at(-1)[1] };
}
/** Los filtros del encabezado como se leen: «Rol: Todos». */
const filtros = (p) => p.filters.map((f) => `${f.label}: ${f.value}`);
const tabla = (p, titulo) => p.blocks.find((b) => b.title === titulo);

describe('lo que exporta cada pantalla', () => {
  beforeEach(() => { vi.clearAllMocks(); sessionStorage.clear(); });
  afterEach(() => { D.cargando = false; D.tendencia = []; vi.useRealTimers(); });

  it('Dashboard: todas las tarjetas del rango', async () => {
    render(<Dashboard pushToast={pushToast} />);
    const p = await exportarPdf();
    expect(p.title).toBe('Resumen operativo');
    expect(filtros(p)).toEqual([expect.stringMatching(/^Período: Últimos 14 días \(\d\d\/\d\d\/\d{4} – \d\d\/\d\d\/\d{4}\)$/)]);
    expect(p.blocks).toHaveLength(8);
    expect(tabla(p, 'Tendencia de ventas').totals).toEqual(['Total', '150.50', '3']);
    // Lo vendido sin producto del catálogo también sale, con nombre, y las categorías suman lo mismo que las ventas.
    expect(tabla(p, 'Ventas por categoría').rows).toEqual([['Sin categoría', '100.00', '66'], ['Pisos', '50.50', '34']]);
    expect(tabla(p, 'Ventas por categoría').totals[1]).toBe(tabla(p, 'Tendencia de ventas').totals[1]);
    // Los métodos de pago suman lo mismo que las ventas del rango, no solo los últimos tickets.
    expect(tabla(p, 'Métodos de pago').rows).toEqual([['Crédito', '100.00', '66'], ['Efectivo', '50.50', '34']]);
    expect(tabla(p, 'Métodos de pago').totals[1]).toBe(tabla(p, 'Tendencia de ventas').totals[1]);
    expect(p.blocks.at(-1).rows[0].slice(0, 5)).toEqual(['FAC-1', expect.stringContaining('2026-12-24'), 'Central', 'Efectivo', '50.50']);
  });

  it('Mayor: el balance con sus totales, y la cuenta con saldo inicial y final', async () => {
    render(<Ledger pushToast={pushToast} />);
    let p = await exportarPdf();
    expect(filtros(p)).toEqual(['Período: Diciembre 2026 (01/12/2026 – 31/12/2026)', 'Cuentas: Con saldo o movimiento']);
    // «Bancos» no tuvo movimiento: la pantalla la esconde y el documento también.
    expect(p.blocks[0].rows).toEqual([['110101', 'Caja', 'Q 10.00', '', 'Q 5.00', '', 'Q 15.00', '']]);
    expect(p.blocks[0].totals.slice(1)).toEqual(['TOTALES', 'Q 10.00', 'Q 10.00', 'Q 5.00', 'Q 5.00', 'Q 15.00', 'Q 15.00']);

    pestana('Mayor General');
    p = await exportarPdf();
    expect(p.blocks[0].title).toBe('110101 — Caja');
    expect(filtros(p)[1]).toBe('Cuenta: 110101 — Caja');
    expect(p.blocks[0].rows).toEqual([
      ['', '', 'Saldo inicial', '', '', 'Q 10.00', 'Db'], ['2026-12-02', 'FAC-1', 'Venta', '', 'Q 12.50', 'Q 2.50', 'Cr']]);
    expect(p.blocks[0].totals.slice(2)).toEqual(['Saldo final', 'Q 0.00', 'Q 12.50', 'Q 2.50', 'Cr']);
  });

  it('Usuarios: los que dejan los filtros, sin inventar correos', async () => {
    render(<Users pushToast={pushToast} />, { wrapper: ConfirmProvider });
    let p = await exportarPdf();
    expect(p.blocks[0].rows).toEqual([['Ana', 'ana@x.gt', '55551111', 'Cajero', 'Central', '24/12/26', 'Activo'], ['Beto', '', '', 'Gerente', '', 'Nunca', 'Inactivo']]);
    expect(filtros(p)).toEqual(['Rol: Todos', 'Sucursal: Todas', 'Estado: Todos']);
    fireEvent.change(screen.getByPlaceholderText('Buscar usuario o rol…'), { target: { value: 'ana' } });
    p = await exportarPdf();
    expect(p.blocks[0].rows).toHaveLength(1);
    expect(filtros(p).at(-1)).toBe('Búsqueda: «ana»');
  });

  it('Promociones: la pestaña abierta, y la efectividad con sus dos tablas', async () => {
    render(<Promotions pushToast={pushToast} />);
    let p = await exportarPdf();
    expect(p.blocks[0].rows).toEqual([['PR-1', 'Dos por uno', 'NxM (2x1, 3x2…)', 'Pisos', 'Todos los clientes · Todas · Min. Q 100.00', '2026-12-01', '2026-12-31', '4', 'Q 40.00', 'Activa']]);
    pestana(/^Historial/);
    p = await exportarPdf();
    expect(p.blocks[0].rows.map((f) => f[0])).toEqual(['PR-2']);
    expect(filtros(p)).toEqual(['Vista: Historial']);
    pestana('Efectividad');
    p = await exportarPdf();
    expect(p.blocks.map((b) => b.rows.length)).toEqual([1, 1]);
    expect(p.blocks[0].rows[0].slice(3)).toEqual(['4', 'Q 40.00', 'Q 10.00']);
  });

  it('Bancos: los movimientos, con la moneda de su cuenta', async () => {
    render(<Banks pushToast={pushToast} />);
    pestana(/^Movimientos/);
    await screen.findByText('Cobro');
    const p = await exportarPdf();
    expect(p.blocks[0].rows).toEqual([['2026-12-21', 'Dólares', 'Pago', 'CHQ-7', 'Retiro', 'USD', '-5.50', '60.00'], ['2026-12-20', 'Dólares', 'Cobro', 'REC-1', 'Depósito', 'USD', '65.50', '65.50']]);
  });

  it('Activos fijos: la depreciación con sus totales', async () => {
    render(<FixedAssets pushToast={pushToast} />, { wrapper: ConfirmProvider });
    pestana('Depreciación del período');
    await screen.findByText('520104 · Depreciaciones');
    const p = await exportarPdf();
    expect(p.blocks[0].rows).toEqual([['AF-5', 'Camión', 'Vehículos', 'Q 60,000.00', '20', 'Q 1,000.00', 'Q 12,000.00', 'Q 48,000.00', 'Por registrar']]);
    expect(p.blocks[0].totals.slice(5, 8)).toEqual(['Q 1,000.00', 'Q 12,000.00', 'Q 48,000.00']);
    expect(p.blocks[1].rows).toEqual([['520104 · Depreciaciones', 'Dep', 'Q 1,000.00', 'Q 0.00'], ['120201 · Acumulada', 'Dep', 'Q 0.00', 'Q 1,000.00']]);
    expect(filtros(p)).toEqual([expect.stringMatching(/^Período: [A-Z][a-z]+ \d{4} \(01\/\d\d\/\d{4} – \d\d\/\d\d\/\d{4}\)$/)]);
    expect(p.archivo).toMatch(/^depreciacion-\d{4}-\d{2}\.pdf$/);
  });

  it('Planilla: el detalle con totales, y el recibo con su línea para firmar', async () => {
    sessionStorage.setItem('maya_session', JSON.stringify({ company: { name: 'Madera Viva' } }));
    render(<Payroll pushToast={pushToast} />, { wrapper: ConfirmProvider });
    let p = await exportarPdf();
    expect(p.blocks[0].rows[0].slice(0, 7)).toEqual(['EMP-1', 'Ana <López>', 'Vendedor', 'Ventas', '5,000.00', '250.00', '241.50']);
    expect(p.blocks[0].totals.slice(4, 7)).toEqual(['5,000.00', '250.00', '241.50']);
    expect(p.signature).toBeNull();
    expect(filtros(p)).toEqual([expect.stringMatching(/^Período: [A-Z][a-z]+ \d{4} \(01\//)]);

    fireEvent.click(screen.getByRole('button', { name: 'Ver' }));
    expect(await screen.findByText('Madera Viva')).toBeInTheDocument();
    p = await exportarPdf(1);
    expect(p.signature).toBe('Firma del empleado');
    expect(p.blocks[1].totals).toEqual(['Total', 'Q 5,250.00', expect.stringMatching(/^Q /)]);
    expect(p.blocks[2].totals[0]).toBe('Líquido a pagar');
    expect(p.archivo).toMatch(/^recibo-EMP-1-PL-/);

    // «Imprimir» saca las mismas tablas, con el nombre escapado.
    const hoja = { document: { write: vi.fn(), close: vi.fn() } };
    vi.spyOn(window, 'open').mockReturnValue(hoja);
    fireEvent.click(screen.getAllByRole('button', { name: 'Imprimir' }).at(-1));
    await waitFor(() => expect(hoja.document.write).toHaveBeenCalled());
    const html = hoja.document.write.mock.calls[0][0];
    expect(html).toContain('<span>Empleado</span>Ana &lt;López&gt;');
    expect(html).toContain('alt="Stackline"');
    expect(html).toContain('<div class="firma">Firma del empleado</div>');
    expect(html).toContain('Ana &lt;López&gt;');
    expect(html).not.toContain('<López>');
    expect(html).toContain('Líquido a pagar');
    expect(html).toContain('Madera Viva');
  });

  it('Reportería: los totales van aparte y el rango solo donde se aplica', async () => {
    render(<Reports pushToast={pushToast} />);
    pestana('Reportes fiscales (SAT)');
    let p = await exportarPdf(1);   // el de la tarjeta, que antes decía «Excel SAT»
    expect(p.title).toBe('Reportes fiscales (SAT)');
    expect(filtros(p)).toEqual([expect.stringMatching(/^Período: Últimos 30 días \(/)]);
    expect(p.blocks[0].rows).toEqual([['2026-12-24', '1', '100.00', '12.00', '112.00']]);
    expect(p.blocks[0].totals).toEqual(['Total', '1', '100.00', '12.00', '112.00']);
    pestana('Reportes de compras');
    p = await exportarPdf();
    expect(filtros(p)).toEqual(['Período: Todas las fechas']);
  });

  it.each([['Dashboard', Dashboard], ['Contabilidad', Ledger], ['Reportería', Reports]])('%s: mientras carga otro filtro no se exportan los datos del anterior', (_, Pantalla) => {
    const boton = () => screen.getByRole('button', { name: 'Exportar' });
    const { rerender } = render(<Pantalla pushToast={pushToast} />);
    expect(boton().disabled).toBe(false);
    D.cargando = true;
    rerender(<Pantalla pushToast={pushToast} />);
    expect(boton().disabled).toBe(true);
  });

  it('Reportería: el mes y el año en curso empiezan en su día 1, y el encabezado lo dice', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 25, 10) });
    render(<Reports pushToast={pushToast} />);
    expect(useReports).toHaveBeenLastCalledWith(30);
    fireEvent.click(screen.getByRole('button', { name: 'MTD' }));
    expect(useReports).toHaveBeenLastCalledWith(25);
    expect(filtros(await exportarPdf())).toEqual(['Período: Mes en curso (01/12/2026 – 25/12/2026)']);
    fireEvent.click(screen.getByRole('button', { name: 'YTD' }));
    expect(useReports).toHaveBeenLastCalledWith(359);
    expect(filtros(await exportarPdf())).toEqual(['Período: Año en curso (01/01/2026 – 25/12/2026)']);
  });

  it('Reportería: la tendencia del año en curso va por mes, en la gráfica y en el documento', async () => {
    // `cuantos` días desde el 1 de enero, cada uno con una venta de 10.10.
    const dias = (cuantos) => Array.from({ length: cuantos }, (_, i) => ({ d: fechaISO(new Date(2026, 0, 1 + i)), total: 10.1, tickets: 1 }));
    const textos = (lado) => [...document.querySelectorAll(`svg text[text-anchor="${lado}"]`)].map((e) => e.textContent);
    const rotulos = () => textos('middle');
    const elegir = (rango, cuantos) => { D.tendencia = dias(cuantos); fireEvent.click(screen.getByRole('button', { name: rango })); };
    render(<Reports pushToast={pushToast} />);

    elegir('YTD', 61);
    expect(screen.getByText('Q · mensual')).toBeTruthy();
    expect(rotulos()).toEqual(['Ene', 'Feb', 'Mar']);
    expect(textos('end')).toEqual(['400', '300', '200', '100', '0']);
    let p = tabla(await exportarPdf(), 'Tendencia de ventas');
    expect(p.columns.map((c) => c.title)).toEqual(['Mes', 'Ventas (Q)', 'Tickets']);
    expect(p.rows).toEqual([['Enero', '313.10', '31'], ['Febrero', '282.80', '28'], ['Marzo', '20.20', '2']]);

    // Los demás rangos siguen por día.
    elegir('90d', 90);
    expect(screen.getByText('Q · diario')).toBeTruthy();
    expect(rotulos().at(-1)).toBe('03-31');
    p = tabla(await exportarPdf(), 'Tendencia de ventas');
    expect(p.rows).toHaveLength(90);
    expect(p.rows[0]).toEqual(['2026-01-01', '10.10', '1']);

    // En enero un solo mes no dibuja una tendencia: va por día, y el día 1 queda su punto.
    elegir('YTD', 12);
    expect(rotulos().slice(-2)).toEqual(['01-11', '01-12']);
    expect(tabla(await exportarPdf(), 'Tendencia de ventas').rows).toHaveLength(12);
    elegir('MTD', 1);
    expect(rotulos()).toEqual(['01-01']);
    expect(Number(document.querySelector('svg circle[r="3.5"]').getAttribute('cy'))).toBeGreaterThan(0);
    D.tendencia = [{ d: '2026-01-01', total: 0, tickets: 0 }];
    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
    expect(rotulos()).toEqual(['Sin datos']);
  });

  it('Reportería: lo vendido sin costo registrado cuenta en las ventas, no en la utilidad', async () => {
    render(<Reports pushToast={pushToast} />);
    pestana('Rentabilidad & márgenes');
    expect(screen.getByText('Sin categoría').closest('tr').textContent).toMatch(/62\.00———$/);
    expect(screen.getByText(/^Sin contar .*62\.00 vendidos sin costo registrado$/)).toBeTruthy();
    const p = await exportarPdf();
    const margen = tabla(p, 'Margen por categoría');
    expect(margen.rows).toEqual([['Sin categoría', '62.00', '—', '—', '—'], ['Hogar', '40.00', '30.00', '10.00', '25'],
      ['Productos sin categoría', '10.00', '4.00', '6.00', '60']]);
    expect(margen.totals).toEqual(['Total', '112.00', '34.00', '16.00', '']);
    // El «—» no quita la alineación de los números.
    expect(margen.columns.map((c) => c.right)).toEqual([false, true, true, true, true]);
    expect(tabla(p, 'Resumen').rows).toEqual([['Ingresos brutos (Q)', '112.00'], ['Costo de ventas (Q)', '34.00'], ['Utilidad bruta (Q)', '16.00'],
      ['Ventas sin costo registrado (Q)', '62.00'], ['Categorías', '1']]);
  });
});
