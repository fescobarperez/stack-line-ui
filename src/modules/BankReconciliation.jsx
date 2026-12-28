// Stackline — Conciliación Bancaria
// Data-driven contra el modelo real del backend: cuentas + movimientos (con flag
// reconciled) + registros de conciliación (fecha extracto + saldo banco → diferencia).
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import BankMovementDialog from '../components/BankMovementDialog.jsx';
import DatePicker from '../components/DatePicker.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import StatCard from '../components/StatCard.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useBankAccounts } from '../hooks/useOperations.js';
import { sessionUser } from '../api/auth.js';
import { addBankMovement, bankMovements, bankReconciliations, reconcileBank } from '../api/wave3.js';
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import { estadoDe } from '../lib/estados.js';
import { enMoneda, saldoAl, tipoMovimiento } from '../lib/movimientosBanco.js';
import { hasPerm } from '../lib/patients.js';
import { useUltimoPedido } from '../hooks/useUltimoPedido.js';
import { useTourScreen } from '../tours/TourContext.js';

export default function BankReconciliation({ pushToast }) {
  const { t } = useTranslation();
  const { items: accounts, reload: reloadAccounts } = useBankAccounts();
  const [accountId, setAccountId] = useState(null);
  const [movements, setMovements] = useState([]);
  const [recs, setRecs] = useState([]);
  const [showRec, setShowRec] = useState(false);
  const [recForm, setRecForm] = useState({ statementDate: hoyISO(), bankBalance: '', notes: '' });
  const [guardando, setGuardando] = useState(false);
  const [anotando, setAnotando] = useState(null);   // lo que el banco cobró o pagó y falta en libros
  const nuevoPedido = useUltimoPedido();

  useEffect(() => { if (accountId == null && accounts.length) setAccountId(accounts[0].id); }, [accounts, accountId]);

  const loadDetail = useCallback(async () => {
    const vale = nuevoPedido();
    const poner = (m, r) => { if (vale()) { setMovements(m); setRecs(r); } };
    if (accountId == null) { poner([], []); return; }
    try {
      const [m, r] = await Promise.all([bankMovements(accountId), bankReconciliations(accountId)]);
      // El ERP da las dos listas de lo más reciente a lo más antiguo.
      poner(...[m, r].map((x) => (Array.isArray(x) ? x : (x?.content ?? []))));
    } catch {
      poner([], []);
    }
  }, [accountId, nuevoPedido]);
  useEffect(() => { loadDetail(); }, [loadDetail]);

  const account = accounts.find((a) => a.id === accountId);
  const dinero = (n) => enMoneda(n, account?.currency);
  // El estado de cuenta se compara con lo que había en libros ese día, no con lo de hoy.
  const enLibros = saldoAl(account?.balance, movements, recForm.statementDate || hoyISO());
  // Positiva: el banco tiene más que los libros. Nula mientras no se escriba el saldo.
  const escrito = parseFloat(recForm.bankBalance);
  const diferencia = Number.isNaN(escrito) ? null : Math.round((escrito - enLibros) * 100) / 100;
  const puedeAnotar = useMemo(() => hasPerm(sessionUser()?.perms || ['*'], 'banks', 'editar'), []);
  const lastRec = recs[0];
  const reconciledCount = movements.filter((m) => m.reconciled).length;

  async function submitRec() {
    const bal = parseFloat(recForm.bankBalance);
    if (Number.isNaN(bal)) { pushToast?.(t('bankrec.ingresaElSaldoDelExtracto', 'Ingresa el saldo del extracto'), 'danger'); return; }
    setGuardando(true);
    try {
      const { status } = await reconcileBank(accountId, { statementDate: recForm.statementDate, bankBalance: bal, notes: recForm.notes || null });
      await Promise.all([loadDetail(), reloadAccounts()]);
      setShowRec(false);
      setRecForm({ statementDate: hoyISO(), bankBalance: '', notes: '' });
      pushToast?.(status === 'open' ? t('bankrec.quedoConDiferencia', 'Quedó registrada con diferencia')
        : t('bankrec.conciliacionRegistrada', 'Conciliación registrada'), status === 'open' ? '' : 'success');
    } catch (err) {
      pushToast?.(t('bankrec.noSePudoConciliar', 'No se pudo conciliar:') + ' ' + err.message, 'danger');
    } finally { setGuardando(false); }
  }

  const guardarMovimiento = async (id, datos) => {
    try {
      await addBankMovement(id, datos);
      await Promise.all([loadDetail(), reloadAccounts()]);
      setAnotando(null);
      pushToast?.(t('banks.note.saved', 'Movimiento registrado'), 'success');
    } catch (err) {
      pushToast?.(t('banks.note.failed', 'No se pudo registrar el movimiento') + ': ' + err.message, 'danger');
    }
  };

  // Para el recorrido guiado (tours/bankrec.js).
  useTourScreen({
    busy: showRec,
    conciliando: showRec,
    conSaldo: Boolean(recForm.statementDate) && !Number.isNaN(parseFloat(recForm.bankBalance)),
    conciliar: () => setShowRec(true),
    cerrarConciliar: () => setShowRec(false),
    ponerSaldo: () => setRecForm((f) => ({ ...f, statementDate: f.statementDate || hoyISO(), bankBalance: f.bankBalance || String(enLibros) })),
    registrarConciliacion: submitRec,
  });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-title">{t('bankrec.title', 'Conciliación Bancaria')}</div>
          <div className="page-sub">
            {account ? `${account.bankName || account.alias || account.accountCode}` : t('bankrec.noAccounts', 'Sin cuentas bancarias')}
          </div>
        </div>
        <div className="page-head-actions">
          <div data-tour="rec-account">
            <Autocomplete value={accountId ?? ''}
              onChange={(id) => setAccountId(id ? Number(id) : null)}
              options={accounts.map((a) => ({ id: a.id, name: `${a.bankName || a.alias || a.accountCode} · ${a.accountNumber || a.accountCode}` }))}
              placeholder="—" emptyText={t('banks.noAccounts', 'Sin cuentas')}
              aria-label={t('banks.account', 'Cuenta')} />
          </div>
          <Button icon="check" disabled={accountId == null} onClick={() => setShowRec(true)} data-tour="rec-open">{t('bankrec.reconcile', 'Conciliar')}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="stat-grid" style={{ marginBottom: 20 }}>
        <StatCard icon="receipt"
          label={t('bankrec.bookBalance', 'Saldo en libros')}
          value={dinero(account?.balance)}
          foot={t('bankrec.inicialMasMovimientos', 'El inicial más sus movimientos')}
        />
        <StatCard icon="cash"
          label={t('bankrec.bankBalance', 'Saldo según el banco')}
          value={lastRec ? dinero(lastRec.bankBalance) : '—'}
          foot={lastRec ? t('bankrec.alDia', 'Al {{fecha}}', { fecha: lastRec.statementDate }) : t('bankrec.noReconciliations', 'Sin conciliaciones')}
        />
        <StatCard icon="alert"
          label={t('bankrec.lastDiff', 'Última diferencia')}
          valueColor={lastRec ? (Math.abs(Number(lastRec.difference)) < 0.01 ? 'var(--success)' : 'var(--danger)') : undefined}
          value={lastRec ? dinero(lastRec.difference) : '—'}
          foot={lastRec ? lastRec.statementDate : t('bankrec.noReconciliations', 'Sin conciliaciones')}
        />
        <StatCard icon="check"
          label={t('bankrec.reconciledItems', 'Movimientos conciliados')}
          value={<>{reconciledCount} / {movements.length}</>}
          foot={t('bankrec.movements', 'movimientos')}
        />
      </div>

      {/* Movimientos en libros */}
      <div className="card" style={{ marginBottom: 16, overflow: 'hidden' }} data-tour="rec-movements">
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', fontWeight: 500, fontSize: 14 }}>
          {t('bankrec.bookMovements', 'Movimientos en libros')}
        </div>
        <div className="table-wrap" style={{ border: 'none', margin: 0, borderRadius: 0 }}>
          <table className="tbl tbl-stack">
            <thead>
              <tr>
                <th>{t('common.date', 'Fecha')}</th><th>{t('bankrec.descRef', 'Descripción / Ref.')}</th>
                <th>{t('common.type', 'Tipo')}</th><th style={{ textAlign: 'right' }}>{t('common.amount', 'Monto')}</th>
                <th style={{ textAlign: 'right' }}>{t('bankrec.balance', 'Saldo')}</th><th className="center">{t('bankrec.conciliado', 'Conciliado')}</th>
              </tr>
            </thead>
            <tbody>
              {movements.length === 0 && <tr><td colSpan={6}><div className="empty" style={{ padding: 24 }}>{t('bankrec.sinMovimientosBancarios', 'Sin movimientos bancarios')}</div></td></tr>}
              {movements.map((m) => (
                <tr key={m.id}>
                  <td className="mono muted">{m.movementDate}</td>
                  <td><div>{m.description}<div className="mono muted" style={{ fontSize: 11 }}>{m.reference || '—'}</div></div></td>
                  <td><span className={`badge-m3 ${tipoMovimiento(m.movementType, t).tone}`}>{tipoMovimiento(m.movementType, t).label}</span></td>
                  <td className="num">{dinero(m.amount)}</td>
                  <td className="num">{dinero(m.runningBalance)}</td>
                  <td className="center">
                    {m.reconciled
                      ? <Icon name="check" size={13} style={{ color: 'var(--success)' }} />
                      : <span className="muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Historial de conciliaciones */}
      <div className="card" style={{ overflow: 'hidden' }} data-tour="rec-history">
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', fontWeight: 500, fontSize: 14 }}>
          {t('bankrec.history', 'Historial de conciliaciones')}
        </div>
        <div className="table-wrap" style={{ border: 'none', margin: 0, borderRadius: 0 }}>
          <table className="tbl tbl-stack">
            <thead>
              <tr>
                <th>{t('bankrec.statementDate', 'Fecha extracto')}</th>
                <th style={{ textAlign: 'right' }}>{t('bankrec.bookBalanceShort', 'Saldo libros')}</th>
                <th style={{ textAlign: 'right' }}>{t('bankrec.bankBalanceShort', 'Saldo banco')}</th>
                <th style={{ textAlign: 'right' }}>{t('bankrec.difference', 'Diferencia')}</th>
                <th>{t('common.status', 'Estado')}</th><th>{t('common.notes', 'Notas')}</th>
              </tr>
            </thead>
            <tbody>
              {recs.length === 0 && <tr><td colSpan={6}><div className="empty" style={{ padding: 20 }}>{t('bankrec.sinConciliacionesRegistradas', 'Sin conciliaciones registradas')}</div></td></tr>}
              {recs.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.statementDate}</td>
                  <td className="num">{dinero(r.bookBalance)}</td>
                  <td className="num">{dinero(r.bankBalance)}</td>
                  <td className="num" style={{ fontWeight: 500, color: Math.abs(Number(r.difference)) < 0.01 ? 'var(--success)' : 'var(--danger)' }}>{dinero(r.difference)}</td>
                  <td><StatusBadge tone={estadoDe('conciliacion', r.status, t).tone}>{estadoDe('conciliacion', r.status, t).label}</StatusBadge></td>
                  <td className="muted">{r.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal conciliar */}
      {showRec && !anotando && (
        <div className="modal-overlay" onClick={() => setShowRec(false)}>
          <div className="modal" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{t('bankrec.reconcile', 'Conciliar')} · {account?.accountCode}</h3>
              <button className="icon-btn" onClick={() => setShowRec(false)}><Icon name="x" /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-tour="rec-form">
              <div className="muted" style={{ fontSize: 12 }}>{t('bankrec.saldoEnLibrosEseDia', 'Saldo en libros a esa fecha:')} <strong>{dinero(enLibros)}</strong></div>
              <div className="field">
                <label>{t('bankrec.statementDateField', 'Fecha del extracto')}</label>
                <DatePicker value={recForm.statementDate} allowClear={false} max={hoyISO()}
                  onChange={(iso) => setRecForm((f) => ({ ...f, statementDate: iso }))}
                  aria-label={t('bankrec.fechaDelEstado', 'Fecha del estado')} />
              </div>
              <div className="field">
                <label>{t('bankrec.statementBalance', 'Saldo según extracto bancario')}</label>
                <input type="number" step="0.01" placeholder="0.00" value={recForm.bankBalance} onChange={(e) => setRecForm((f) => ({ ...f, bankBalance: e.target.value }))} autoFocus />
              </div>
              {diferencia === 0 && (
                <div className="cfg-note info bank-gap"><Icon name="check" size={16} /><span>{t('bankrec.matches', 'Cuadra con tus libros.')}</span></div>
              )}
              {Boolean(diferencia) && (
                <div className="cfg-note warn bank-gap">
                  <span>{diferencia < 0
                    ? t('bankrec.bankHasLess', 'El banco tiene {{monto}} menos que tus libros. Si es una comisión, anótala y vuelves aquí.', { monto: dinero(-diferencia) })
                    : t('bankrec.bankHasMore', 'El banco tiene {{monto}} más que tus libros. Si es un interés, anótalo y vuelves aquí.', { monto: dinero(diferencia) })}</span>
                  {puedeAnotar && (
                    <Button size="sm" onClick={() => setAnotando({ cuenta: accountId, clase: diferencia < 0 ? 'comision' : 'interes', monto: Math.abs(diferencia), fecha: recForm.statementDate })}>
                      {diferencia < 0 ? t('bankrec.addFee', 'Anotar comisión') : t('bankrec.addInterest', 'Anotar interés')}
                    </Button>
                  )}
                </div>
              )}
              <div className="field">
                <label>{t('common.notes', 'Notas')} ({t('common.optional', 'opcional')})</label>
                <input value={recForm.notes} onChange={(e) => setRecForm((f) => ({ ...f, notes: e.target.value }))} />
              </div>
            </div>
            <div className="modal-foot">
              <Button onClick={() => setShowRec(false)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" disabled={guardando} onClick={submitRec} data-tour="rec-save">{t('bankrec.reconcile', 'Conciliar')}</Button>
            </div>
          </div>
        </div>
      )}
      {anotando && account && (
        <BankMovementDialog cuentas={[account]} fija inicial={anotando} onSave={guardarMovimiento} onClose={() => setAnotando(null)} />
      )}
    </div>
  );
}
