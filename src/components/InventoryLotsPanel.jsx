// Inventario → Lotes & vencimientos: saldos por lote y sucursal, con el
// semáforo de vencimiento, la traza de cada lote, la cuarentena y la baja.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import Autocomplete from './Autocomplete.jsx';
import DataTable from './DataTable.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import StatusBadge from './StatusBadge.jsx';
import { lotMovements, setLotStatus, writeOffLot } from '../api/inventory.js';
import { fechaISO } from '../lib/fechas.js';
import { MOVEMENT_TYPES, fechaCorta, filterLots, lotState, placeLabel } from '../lib/lots.js';

const qty = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });

export function LotStateBadge({ row, thresholds }) {
  const { t } = useTranslation();
  const s = lotState(row, thresholds);
  const labels = {
    expired: t('lots.state.expired', 'Vencido'),
    quarantine: t('lots.state.quarantine', 'Cuarentena'),
    retired: t('lots.state.retired', 'Retirado'),
    critical: t('lots.state.critical', 'Vence pronto'),
    warning: t('lots.state.warning', 'Atención'),
    ok: t('lots.state.ok', 'Vigente'),
    noExpiry: t('lots.state.noExpiry', 'Sin vencimiento'),
  };
  return <StatusBadge tone={s.variant}>{labels[s.key]}</StatusBadge>;
}

export function MovementBadge({ type }) {
  const { t } = useTranslation();
  const m = MOVEMENT_TYPES[type];
  if (!m) return <span className="badge-m3 neutral">{type}</span>;
  return (
    <span className={`badge-m3 ${m.variant}`}>
      <Icon name={m.icon} size={14} />{t(`lots.movement.${type}`, m.label)}
    </span>
  );
}

/** La traza de un lote: entradas y salidas, en qué sucursal, por qué documento y quién. */
function LotTraceModal({ lot, onClose }) {
  const { t } = useTranslation();
  const [state, setState] = useState({ rows: [], loading: true, error: null });
  React.useEffect(() => {
    let vivo = true;
    lotMovements(lot.lotId)
      .then((rows) => { if (vivo) setState({ rows: Array.isArray(rows) ? rows : [], loading: false, error: null }); })
      .catch((e) => { if (vivo) setState({ rows: [], loading: false, error: e }); });
    return () => { vivo = false; };
  }, [lot.lotId]);

  const columns = [
    { key: 'createdAt', header: t('inventory.headers.date', 'Fecha'), card: 'subtitle',
      render: (m) => (m.createdAt ? fechaISO(m.createdAt) : '—') },
    { key: 'movementType', header: t('inventory.headers.type', 'Tipo'), card: 'title',
      render: (m) => <MovementBadge type={m.movementType} /> },
    { key: 'branchName', header: t('locations.where', 'Ubicación'), render: (m) => placeLabel(m, t) },
    { key: 'quantity', header: t('inventory.headers.quantity', 'Cantidad'), align: 'right', card: 'amount',
      render: (m) => (
        <span className={Number(m.quantity) > 0 ? 'lots-qty-in' : 'lots-qty-out'}>
          {Number(m.quantity) > 0 ? '+' : ''}{qty(m.quantity)}
        </span>
      ) },
    { key: 'refId', header: t('inventory.headers.reference', 'Referencia'), mono: true, hideOnTablet: true,
      render: (m) => m.refId || '—' },
    { key: 'userName', header: t('inventory.headers.user', 'Usuario'), hideOnTablet: true,
      render: (m) => m.userName || '—' },
  ];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>{t('lots.trace.title', 'Traza del lote {{code}}', { code: lot.code })}</h3>
            <div className="muted body-small">{lot.productName} · {t('lots.expires', 'Vence')} {fechaCorta(lot.expiry)}</div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body lots-trace-body">
          {state.error ? (
            <p className="muted lots-empty">{t('lots.trace.error', 'No se pudo cargar la traza del lote.')}</p>
          ) : (
            <DataTable rowKey={(m) => m.id} columns={columns} rows={state.rows} loading={state.loading}
              density="compact" empty={t('lots.trace.empty', 'Sin movimientos')} emptyIcon="box" />
          )}
        </div>
        <div className="modal-foot">
          <Button onClick={onClose}>{t('common.close', 'Cerrar')}</Button>
        </div>
      </div>
    </div>
  );
}

export default function InventoryLotsPanel({ rows, loading, error, onReload, branches = [], thresholds, pushToast }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [range, setRange] = useState('all');
  const [branchId, setBranchId] = useState(null);
  const [q, setQ] = useState('');
  const [trace, setTrace] = useState(null);
  const [busy, setBusy] = useState(null);

  const visibles = useMemo(() => filterLots(rows, { range, branchId, q }), [rows, range, branchId, q]);

  const ranges = [
    ['all', t('common.all', 'Todos')],
    ['expired', t('lots.range.expired', 'Vencidos')],
    [thresholds.critical, t('lots.range.days', '≤ {{n}} días', { n: thresholds.critical })],
    [thresholds.warning, t('lots.range.days', '≤ {{n}} días', { n: thresholds.warning })],
  ].filter((r, i, all) => all.findIndex((x) => x[0] === r[0]) === i);

  const toggleQuarantine = async (lot) => {
    const nuevo = lot.status === 'cuarentena' ? 'activo' : 'cuarentena';
    setBusy(lot.lotId);
    try {
      await setLotStatus(lot.lotId, nuevo);
      pushToast?.(nuevo === 'cuarentena'
        ? t('lots.quarantined', 'Lote {{code}} en cuarentena: no saldrá solo', { code: lot.code })
        : t('lots.activated', 'Lote {{code}} activo de nuevo', { code: lot.code }), 'success');
      await onReload();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setBusy(null);
    }
  };

  const writeOff = async (lot) => {
    const ok = await confirm({
      title: t('lots.writeOff.title', 'Dar de baja el lote'),
      message: t('lots.writeOff.message', 'Se dan de baja {{qty}} {{unit}} del lote {{code}} de {{product}} en {{branch}}. Queda en el kárdex como baja por vencimiento y no se puede deshacer.', {
        qty: qty(lot.quantity), unit: lot.unit || '', code: lot.code, product: lot.productName, branch: placeLabel(lot, t),
      }),
      confirmLabel: t('lots.writeOff.confirm', 'Dar de baja'),
      danger: true,
      icon: 'trash',
    });
    if (!ok) return;
    setBusy(lot.lotId);
    try {
      await writeOffLot(lot.lotId, { branchId: lot.branchId, locationId: lot.locationId ?? null });
      pushToast?.(t('lots.writeOff.done', 'Lote {{code}} dado de baja', { code: lot.code }), 'success');
      await onReload();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setBusy(null);
    }
  };

  const columns = [
    { key: 'code', header: t('inventory.headers.lot', 'Lote'), sortable: true, mono: true, card: 'subtitle' },
    { key: 'productName', header: t('inventory.headers.product', 'Producto'), sortable: true, card: 'title',
      render: (r) => (
        <div>
          <div className="lots-product">{r.productName}</div>
          <div className="code muted">{r.sku}</div>
        </div>
      ) },
    // Siempre visible: el mismo lote puede estar en varias sucursales y consultorios.
    { key: 'branchName', header: t('locations.where', 'Ubicación'), sortable: true,
      sortValue: (r) => placeLabel(r, t), render: (r) => placeLabel(r, t) },
    { key: 'quantity', header: t('inventory.headers.stock', 'Stock'), align: 'right', sortable: true, card: 'amount',
      sortValue: (r) => Number(r.quantity), render: (r) => `${qty(r.quantity)} ${r.unit || ''}` },
    { key: 'expiry', header: t('lots.expires', 'Vence'), sortable: true, mono: true,
      sortValue: (r) => r.expiry || '9999-12-31', render: (r) => fechaCorta(r.expiry) },
    { key: 'daysLeft', header: t('inventory.headers.days', 'Días'), align: 'right', sortable: true, hideOnTablet: true,
      sortValue: (r) => (r.daysLeft == null ? Infinity : r.daysLeft),
      render: (r) => (r.daysLeft == null ? '—' : r.daysLeft) },
    { key: 'status', header: t('inventory.headers.status', 'Estado'), card: 'badge',
      sortValue: (r) => lotState(r, thresholds).key,
      render: (r) => <LotStateBadge row={r} thresholds={thresholds} /> },
  ];

  const actions = (r) => (
    <>
      <button className="icon-btn" title={t('lots.trace.open', 'Ver traza')} aria-label={t('lots.trace.open', 'Ver traza')}
        onClick={() => setTrace(r)}><Icon name="eye" size={18} /></button>
      <button className="icon-btn" disabled={busy === r.lotId}
        title={r.status === 'cuarentena' ? t('lots.activate', 'Activar') : t('lots.quarantine', 'Poner en cuarentena')}
        aria-label={r.status === 'cuarentena' ? t('lots.activate', 'Activar') : t('lots.quarantine', 'Poner en cuarentena')}
        onClick={() => toggleQuarantine(r)}><Icon name={r.status === 'cuarentena' ? 'check' : 'lock'} size={18} /></button>
      <button className="icon-btn" disabled={busy === r.lotId}
        title={t('lots.writeOff.title', 'Dar de baja el lote')} aria-label={t('lots.writeOff.title', 'Dar de baja el lote')}
        onClick={() => writeOff(r)}><Icon name="trash" size={18} /></button>
    </>
  );

  return (
    <>
      <div className="filterbar">
        <div className="filterbar-search">
          <Icon name="search" size={12} />
          <input className="input" placeholder={t('inventory.searchLots', 'Buscar lote o producto…')}
            value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="row gap-6">
          {ranges.map(([id, label]) => (
            <button key={String(id)} className={`chip ${range === id ? 'active' : ''}`} onClick={() => setRange(id)}>{label}</button>
          ))}
        </div>
        <Autocomplete value={branchId ?? 'all'}
          onChange={(id) => setBranchId(id == null || id === '' || id === 'all' ? null : Number(id))}
          options={[{ id: 'all', name: t('lots.allBranches', 'Todas las sucursales') }, ...branches.map((b) => ({ id: b.id, name: b.name }))]}
          allowClear={false}
          emptyText={t('common.noResults', 'Sin coincidencias')}
          aria-label={t('inventory.headers.branch', 'Sucursal')} />
        <div className="grow" />
        <span className="filterbar-count">{t('common.results', { count: visibles.length })}</span>
      </div>

      {error ? (
        <div className="card"><p className="muted lots-empty">{t('lots.loadError', 'No se pudieron cargar los lotes.')}</p></div>
      ) : (
        <DataTable
          rowKey={(r) => `${r.lotId}-${r.branchId}-${r.locationId ?? 0}`}
          columns={columns}
          rows={visibles}
          loading={loading}
          density="compact"
          cards="tablet"
          pageSize={25}
          defaultSort={{ key: 'expiry', dir: 'asc' }}
          actions={actions}
          onRowClick={setTrace}
          onRefresh={onReload}
          empty={rows.length
            ? t('lots.emptyFiltered', 'Ningún lote coincide con el filtro')
            : t('lots.empty', 'Sin lotes con existencia. Marca en la ficha del producto que maneja lotes y registra el lote al recibir la compra.')}
          emptyIcon="calendar"
        />
      )}

      {trace && <LotTraceModal lot={trace} onClose={() => setTrace(null)} />}
    </>
  );
}
