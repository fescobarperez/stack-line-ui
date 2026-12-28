// Stackline — Bancos & Cuentas. Datos reales del backend (sin mock):
//  · Cuentas   → /api/bank-accounts (se crean y se corrigen)
//  · Movimientos → /api/bank-accounts/{id}/movements (merge de todas las cuentas);
//    una comisión o un interés se anotan ahí mismo, con su partida
//  · Transferencias → /api/bank-accounts/transfers deja 2 movimientos (−origen /
//    +destino) con una referencia compartida; el historial se deriva de ellos.
// El catálogo de bancos (con SWIFT/país) NO lo modela el backend: el banco es texto
// libre en la cuenta, por eso ese tab está oculto (pendiente backend).
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import SlideIndicator from '../components/SlideIndicator.jsx';
import BankAccountDialog from '../components/BankAccountDialog.jsx';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import BankMovementDialog from '../components/BankMovementDialog.jsx';
import BankTransferDialog from '../components/BankTransferDialog.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Icon from '../components/Icon.jsx';
import Button from '../components/Button.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import StatCard from '../components/StatCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useTranslation } from 'react-i18next';
import { useAccounts } from '../hooks/useAccounting.js';
import { useBankAccounts } from '../hooks/useOperations.js';
import { sessionUser } from '../api/auth.js';
import { addBankMovement, createBankAccount, bankMovements, transferBetweenBanks, updateBankAccount } from '../api/wave3.js';
import { hoyISO } from '../lib/fechas.js';
import { enMoneda, opcionesMovimiento, tipoMovimiento } from '../lib/movimientosBanco.js';
import { hasPerm } from '../lib/patients.js';
import { filtroBusqueda } from '../lib/encabezado.js';
import { useTourScreen } from '../tours/TourContext.js';

const fmt = (a) => enMoneda(a?.saldo, a?.moneda);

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
    // De su última conciliación; null si nunca se ha hecho una.
    diferencia: a.lastDifference == null ? null : Number(a.lastDifference),
    conciliada: a.lastStatementDate || '',
    contable: a.glAccountId ?? null,
    estado: /inact/i.test(a.status || '') ? 'inactiva' : 'activa',
    fechaApertura: a.openedDate || '',
    ultimoMov: a.lastMovementDate || '',
    recibe: [a.receivesCard && 'tarjeta', a.receivesTransfer && 'transferencia'].filter(Boolean),
    delErp: a,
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

export default function Banks({ pushToast }) {
  const { t } = useTranslation();
  const [tab, setTab]   = useState('cuentas');
  const [search, setSearch]           = useState('');
  const [filterCuenta, setFilterCuenta] = useState('');
  const [filterTipo, setFilterTipo]     = useState('');
  const [abierta, setAbierta]   = useState(null);   // id de la cuenta del panel
  const [dialogo, setDialogo]   = useState(null);   // { cuenta }: la del ERP, o null si es nueva
  const [anotando, setAnotando] = useState(null);   // { cuenta }: el id que ya viene elegido, si hay
  const [traslado, setTraslado] = useState(null);   // { origen }: el id que ya viene elegido, si hay

  const { items: accountsRaw, loading, reload: reloadAccounts } = useBankAccounts();
  const { items: contables } = useAccounts();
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
  const drawerCuenta = acctById[abierta] ?? null;
  const puedeEditar = useMemo(() => hasPerm(sessionUser()?.perms || ['*'], 'banks', 'editar'), []);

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
        entra: inc ? inc.monto : null,
        concepto: base?.descripcion || '',
        // Las de antes se mandaban en dos partes, y la segunda podía no llegar.
        completa: Boolean(out && inc),
      };
    }).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  }, [movements]);

  const totalGTQ    = accounts.filter(a => a.moneda === 'GTQ' && a.estado === 'activa').reduce((s, a) => s + a.saldo, 0);
  const totalUSD    = accounts.filter(a => a.moneda === 'USD' && a.estado === 'activa').reduce((s, a) => s + a.saldo, 0);
  const activas     = accounts.filter(a => a.estado === 'activa');
  const diferencias = activas.filter(a => a.diferencia).length;
  const sinConciliar = activas.filter(a => a.diferencia == null).length;
  const movsHoy     = movements.filter(m => m.fecha === hoyISO()).length;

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

  const contableDe = (a) => {
    if (!a.contable) return t('banks.ledgerDefault', 'La general de bancos');
    const c = contables.find((x) => x.id === a.contable);
    return c ? `${c.code} · ${c.name}` : '—';
  };

  const saveAccount = async (datos) => {
    const { cuenta } = dialogo;
    try {
      await (cuenta ? updateBankAccount(cuenta.id, datos) : createBankAccount(datos));
      pushToast(cuenta ? t('banks.accountUpdated', 'Cuenta actualizada') : t('banks.accountCreated', 'Cuenta creada correctamente'), 'success');
      setDialogo(null);
      await reloadAccounts();
    } catch (err) {
      pushToast(`${cuenta ? t('banks.accountUpdateError', 'No se pudo actualizar la cuenta') : t('banks.accountCreateError', 'No se pudo crear la cuenta')}: ${err.message}`, 'danger');
    }
  };

  const saveTransfer = async (datos) => {
    try {
      await transferBetweenBanks(datos);
      pushToast(t('banks.transferRegistered', 'Transferencia registrada'), 'success');
      setTraslado(null);
      await Promise.all([reloadAccounts(), reloadMovements()]);
    } catch (err) {
      pushToast((t('banks.transferError', 'No se pudo registrar la transferencia') + ': ' + err.message), 'danger');
    }
  };

  const saveMovement = async (cuentaId, datos) => {
    try {
      await addBankMovement(cuentaId, datos);
      pushToast(t('banks.note.saved', 'Movimiento registrado'), 'success');
      setAnotando(null);
      await Promise.all([reloadAccounts(), reloadMovements()]);
    } catch (err) {
      pushToast(t('banks.note.failed', 'No se pudo registrar el movimiento') + ': ' + err.message, 'danger');
    }
  };

  const nuevaCuenta = () => setDialogo({ cuenta: null });
  const nuevaTransferencia = () => setTraslado({ origen: '' });

  // Para el recorrido guiado (tours/banks.js). Los diálogos agregan lo suyo.
  useTourScreen({
    busy: Boolean(dialogo || traslado || anotando || drawerCuenta),
    creandoCuenta: Boolean(dialogo && !dialogo.cuenta),
    transfiriendo: Boolean(traslado),
    verPestana: setTab,
    nuevaCuenta,
    cerrarCuenta: () => setDialogo(null),
    nuevaTransferencia,
    cerrarTransferencia: () => setTraslado(null),
  });

  return (
    <div className="page">
      {/* Header */}
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('banks.title', 'Bancos & Cuentas')}</h1>
          <p className="page-sub">{t('banks.subtitle', 'Gestión de cuentas bancarias y movimientos')}</p>
        </div>
        <div className="page-head-actions">
          <Button icon="receipt" variant="ghost" onClick={() => setAnotando({})} data-tour="ban-note">{t('banks.note.title', 'Comisión o interés')}
          </Button>
          <Button icon="transfer" variant="ghost" onClick={nuevaTransferencia} data-tour="ban-transfer">{t('banks.newTransfer', 'Transferencia')}
          </Button>
          <Button icon="plus" variant="accent" onClick={nuevaCuenta} data-tour="ban-new">{t('banks.newAccount', 'Nueva cuenta')}
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="stat-grid" style={{ marginBottom: 20 }} data-tour="ban-figures">
        <StatCard icon="cash"
          tone="pri"
          label={t('banks.totalGTQ', 'Saldo total GTQ')}
          value={enMoneda(totalGTQ, 'GTQ')}
          trend={{ dir: 'up', label: <>{accounts.filter(a => a.moneda === 'GTQ' && a.estado === 'activa').length} {t('banks.activeAccounts', 'cuentas activas')}</> }}
        />
        <StatCard icon="cash"
          tone="ter"
          label={t('banks.totalUSD', 'Saldo total USD')}
          value={enMoneda(totalUSD, 'USD')}
          trend={{ dir: 'up', label: <>{accounts.filter(a => a.moneda === 'USD' && a.estado === 'activa').length} {t('banks.activeAccounts', 'cuentas activas')}</> }}
        />
        <StatCard icon="alert"
          tone="sec"
          label={t('banks.bankDiffs', 'Diferencias con el banco')}
          value={diferencias}
          trend={{ dir: diferencias > 0 ? 'down' : 'up', label: diferencias > 0 ? t('banks.inLastReconciliation', 'En su última conciliación')
            : sinConciliar > 0 ? t('banks.neverReconciled', 'Sin conciliar todavía: {{n}}', { n: sinConciliar }) : t('banks.noDiffs', 'Sin diferencias') }}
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
          {t('banks.tabs.accounts', 'Cuentas')} <span className="count">{activas.length}</span>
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
            {accounts.map(a => (
                <div
                  key={a.id}
                  className="card"
                  style={{ cursor: 'pointer', opacity: a.estado === 'inactiva' ? 0.55 : 1, padding: 16 }}
                  onClick={() => setAbierta(a.id)}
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
                  {Boolean(a.diferencia) && (
                    <div className="delta dn" style={{ marginTop: 6 }}>
                      {t('banks.bankDiff', 'Diferencia con el banco')}: {enMoneda(a.diferencia, a.moneda)}
                    </div>
                  )}
                  {a.recibe.length > 0 && <div className="bank-gets">{t('banks.gets', 'Recibe')}: {a.recibe.map((m) => etiquetaMetodoPago(m, t)).join(', ')}</div>}
                  {a.ultimoMov && <div className="muted" style={{ fontSize: 11, marginTop: 8 }}>{t('banks.lastMov', 'Último mov.')}: {a.ultimoMov}</div>}
                </div>
            ))}
          </div>
        </>
      )}

      {/* ── Movimientos ────────────────────────────────────────── */}
      {tab === 'movimientos' && (
        <div className="card" data-tour="ban-movements">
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
                      {m.monto >= 0 ? '+' : '−'}{enMoneda(Math.abs(m.monto), cta?.moneda)}
                    </td>
                    <td className="num mono">{enMoneda(m.saldo, cta?.moneda)}</td>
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
        <div className="card" data-tour="ban-transfers">
          <div className="card-head">
            <h3>{t('banks.transferHistory', 'Historial de transferencias')}</h3>
            <Button icon="plus" variant="accent" size="sm" onClick={nuevaTransferencia}>{t('banks.newTransferTitle', 'Nueva transferencia')}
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
                  <td className="num mono">
                    {enMoneda(t_.monto, acctById[t_.origen ?? t_.destino]?.moneda)}
                    {t_.completa && t_.entra !== t_.monto && <div className="muted">{t('banks.arrived', 'Llegaron {{monto}}', { monto: enMoneda(t_.entra, acctById[t_.destino]?.moneda) })}</div>}
                  </td>
                  <td>{t_.completa ? <StatusBadge tone="success">{t('banks.completed', 'Completada')}</StatusBadge>
                    : <StatusBadge tone="danger">{t('banks.incomplete', 'Incompleta')}</StatusBadge>}</td>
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
        <div className="drawer-overlay" onClick={() => setAbierta(null)}>
          <div className="drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>{drawerCuenta.alias}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {drawerCuenta.banco} · {drawerCuenta.tipo} · {drawerCuenta.moneda}
                </div>
              </div>
              <button className="icon-btn" aria-label={t('common.close', 'Cerrar')} onClick={() => setAbierta(null)}><Icon name="close" /></button>
            </div>
            <div className="drawer-body">
              <StatCard icon="cash"
                tone="pri" style={{ marginBottom: 20 }}
                label={t('banks.currentBalance', 'Saldo actual')}
                value={fmt(drawerCuenta)}
                trend={drawerCuenta.diferencia
                  ? { dir: 'down', label: <>{t('banks.bankDiff', 'Diferencia con el banco')}: {enMoneda(drawerCuenta.diferencia, drawerCuenta.moneda)}</> }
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
                <div className="muted">{t('banks.lastReconciliation', 'Última conciliación')}</div> <div>{drawerCuenta.conciliada || '—'}</div>
                <div className="muted">{t('banks.ledgerAccount', 'Cuenta contable')}</div> <div>{contableDe(drawerCuenta)}</div>
                <div className="muted">{t('banks.getsSales', 'Recibe de las ventas')}</div> <div>{drawerCuenta.recibe.map((m) => etiquetaMetodoPago(m, t)).join(', ') || '—'}</div>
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
                        {m.monto >= 0 ? '+' : '−'}{enMoneda(Math.abs(m.monto), drawerCuenta.moneda)}
                      </td>
                    </tr>
                  ))}
                  {movsDeCuenta.length === 0 && (
                    <tr><td colSpan={3} className="muted" style={{ textAlign: 'center', padding: '12px 0' }}>{t('banks.noMovements', 'Sin movimientos')}</td></tr>
                  )}
                </tbody>
              </table>

              <div className="bank-actions">
                {drawerCuenta.estado === 'activa' && <Button icon="receipt" variant="ghost" size="sm" onClick={() => { setAbierta(null); setAnotando({ cuenta: drawerCuenta.id }); }}>{t('banks.note.title', 'Comisión o interés')}
                </Button>}
                {drawerCuenta.estado === 'activa' && <Button icon="transfer" variant="ghost" size="sm" onClick={() => { setAbierta(null); setTraslado({ origen: drawerCuenta.id }); }}>{t('banks.transfer', 'Transferir')}
                </Button>}
                {puedeEditar && <Button icon="edit" variant="ghost" size="sm" onClick={() => setDialogo({ cuenta: drawerCuenta.delErp })}>{t('common.edit', 'Editar')}
                </Button>}
              </div>
            </div>
          </div>
        </div>
      )}

      {dialogo && (
        <BankAccountDialog cuenta={dialogo.cuenta} contables={contables} onSave={saveAccount} onClose={() => setDialogo(null)}
          otras={accounts.map((a) => a.delErp)}
          conMovimientos={Boolean(dialogo.cuenta) && movements.some((m) => m.cuenta === dialogo.cuenta.id)} />
      )}
      {anotando && (
        <BankMovementDialog cuentas={activas.map((a) => a.delErp)} inicial={anotando} onSave={saveMovement} onClose={() => setAnotando(null)} />
      )}
      {traslado && (
        <BankTransferDialog cuentas={activas.map((a) => a.delErp)} origen={traslado.origen} onSave={saveTransfer} onClose={() => setTraslado(null)} />
      )}
    </div>
  );
}
