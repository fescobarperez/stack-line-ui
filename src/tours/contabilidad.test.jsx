import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Accounting from '../modules/Accounting.jsx';
import BankReconciliation from '../modules/BankReconciliation.jsx';
import Banks from '../modules/Banks.jsx';
import CostCenters from '../modules/CostCenters.jsx';
import FinancialStatements from '../modules/FinancialStatements.jsx';
import Ledger from '../modules/Ledger.jsx';
import PostingTemplates from '../modules/PostingTemplates.jsx';
import Presupuestos from '../modules/Presupuestos.jsx';
import {
  abrir, anterior, anotado, completo, empezar as empezarEn, escrituras, hasta, lecturas, limpiar, paso, preparar, siguiente, tocar,
} from '../test/recorridos.jsx';

/** Los recorridos de la sección Contabilidad, cada uno sobre su pantalla de verdad. */
const PANTALLAS = {
  accounting: Accounting, postingtemplates: PostingTemplates, costcenters: CostCenters, presupuestos: Presupuestos,
  ledger: Ledger, financials: FinancialStatements, banks: Banks, bankrec: BankReconciliation,
};
const empezar = (id) => empezarEn(id, PANTALLAS[id]);
const pendiente = () => document.querySelector('.tour-ask');
const yaCumplio = () => waitFor(() => expect(pendiente()).toBeNull());
const marca = (id) => document.querySelector(`[data-tour="${id}"]`);
const campo = (id, i = 0) => marca(id).querySelectorAll('input:not([role="combobox"]):not([type="checkbox"])')[i];
const escribir = (id, value, i = 0) => fireEvent.change(campo(id, i), { target: { value } });
/** Elige una opción de la lista número `i` de lo marcado. */
const elegir = async (id, opcion, i = 0) => {
  fireEvent.focus(within(marca(id)).getAllByRole('combobox')[i]);
  const fila = await screen.findByRole('option', { name: opcion });
  fireEvent.mouseDown(fila);
  if (fila.isConnected) fireEvent.click(fila);
};
const enviar = (id) => fireEvent.submit(marca(id).closest('form'));

describe('Recorridos de Contabilidad', () => {
  beforeEach(() => preparar());
  afterEach(limpiar);

  it.each(Object.keys(PANTALLAS))('%s: con solo «Siguiente» se llega al final, sin guardar nada ni mezclar lo de la empresa', async (id) => {
    expect(await completo(id, PANTALLAS[id])).toEqual([]);
  });

  describe('Contabilidad', () => {
    it('se crea una cuenta, se registra una partida con ella y se cierra el mes', async () => {
      await empezar('accounting');
      await hasta('accounting', 'nueva');
      tocar('acc-new');
      await paso('¿Dentro de cuál va?');
      await elegir('acc-parent', '5203 · Gastos financieros');
      await yaCumplio();
      expect(campo('acc-code').value).toBe('520302');
      siguiente();
      await paso('Ponle nombre');
      escribir('acc-code', '520301');   // ya existe
      escribir('acc-name', 'Mora');
      expect(pendiente()).not.toBeNull();
      siguiente();   // corrige el código sin tocar el nombre
      await yaCumplio();
      expect([campo('acc-code').value, campo('acc-name').value]).toEqual(['520302', 'Mora']);
      siguiente();
      await paso('Créala');
      enviar('acc-create');
      await paso('Casi todas se hacen solas');
      expect(marca('acc-entries')).toHaveTextContent('Venta de contado EJ-FAC-');
      siguiente();
      await paso('Registra una a mano');
      tocar('acc-new');
      await paso('¿Cuándo fue y de qué es?');
      escribir('ent-description', 'Recargo del banco');
      await yaCumplio();
      siguiente();
      await paso('De dónde salió y a dónde fue');
      // Solo el monto y la cuenta del gasto: lo demás lo completa.
      await elegir('ent-lines', '520302 · Mora');
      escribir('ent-lines', '40');
      expect(pendiente()).not.toBeNull();
      siguiente();
      await yaCumplio();
      expect(marca('ent-lines')).toHaveTextContent('Balanceada');
      expect([...marca('ent-lines').querySelectorAll('input')].map((x) => x.value))
        .toEqual(['520302 · Mora', '40', '', '', '110102 · Bancos', '', '40', '']);
      siguiente();
      await paso('Regístrala');
      enviar('ent-save');
      await paso('Así queda una venta');
      await waitFor(() => expect(marca('acc-voucher')).toHaveTextContent('Venta de contado EJ-FAC-'));
      expect(marca('acc-voucher')).toHaveTextContent('IVA por pagar');
      expect(marca('acc-entries')).toHaveTextContent('Recargo del banco');
      siguiente();
      await paso('Cierra el mes');
      expect(document.querySelector('.drawer')).toBeNull();
      fireEvent.click(within(marca('acc-periods')).getByRole('button', { name: 'Cerrar período' }));
      await paso('Se revisa solo');
      expect(marca('per-result')).toHaveTextContent('Utilidad del período');
      siguiente();
      await paso('Ciérralo');
      tocar('per-close');
      await paso('Compárala con tu bodega');
      await waitFor(() => expect(marca('acc-inventory')).toHaveTextContent('340.00'));
      siguiente();
      await paso('¡Listo, ya sabes llevar tus libros!');
      expect(escrituras()).toEqual([anotado('accounting', 'completed')]);
    });

    it('si se empezó la partida al revés, se completa sin cambiarle el lado a la cuenta', async () => {
      await empezar('accounting');
      await hasta('accounting', 'lineas');
      await elegir('ent-lines', '110102 · Bancos');
      escribir('ent-lines', '90', 1);   // el banco, al crédito, en la primera línea
      siguiente();
      await yaCumplio();
      expect([...marca('ent-lines').querySelectorAll('input')].map((x) => x.value))
        .toEqual(['520302 · Comisiones bancarias', '90', '', '', '110102 · Bancos', '', '90', '']);
    });

    it('«Anterior» cierra lo que el paso había abierto, y lo cancelado regresa a su botón', async () => {
      await empezar('accounting');
      await hasta('accounting', 'padre');
      anterior();
      await paso('Agrega una cuenta');
      expect(marca('acc-level')).toBeNull();
      siguiente();
      await paso('¿Dentro de cuál va?');
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
      await paso('Agrega una cuenta');
      await hasta('accounting', 'revision');
      anterior();
      await paso('Cierra el mes');
      expect(document.querySelector('.modal-overlay')).toBeNull();
    });
  });

  it('Partidas automáticas: se arma una plantilla distinta y su operación pasa a usarla', async () => {
    await empezar('postingtemplates');
    await hasta('postingtemplates', 'nueva');
    tocar('pt-new');
    await paso('¿Para qué operación?');
    await elegir('pt-case', 'Cobros y pagos · Pago a proveedor');
    escribir('pt-name', 'Pago en efectivo');
    await yaCumplio();
    siguiente();
    await paso('Qué cuentas mueve');
    siguiente();   // las cuentas de esa operación, no las de una venta
    await yaCumplio();
    expect([...marca('pt-lines').querySelectorAll('.pt-account input[role="combobox"]')].map((x) => x.value)).toEqual(['210101 · Proveedores', '110101 · Caja']);
    siguiente();
    await paso('Pruébala antes de usarla');
    expect(marca('pt-preview')).toHaveTextContent('Cuadra');
    siguiente();
    await paso('Guárdala');
    tocar('pt-save');
    await paso('Di cuál se usa');
    const pago = await screen.findByRole('combobox', { name: 'Plantilla para Pago a proveedor' });
    fireEvent.focus(pago);
    const fila = await screen.findByRole('option', { name: 'Pago en efectivo' });
    fireEvent.mouseDown(fila);
    if (fila.isConnected) fireEvent.click(fila);
    await paso('¡Listo, ya sabes cambiar una partida!');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Plantilla para Pago a proveedor' }).value).toBe('Pago en efectivo'));
    expect(escrituras()).toEqual([anotado('postingtemplates', 'completed')]);
  });

  it('Centros de costo: se crea uno respetando lo que ya se escribió', async () => {
    await empezar('costcenters');
    await hasta('costcenters', 'nuevo');
    tocar('cc-new');
    await paso('¿Cómo se llama?');
    escribir('cc-name', 'Bodega 2');
    siguiente();
    await yaCumplio();
    expect([campo('cc-code').value, campo('cc-name').value]).toEqual(['EJ-TAL', 'Bodega 2']);
    siguiente();
    await paso('¿Cuánto puede gastar?');
    escribir('cc-budget', '1500');
    await yaCumplio();
    siguiente();
    await paso('Créalo');
    tocar('cc-save');
    await paso('Tu lista');
    expect(marca('cc-list')).toHaveTextContent('Bodega 2');
    expect(marca('cc-figures')).toHaveTextContent('Q 31,000.00');   // los activos: 29,500 y el nuevo
    expect(escrituras()).toEqual([]);
  });

  it('Presupuestos: se agrega un gasto en el departamento elegido y el detalle se abre ahí', async () => {
    await empezar('presupuestos');
    await hasta('presupuestos', 'departamentos');
    fireEvent.click(within(marca('bud-departments')).getByText('Costo de Ventas'));
    await paso('Línea por línea');
    expect(marca('bud-drawer')).toHaveTextContent('Costo de la mercadería vendida');
    siguiente();
    await paso('Presupuesta algo más');
    expect(marca('bud-drawer')).toBeNull();
    tocar('bud-new');
    await paso('¿De qué es?');
    await elegir('bud-dept', 'Gastos de Operación');
    siguiente();   // pone la cuenta y deja el departamento
    await yaCumplio();
    expect(within(marca('bud-dept')).getByRole('combobox').value).toBe('Gastos de Operación');
    siguiente();
    await paso('¿Cuánto al mes?');
    escribir('bud-amount', '700');
    await yaCumplio();
    siguiente();
    await paso('Guárdala');
    tocar('bud-save');
    await paso('Mes por mes');
    await waitFor(() => expect(marca('bud-detail')).toHaveTextContent('Gastos de Operación — Presupuesto'));
    expect(marca('bud-detail')).toHaveTextContent('Publicidad');
    siguiente();
    await paso('Todo tu año');
    expect(escrituras()).toEqual([]);
  });

  it('Bancos: se abre una cuenta y se le pasa dinero desde la que se elija', async () => {
    await empezar('banks');
    await hasta('banks', 'nueva');
    tocar('ban-new');
    await paso('Sus datos');
    escribir('ban-form', 'Caja de ahorro');
    siguiente();
    await yaCumplio();
    expect(campo('ban-form').value).toBe('Caja de ahorro');
    siguiente();
    await paso('Créala');
    tocar('ban-create');
    await paso('Pasa dinero entre tus cuentas');
    expect(await screen.findByText('Caja de ahorro')).toBeInTheDocument();
    tocar('ban-transfer');
    await paso('¿De cuál a cuál?');
    await elegir('ban-move', 'Caja de ahorro (GTQ)', 1);
    escribir('ban-move', '1000');
    siguiente();
    await yaCumplio();
    expect([...marca('ban-move').querySelectorAll('input[role="combobox"]')].map((x) => x.value).slice(0, 2)).toEqual(['Cuenta principal (GTQ)', 'Caja de ahorro (GTQ)']);
    siguiente();
    await paso('Regístrala');
    tocar('ban-move-save');
    await paso('Lo que cobra y paga el banco');
    siguiente();
    await paso('Todo lo que entró y salió');
    await waitFor(() => expect(marca('ban-movements')).toHaveTextContent('Q 6,000.00'));   // 5,000 y los 1,000 que llegaron
    siguiente();
    await paso('Tus transferencias');
    expect(marca('ban-transfers').querySelectorAll('tbody tr')).toHaveLength(2);
    expect(marca('ban-transfers').querySelector('tbody tr')).toHaveTextContent('Cuenta principalCaja de ahorro');
    expect(escrituras()).toEqual([]);
  });

  it('Conciliación: se compara el saldo que se escriba y queda en el historial', async () => {
    await empezar('bankrec');
    await hasta('bankrec', 'conciliar');
    tocar('rec-open');
    await paso('¿Con cuánto cerró el banco?');
    expect(pendiente()).not.toBeNull();
    fireEvent.change(marca('rec-form').querySelector('input[type="number"]'), { target: { value: '28893' } });
    await yaCumplio();
    siguiente();
    await paso('Regístrala');
    tocar('rec-save');
    await paso('Lo que ya conciliaste');
    await waitFor(() => expect(marca('rec-history').querySelector('tbody tr')).toHaveTextContent('Q -75.00'));
    expect(escrituras()).toEqual([]);
  });

  it('Conciliación: la comisión que falta se anota ahí mismo, y ya cuadra', async () => {
    await empezar('bankrec');
    await hasta('bankrec', 'conciliar');
    tocar('rec-open');
    await paso('¿Con cuánto cerró el banco?');
    fireEvent.change(marca('rec-form').querySelector('input[type="number"]'), { target: { value: '28893' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Anotar comisión' }));
    // Mientras se anota, el recorrido se aparta; al terminar sigue donde iba.
    await waitFor(() => expect(document.querySelector('.tour-card')).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(marca('rec-form')).toHaveTextContent('Cuadra con tus libros.'));
    await paso('¿Con cuánto cerró el banco?');
    await yaCumplio();
    siguiente();
    await paso('Regístrala');
    tocar('rec-save');
    await paso('Lo que ya conciliaste');
    await waitFor(() => expect(marca('rec-history').querySelector('tbody tr')).toHaveTextContent('Conciliad'));
    expect(marca('rec-movements').querySelector('tbody')).toHaveTextContent('Comisión');
    expect(escrituras()).toEqual([]);
  });

  describe('con partidas de la empresa', () => {
    const PERIODOS = [{ id: 13, name: 'Diciembre 2026', startDate: '2026-12-01', endDate: '2026-12-31', status: 'open' }];
    const fila = (accountId, code, name, d, c) => ({ accountId, code, name, openingDebit: 0, openingCredit: 0, periodDebit: d, periodCredit: c, closingDebit: d, closingCredit: c });
    const SALDOS = {
      periodId: 13, balanced: true, rows: [fila(6, '110100', 'Fondo fijo', 0, 0), fila(7, '110101', 'Caja real', 500, 0), fila(8, '410101', 'Ventas reales', 0, 500)],
      totals: { openingDebit: 0, openingCredit: 0, periodDebit: 500, periodCredit: 500, closingDebit: 500, closingCredit: 500 },
    };
    const ERP = {
      '/api/accounting-periods': PERIODOS,
      '/api/accounting/ledger/trial-balance': SALDOS,
      '/api/accounting/ledger/account/7': { accountId: 7, code: '110101', name: 'Caja real', openingBalance: 0, closingBalance: 500, totalDebit: 500, totalCredit: 0, movements: [{ date: '2026-12-03', reference: 'FAC-1', description: 'Venta real', debit: 500, credit: 0, balance: 500 }] },
      '/api/accounting/income-statement': { income: [{ code: '410101', name: 'Ventas reales', amount: 500 }], expenses: [], totalIncome: 500, totalExpenses: 0, netIncome: 500 },
      '/api/accounting/balance-sheet': { asOf: '2026-12-31', fiscalYear: 2026, assets: [{ code: '110101', name: 'Caja real', amount: 500 }], liabilities: [], equity: [], currentYearResult: 500, priorYearsResult: 0, transferredResult: 0, totalAssets: 500, totalLiabilities: 0, totalEquity: 500, totalLiabilitiesAndEquity: 500 },
    };
    beforeEach(() => preparar((ruta) => ERP[ruta]));

    it('el Mayor se recorre con sus cuentas, sin cifras de ejemplo, y abre una que tenga movimientos', async () => {
      await empezar('ledger');
      await hasta('ledger', 'saldos');
      expect(marca('led-trial')).toHaveTextContent('Caja real');
      expect(screen.queryByText('Cifras de ejemplo')).not.toBeInTheDocument();
      siguiente();
      await paso('De dónde sale ese saldo');
      await waitFor(() => expect(marca('led-account')).toHaveTextContent('Venta real'));
      expect(lecturas('/api/accounting/ledger/account/7').length).toBeGreaterThan(0);
      await hasta('ledger');
      expect(escrituras()).toEqual([anotado('ledger', 'completed')]);
    });

    it('los Estados Financieros enseñan los de la empresa', async () => {
      await empezar('financials');
      await hasta('financials', 'resultados');
      expect(marca('fin-statement')).toHaveTextContent('Ventas reales');
      siguiente();
      await paso('Balance General');
      expect(marca('fin-statement')).toHaveTextContent('Caja real');
      expect(screen.queryByText('Cifras de ejemplo')).not.toBeInTheDocument();
    });
  });

  it('sin partidas, el Mayor se enseña con cifras de ejemplo y lo dice', async () => {
    await empezar('ledger');
    await hasta('ledger', 'saldos');
    expect(screen.getByText('Cifras de ejemplo')).toBeInTheDocument();
    fireEvent.click(within(marca('led-trial')).getByText('Bancos'));
    await paso('De dónde sale ese saldo');
    await waitFor(() => expect(marca('led-account')).toHaveTextContent('Depósito de las ventas'));
  });

  it('con algo abierto no empieza', async () => {
    const pushToast = await abrir('accounting', Accounting);
    fireEvent.click(screen.getByRole('button', { name: 'Omitir' }));
    tocar('acc-new');
    fireEvent.click(screen.getByRole('button', { name: 'Ayuda' }));
    expect(pushToast).toHaveBeenCalledWith('Termina o cierra lo que tienes abierto antes de ver el recorrido.');
    expect(document.querySelector('.tour')).toBeNull();
  });
});
