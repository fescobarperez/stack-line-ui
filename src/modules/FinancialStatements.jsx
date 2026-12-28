// Stackline — Estados Financieros (Estado de Resultados + Balance General)
// Data-driven: consume /api/accounting/{balance-sheet,income-statement} (hook
// useFinancialStatements). El estado de resultados es lo movido en el período; el
// balance, lo acumulado hasta su último día.
import React, { useState } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import StatCard from '../components/StatCard.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import { useFinancialStatements, usePeriods } from '../hooks/useAccounting.js';
import { fechaCorta } from '../lib/lots.js';
import ExportMenu from '../components/ExportMenu.jsx';
import { hoyISO } from '../lib/fechas.js';
import { periodoEscrito } from '../lib/encabezado.js';
import { imprimirReporte } from '../lib/imprimir.js';
import { useTourScreen } from '../tours/TourContext.js';
import { useTranslation } from 'react-i18next';

const Q  = (v) => `Q ${Math.abs(Number(v) || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const Qn = (v) => (Number(v) === 0 ? '—' : Q(v));
const montoFirmado = (v) => (Number(v) < 0 ? `-${Q(v)}` : Q(v));

function SectionHdr({ label }) {
  return <tr className="fs-section-hdr"><td colSpan={2}>{label}</td></tr>;
}
function Spacer() {
  return <tr><td colSpan={2} style={{ height: 10 }}/></tr>;
}

function Row({ label, value, indent = 0, bold, total, grand }) {
  const emphasized = bold || total || grand;
  const neg = value != null && Number(value) < 0;
  return (
    <tr className={grand ? 'fs-grand' : total ? 'fs-total' : 'fs-row'}>
      <td style={{ paddingLeft: 16 + indent * 18 }}>{emphasized ? <strong>{label}</strong> : label}</td>
      <td className={`fs-amt ${neg ? 'danger' : ''}`}>
        {value == null ? '' : emphasized
          ? <strong>{neg ? '(' : ''}{Qn(value)}{neg ? ')' : ''}</strong>
          : <>{neg ? '(' : ''}{Qn(value)}{neg ? ')' : ''}</>}
      </td>
    </tr>
  );
}

export default function FinancialStatements({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('income');
  const periods = usePeriods();
  const [periodId, setPeriodId] = useState(null);

  const { balanceSheet: bs, incomeStatement: inc, loading, source } = useFinancialStatements(periodId);

  const period = periods.find((p) => p.id === periodId);
  // Cerrado el ejercicio, su resultado ya es parte de las cuentas de capital.
  const trasladado = Number(bs?.transferredResult || 0) !== 0;
  const balanced = bs && Math.abs((bs.totalAssets || 0) - (bs.totalLiabilitiesAndEquity || 0)) < 0.05;

  // Para el recorrido guiado (tours/financials.js). Aquí no se captura nada: nunca hay trabajo a medias.
  useTourScreen({
    busy: false,
    sinDatos: !loading && Boolean(inc && bs) && ![inc.totalIncome, inc.totalExpenses, bs.totalAssets].some(Number),
    verPestana: setTab,
  });

  // ── Exportar e imprimir: el estado de la pestaña abierta, con los subtotales en negrita ──
  const enResultados = tab === 'income';
  const datos = !loading && (enResultados ? inc : bs);
  const documento = {
    titulo: enResultados ? t('financials.tabs.income', 'Estado de Resultados') : t('financials.tabs.balance', 'Balance General'),
    filtros: [[t('ledger.period', 'Período'), periodoEscrito(period)],
      !enResultados && bs?.asOf && [t('financials.asOfLabel', 'Saldos al'), fechaCorta(bs.asOf)]],
    nota: !enResultados && trasladado ? t('financials.yearTransferred', 'El ejercicio {{year}} está cerrado: su resultado ({{amount}}) ya está sumado en las cuentas de capital.',
      { year: bs.fiscalYear, amount: montoFirmado(bs.transferredResult) }) : '',
  };
  const bloques = () => {
    const filas = [];
    const fuertes = [];
    const fuerte = (nombre, monto = null) => { fuertes.push(filas.length); filas.push(['', nombre, monto]); };
    const cuentas = (lineas) => (lineas || []).forEach((l) => filas.push([l.code, l.name, Number(l.amount || 0)]));
    if (enResultados) {
      fuerte(t('financials.operationalRevenue', 'INGRESOS'));
      cuentas(inc.income);
      fuerte(t('financials.totalRevenue', 'Total Ingresos'), Number(inc.totalIncome || 0));
      fuerte(t('financials.operatingExpenses', 'COSTOS Y GASTOS'));
      cuentas(inc.expenses);
      fuerte(t('financials.totalOperatingExpenses', 'Total Costos y Gastos'), Number(inc.totalExpenses || 0));
    } else {
      fuerte(t('financials.assets', 'ACTIVO'));
      cuentas(bs.assets);
      fuerte(t('financials.totalAssetsLine', 'TOTAL ACTIVO'), Number(bs.totalAssets || 0));
      fuerte(t('financials.liabilities', 'PASIVO'));
      cuentas(bs.liabilities);
      fuerte(t('financials.totalLiabilities', 'TOTAL PASIVO'), Number(bs.totalLiabilities || 0));
      fuerte(t('financials.equity', 'CAPITAL Y RESERVAS'));
      cuentas(bs.equity);
      if (Number(bs.priorYearsResult || 0) !== 0) filas.push(['', t('financials.priorYearsResult', 'Resultado de años anteriores sin cerrar'), Number(bs.priorYearsResult)]);
      if (!trasladado) filas.push(['', t('financials.currentYearResult', 'Resultado del ejercicio {{year}}', { year: bs.fiscalYear }), Number(bs.currentYearResult || 0)]);
      fuerte(t('financials.totalEquity', 'Total Capital y Reservas'), Number(bs.totalEquity || 0));
    }
    return [{
      titulo: documento.titulo, moneda: [2], filas, fuertes,
      cabeceras: [t('common.code', 'Código'), t('ledger.account', 'Cuenta'), t('common.amount', 'Monto')],
      totales: enResultados ? ['', t('financials.netProfitLossLine', 'UTILIDAD (PÉRDIDA) NETA DEL PERÍODO'), Number(inc.netIncome || 0)]
        : ['', t('financials.totalLiabilitiesEquity', 'TOTAL PASIVO + CAPITAL'), Number(bs.totalLiabilitiesAndEquity || 0)],
    }];
  };

  return (
    <div className="page fs-page">
      <div className="page-head">
        <div>
          <div className="page-title">{t('financials.title', 'Estados Financieros')}</div>
          <div className="page-sub">
            {period?.name || t('financials.allPeriods', 'Todos los períodos')}
            {tab === 'bs' && bs?.asOf && <> · {t('financials.asOf', 'Saldos al {{date}}', { date: fechaCorta(bs.asOf) })}</>}
            {source === 'mock' && <span className="badge-m3" style={{ marginLeft: 8 }}>demo</span>}
          </div>
        </div>
        <div className="page-head-actions">
          <div data-tour="fin-period">
            <Autocomplete value={periodId ?? ''} onChange={(id) => setPeriodId(id ? Number(id) : null)}
              options={periods.map((p2) => ({ id: p2.id, name: p2.name }))}
              placeholder={t('financials.allPeriods', 'Todos los períodos')}
              emptyText={t('accounting.noPeriods', 'Sin períodos')}
              aria-label={t('accounting.period', 'Período')} />
          </div>
          <ExportMenu data-tour="fin-export" {...documento} disabled={!datos} nombre={`${enResultados ? 'estado-de-resultados' : 'balance-general'}-${hoyISO()}`}
            bloques={bloques} pushToast={pushToast} />
          <Button icon="print" data-tour="fin-print" disabled={!datos} onClick={() => imprimirReporte({ ...documento, bloques: bloques() })}>{t('common.print', 'Imprimir')}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="stat-grid" style={{ marginBottom: 20 }} data-tour="fin-figures">
        <StatCard icon="cash"
          label={t('financials.periodRevenue', 'Ingresos del período')}
          value={Q(inc?.totalIncome)}
          foot={period?.name || '—'}
        />
        <StatCard icon="receipt"
          label={t('financials.totalExpenses', 'Total Gastos')}
          value={Q(inc?.totalExpenses)}
          foot={t('financials.ofPeriod', 'del período')}
        />
        <StatCard icon="chart"
          label={t('financials.netProfitLoss', 'Utilidad / Pérdida Neta')}
          valueColor={(inc?.netIncome || 0) < 0 ? 'var(--danger)' : 'var(--success)'}
          value={<>{(inc?.netIncome || 0) < 0 ? '(' : ''}{Q(inc?.netIncome)}{(inc?.netIncome || 0) < 0 ? ')' : ''}</>}
          foot={(inc?.netIncome || 0) < 0 ? t('financials.loss', 'Pérdida') : t('financials.profit', 'Utilidad')}
        />
        <StatCard icon="dashboard"
          label={t('financials.totalAssets', 'Total Activo')}
          value={Q(bs?.totalAssets)}
          foot={balanced ? t('financials.balanceOk', '✓ Balance cuadra') : t('financials.balanceReview', '⚠ Revisar balance')}
        />
      </div>

      {/* Tabs */}
      <div className="tabs" style={{ marginBottom: 0 }}>
        <button className={`tab ${tab === 'income' ? 'active' : ''}`} onClick={() => setTab('income')}>
          {t('financials.tabs.income', 'Estado de Resultados')}
        </button>
        <button className={`tab ${tab === 'bs' ? 'active' : ''}`} onClick={() => setTab('bs')}>
          {t('financials.tabs.balance', 'Balance General')}
        </button>
        <SlideIndicator />
      </div>

      <div className="card" style={{ borderTopLeftRadius: 0, overflow: 'hidden' }} data-tour="fin-statement">
        <div className="table-wrap" style={{ border: 'none', borderRadius: 0, margin: 0 }}>
          {loading && <div className="empty" style={{ padding: 24 }}>{t('common.loading', 'Cargando…')}</div>}

          {!loading && tab === 'income' && inc && (
            <table className="tbl fs-table">
              <colgroup><col /><col className="fs-col-amt" /></colgroup>
              <tbody>
                <SectionHdr label={t('financials.operationalRevenue', 'INGRESOS')} />
                {(inc.income || []).length === 0
                  ? <Row label={t('financials.noMovements', 'Sin movimientos')} value={0} indent={1} />
                  : (inc.income || []).map((l) => <Row key={l.code} label={`${l.code} · ${l.name}`} value={l.amount} indent={1} />)}
                <Row label={t('financials.totalRevenue', 'Total Ingresos')} value={inc.totalIncome} bold total />
                <Spacer />

                <SectionHdr label={t('financials.operatingExpenses', 'COSTOS Y GASTOS')} />
                {(inc.expenses || []).length === 0
                  ? <Row label={t('financials.noMovements', 'Sin movimientos')} value={0} indent={1} />
                  : (inc.expenses || []).map((l) => <Row key={l.code} label={`${l.code} · ${l.name}`} value={l.amount} indent={1} />)}
                <Row label={t('financials.totalOperatingExpenses', 'Total Costos y Gastos')} value={inc.totalExpenses} bold total />
                <Spacer />

                <tr className={`fs-net ${(inc.netIncome || 0) < 0 ? 'loss' : 'profit'}`}>
                  <td><strong>{t('financials.netProfitLossLine', 'UTILIDAD (PÉRDIDA) NETA DEL PERÍODO')}</strong></td>
                  <td className="fs-amt"><strong>{(inc.netIncome || 0) < 0 ? '(' : ''}{Q(inc.netIncome)}{(inc.netIncome || 0) < 0 ? ')' : ''}</strong></td>
                </tr>
              </tbody>
            </table>
          )}

          {!loading && tab === 'bs' && bs && (
            <table className="tbl fs-table">
              <colgroup><col /><col className="fs-col-amt" /></colgroup>
              <tbody>
                <SectionHdr label={t('financials.assets', 'ACTIVO')} />
                {(bs.assets || []).map((l) => <Row key={l.code} label={`${l.code} · ${l.name}`} value={l.amount} indent={1} />)}
                <Row label={t('financials.totalAssetsLine', 'TOTAL ACTIVO')} value={bs.totalAssets} grand />
                <Spacer /><Spacer />

                <SectionHdr label={t('financials.liabilities', 'PASIVO')} />
                {(bs.liabilities || []).map((l) => <Row key={l.code} label={`${l.code} · ${l.name}`} value={l.amount} indent={1} />)}
                <Row label={t('financials.totalLiabilities', 'TOTAL PASIVO')} value={bs.totalLiabilities} bold total />
                <Spacer />

                <SectionHdr label={t('financials.equity', 'CAPITAL Y RESERVAS')} />
                {(bs.equity || []).map((l) => <Row key={l.code} label={`${l.code} · ${l.name}`} value={l.amount} indent={1} />)}
                {Number(bs.priorYearsResult || 0) !== 0 && (
                  <Row label={t('financials.priorYearsResult', 'Resultado de años anteriores sin cerrar')} value={bs.priorYearsResult} indent={1} />
                )}
                {!trasladado && (
                  <Row label={t('financials.currentYearResult', 'Resultado del ejercicio {{year}}', { year: bs.fiscalYear })} value={bs.currentYearResult} indent={1} />
                )}
                <Row label={t('financials.totalEquity', 'Total Capital y Reservas')} value={bs.totalEquity} bold total />
                {trasladado && (
                  <tr><td colSpan={2} className="body-small">
                    {t('financials.yearTransferred', 'El ejercicio {{year}} está cerrado: su resultado ({{amount}}) ya está sumado en las cuentas de capital.', { year: bs.fiscalYear, amount: montoFirmado(bs.transferredResult) })}
                  </td></tr>
                )}
                <Spacer />

                <Row label={t('financials.totalLiabilitiesEquity', 'TOTAL PASIVO + CAPITAL')} value={bs.totalLiabilitiesAndEquity} grand />
                {!balanced && (
                  <tr><td colSpan={2} style={{ paddingTop: 12 }}>
                    <span className="badge-m3 danger">{t('financials.balanceReviewWarning', '⚠ El balance no cuadra — verificar partidas')}</span>
                  </td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
