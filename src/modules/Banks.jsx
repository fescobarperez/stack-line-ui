// Stackline — Bancos & Cuentas. Datos reales del backend (sin mock):
//  · Cuentas   → /api/bank-accounts (useBankAccounts + createBankAccount)
//  · Movimientos → /api/bank-accounts/{id}/movements (merge de todas las cuentas)
//  · Transferencias → se registran como 2 movimientos (−origen / +destino) con una
//    referencia compartida; el historial se deriva de esos movimientos.
// El catálogo de bancos (con SWIFT/país) NO lo modela el backend: el banco es texto
// libre en la cuenta, por eso ese tab está oculto (pendiente backend).
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import DatePicker from '../components/DatePicker.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useTranslation } from 'react-i18next';
import { useBankAccounts } from '../hooks/useOperations.js';
import { createBankAccount, bankMovements, addBankMovement } from '../api/wave3.js';
import { hoyISO } from '../lib/fechas.js';
import { opcionesMovimiento, tipoMovimiento } from '../lib/movimientosBanco.js';
import { filtroBusqueda } from '../lib/encabezado.js';

const Qf = (n) => 'Q ' + Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const USDf = (n) => '$ ' + Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (a) => (a?.moneda === 'USD' ? USDf(a?.saldo) : Qf(a?.saldo));
const TODAY = hoyISO();

// Backend AccountResponse → shape del componente.
function mapAccount(a) {
  return {
    id: a.id,
    banco: a.bankName || '',
    tipo: a.accountType || 'monetaria',
    moneda: a.currency || 'GTQ',
    numero: a.accountNumber || a.accountCode || '',
    alias: a.alias || a.accountCode || '',
    saldo: Number(a.balance || 0),
    saldoContable: Number(a.bookBalance ?? a.balance ?? 0),
    estado: /inact/i.test(a.status || '') ? 'inactiva' : 'activa',
    fechaApertura: a.openedDate || '',
    ultimoMov: a.lastMovementDate || '',
  };
}

// Backend MovementResponse → shape del componente (amount con signo).
function mapMovement(m, accountId) {
  return {
    id: m.id,
    cuenta: m.bankAccountId ?? accountId,
    fecha: m.movementDate || '',
    descripcion: m.description || '',
    referencia: m.reference || '',
    tipo: m.movementType || '',
    monto: Number(m.amount || 0),
    saldo: Number(m.runningBalance || 0),
  };
}

const EMPTY_CTA = { banco:'', tipo:'monetaria', moneda:'GTQ', numero:'', alias:'', saldo:'' };
const EMPTY_TRF = { origen:'', destino:'', monto:'', concepto:'', fecha:'' };

export default function Banks({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab]   = useState('cuentas');
  const [search, setSearch]           = useState('');
  const [filterCuenta, setFilterCuenta] = useState('');
  const [filterTipo, setFilterTipo]     = useState('');
  const [drawerCuenta, setDrawerCuenta] = useState(null);
  const [showNuevaCuenta, setShowNuevaCuenta]               = useState(false);
  const [showNuevaTransferencia, setShowNuevaTransferencia] = useState(false);
  const [formCuenta, setFormCuenta] = useState(EMPTY_CTA);
  const [formTrf, setFormTrf]       = useState(EMPTY_TRF);
  const [saving, setSaving]         = useState(false);

  const { items: accountsRaw, loading, reload: reloadAccounts } = useBankAccounts();
  const accounts = useMemo(() => accountsRaw.map(mapAccount), [accountsRaw]);
  const accountIds = useMemo(() => accountsRaw.map(a => a.id).join(','), [accountsRaw]);

  // Movimientos de TODAS las cuentas (merge). Se recarga tras crear transferencia.
  const [movements, setMovements] = useState([]);
  const reloadMovements = useCallback(async () => {
    if (!accountsRaw.length) { setMovements([]); return; }
    const lists = await Promise.all(accountsRaw.map(a =>
      bankMovements(a.id)
        .then(r => (Array.isArray(r) ? r : (r?.content ?? [])).map(m => mapMovement(m, a.id)))
        .catch(() => [])
    ));
    setMovements(lists.flat());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountIds]);
  useEffect(() => { reloadMovements(); }, [reloadMovements]);

  const acctById = useMemo(() => Object.fromEntries(accounts.map(a => [a.id, a])), [accounts]);

  // Transferencias derivadas: movimientos tipo 'transferencia' agrupados por referencia.
  const transfers = useMemo(() => {
    const byRef = {};
    movements
      .filter(m => /transfer/i.test(m.tipo) && m.referencia)
      .forEach(m => { (byRef[m.referencia] ??= []).push(m); });
    return Object.entries(byRef).map(([ref, ms]) => {
      const out = ms.find(x => x.monto < 0);
      const inc = ms.find(x => x.monto > 0);
      const base = out || inc || ms[0];
      return {
        id: ref,
        fecha: base?.fecha || '',
        origen: out?.cuenta,
        destino: inc?.cuenta,
        monto: Math.abs(base?.monto || 0),
        concepto: base?.descripcion || '',
        estado: 'completada',
      };
    }).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  }, [movements]);

  const totalGTQ    = accounts.filter(a => a.moneda === 'GTQ' && a.estado === 'activa').reduce((s, a) => s + a.saldo, 0);
  const totalUSD    = accounts.filter(a => a.moneda === 'USD' && a.estado === 'activa').reduce((s, a) => s + a.saldo, 0);
  const diferencias = accounts.filter(a => a.saldo !== a.saldoContable && a.estado === 'activa').length;
  const movsHoy     = movements.filter(m => m.fecha === TODAY).length;

  const filteredMovs = useMemo(() => movements.filter(m => {
    if (filterCuenta && String(m.cuenta) !== String(filterCuenta)) return false;
    if (filterTipo   && m.tipo   !== filterTipo)   return false;
    const q = search.toLowerCase();
    if (q && !m.descripcion.toLowerCase().includes(q) && !m.referencia.toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')), [movements, search, filterCuenta, filterTipo]);

  // Los movimientos que dejan los filtros. La moneda va en su columna: hay cuentas en dólares.
  const bloquesMovs = () => [{
    titulo: t('banks.tabs.movements', 'Movimientos'), moneda: [6, 7], sinSimbolo: true,
    cabeceras: [t('common.date', 'Fecha'), t('banks.account', 'Cuenta'), t('common.description', 'Descripción'), t('common.reference', 'Referencia'),
      t('common.type', 'Tipo'), t('banks.currency', 'Moneda'), t('common.amount', 'Monto'), t('banks.balance', 'Saldo')],
    filas: filteredMovs.map(m => [m.fecha, acctById[m.cuenta]?.alias || String(m.cuenta), m.descripcion, m.referencia,
      tipoMovimiento(m.tipo, t).label, acctById[m.cuenta]?.moneda || '', m.monto, m.saldo]),
  }];
  const filtrosMovs = [
    [t('banks.account', 'Cuenta'), acctById[filterCuenta]?.alias ?? t('common.allFem', 'Todas')],
    [t('common.type', 'Tipo'), filterTipo ? tipoMovimiento(filterTipo, t).label : t('common.all', 'Todos')],
    filtroBusqueda(search),
  ];

  const movsDeCuenta = drawerCuenta
    ? movements.filter(m => String(m.cuenta) === String(drawerCuenta.id))
        .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')).slice(0, 8)
    : [];

  const canTransfer = formTrf.origen && formTrf.destino && formTrf.monto && formTrf.concepto
    && formTrf.origen !== formTrf.destino;

  const saveAccount = async () => {
    setSaving(true);
    try {
      await createBankAccount({
        accountCode: (formCuenta.numero || formCuenta.alias || '').trim(),
        bankName: formCuenta.banco.trim(),
        accountType: formCuenta.tipo,
        currency: formCuenta.moneda,
        accountNumber: formCuenta.numero.trim(),
        alias: formCuenta.alias.trim(),
        balance: Number(formCuenta.saldo || 0),
        status: 'activa',
      });
      pushToast(t('banks.accountCreated', 'Cuenta creada correctamente'), 'success');
      setShowNuevaCuenta(false);
      await reloadAccounts();
    } catch (err) {
      pushToast((t('banks.accountCreateError', 'No se pudo crear la cuenta') + ': ' + err.message), 'danger');
    } finally { setSaving(false); }
  };

  const saveTransfer = async () => {
    setSaving(true);
    const ref = `TRF-${Date.now()}`;
    const amount = Math.abs(Number(formTrf.monto || 0));
    const movementDate = formTrf.fecha || TODAY;
    try {
      await addBankMovement(formTrf.origen, { amount: -amount, movementType: 'transferencia', description: formTrf.concepto, reference: ref, movementDate });
      await addBankMovement(formTrf.destino, { amount:  amount, movementType: 'transferencia', description: formTrf.concepto, reference: ref, movementDate });
      pushToast(t('banks.transferRegistered', 'Transferencia registrada'), 'success');
      setShowNuevaTransferencia(false);
      await reloadAccounts();
      await reloadMovements();
    } catch (err) {
      pushToast((t('banks.transferError', 'No se pudo registrar la transferencia') + ': ' + err.message), 'danger');
    } finally { setSaving(false); }
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('banks.title', 'Bancos & Cuentas')}</h1>
          <p className="page-sub">{t('banks.subtitle', 'Gestión de cuentas bancarias y movimientos')}</p>
        </div>
        <div className="page-head-actions">
          <Button icon="transfer" variant="ghost" onClick={() => { setFormTrf(EMPTY_TRF); setShowNuevaTransferencia(true); }}>{t('banks.newTransfer', 'Transferencia')}
          </Button>
          <Button icon="plus" variant="accent" onClick={() => { setFormCuenta(EMPTY_CTA); setShowNuevaCuenta(true); }}>{t('banks.newAccount', 'Nueva cuenta')}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="stat-grid" style={{ marginBottom: 20 }}>
        <StatCard icon="cash"
          tone="pri"
          label={t('banks.totalGTQ', 'Saldo total GTQ')}
          value={Qf(totalGTQ)}
          trend={{ dir: 'up', label: <>{accounts.filter(a => a.moneda === 'GTQ' && a.estado === 'activa').length} {t('banks.activeAccounts', 'cuentas activas')}</> }}
        />
        <StatCard icon="cash"
          tone="ter"
          label={t('banks.totalUSD', 'Saldo total USD')}
          value={USDf(totalUSD)}
          trend={{ dir: 'up', label: <>{accounts.filter(a => a.moneda === 'USD' && a.estado === 'activa').length} {t('banks.activeAccounts', 'cuentas activas')}</> }}
        />
        <StatCard icon="alert"
          tone="sec"
          label={t('banks.accountingDiffs', 'Diferencias contables')}
          value={diferencias}
          trend={{ dir: diferencias > 0 ? 'down' : 'up', label: diferencias > 0 ? t('banks.requireReconciliation', 'Requieren conciliación') : t('banks.allReconciled', 'Todo conciliado') }}
        />
        <StatCard icon="transfer"
          tone="err"
          label={t('banks.movementsToday', 'Movimientos hoy')}
          value={movsHoy}
          trend={{ dir: 'up', label: <>{movements.length} {t('banks.totalMovements', 'en total')}</> }}
        />
      </div>

      {/* Tabs */}
      <div className="tabs">
        <div className={`tab ${tab === 'cuentas'        ? 'active' : ''}`} onClick={() => setTab('cuentas')}>
          {t('banks.tabs.accounts', 'Cuentas')} <span className="count">{accounts.filter(a => a.estado === 'activa').length}</span>
        </div>
        <div className={`tab ${tab === 'movimientos'    ? 'active' : ''}`} onClick={() => setTab('movimientos')}>
          {t('banks.tabs.movements', 'Movimientos')} <span className="count">{movements.length}</span>
        </div>
        <div className={`tab ${tab === 'transferencias' ? 'active' : ''}`} onClick={() => setTab('transferencias')}>
          {t('banks.tabs.transfers', 'Transferencias')} <span className="count">{transfers.length}</span>
        </div>
        <SlideIndicator />
      </div>

      {/* ── Cuentas ────────────────────────────────────────────── */}
      {tab === 'cuentas' && (
        <>
          {loading && accounts.length === 0 && <div className="empty" style={{ padding: 24 }}>{t('common.loading', 'Cargando…')}</div>}
          {!loading && accounts.length === 0 && <div className="empty" style={{ padding: 24 }}>{t('banks.noAccountsHint', 'Sin cuentas bancarias. Crea la primera con “Nueva cuenta”.')}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
            {accounts.map(a => {
              const diff = Math.abs(a.saldo - a.saldoContable);
              return (
                <div
                  key={a.id}
                  className="card"
                  style={{ cursor: 'pointer', opacity: a.estado === 'inactiva' ? 0.55 : 1, padding: 16 }}
                  onClick={() => setDrawerCuenta(a)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                    <div>
                      <div style={{ fontWeight: 500, fontSize: 14 }}>{a.alias}</div>
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {a.banco} · {a.tipo} · {a.moneda}
                      </div>
                    </div>
                    {a.estado === 'inactiva'
                      ? <StatusBadge>{t('banks.accountInactive', 'Inactiva')}</StatusBadge>
                      : <StatusBadge tone="success">{t('banks.accountActive', 'Activa')}</StatusBadge>}
                  </div>
                  <div className="code" style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
                    {a.numero}
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 400, fontFamily: 'var(--mono)', color: 'var(--accent)' }}>
                    {fmt(a)}
                  </div>
                  {diff > 0 && (
                    <div className="delta dn" style={{ marginTop: 6 }}>
                      {t('banks.accountingDiff', 'Diferencia contable')}: {Qf(diff)}
                    </div>
                  )}
                  {a.ultimoMov && <div className="muted" style={{ fontSize: 11, marginTop: 8 }}>{t('banks.lastMov', 'Último mov.')}: {a.ultimoMov}</div>}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ── Movimientos ────────────────────────────────────────── */}
      {tab === 'movimientos' && (
        <div className="card">
          <div className="filterbar">
            <div style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Icon name="search" size={13} style={{ position: 'absolute', left: 9, color: 'var(--muted)', pointerEvents: 'none' }} />
              <input
                className="input"
                style={{ paddingLeft: 28, width: '100%' }}
                placeholder={t('banks.searchMovements', 'Buscar descripción o referencia…')}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <Autocomplete value={filterCuenta} onChange={(id) => setFilterCuenta(id == null ? '' : String(id))}
              options={accounts.map((a) => ({ id: a.id, name: a.alias }))}
              placeholder={t('banks.allAccounts', 'Todas las cuentas')}
              emptyText={t('banks.noAccounts', 'Sin cuentas')}
              aria-label={t('banks.account', 'Cuenta')} />
            <Autocomplete value={filterTipo} onChange={(id) => setFilterTipo(id == null ? '' : String(id))}
              options={opcionesMovimiento(t)}
              placeholder={t('banks.allTypes', 'Todos los tipos')}
              emptyText={t('common.noMatches', 'Sin coincidencias')} aria-label={t('common.type', 'Tipo')} />
            <ExportMenu variant="ghost" size="sm" nombre={`movimientos-bancarios-${hoyISO()}`} titulo={t('exportar.movimientosBancarios', 'Movimientos bancarios')}
              filtros={filtrosMovs} bloques={bloquesMovs} pushToast={pushToast} />
          </div>
          <table className="mtable tbl-stack">
            <thead>
              <tr>
                <th>{t('common.date', 'Fecha')}</th>
                <th>{t('banks.account', 'Cuenta')}</th>
                <th>{t('common.description', 'Descripción')}</th>
                <th>{t('common.reference', 'Referencia')}</th>
                <th>{t('common.type', 'Tipo')}</th>
                <th className="num">{t('common.amount', 'Monto')}</th>
                <th className="num">{t('banks.balance', 'Saldo')}</th>
              </tr>
            </thead>
            <tbody>
              {filteredMovs.map(m => {
                const cta = acctById[m.cuenta];
                return (
                  <tr key={m.id}>
                    <td className="muted">{m.fecha}</td>
                    <td>{cta?.alias || m.cuenta}</td>
                    <td style={{ fontWeight: 500 }}>{m.descripcion}</td>
                    <td className="code muted">{m.referencia}</td>
                    <td><span className={`badge-m3 ${tipoMovimiento(m.tipo, t).tone}`}>{tipoMovimiento(m.tipo, t).label}</span></td>
                    <td className="num" style={{ fontWeight: 500, color: m.monto>= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {m.monto >= 0 ? '+' : ''}{Qf(Math.abs(m.monto))}
                    </td>
                    <td className="num mono">{Qf(m.saldo)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredMovs.length === 0 && (
            <div className="muted" style={{ textAlign: 'center', padding: '32px 0', fontSize: 14 }}>
              {t('banks.noMovementsFilter', 'Sin movimientos para los filtros seleccionados.')}
            </div>
          )}
        </div>
      )}

      {/* ── Transferencias ─────────────────────────────────────── */}
      {tab === 'transferencias' && (
        <div className="card">
          <div className="card-head">
            <h3>{t('banks.transferHistory', 'Historial de transferencias')}</h3>
            <Button icon="plus" variant="accent" size="sm" onClick={() => { setFormTrf(EMPTY_TRF); setShowNuevaTransferencia(true); }}>{t('banks.newTransferTitle', 'Nueva transferencia')}
            </Button>
          </div>
          <table className="mtable tbl-stack">
            <thead>
              <tr>
                <th>{t('common.reference', 'Referencia')}</th>
                <th>{t('common.date', 'Fecha')}</th>
                <th>{t('banks.origin', 'Origen')}</th>
                <th>{t('banks.destination', 'Destino')}</th>
                <th>{t('banks.concept', 'Concepto')}</th>
                <th className="num">{t('common.amount', 'Monto')}</th>
                <th>{t('common.status', 'Estado')}</th>
              </tr>
            </thead>
            <tbody>
              {transfers.map(t_ => (
                <tr key={t_.id}>
                  <td className="code">{t_.id}</td>
                  <td className="muted">{t_.fecha}</td>
                  <td>{acctById[t_.origen]?.alias || t_.origen || '—'}</td>
                  <td>{acctById[t_.destino]?.alias || t_.destino || '—'}</td>
                  <td>{t_.concepto}</td>
                  <td className="num mono">{Qf(t_.monto)}</td>
                  <td><StatusBadge tone="success">{t('banks.completed', 'Completada')}</StatusBadge></td>
                </tr>
              ))}
            </tbody>
          </table>
          {transfers.length === 0 && (
            <div className="muted" style={{ textAlign: 'center', padding: '32px 0', fontSize: 14 }}>
              {t('banks.noTransfers', 'Sin transferencias registradas.')}
            </div>
          )}
        </div>
      )}

      {/* ── Drawer: Detalle de cuenta ─────────────────────────── */}
      {drawerCuenta && (
        <div className="drawer-overlay" onClick={() => setDrawerCuenta(null)}>
          <div className="drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>{drawerCuenta.alias}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {drawerCuenta.banco} · {drawerCuenta.tipo} · {drawerCuenta.moneda}
                </div>
              </div>
              <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={() => setDrawerCuenta(null)}><Icon name="close" /></button>
            </div>
            <div className="drawer-body">
              <StatCard icon="cash"
                tone="pri" style={{ marginBottom: 20 }}
                label={t('banks.currentBalance', 'Saldo actual')}
                value={fmt(drawerCuenta)}
                trend={drawerCuenta.saldo !== drawerCuenta.saldoContable
                  ? { dir: 'down', label: <>{t('banks.bookBalance', 'Saldo contable')}: {Qf(drawerCuenta.saldoContable)}</> }
                  : null}
              />

              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', fontSize: 12, marginBottom: 20 }}>
                <div className="muted">{t('banks.accountNumber', 'N.° de cuenta')}</div>  <div className="code">{drawerCuenta.numero}</div>
                <div className="muted">{t('common.type', 'Tipo')}</div>            <div style={{ textTransform: 'capitalize' }}>{drawerCuenta.tipo}</div>
                <div className="muted">{t('banks.currency', 'Moneda')}</div>          <div>{drawerCuenta.moneda}</div>
                <div className="muted">{t('common.status', 'Estado')}</div>          <div>{drawerCuenta.estado === 'inactiva'
                  ? <StatusBadge>{t('banks.accountInactive', 'Inactiva')}</StatusBadge>
                  : <StatusBadge tone="success">{t('banks.accountActive', 'Activa')}</StatusBadge>}</div>
                <div className="muted">{t('banks.openingDate', 'Apertura')}</div>        <div>{drawerCuenta.fechaApertura || '—'}</div>
                <div className="muted">{t('banks.lastMov', 'Último mov.')}</div>     <div>{drawerCuenta.ultimoMov || '—'}</div>
              </div>

              <div style={{ fontWeight: 500, fontSize: 12, marginBottom: 8 }}>{t('banks.recentMovements', 'Últimos movimientos')}</div>
              <table className="mtable tbl-stack">
                <thead><tr><th>{t('common.date', 'Fecha')}</th><th>{t('common.description', 'Descripción')}</th><th className="num">{t('common.amount', 'Monto')}</th></tr></thead>
                <tbody>
                  {movsDeCuenta.map(m => (
                    <tr key={m.id}>
                      <td className="muted">{m.fecha}</td>
                      <td>{m.descripcion}</td>
                      <td className="num" style={{ fontWeight: 500, color: m.monto>= 0 ? 'var(--success)' : 'var(--danger)' }}>
                        {m.monto >= 0 ? '+' : ''}{Qf(Math.abs(m.monto))}
                      </td>
                    </tr>
                  ))}
                  {movsDeCuenta.length === 0 && (
                    <tr><td colSpan={3} className="muted" style={{ textAlign: 'center', padding: '12px 0' }}>{t('banks.noMovements', 'Sin movimientos')}</td></tr>
                  )}
                </tbody>
              </table>

              <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
                <Button icon="transfer" variant="ghost" size="sm" style={{ flex: 1 }} onClick={() => { setDrawerCuenta(null); setFormTrf({ ...EMPTY_TRF, origen: drawerCuenta.id }); setShowNuevaTransferencia(true); }}>{t('banks.transfer', 'Transferir')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Nueva cuenta ───────────────────────────────── */}
      {showNuevaCuenta && (
        <div className="modal-overlay" onClick={() => setShowNuevaCuenta(false)}>
          <div className="modal" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <span>{t('banks.newBankAccount', 'Nueva cuenta bancaria')}</span>
              <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={() => setShowNuevaCuenta(false)}><Icon name="close" /></button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="field span-2">
                  <label>{t('banks.aliasName', 'Alias / Nombre')}</label>
                  <input
                    placeholder={t('banks.aliasPlaceholder', 'Ej. Cuenta Principal GTQ')}
                    value={formCuenta.alias}
                    onChange={e => setFormCuenta(f => ({ ...f, alias: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>{t('banks.bank', 'Banco')}</label>
                  <input
                    placeholder={t('banks.bankPlaceholder', 'Ej. Banco Industrial')}
                    value={formCuenta.banco}
                    onChange={e => setFormCuenta(f => ({ ...f, banco: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>{t('common.type', 'Tipo')}</label>
                  <Autocomplete value={formCuenta.tipo}
                    onChange={(id) => setFormCuenta(f => ({ ...f, tipo: id == null ? '' : String(id) }))}
                    options={[{ id: 'monetaria', name: t('banks.types.monetary', 'Monetaria') }, { id: 'ahorro', name: t('banks.types.savings', 'Ahorro') }, { id: 'inversion', name: t('banks.types.investment', 'Inversión') }]}
                    allowClear={false}
                    emptyText={t('common.noMatches', 'Sin coincidencias')}
                    aria-label={t('banks.tipoDeCuenta', 'Tipo de cuenta')} />
                </div>
                <div className="field">
                  <label>{t('banks.accountNumber', 'N.° de cuenta')}</label>
                  <input
                    placeholder="0000000-0"
                    value={formCuenta.numero}
                    onChange={e => setFormCuenta(f => ({ ...f, numero: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>{t('banks.currency', 'Moneda')}</label>
                  <Autocomplete value={formCuenta.moneda}
                    onChange={(id) => setFormCuenta(f => ({ ...f, moneda: id == null ? '' : String(id) }))}
                    options={[{ id: 'GTQ', name: 'GTQ — Quetzal' }, { id: 'USD', name: t('banks.usd', 'USD — Dólar') }]}
                    allowClear={false}
                    emptyText={t('common.noMatches', 'Sin coincidencias')}
                    aria-label={t('banks.tipoDeMovimiento', 'Tipo de movimiento')} />
                </div>
                <div className="field span-2">
                  <label>{t('banks.openingBalance', 'Saldo inicial')}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={formCuenta.saldo}
                    onChange={e => setFormCuenta(f => ({ ...f, saldo: e.target.value }))}
                  />
                </div>
              </div>
            </div>
            <div className="modal-foot">
              <Button variant="ghost" onClick={() => setShowNuevaCuenta(false)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" disabled={saving || !formCuenta.alias || !formCuenta.banco || !formCuenta.numero} onClick={saveAccount}>
                {t('banks.createAccount', 'Crear cuenta')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Nueva transferencia ────────────────────────── */}
      {showNuevaTransferencia && (
        <div className="modal-overlay" onClick={() => setShowNuevaTransferencia(false)}>
          <div className="modal" style={{ width: 440 }} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <span>{t('banks.newTransferTitle', 'Nueva transferencia')}</span>
              <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={() => setShowNuevaTransferencia(false)}><Icon name="close" /></button>
            </div>
            <div className="modal-body">
              <div className="form-grid">
                <div className="field span-2">
                  <label>{t('banks.originAccount', 'Cuenta origen')}</label>
                  <Autocomplete value={formTrf.origen} onChange={(id) => setFormTrf((f) => ({ ...f, origen: id == null ? '' : String(id) }))}
                    options={accounts.filter((a) => a.estado === 'activa').map((a) => ({ id: a.id, name: `${a.alias} (${a.moneda})` }))}
                    placeholder={t('common.selectDots', 'Seleccionar…')}
                    emptyText={t('banks.noAccounts', 'Sin cuentas')}
                    aria-label={t('banks.from', 'Cuenta origen')} />
                </div>
                <div className="field span-2">
                  <label>{t('banks.destinationAccount', 'Cuenta destino')}</label>
                  <Autocomplete value={formTrf.destino} onChange={(id) => setFormTrf((f) => ({ ...f, destino: id == null ? '' : String(id) }))}
                    options={accounts.filter((a) => a.estado === 'activa' && String(a.id) !== String(formTrf.origen)).map((a) => ({ id: a.id, name: `${a.alias} (${a.moneda})` }))}
                    placeholder={t('common.selectDots', 'Seleccionar…')}
                    emptyText={t('banks.noAccounts', 'Sin cuentas')}
                    aria-label={t('banks.to', 'Cuenta destino')} />
                </div>
                <div className="field">
                  <label>{t('common.amount', 'Monto')}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={formTrf.monto}
                    onChange={e => setFormTrf(f => ({ ...f, monto: e.target.value }))}
                  />
                  {formTrf.origen && acctById[formTrf.origen] && (
                    <div className="muted" style={{ fontSize: 11 }}>
                      {t('banks.available', 'Disponible')}: {fmt(acctById[formTrf.origen])}
                    </div>
                  )}
                </div>
                <div className="field">
                  <label>{t('common.date', 'Fecha')}</label>
                  <DatePicker value={formTrf.fecha} onChange={(iso) => setFormTrf((f) => ({ ...f, fecha: iso }))}
                    aria-label={t('common.date', 'Fecha')} />
                </div>
                <div className="field span-2">
                  <label>{t('banks.concept', 'Concepto')}</label>
                  <input
                    placeholder={t('banks.conceptPlaceholder', 'Descripción del traslado…')}
                    value={formTrf.concepto}
                    onChange={e => setFormTrf(f => ({ ...f, concepto: e.target.value }))}
                  />
                </div>
              </div>
            </div>
            <div className="modal-foot">
              <Button variant="ghost" onClick={() => setShowNuevaTransferencia(false)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button disabled={saving || !canTransfer} onClick={saveTransfer}>
                {t('banks.register', 'Registrar')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
