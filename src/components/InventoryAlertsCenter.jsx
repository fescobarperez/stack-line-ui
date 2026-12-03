// Inventario → Alertas: el centro de alertas. Lotes vencidos y por vencer,
// productos bajo el mínimo o en punto de reorden, por sucursal y consultorio,
// con la acción que corresponde a cada uno. El número del menú y la campana
// resumen lo mismo y traen aquí.
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Icon from './Icon.jsx';
import Button from './Button.jsx';
import Autocomplete from './Autocomplete.jsx';
import DataTable from './DataTable.jsx';
import StockRelocationForm from './StockRelocationForm.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import { writeOffLot } from '../api/inventory.js';
import { ALERT_TYPES, fechaCorta, filterAlerts, placeLabel, suggestedRefill } from '../lib/lots.js';

const qty = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });

export default function InventoryAlertsCenter({
  report, loading, error, onReload, branches = [], locations = [], products = [], pushToast,
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [type, setType] = useState('all');
  const [branchId, setBranchId] = useState(null);
  const [refill, setRefill] = useState(null);
  const [busy, setBusy] = useState(null);

  const items = report?.items ?? [];
  const summary = report?.summary ?? {};
  const visibles = useMemo(() => filterAlerts(items, { type, branchId }), [items, type, branchId]);

  const typeLabel = (k) => t(`alerts.type.${k}`, ALERT_TYPES[k]?.label || k);

  const writeOff = async (a) => {
    const ok = await confirm({
      title: t('lots.writeOff.title', 'Dar de baja el lote'),
      message: t('lots.writeOff.message', 'Se dan de baja {{qty}} {{unit}} del lote {{code}} de {{product}} en {{branch}}. Queda en el kárdex como baja por vencimiento y no se puede deshacer.', {
        qty: qty(a.quantity), unit: a.unit || '', code: a.lotCode, product: a.productName, branch: placeLabel(a, t),
      }),
      confirmLabel: t('lots.writeOff.confirm', 'Dar de baja'),
      danger: true,
      icon: 'trash',
    });
    if (!ok) return;
    setBusy(a.key);
    try {
      await writeOffLot(a.lotId, { branchId: a.branchId, locationId: a.locationId ?? null });
      pushToast?.(t('lots.writeOff.done', 'Lote {{code}} dado de baja', { code: a.lotCode }), 'success');
      await onReload();
    } catch (err) {
      pushToast?.(err.message, 'danger');
    } finally {
      setBusy(null);
    }
  };

  // Dos líneas cortas en vez de una larga: así la tabla cabe en una laptop.
  const detalle = (a) => {
    if (a.lotCode) {
      const dias = a.daysLeft == null ? ''
        : a.daysLeft < 0 ? t('alerts.daysAgo', 'venció hace {{n}} días', { n: -a.daysLeft })
          : t('alerts.daysLeft', 'en {{n}} días', { n: a.daysLeft });
      return (
        <div className="alerts-detail">
          <div className="mono">{t('lots.lot', 'Lote')} {a.lotCode}</div>
          <div className="muted">{t('lots.expires', 'Vence')} {fechaCorta(a.expiry)} · {dias}</div>
        </div>
      );
    }
    return (
      <div className="alerts-detail">
        <div>{t('alerts.level', 'Mínimo {{min}}', { min: qty(a.minQty) })}</div>
        {a.reorderQty != null && <div className="muted">{t('alerts.reorderAt', 'Reorden {{reorder}}', { reorder: qty(a.reorderQty) })}</div>}
      </div>
    );
  };

  const lugar = (a) => (a.branchId == null
    ? placeLabel(a, t)
    : (
      <div className="alerts-detail">
        <div>{a.branchName}</div>
        <div className="muted">{a.locationName || t('locations.warehouse', 'Bodega de la sucursal')}</div>
      </div>
    ));

  const columns = [
    { key: 'type', header: t('alerts.headers.type', 'Alerta'), card: 'badge', sortable: true,
      sortValue: (a) => Object.keys(ALERT_TYPES).indexOf(a.type),
      render: (a) => {
        const m = ALERT_TYPES[a.type] || {};
        return <span className={`badge-m3 ${m.variant || 'neutral'}`}><Icon name={m.icon || 'alert'} size={14} />{typeLabel(a.type)}</span>;
      } },
    { key: 'productName', header: t('inventory.headers.product', 'Producto'), card: 'title', sortable: true,
      render: (a) => (
        <div>
          <div className="lots-product">{a.productName}</div>
          <div className="code muted">{a.sku}</div>
        </div>
      ) },
    { key: 'place', header: t('locations.where', 'Ubicación'), sortable: true, sortValue: (a) => placeLabel(a, t),
      render: lugar },
    { key: 'detail', header: t('alerts.headers.detail', 'Detalle'), card: 'subtitle', render: detalle },
    { key: 'quantity', header: t('alerts.headers.available', 'Hay'), align: 'right', card: 'amount', sortable: true,
      sortValue: (a) => Number(a.quantity), render: (a) => `${qty(a.quantity)} ${a.unit || ''}` },
  ];

  const actions = (a) => {
    if (a.type === 'expired' && a.lotId) {
      return (
        <Button size="sm" variant="tonal" icon="trash" disabled={busy === a.key} onClick={() => writeOff(a)}>
          {t('lots.writeOff.confirm', 'Dar de baja')}
        </Button>
      );
    }
    if ((a.type === 'below_min' || a.type === 'reorder') && a.locationId) {
      return (
        <Button size="sm" variant="tonal" icon="transfer" onClick={() => setRefill(a)}>
          {t('alerts.refill', 'Reabastecer')}
        </Button>
      );
    }
    if (a.type === 'below_min' || a.type === 'reorder') {
      return (
        <Button size="sm" variant="ghost" icon="truck" onClick={() => navigate('/purchases')}>
          {t('alerts.buy', 'Comprar')}
        </Button>
      );
    }
    return null;
  };

  const tipos = ['all', ...Object.keys(ALERT_TYPES)];

  return (
    <>
      <div className="filterbar">
        <div className="row gap-6 alerts-chips">
          {tipos.map((k) => {
            const n = k === 'all' ? items.length : Number(summary[k] || 0);
            return (
              <button key={k} className={`chip ${type === k ? 'active' : ''}`} onClick={() => setType(k)}>
                {k === 'all' ? t('common.all', 'Todos') : typeLabel(k)} <span className="count">{n}</span>
              </button>
            );
          })}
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
        <div className="card"><p className="muted lots-empty">{t('alerts.loadError', 'No se pudieron cargar las alertas.')}</p></div>
      ) : (
        <DataTable
          rowKey={(a) => a.key}
          columns={columns}
          rows={visibles}
          loading={loading}
          density="compact"
          cards="tablet"
          pageSize={25}
          actions={actions}
          onRefresh={onReload}
          empty={items.length
            ? t('alerts.emptyFiltered', 'Ninguna alerta de este tipo')
            : t('alerts.empty', 'Todo en orden: no hay lotes vencidos ni por vencer, ni productos bajo el mínimo.')}
          emptyIcon="check"
        />
      )}

      {refill && (
        <div className="modal-overlay" onClick={() => setRefill(null)}>
          <div className="modal modal-md" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>{t('relocation.title', 'Reabastecer consultorio')}</h3>
                <div className="muted body-small">{refill.productName} · {placeLabel(refill, t)}</div>
              </div>
              <button className="icon-btn" onClick={() => setRefill(null)} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
            </div>
            <div className="modal-body">
              <StockRelocationForm bare products={products} branches={branches} locations={locations} pushToast={pushToast}
                initial={{
                  productId: refill.productId,
                  product: { id: refill.productId, name: refill.productName, sku: refill.sku, unit: refill.unit, tracksStock: true },
                  branchId: refill.branchId, toLocationId: refill.locationId, quantity: suggestedRefill(refill) || '',
                }}
                onCancel={() => setRefill(null)}
                onDone={async () => { setRefill(null); await onReload(); }} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
