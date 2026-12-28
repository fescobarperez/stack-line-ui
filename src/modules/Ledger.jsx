// Stackline — Mayor General + Balance de Comprobación
// Data-driven: consume /api/accounting/ledger/{trial-balance,account/:id} con
// fallback al mock (hooks useLedgerTrialBalance / useAccountLedger).
import React, { useState, useEffect, useMemo } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Switch from '../components/Switch.jsx';
import Icon from '../components/Icon.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import { usePeriods, useLedgerTrialBalance, useAccountLedger } from '../hooks/useAccounting.js';
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import { periodoEscrito } from '../lib/encabezado.js';
import { useTourScreen } from '../tours/TourContext.js';

const Q = (v) => `Q ${Math.abs(Number(v) || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ZERO_TOTALS = { openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0 };

export default function Ledger({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('trial');
  const [showZero, setShowZero] = useState(false);

  const periods = usePeriods();
  const [periodId, setPeriodId] = useState(null);
  useEffect(() => { if (periodId == null && periods.length) setPeriodId(periods[0].id); }, [periods, periodId]);

  const { data: tb, loading: tbLoading, source } = useLedgerTrialBalance(periodId);
  const rows = tb?.rows ?? [];
  const totals = tb?.totals ?? ZERO_TOTALS;
  const balanced = tb?.balanced ?? true;

  const [selectedAccountId, setSelectedAccountId] = useState(null);
  useEffect(() => {
    if ((selectedAccountId == null || !rows.some((r) => r.accountId === selectedAccountId)) && rows.length) {
      setSelectedAccountId(rows[0].accountId);
    }
  }, [rows, selectedAccountId]);

  const { data: acc, loading: accLoading } = useAccountLedger(tab === 'ledger' ? selectedAccountId : null, periodId);

  const period = periods.find((p) => p.id === periodId);
  const conSaldo = (r) => r.periodDebit > 0 || r.periodCredit > 0 || r.openingDebit > 0 || r.openingCredit > 0;
  const visibleRows = useMemo(() => rows.filter((r) => showZero || conSaldo(r)), [rows, showZero]);
  const accountsWithMovs = rows.filter((r) => r.periodDebit > 0 || r.periodCredit > 0).length;
  const diff = Math.abs((totals.closingDebit || 0) - (totals.closingCredit || 0));

  const nombrePeriodo = period?.name || t('financials.allPeriodsShort', 'Todos');
  // Lo de la pestaña abierta. Una celda en cero va vacía, como el guion de la pantalla.
  const monto = (v) => (Math.abs(Number(v) || 0) > 0.005 ? Math.abs(Number(v)) : null);
  const lado = (v) => (Number(v || 0) >= 0 ? t('ledger.db', 'Db') : 'Cr');
  const balance = () => [{
    titulo: t('ledger.tabs.trial', 'Balance de Comprobación'), moneda: [2, 3, 4, 5, 6, 7],
    cabeceras: [t('common.code', 'Código'), t('ledger.account', 'Cuenta'), t('ledger.openDb', 'Saldo Ini. Db'), t('ledger.openCr', 'Saldo Ini. Cr'),
      t('ledger.movDb', 'Movim. Db'), t('ledger.movCr', 'Movim. Cr'), t('ledger.finalDb', 'Saldo Final Db'), t('ledger.finalCr', 'Saldo Final Cr')],
    filas: visibleRows.map((r) => [r.code, r.name, ...[r.openingDebit, r.openingCredit, r.periodDebit, r.periodCredit, r.closingDebit, r.closingCredit].map(monto)]),
    totales: ['', t('ledger.totals', 'TOTALES'), ...[totals.openingDebit, totals.openingCredit, totals.periodDebit, totals.periodCredit, totals.closingDebit, totals.closingCredit].map(Number)],
  }];
  const mayor = () => (!acc ? [] : [{
    titulo: `${acc.code} — ${acc.name}`, moneda: [3, 4, 5],
    cabeceras: [t('common.date', 'Fecha'), t('common.reference', 'Referencia'), t('common.description', 'Descripción'),
      t('ledger.debitCol', 'Débito'), t('ledger.creditCol', 'Crédito'), t('ledger.balance', 'Saldo'), `${t('ledger.db', 'Db')} / Cr`],
    filas: [
      ['', '', t('ledger.openingBalance', 'Saldo inicial'), null, null, Math.abs(Number(acc.openingBalance || 0)), lado(acc.openingBalance)],
      ...(acc.movements ?? []).map((m) => [m.date, m.reference || '', m.description, monto(m.debit), monto(m.credit), Math.abs(Number(m.balance || 0)), lado(m.balance)]),
    ],
    totales: ['', '', t('ledger.closingBalance', 'Saldo final'),
      (acc.movements ?? []).reduce((s, m) => s + Number(m.debit || 0), 0), (acc.movements ?? []).reduce((s, m) => s + Number(m.credit || 0), 0),
      Math.abs(Number(acc.closingBalance || 0)), lado(acc.closingBalance)],
  }]);
  const enBalance = tab === 'trial';

  const verCuenta = (id) => { setSelectedAccountId(id); setTab('ledger'); };
  // Para el recorrido guiado (tours/ledger.js). Aquí no se captura nada: nunca hay trabajo a medias.
  useTourScreen({
    busy: false,
    sinDatos: !tbLoading && Boolean(tb) && !rows.some(conSaldo),
    enMayor: tab === 'ledger',
    verPestana: setTab,
    verCuenta: () => verCuenta((rows.find((r) => r.periodDebit > 0 || r.periodCredit > 0) ?? visibleRows[0] ?? rows[0])?.accountId ?? null),
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('ledger.title', 'Mayor General · Balance de Comprobación')}</h1>
          <div className="page-subtitle">
            {t('ledger.subtitle', 'Movimientos por cuenta · saldos · verificación contable')}
            {source === 'mock' && <span className="badge-m3" style={{ marginLeft: 8 }}>demo</span>}
          </div>
        </div>
        <div className="page-head-actions">
          <div data-tour="led-period">
            <Autocomplete value={periodId ?? ''} onChange={(id) => setPeriodId(id ? Number(id) : null)}
              options={periods.map((p2) => ({ id: p2.id, name: p2.name }))}
              placeholder={t('financials.allPeriods', 'Todos los períodos')}
              emptyText={t('accounting.noPeriods', 'Sin períodos')}
              aria-label={t('accounting.period', 'Período')} />
          </div>
          <ExportMenu data-tour="led-export" disabled={enBalance ? tbLoading || !tb : accLoading || !acc}
            nombre={`${enBalance ? 'balance-de-comprobacion' : `mayor-${acc?.code ?? ''}`}-${nombrePeriodo}-${hoyISO()}`}
            titulo={enBalance ? t('ledger.tabs.trial', 'Balance de Comprobación') : t('ledger.tabs.ledger', 'Mayor General')}
            filtros={[
              [t('ledger.period', 'Período'), periodoEscrito(period)],
              enBalance ? [t('exportar.cuentas', 'Cuentas'), showZero ? t('common.allFem', 'Todas') : t('exportar.conMovimiento', 'Con saldo o movimiento')]
                : [t('ledger.account', 'Cuenta'), acc && `${acc.code} — ${acc.name}`],
            ]}
            bloques={enBalance ? balance : mayor} pushToast={pushToast} />
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid" data-tour="led-figures">
        <StatCard
          icon="receipt" tone="pri"
          label={t('ledger.period', 'Período')}
          value={period?.name || t('financials.allPeriodsShort', 'Todos')}
        />
        <StatCard
          icon="chart" tone="ter"
          label={t('ledger.accountsWithMovs', 'Cuentas con movimiento')}
          value={accountsWithMovs}
        />
        <StatCard
          icon="check" tone="sec"
          label={t('ledger.tabs.trial', 'Balance de Comprobación')}
          valueColor={balanced ? 'var(--success)' : 'var(--danger)'}
          value={balanced ? t('ledger.balanced', '✓ Cuadrado') : t('ledger.unbalanced', '✗ Descuadre')}
          foot={balanced ? t('ledger.debitsEqCredits', 'Débitos = Créditos') : `${t('ledger.difference', 'Diferencia')} ${Q(diff)}`}
        />
        <StatCard
          icon="cash" tone="err"
          label={t('ledger.totalMoved', 'Total movilizado')}
          value={Q(totals.periodDebit)}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        <button className={`tab ${tab === 'trial' ? 'active' : ''}`} onClick={() => setTab('trial')}>{t('ledger.tabs.trial', 'Balance de Comprobación')}</button>
        <button className={`tab ${tab === 'ledger' ? 'active' : ''}`} onClick={() => setTab('ledger')}>{t('ledger.tabs.ledger', 'Mayor General')}</button>
        <SlideIndicator />
      </div>

      {/* ── Balance de Comprobación ── */}
      {tab === 'trial' && (
        <>
          <div className="filterbar">
            <Switch checked={showZero} onChange={setShowZero}>
              {t('ledger.showZeroAccounts', 'Mostrar cuentas sin movimiento')}
            </Switch>
            <div style={{ marginLeft: 'auto' }}>
              <span className={`badge-m3 ${balanced ? 'success' : 'danger'}`}>{balanced ? t('ledger.balancedTrial', '✓ Balanceado') : t('ledger.unbalanced', '✗ Descuadre')}</span>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }} data-tour="led-trial">
            <div className="tbl-wrap"><table className="tbl tbl-stack" data-title-col="1">
              <thead>
                <tr>
                  <th style={{ width: 90 }}>{t('common.code', 'Código')}</th>
                  <th>{t('ledger.account', 'Cuenta')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.openDb', 'Saldo Ini. Db')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.openCr', 'Saldo Ini. Cr')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.movDb', 'Movim. Db')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.movCr', 'Movim. Cr')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.finalDb', 'Saldo Final Db')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.finalCr', 'Saldo Final Cr')}</th>
                </tr>
              </thead>
              <tbody>
                {tbLoading && <tr><td colSpan={8}><div className="empty" style={{ padding: 24 }}>{t('common.loading', 'Cargando…')}</div></td></tr>}
                {!tbLoading && visibleRows.length === 0 && <tr><td colSpan={8}><div className="empty" style={{ padding: 24 }}>{t('ledger.noData', 'Sin movimientos en el período')}</div></td></tr>}
                {visibleRows.map((r) => {
                  const cell = (v, bold) => <td className="num" style={{ fontWeight: bold && v> 0 ? 700 : 400 }}>{v > 0.005 ? Q(v) : <span className="muted">—</span>}</td>;
                  return (
                    <tr key={r.accountId ?? r.code} style={{ cursor: 'pointer' }} onClick={() => verCuenta(r.accountId)} title={t('ledger.viewInLedger', 'Ver en Mayor General')}>
                      <td><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{r.code}</span></td>
                      <td>{r.name}</td>
                      {cell(r.openingDebit)}{cell(r.openingCredit)}{cell(r.periodDebit)}{cell(r.periodCredit)}{cell(r.closingDebit, true)}{cell(r.closingCredit, true)}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: 'var(--surface-2)', borderTop: '2px solid var(--border)' }}>
                  <td colSpan={2} style={{ padding: '10px 12px', fontWeight: 500 }}>{t('ledger.totals', 'TOTALES')}</td>
                  {[totals.openingDebit, totals.openingCredit, totals.periodDebit, totals.periodCredit, totals.closingDebit, totals.closingCredit].map((v, i) => (
                    <td className="num" key={i} style={{ fontWeight: 500, padding: '10px 12px', color: i>= 4 ? (balanced ? 'var(--success)' : 'var(--danger)') : undefined }}>{Q(v)}</td>
                  ))}
                </tr>
              </tfoot>
            </table></div>
          </div>
        </>
      )}

      {/* ── Mayor General ── */}
      {tab === 'ledger' && (
        <>
          <div className="filterbar">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <label className="field-label">{t('ledger.account', 'Cuenta')}</label>
              <Autocomplete value={selectedAccountId ?? ''} onChange={(id) => setSelectedAccountId(id ? Number(id) : null)}
                options={rows.map((r) => ({ id: r.accountId, name: `${r.code} — ${r.name}` }))}
                allowClear={false} emptyText={t('accounting.noAccounts', 'Sin cuentas')}
                aria-label={t('accounting.account', 'Cuenta')} />
            </div>
          </div>

          <div className="card" style={{ padding: '14px 18px', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 500, fontSize: 16 }}>{acc?.name || '—'}</div>
              <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                {t('common.code', 'Código')}: <span className="mono">{acc?.code || '—'}</span> · {period?.name || t('financials.allPeriodsShort', 'Todos')}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="muted" style={{ fontSize: 11 }}>{t('ledger.closingBalance', 'Saldo final')}</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 400, fontSize: 22 }}>
                {Q(acc?.closingBalance)} <span className="muted" style={{ fontSize: 11 }}>{(acc?.closingBalance ?? 0) >= 0 ? t('ledger.db', 'Db') : 'Cr'}</span>
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: 'hidden' }} data-tour="led-account">
            <div className="tbl-wrap"><table className="tbl tbl-stack">
              <thead>
                <tr>
                  <th style={{ width: 110 }}>{t('common.date', 'Fecha')}</th>
                  <th style={{ width: 120 }}>{t('common.reference', 'Referencia')}</th>
                  <th>{t('common.description', 'Descripción')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.debitCol', 'Débito')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.creditCol', 'Crédito')}</th>
                  <th style={{ textAlign: 'right' }}>{t('ledger.balance', 'Saldo')}</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ background: 'var(--surface-2)' }}>
                  <td colSpan={3} style={{ padding: '8px 12px', fontWeight: 500, color: 'var(--muted)', fontStyle: 'italic' }}>
                    — {t('ledger.openingBalance', 'Saldo inicial')} —
                  </td>
                  <td /><td/>
                  <td className="num" style={{ fontWeight: 500, padding: '8px 12px' }}>
                    {Q(acc?.openingBalance)} <span style={{ fontSize: 11, fontWeight: 400 }}>{(acc?.openingBalance ?? 0) >= 0 ? t('ledger.db', 'Db') : 'Cr'}</span>
                  </td>
                </tr>
                {(acc?.movements ?? []).map((m, i) => (
                  <tr key={i}>
                    <td className="mono">{m.date}</td>
                    <td className="muted">{m.reference || '—'}</td>
                    <td>{m.description}</td>
                    <td className="num">{m.debit> 0 ? Q(m.debit) : <span className="muted">—</span>}</td>
                    <td className="num">{m.credit> 0 ? Q(m.credit) : <span className="muted">—</span>}</td>
                    <td className="num" style={{ fontWeight: 500 }}>{Q(m.balance)}</td>
                  </tr>
                ))}
                {(acc?.movements ?? []).length === 0 && (
                  <tr><td colSpan={6}><div className="empty" style={{ padding: 20 }}>{t('ledger.noMovements', 'Sin movimientos en el período')}</div></td></tr>
                )}
              </tbody>
            </table></div>
          </div>
        </>
      )}
    </div>
  );
}
